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
      return loadTsModule(path.relative(srcRoot, resolved));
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

const {
  computePrayerDay,
  DEFAULT_PRAYER_SETTINGS,
  getCompassCardinal,
  haversineKm,
} = loadTsModule('utils/prayerTimes.ts');
const { calculateZakat } = loadTsModule('utils/zakatCalculator.ts');
const { filterOfflineAdditives } = loadTsModule('utils/halalLocalDb.ts');

// 1. Offline Prayer Times & Qibla (London)
const londonDay = computePrayerDay(DEFAULT_PRAYER_SETTINGS, new Date('2026-06-15T10:00:00Z'));
assert.ok(londonDay.fajr instanceof Date);
assert.ok(londonDay.dhuhr > londonDay.fajr);
assert.ok(londonDay.asr > londonDay.dhuhr);
assert.ok(londonDay.maghrib > londonDay.asr);
assert.ok(londonDay.isha > londonDay.maghrib);
assert.ok(londonDay.lastThirdStart instanceof Date);
assert.ok(londonDay.qiblaDegrees > 115 && londonDay.qiblaDegrees < 123, `Unexpected London Qibla: ${londonDay.qiblaDegrees}`);
assert.equal(getCompassCardinal(londonDay.qiblaDegrees), 'SE');

// Hanafi Asr must be later than Standard Asr
const hanafiDay = computePrayerDay(
  { ...DEFAULT_PRAYER_SETTINGS, asrMadhhab: 'hanafi' },
  new Date('2026-06-15T10:00:00Z')
);
assert.ok(hanafiDay.asr > londonDay.asr, 'Hanafi Asr must be later than Standard Asr');

// Musafir distance check (London -> Makkah > 4,700 km)
const dist = haversineKm(51.5074, -0.1278, 21.4225, 39.8262);
assert.ok(dist > 4700 && dist < 4900, `Unexpected London-Makkah distance: ${dist}`);

// 2. Transparent Zakat Calculator
const zakatDue = calculateZakat({
  cash: 5000,
  goldGrams: 10,
  silverGrams: 0,
  investments: 2000,
  businessInventory: 0,
  crypto: 0,
  receivables: 0,
  debts: 500,
  goldPricePerGram: 85,
  silverPricePerGram: 1.05,
  nisabBasis: 'silver',
  madhhab: 'hanafi',
});
assert.equal(zakatDue.totalAssets, 7850);
assert.equal(zakatDue.netZakatableWealth, 7350);
assert.equal(zakatDue.isZakatDue, true);
assert.equal(zakatDue.zakatPayable, 183.75);
assert.ok(zakatDue.formulaSteps.length >= 6);

const zakatExempt = calculateZakat({
  cash: 1000,
  goldGrams: 0,
  silverGrams: 0,
  investments: 0,
  businessInventory: 0,
  crypto: 0,
  receivables: 0,
  debts: 0,
  goldPricePerGram: 85,
  silverPricePerGram: 1.05,
  nisabBasis: 'gold',
  madhhab: 'shafii',
});
assert.equal(zakatExempt.isZakatDue, false);
assert.equal(zakatExempt.zakatPayable, 0);

// 3. Offline Halal E-Number Database
const e120 = filterOfflineAdditives('E120');
assert.equal(e120.length, 1);
assert.equal(e120[0].status, 'HARAM');
const gelatin = filterOfflineAdditives('gelatin');
assert.equal(gelatin.length, 1);
assert.equal(gelatin[0].status, 'DOUBTFUL');
const pectin = filterOfflineAdditives('E440');
assert.equal(pectin[0].status, 'HALAL');

console.log('PASS: All mobile Prayer Times, Qibla, Musafir, Zakat & Halal E-Number unit tests PASSED!');
