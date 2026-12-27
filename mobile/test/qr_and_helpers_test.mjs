import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('../node_modules/typescript');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '../src');

const moduleCache = new Map();
function loadTsModule(relPath) {
  const fullPath = path.resolve(srcRoot, relPath.endsWith('.ts') ? relPath : `${relPath}.ts`);
  if (moduleCache.has(fullPath)) return moduleCache.get(fullPath);

  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const mod = { exports: {} };
  moduleCache.set(fullPath, mod.exports);

  const localRequire = (spec) => {
    if (spec.startsWith('.')) {
      const resolved = path.resolve(path.dirname(fullPath), spec);
      const relToSrc = path.relative(srcRoot, resolved);
      return loadTsModule(relToSrc);
    }
    return require(spec);
  };

  const fn = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`
  ).runInThisContext();
  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  moduleCache.set(fullPath, mod.exports);
  return mod.exports;
}

const { parseQrTarget, normalizeServerUrl } = loadTsModule('utils/qrParser.ts');
const { getBookButtonLabel, getLocalizedRefLabel, isRtlLanguage } = loadTsModule('constants/languages.ts');
const { pickSegmentText, segKeyFromData, sortSegments } = loadTsModule('utils/segmentHelpers.ts');

// 1. QR parser — Full HTTPS join.html URL
const p1 = parseQrTarget('https://187.52.124.4.sslip.io/join.html?session=mnn-lvdwj1&lang=ar');
assert.deepEqual(p1, {
  sessionId: 'mnn-lvdwj1',
  language: 'ar',
  serverBaseUrl: 'https://187.52.124.4.sslip.io',
});

// 2. QR parser — Clean /join path
const p2 = parseQrTarget('https://187.52.124.4.sslip.io/join?session=east-london-9k2p&lang=ur');
assert.deepEqual(p2, {
  sessionId: 'east-london-9k2p',
  language: 'ur',
  serverBaseUrl: 'https://187.52.124.4.sslip.io',
});

// 3. QR parser — Short /s/:id path
const p3 = parseQrTarget('https://187.52.124.4.sslip.io/s/masjid-noor-77');
assert.deepEqual(p3, {
  sessionId: 'masjid-noor-77',
  language: undefined,
  serverBaseUrl: 'https://187.52.124.4.sslip.io',
});

// 4. QR parser — noorpath:// custom scheme (and legacy mishkah:// compatibility)
const p4 = parseQrTarget('noorpath://join?session=mnn-lvdwj1&lang=bn&host=https://custom.masjid.org');
assert.deepEqual(p4, {
  sessionId: 'mnn-lvdwj1',
  language: 'bn',
  serverBaseUrl: 'https://custom.masjid.org',
});

// 5. QR parser — noorpath://session/<id>
const p5 = parseQrTarget('noorpath://session/masjid-abc123');
assert.ok(parseQrTarget('mishkah://session/masjid-legacy1'), 'Legacy mishkah:// scheme should still parse');
assert.deepEqual(p5, {
  sessionId: 'masjid-abc123',
  language: undefined,
  serverBaseUrl: 'https://187.52.124.4.sslip.io',
});

// 6. QR parser — Raw session ID
const p6 = parseQrTarget('mnn-lvdwj1');
assert.deepEqual(p6, {
  sessionId: 'mnn-lvdwj1',
  serverBaseUrl: 'https://187.52.124.4.sslip.io',
});

// 7. Reject unrelated URLs
assert.equal(parseQrTarget('https://google.com/search?q=mosque'), null);
assert.equal(parseQrTarget('random text with spaces'), null);
assert.equal(normalizeServerUrl('187.52.124.4.sslip.io/'), 'https://187.52.124.4.sslip.io');

// 8. Language & Scripture label helpers
assert.equal(isRtlLanguage('ar'), true);
assert.equal(isRtlLanguage('ur'), true);
assert.equal(isRtlLanguage('en'), false);
assert.equal(getBookButtonLabel('quran', 'en'), 'Tafsir');
assert.equal(getBookButtonLabel('hadith', 'en'), 'Sharh');
assert.equal(getBookButtonLabel('quran', 'bn'), 'তাফসীর');
assert.equal(
  getLocalizedRefLabel(
    { kind: 'quran', labels: { en: 'Surah Al-Fatihah, Ayah 1–3', ur: 'سورہ الفاتحہ، آیت 1–3' } },
    'ur'
  ),
  'سورہ الفاتحہ، آیت 1–3'
);

// 9. Segment helpers
assert.equal(
  pickSegmentText({ translations: { en: 'Hello', bn: 'হ্যালো' }, arabic: 'مرحبا' }, 'bn'),
  'হ্যালো'
);
assert.equal(segKeyFromData({ seq: 42, timestamp: 't1' }), 'seq_42');
const sorted = sortSegments([
  { key: 'seq_2', seq: 2, order: 1, translations: {} },
  { key: 'seq_1', seq: 1, order: 2, translations: {} },
]);
assert.deepEqual(sorted.map((s) => s.key), ['seq_1', 'seq_2']);

console.log('PASS: All mobile QR parser, language, & segment helper unit tests succeeded!');
