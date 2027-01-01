import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function loadTs(relPath) {
  const full = path.resolve(process.cwd(), relPath);
  const src = fs.readFileSync(full, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', transpiled);
  fn((id) => {
    if (id.startsWith('.')) {
      const target = path.resolve(path.dirname(full), id + (id.endsWith('.ts') ? '' : '.ts'));
      return loadTs(path.relative(process.cwd(), target));
    }
    throw new Error(`Unexpected import ${id}`);
  }, mod, mod.exports);
  return mod.exports;
}

const { clampFontPx, getTextMetrics, FONT_PX_MIN, FONT_PX_MAX, FONT_PX_DEFAULT } = loadTs('src/utils/textMetrics.ts');
const { migratePreferences, CURRENT_ONBOARDING_VERSION } = loadTs('src/utils/prefsMigration.ts');
const { getInitialRoute } = loadTs('src/utils/initialRoute.ts');
const { suggestPrayerMethodForCountry } = loadTs('src/utils/prayerMethodForCountry.ts');
const { buildSuggestions, reorderShelvesByInterests } = loadTs('src/utils/recommendations.ts');
const { DARK_PALETTE, LIGHT_PALETTE } = loadTs('src/constants/palettes.ts');
const { toMonoFloat32, resampleTo16k, floatToInt16, convertBufferTo16kInt16, FrameAccumulator } = loadTs('src/services/pcm.ts');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

// 1. textMetrics
test('clampFontPx clamps bounds and parses strings', () => {
  assert.equal(clampFontPx(5), FONT_PX_MIN);
  assert.equal(clampFontPx(99), FONT_PX_MAX);
  assert.equal(clampFontPx('24'), 24);
  assert.equal(clampFontPx('18.6'), 19);
  assert.equal(clampFontPx('18,4'), 18);
  assert.equal(clampFontPx(''), FONT_PX_DEFAULT);
  assert.equal(clampFontPx('abc'), FONT_PX_DEFAULT);
  assert.equal(clampFontPx(NaN), FONT_PX_DEFAULT);
  assert.equal(clampFontPx(10), 10);
  assert.equal(clampFontPx(50), 50);
});

test('getTextMetrics derives consistent Arabic & lineHeight scales', () => {
  const m10 = getTextMetrics(10);
  const m50 = getTextMetrics(50);
  assert.equal(m10.body, 10);
  assert.equal(m50.body, 50);
  assert.ok(m10.lineHeight > m10.body);
  assert.ok(m50.arabic > m50.body);
  assert.ok(m50.arabicLineHeight > m50.arabic);
  assert.ok(m50.lineHeight > m10.lineHeight);
});

// 2. prefsMigration & initialRoute
const defaults = {
  language: 'en',
  uiLanguage: 'en',
  fontSizePx: 17,
  themeMode: 'dark',
  showArabic: true,
  keepAwake: true,
  serverUrl: 'https://example.com',
  onboardingVersion: 0,
  readingInterests: [],
  liveInputLang: 'auto',
  liveOutputLang: 'en',
};

test('migratePreferences maps legacy S/M/L/XL presets and sets onboardingVersion 0', () => {
  assert.equal(migratePreferences({ fontSize: 'S' }, defaults).fontSizePx, 15);
  assert.equal(migratePreferences({ fontSize: 'M' }, defaults).fontSizePx, 17);
  assert.equal(migratePreferences({ fontSize: 'L' }, defaults).fontSizePx, 20);
  assert.equal(migratePreferences({ fontSize: 'XL' }, defaults).fontSizePx, 23);
  assert.equal(migratePreferences({ fontSize: 'XL' }, defaults).onboardingVersion, 0);
  assert.equal(migratePreferences({ fontSizePx: 42, themeMode: 'light' }, defaults).fontSizePx, 42);
  assert.equal(migratePreferences({ fontSizePx: 42, themeMode: 'light' }, defaults).themeMode, 'light');
  assert.equal(migratePreferences({ themeMode: 'invalid' }, defaults).themeMode, 'dark');
  assert.equal(migratePreferences({ language: 'bn' }, defaults).uiLanguage, 'bn');
  assert.equal(migratePreferences({ language: 'bn' }, defaults).liveOutputLang, 'bn');
  assert.deepEqual(migratePreferences({ readingInterests: ['fiqh', '', 123, 'seerah'] }, defaults).readingInterests, ['fiqh', 'seerah']);
});

test('getInitialRoute routes fresh/old users to /onboarding and completed users to /(tabs)/prayer', () => {
  assert.equal(getInitialRoute({}), '/onboarding');
  assert.equal(getInitialRoute({ onboardingVersion: 0 }), '/onboarding');
  assert.equal(getInitialRoute({ onboardingVersion: CURRENT_ONBOARDING_VERSION }), '/(tabs)/prayer');
  assert.equal(getInitialRoute({ onboardingVersion: CURRENT_ONBOARDING_VERSION + 1 }), '/(tabs)/prayer');
});

// 3. prayerMethodForCountry
test('suggestPrayerMethodForCountry selects regional defaults', () => {
  assert.equal(suggestPrayerMethodForCountry('BD'), 'Karachi');
  assert.equal(suggestPrayerMethodForCountry('pk'), 'Karachi');
  assert.equal(suggestPrayerMethodForCountry('SA'), 'UmmAlQura');
  assert.equal(suggestPrayerMethodForCountry('EG'), 'Egyptian');
  assert.equal(suggestPrayerMethodForCountry('TR'), 'Turkey');
  assert.equal(suggestPrayerMethodForCountry('US'), 'ISNA');
  assert.equal(suggestPrayerMethodForCountry('CA'), 'ISNA');
  assert.equal(suggestPrayerMethodForCountry('GB'), 'MWL');
  assert.equal(suggestPrayerMethodForCountry(null), 'MWL');
});

// 4. recommendations
const sampleShelves = [
  { id: 'quran', order: 1, title: 'Quran', subtitle: '', icon: 'book', items: [{ id: '1', type: 'quran', title: 'Al-Fatihah', subtitle: '', badge: 'Q' }] },
  { id: 'hadith', order: 2, title: 'Hadith', subtitle: '', icon: 'list', items: [{ id: 'bukhari', type: 'hadith', title: 'Bukhari', subtitle: '', badge: 'H' }] },
  {
    id: 'fiqh',
    order: 3,
    title: 'Fiqh',
    subtitle: '',
    icon: 'scale',
    items: [
      { id: 'general-fiqh', type: 'book', title: 'General Fiqh', subtitle: '', badge: 'F' },
      { id: 'hanafi-guide', type: 'book', title: 'Hanafi Guide', subtitle: '', badge: 'F' },
    ],
  },
];

test('buildSuggestions respects interests and prioritizes matching madhhab', () => {
  const picks = buildSuggestions(sampleShelves, ['fiqh', 'hadith'], 'hanafi', 4);
  assert.equal(picks[0].id, 'hanafi-guide');
  assert.equal(picks[1].id, 'bukhari');
  assert.ok(picks.length <= 4);
  assert.deepEqual(buildSuggestions(sampleShelves, [], 'hanafi'), []);
});

test('reorderShelvesByInterests moves preferred shelves to top', () => {
  const reordered = reorderShelvesByInterests(sampleShelves, ['fiqh']);
  assert.equal(reordered[0].id, 'fiqh');
  assert.equal(reordered[1].id, 'quran');
  assert.equal(reordered[2].id, 'hadith');
});

// 5. palettes parity & contrast
function hexLuminance(hex) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrastRatio(a, b) {
  const l1 = hexLuminance(a);
  const l2 = hexLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('DARK_PALETTE and LIGHT_PALETTE share identical keys and WCAG AA contrast', () => {
  assert.deepEqual(Object.keys(DARK_PALETTE).sort(), Object.keys(LIGHT_PALETTE).sort());
  assert.ok(contrastRatio(DARK_PALETTE.text, DARK_PALETTE.bg) >= 4.5, 'Dark text/bg contrast');
  assert.ok(contrastRatio(DARK_PALETTE.text, DARK_PALETTE.card) >= 4.5, 'Dark text/card contrast');
  assert.ok(contrastRatio(LIGHT_PALETTE.text, LIGHT_PALETTE.bg) >= 4.5, 'Light text/bg contrast');
  assert.ok(contrastRatio(LIGHT_PALETTE.text, LIGHT_PALETTE.card) >= 4.5, 'Light text/card contrast');
  assert.ok(contrastRatio(LIGHT_PALETTE.onAccent, LIGHT_PALETTE.emerald) >= 3.5, 'Light onAccent/emerald contrast');
});

// 6. pcm utilities
test('convertBufferTo16kInt16 downsamples 48kHz stereo to 16kHz mono accurately', () => {
  const stereoFrames = 4800; // 100ms at 48kHz
  const stereo = new Int16Array(stereoFrames * 2);
  for (let i = 0; i < stereoFrames; i++) {
    stereo[i * 2] = 16000;
    stereo[i * 2 + 1] = 8000;
  }
  const out = convertBufferTo16kInt16(stereo.buffer, 48000, 2, 'int16');
  assert.equal(out.length, 1600);
  // Average of 16000 & 8000 is ~12000
  assert.ok(Math.abs(out[100] - 12000) <= 5, `expected ~12000, got ${out[100]}`);
});

test('toMonoFloat32 handles float32 clamping and resampleTo16k preserves 16kHz', () => {
  const f32 = new Float32Array([2.0, -2.0, 0.5, 0.5]);
  const mono = toMonoFloat32(f32.buffer, 'float32', 2);
  assert.equal(mono.length, 2);
  assert.equal(mono[0], 0);
  assert.equal(mono[1], 0.5);
  const same = resampleTo16k(mono, 16000);
  assert.equal(same, mono);
  const i16 = floatToInt16(new Float32Array([-1, 0, 1]));
  assert.equal(i16[0], -32768);
  assert.equal(i16[1], 0);
  assert.equal(i16[2], 32767);
});

test('FrameAccumulator emits exact 1600-sample frames and flushes remainder', () => {
  const acc = new FrameAccumulator(1600);
  assert.equal(acc.push(new Int16Array(1000)).length, 0);
  const f1 = acc.push(new Int16Array(1000));
  assert.equal(f1.length, 1);
  assert.equal(f1[0].length, 1600);
  const f2 = acc.push(new Int16Array(3200));
  assert.equal(f2.length, 2);
  const tail = acc.flush();
  assert.equal(tail.length, 400);
  assert.equal(acc.flush(), null);
});

// 7. i18n parity check across all 11 languages
test('All 11 locale files match English keys and placeholder tokens', () => {
  const enMod = loadTs('src/i18n/locales/en.ts');
  const en = enMod.en;
  const enKeys = Object.keys(en).sort();
  assert.ok(enKeys.length >= 200, `Expected >=200 keys, got ${enKeys.length}`);

  const locales = ['ar', 'ur', 'bn', 'tr', 'uz', 'fr', 'zh', 'zh-TW', 'id', 'so'];
  const getVars = (str) => (String(str).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(',');

  for (const code of locales) {
    const mod = loadTs(`src/i18n/locales/${code}.ts`);
    const dict = mod.default || mod[code] || mod[code.replace('-', '_')] || mod[Object.keys(mod)[0]];
    assert.ok(dict && typeof dict === 'object', `Locale ${code} did not export dictionary`);
    const missing = enKeys.filter((k) => !(k in dict) || !String(dict[k] || '').trim());
    assert.equal(missing.length, 0, `Locale ${code} missing keys: ${missing.slice(0, 5).join(', ')}`);

    const badVars = [];
    for (const k of enKeys) {
      if (getVars(en[k]) !== getVars(dict[k])) {
        badVars.push(`${k} (expected ${getVars(en[k])}, got ${getVars(dict[k])})`);
      }
    }
    assert.equal(badVars.length, 0, `Locale ${code} placeholder mismatch: ${badVars.slice(0, 5).join('; ')}`);

    // Strict script-purity guard: no Devanagari letters in bn/ur, no Bengali in non-bn locales
    const scriptLeaks = [];
    for (const k of enKeys) {
      const val = String(dict[k]);
      if ((code === 'bn' || code === 'ur') && /[\u0900-\u0963\u0966-\u097F]/.test(val)) {
        scriptLeaks.push(`${k}: devanagari leak`);
      }
      if (code !== 'bn' && /[\u0980-\u09FF]/.test(val)) {
        scriptLeaks.push(`${k}: bengali leak`);
      }
    }
    assert.equal(scriptLeaks.length, 0, `Locale ${code} script leak: ${scriptLeaks.join(', ')}`);
  }
});

console.log(`\nALL ${passed} MOBILE UNIT TESTS PASSED!`);
