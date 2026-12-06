/**
 * Regression Tests for:
 *  1. "الله أكبر" translating by meaning ("Allah is the Greatest") instead of "Allahu Akbar"
 *  2. 99 Names of Allah (Asma ul-Husna) preserved directly by Name without corrupting everyday Arabic
 *  3. Zero added latency (sub-millisecond local matching + Soniox handshake context within limits)
 */
const assert = require('assert');
const {
  SONIOX_ASMA_UL_HUSNA_TERMS,
  protectIslamicTerms,
  restoreIslamicTerms,
  postProcessTranslation
} = require('../server/services/islamicTerms');
const sonioxService = require('../server/services/sonioxService');
const { TranslationService } = require('../server/services/translationService');

async function run() {
  console.log('\n=== Islamic Terms, Takbir & 99 Names of Allah Verification ===');

  // 1. Soniox buildConfig checks
  const cfgEn = sonioxService.buildConfig('en', 'test-islamic');
  const takbirTerms = cfgEn.context.translation_terms.filter(t => t.source === 'الله أكبر' || t.source === 'الله اكبر');
  assert(takbirTerms.length >= 2, 'Soniox glossary must include Takbir forms');
  for (const term of takbirTerms) {
    assert.strictEqual(term.target, 'Allah is the Greatest');
  }
  assert(!cfgEn.context.translation_terms.some(t => /Allahu?\s*Akbar/i.test(t.target)), 'Must not force transliterated Allahu Akbar');
  assert(cfgEn.context.translation_terms.some(t => t.source === 'الرحمن' && t.target === 'Ar-Rahman'));
  assert(cfgEn.context.translation_terms.some(t => t.source === 'رحمن' && t.target === 'Rahman'));
  assert(cfgEn.context.translation_terms.some(t => t.source === 'الصبور' && t.target === 'As-Sabur'));
  assert(cfgEn.context.text && cfgEn.context.text.includes('Asma ul-Husna'));

  const ctxBytes = JSON.stringify(cfgEn.context).length;
  assert(ctxBytes < 9500, `Soniox context size (${ctxBytes}) must stay safely below 10,000 char limit`);
  console.log(`  PASS: Soniox config verified (terms=${cfgEn.context.translation_terms.length}, context=${ctxBytes} chars)`);

  // Arabic output target must NOT receive Latin transliterations
  const cfgAr = sonioxService.buildConfig('ar', 'test-islamic-ar');
  assert.strictEqual(cfgAr.context.translation_terms.length, 0);
  console.log('  PASS: Arabic target gate stays clean without Latin transliterations');

  // 2. Soniox 0ms post-processor fallback for Allahu Akbar & English "God" -> "Allah"
  assert.strictEqual(postProcessTranslation('Allahu Akbar, praise be to God', 'en'), 'Allah is the Greatest, praise be to Allah');
  assert.strictEqual(postProcessTranslation('O God, grant victory to Islam', 'en'), 'O Allah, grant victory to Islam');
  assert.strictEqual(postProcessTranslation('There is no god but Allah', 'en'), 'There is no god but Allah');
  assert.strictEqual(postProcessTranslation('Allah Akbar', 'en'), 'Allah is the Greatest');
  assert.strictEqual(postProcessTranslation('Allahu Akbar', 'tr'), 'Allahu Akbar'); // untouched for non-en
  console.log('  PASS: postProcessTranslation normalizes English Allahu Akbar & "O God" while preserving lowercase "god"');

  // 3. Context-aware 99 Names protection (with diacritics & everyday-word guards)
  const p1 = protectIslamicTerms('الرَّحْمَٰنُ الرَّحِيمُ الْمَلِكُ الْقُدُّوسُ السَّلَامُ', 'en');
  const r1 = restoreIslamicTerms(p1.protectedText, p1.replacements, 'en');
  assert.strictEqual(r1, 'Ar-Rahman Ar-Rahim Al-Malik Al-Quddus As-Salam');

  const p2 = protectIslamicTerms('رحمن', 'en');
  assert.strictEqual(restoreIslamicTerms(p2.protectedText, p2.replacements, 'en'), 'Rahman');

  const p3 = protectIslamicTerms('العَزِيزُ الحَكِيمُ', 'en');
  const r3 = restoreIslamicTerms(p3.protectedText, p3.replacements, 'en');
  assert(r3.includes('Al-Aziz') && r3.includes('Al-Hakim'));

  // Negative checks: everyday Arabic phrases MUST NOT be corrupted
  const pEveryday1 = protectIslamicTerms('السلام عليكم ورحمة الله وبركاته', 'en');
  assert.strictEqual(pEveryday1.replacements.length, 0, 'Greeting "As-Salamu alaykum" must not be replaced');
  const pEveryday2 = protectIslamicTerms('اقرؤوا القرآن الكريم في اليوم الأول', 'en');
  assert.strictEqual(pEveryday2.replacements.length, 0, 'Noble Quran / first day must not be replaced');
  const pEveryday3 = protectIslamicTerms('المؤمن القوي خير وأحب إلى الله', 'en');
  assert.strictEqual(pEveryday3.replacements.length, 0, 'Strong believer must not be replaced');
  console.log('  PASS: 99 Names preserved accurately without corrupting everyday Arabic words');

  // 4. Latency check (< 0.1ms per call)
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) {
    const p = protectIslamicTerms('هو الله الملك القدوس السلام المؤمن المهيمن العزيز الجبار المتكبر', 'en');
    restoreIslamicTerms(p.protectedText, p.replacements, 'en');
  }
  const perCallMs = (performance.now() - t0) / 1000;
  assert(perCallMs < 1.0, `Expected sub-millisecond protect+restore, got ${perCallMs.toFixed(4)}ms`);
  console.log(`  PASS: Local term protection runs in ${perCallMs.toFixed(4)}ms/call`);

  // 5. End-to-end TranslationService verification
  const ts = new TranslationService();
  assert.strictEqual(await ts.translate('الله أكبر', 'en'), 'Allah is the Greatest');
  assert.strictEqual(await ts.translate('الرحمن', 'en'), 'Ar-Rahman');
  assert.strictEqual(await ts.translate('رحمن', 'en'), 'Rahman');

  const yaRahman = await ts.translate('يا رحمن ارحمنا', 'en');
  assert(yaRahman.includes('Rahman'), `Expected Rahman in "${yaRahman}"`);

  const chainRes = await ts.translate('هو الأول والآخر والظاهر والباطن', 'en');
  assert(
    chainRes.includes('Al-Awwal') && chainRes.includes('Al-Akhir') &&
    chainRes.includes('Az-Zahir') && chainRes.includes('Al-Batin') &&
    !/[\u0600-\u06FF]/.test(chainRes),
    `Expected clean English + Names without Arabic leak, got: "${chainRes}"`
  );

  const salamRes = await ts.translate('السلام عليكم ورحمة الله وبركاته', 'en');
  assert(salamRes.toLowerCase().includes('peace'), `Expected greeting translation, got: "${salamRes}"`);
  console.log('  PASS: TranslationService end-to-end checks passed');

  assert(SONIOX_ASMA_UL_HUSNA_TERMS.length >= 60);
  console.log('=== ALL ISLAMIC TERMS CHECKS PASSED ===\n');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
