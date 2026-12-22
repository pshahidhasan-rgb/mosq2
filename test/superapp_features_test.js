const { fork } = require('child_process');
const http = require('http');
const assert = require('assert');
const path = require('path');

const TEST_PORT = 3421;
const BASE = `http://127.0.0.1:${TEST_PORT}`;

async function reqJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function run() {
  console.log(`Starting server on port ${TEST_PORT} for Super-App E2E verification...`);
  const proc = fork(path.join(__dirname, '../server/index.js'), [], {
    env: { ...process.env, PORT: TEST_PORT }
  });
  await new Promise((r) => setTimeout(r, 3200));

  try {
    // 1. /api/status confirms Super-App & providers
    const st = await reqJson(`${BASE}/api/status`);
    assert.strictEqual(st.status, 200);
    assert.strictEqual(st.data.providers.superAppEndpoints, true);
    assert.strictEqual(st.data.providers.libraryReady, true);
    console.log('  PASS: /api/status reports superAppEndpoints + libraryReady (mixroute:', st.data.providers.mixrouteAiConfigured, ', gemini:', st.data.providers.geminiDirectConfigured, ')');

    // 2. Ordered Library Catalog (all 7 shelves)
    const cat = await reqJson(`${BASE}/api/library/catalog?lang=en`);
    assert.strictEqual(cat.status, 200);
    assert.strictEqual(cat.data.shelves.length, 7, 'Must serve all 7 ordered scholarly shelves');
    assert.strictEqual(cat.data.shelves[0].id, 'quran');
    assert.strictEqual(cat.data.shelves[1].id, 'hadith');
    assert.strictEqual(cat.data.shelves[2].id, 'aqeedah');
    assert.strictEqual(cat.data.shelves[3].id, 'fiqh');
    assert.strictEqual(cat.data.shelves[4].id, 'seerah');
    assert.strictEqual(cat.data.shelves[5].id, 'tazkiyah');
    assert.strictEqual(cat.data.shelves[6].id, 'explore');
    assert.ok(cat.data.learningTracks.length >= 4);
    console.log('  PASS: Ordered Library Catalog verified (7 shelves + 4 guided learning tracks)');

    // 3. Quran 114 Surahs + Surah Al-Fatihah detail
    const surahs = await reqJson(`${BASE}/api/library/quran/surahs?lang=en`);
    assert.strictEqual(surahs.data.surahs.length, 114);
    const fatihah = await reqJson(`${BASE}/api/library/quran/surah/1?lang=en`);
    assert.strictEqual(fatihah.data.ayahs.length, 7);
    assert.ok(fatihah.data.ayahs[1].ar.length > 5);
    console.log('  PASS: All 114 Surahs + Surah Al-Fatihah (7 ayahs) verified');

    // 4. Hadith Collections (Tier 1 Nawawi 40 + Tier 2 Bukhari & Muslim)
    const nawawi = await reqJson(`${BASE}/api/library/hadith/book/nawawi40`);
    assert.strictEqual(nawawi.data.total, 42);
    const bukhari = await reqJson(`${BASE}/api/library/hadith/book/bukhari?page=1&pageSize=10`);
    assert.ok(bukhari.data.total > 7000, 'Bukhari corpus must have >7000 hadiths');
    const muslim = await reqJson(`${BASE}/api/library/hadith/book/muslim?page=1&pageSize=10`);
    assert.ok(muslim.data.total > 7000, 'Muslim corpus must have >7000 hadiths');
    console.log(`  PASS: Hadith collections verified (Nawawi40=${nawawi.data.total}, Bukhari=${bukhari.data.total}, Muslim=${muslim.data.total})`);

    // 5. Curated Classical Books (99 Names, Fiqh by Madhhab, Seerah, Mood Du'as, Explore Islam)
    const asma = await reqJson(`${BASE}/api/library/book/asma_ul_husna`);
    assert.strictEqual(asma.data.book.chapters.length, 99);
    const fiqh = await reqJson(`${BASE}/api/library/book/fiqh_worship`);
    assert.strictEqual(fiqh.data.book.supportsMadhhab, true);
    assert.ok(fiqh.data.book.chapters[0].madhhabNotes.hanafi);
    console.log('  PASS: Curated books verified (99 Names + Fiqh Madhhab notes)');

    // 6. Halal Native Ads & Entitlement Free/Pro lifecycle
    const deviceId = 'test_superapp_dev_' + Date.now();
    const ads = await reqJson(`${BASE}/api/mobile/halal-ads?placement=hadith`);
    assert.ok(ads.data.ads.length >= 2);
    const ent0 = await reqJson(`${BASE}/api/mobile/entitlement?deviceId=${deviceId}`);
    assert.strictEqual(ent0.data.entitlement.isPro, false);
    assert.strictEqual(ent0.data.entitlement.showAds, true);
    console.log('  PASS: Free entitlement & Halal native ads verified');

    // 7. Halal Scanner deterministic safety checks (E120 Haram, E441 Doubtful, E322+E440 Halal)
    const hHaram = await reqJson(`${BASE}/api/ai/halal-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, ingredientsText: 'Sugar, gelatin (E441), E120 carmine, citric acid', madhhab: 'hanafi' })
    });
    assert.strictEqual(hHaram.status, 200);
    assert.strictEqual(hHaram.data.status, 'HARAM', 'E120 Carmine must always flag HARAM');

    const hDoubt = await reqJson(`${BASE}/api/ai/halal-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, ingredientsText: 'Sugar, beef gelatin, E471 mono- and diglycerides', madhhab: 'shafii' })
    });
    assert.ok(['DOUBTFUL', 'HARAM'].includes(hDoubt.data.status), `Expected DOUBTFUL or HARAM for uncertified beef gelatin + E471, got ${hDoubt.data.status}`);

    const hHalal = await reqJson(`${BASE}/api/ai/halal-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, ingredientsText: 'Oats, honey, sunflower oil, soy lecithin (E322), pectin (E440)' })
    });
    assert.strictEqual(hHalal.data.status, 'HALAL');

    // 4th Halal scan on Free tier MUST hit 402 quota wall
    const hQuota = await reqJson(`${BASE}/api/ai/halal-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, ingredientsText: 'Water, salt' })
    });
    assert.strictEqual(hQuota.status, 402);
    assert.strictEqual(hQuota.data.quotaExceeded, true);
    console.log('  PASS: Halal Scanner verdicts (HARAM / DOUBTFUL / HALAL) + Free 3/day quota enforced');

    // 8. Live AI Scholar Companion (sensitive topic escalation + citations)
    const sch = await reqJson(`${BASE}/api/ai/scholar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        question: 'Does bleeding break Wudu according to Hanafi and Shafi’i schools?',
        madhhab: 'hanafi',
        language: 'en'
      })
    });
    assert.strictEqual(sch.status, 200);
    assert.ok(sch.data.answer && sch.data.answer.length > 40);
    console.log(`  PASS: Live AI Scholar responded via ${sch.data.provider} (${sch.data.citations.length} citations)`);

    const schSens = await reqJson(`${BASE}/api/ai/scholar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        question: 'My husband said talaq divorce twice in anger, what is my ruling?',
        madhhab: 'general'
      })
    });
    assert.strictEqual(schSens.data.escalateToImam, true, 'Sensitive divorce question MUST trigger human Imam escalation');
    console.log('  PASS: AI Scholar sensitive-topic human Imam escalation verified');

    // 9. Dawah Practice Simulator blocked on Free (402), unlocked after Pro activation
    const dawahBlocked = await reqJson(`${BASE}/api/ai/debater`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, message: 'Why do you believe in God?', mode: 'dawah_practice', worldview: 'atheist' })
    });
    assert.strictEqual(dawahBlocked.status, 402);
    assert.strictEqual(dawahBlocked.data.proRequired, true);

    const debSeeker = await reqJson(`${BASE}/api/ai/debater`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, message: 'If God is merciful, why does suffering exist?', mode: 'debate', worldview: 'agnostic' })
    });
    assert.strictEqual(debSeeker.status, 200);
    assert.ok(debSeeker.data.reply && debSeeker.data.reply.length > 40);
    console.log(`  PASS: Live AI Debater (Socratic Debate) responded via ${debSeeker.data.provider}`);

    // Upgrade to Pro & confirm ad-free + Dawah Coach works
    const proUp = await reqJson(`${BASE}/api/mobile/subscription/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, plan: 'annual' })
    });
    assert.strictEqual(proUp.data.entitlement.isPro, true);
    assert.strictEqual(proUp.data.entitlement.showAds, false);

    const dawahPro = await reqJson(`${BASE}/api/ai/debater`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, message: 'Because the universe began and shows fine-tuning, the simplest explanation is a Necessary Creator.', mode: 'dawah_practice', worldview: 'atheist' })
    });
    assert.strictEqual(dawahPro.status, 200);
    assert.ok(dawahPro.data.reply.length > 20);
    console.log(`  PASS: Pro activation disables ads & unlocks Dawah Coach Simulator (${dawahPro.data.provider})`);

    // 10. AI Khutbah Digest + Personal Mic Translate Clip
    const digest = await reqJson(`${BASE}/api/ai/khutbah-digest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mosqueName: 'Masjid Al-Noor',
        transcripts: [
          { arabic: 'الحمد لله رب العالمين', translation: 'All praise is due to Allah, Lord of the worlds.' },
          { arabic: 'اتقوا الله حق تقاته', translation: 'Be mindful of Allah and show kindness to your parents and neighbors.' }
        ],
        language: 'en'
      })
    });
    assert.strictEqual(digest.status, 200);
    assert.ok(digest.data.digest.summaryBullets.length >= 1);
    console.log(`  PASS: AI Khutbah Digest generated via ${digest.data.digest.provider}`);

    const clip = await reqJson(`${BASE}/api/mobile/transcribe-clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        textOverride: 'الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين',
        targetLang: 'en'
      })
    });
    assert.strictEqual(clip.status, 200);
    assert.ok(clip.data.reference && clip.data.reference.kind === 'quran');
    console.log('  PASS: Personal Mic Translate Clip + Quran detection verified');

    console.log('\n=== ALL SUPER-APP BACKEND E2E TESTS PASSED ===\n');
  } finally {
    proc.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('SUPER-APP TEST FAILED:', err);
  process.exit(1);
});
