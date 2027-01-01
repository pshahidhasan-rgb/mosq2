/**
 * Generates translated locale files in mobile/src/i18n/locales/*.ts from en.ts
 * using the repo's configured Gemini / MixRoute LLM gateway.
 *
 * Usage: node mobile/scripts/i18n_translate.js [--force] [lang1 lang2 ...]
 */

'use strict';

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const ts = require('../node_modules/typescript');
const { LlmGateway } = require('../../server/services/llmGateway');

const LOCALES_DIR = path.join(__dirname, '..', 'src', 'i18n', 'locales');
const TARGETS = [
  { code: 'ar', exportName: 'ar', name: 'Arabic' },
  { code: 'ur', exportName: 'ur', name: 'Urdu' },
  { code: 'bn', exportName: 'bn', name: 'Bengali' },
  { code: 'tr', exportName: 'tr', name: 'Turkish' },
  { code: 'uz', exportName: 'uz', name: 'Uzbek (Latin)' },
  { code: 'fr', exportName: 'fr', name: 'French' },
  { code: 'zh', exportName: 'zh', name: 'Simplified Chinese (Mandarin)' },
  { code: 'zh-TW', exportName: 'zhTW', name: 'Traditional Chinese' },
  { code: 'id', exportName: 'id', name: 'Indonesian' },
  { code: 'so', exportName: 'so', name: 'Somali' },
];

function loadTsExport(filePath, exportName) {
  if (!fs.existsSync(filePath)) return {};
  const src = fs.readFileSync(filePath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'module', transpiled)(mod.exports, mod);
  return mod.exports[exportName] || {};
}

function serializeLocale(exportName, dict, keysOrder) {
  const lines = [`import type { LocaleDict } from './en';`, '', `export const ${exportName}: LocaleDict = {`];
  for (const key of keysOrder) {
    if (Object.prototype.hasOwnProperty.call(dict, key) && typeof dict[key] === 'string' && dict[key].trim()) {
      lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(dict[key])},`);
    }
  }
  lines.push('};', '');
  return lines.join('\n');
}

function extractPlaceholders(str) {
  return Array.from(String(str).matchAll(/\{([a-zA-Z0-9_]+)\}/g)).map((m) => m[1]).sort().join(',');
}

async function translateBatch(llm, targetName, entriesObj) {
  const systemPrompt = [
    `You translate UI strings for "NoorPath", an Islamic prayer, Qur'an, Hadith, and live sermon translation app, into ${targetName}.`,
    'Rules:',
    '- Return ONLY a valid JSON object with the exact same keys as the input.',
    '- Keep every {placeholder} token (like {step}, {total}, {count}, {km}, {min}, {max}, {lang}, {ayahs}, {hadiths}) UNCHANGED.',
    '- Keep brand name "NoorPath" unchanged (or natural transliteration where needed alongside NoorPath).',
    '- Keep Arabic verse line "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ" unchanged.',
    '- Use natural, concise mobile UI phrasing that fits buttons/tabs.',
    '- STRICT SCRIPT PURITY: Output ONLY the target language script (plus brand name NoorPath and the Arabic verse line). Never mix Hindi/Devanagari into Bengali or Urdu, and never mix Bengali into Urdu or any other language.',
    '- Preserve Islamic terms naturally (Salah, Zakat, Hadith, Qur’an, Tafsir, Hanafi, Shafi’i, Maliki, Hanbali, Qibla, Musafir).',
  ].join('\n');

  const res = await llm.chatJson({
    systemPrompt,
    messages: [{ role: 'user', content: JSON.stringify(entriesObj, null, 0) }],
    temperature: 0.15,
    maxTokens: 3200,
    timeoutMs: 25000,
  });
  return res && res.json ? res.json : null;
}

(async () => {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyLangs = args.filter((a) => !a.startsWith('--'));
  const llm = new LlmGateway();
  if (!llm.isConfigured()) {
    console.error('No LLM API key configured in .env');
    process.exit(1);
  }

  const en = loadTsExport(path.join(LOCALES_DIR, 'en.ts'), 'en');
  const allKeys = Object.keys(en);
  console.log(`Loaded ${allKeys.length} English keys. Providers: ${llm.getActiveProviders().join(', ')}`);

  const selectedTargets = onlyLangs.length
    ? TARGETS.filter((t) => onlyLangs.includes(t.code))
    : TARGETS;

  for (const target of selectedTargets) {
    const outPath = path.join(LOCALES_DIR, `${target.code}.ts`);
    const existing = force ? {} : loadTsExport(outPath, target.exportName);
    const missingKeys = allKeys.filter((k) => !existing[k] || !String(existing[k]).trim());

    if (missingKeys.length === 0) {
      console.log(`[${target.code}] Already complete (${allKeys.length} keys).`);
      continue;
    }

    console.log(`[${target.code}] Translating ${missingKeys.length} keys to ${target.name}...`);
    const merged = { ...existing };
    const BATCH_SIZE = 75;

    for (let i = 0; i < missingKeys.length; i += BATCH_SIZE) {
      const slice = missingKeys.slice(i, i + BATCH_SIZE);
      const batchObj = {};
      for (const k of slice) batchObj[k] = en[k];

      let translated = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        translated = await translateBatch(llm, target.name, batchObj);
        if (translated && typeof translated === 'object') break;
      }
      if (!translated || typeof translated !== 'object') {
        console.warn(`[${target.code}] Batch ${i} failed — falling back to English for missing keys in this batch.`);
        for (const k of slice) merged[k] = en[k];
        continue;
      }

      for (const k of slice) {
        const val = typeof translated[k] === 'string' ? translated[k].trim() : '';
        if (!val || extractPlaceholders(val) !== extractPlaceholders(en[k])) {
          merged[k] = en[k];
        } else {
          merged[k] = val;
        }
      }
    }

    fs.writeFileSync(outPath, serializeLocale(target.exportName, merged, allKeys), 'utf8');
    console.log(`[${target.code}] Wrote ${outPath}`);
  }
})();
