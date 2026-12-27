/**
 * Automated Verification Suite for:
 *  1. Local 6,236-Ayah Quran & 6-Book (Kutub al-Sittah) Hadith Detector
 *  2. 11-Language Reference Localization
 *  3. Post-Translation Async WS REFERENCE_DETECTED + HTTP /feed recentReferences
 *  4. Authentic Commentary (/api/scripture/explain) & Simple AI Explain (/api/scripture/ai-explain)
 *  5. Smart TV & Mobile Markup Invariants
 */

'use strict';

process.env.NODE_ENV = 'test';
process.env.PORT = '0';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');

const {
  SUPPORTED_LANGS,
  formatQuranReference,
  formatHadithReference,
  buildLocalizedReferenceLabels
} = require('../server/services/scriptureLocalization');
const { ScriptureDetector } = require('../server/services/scriptureDetector');
const { app, server, sessionManager, scriptureDetector } = require('../server/index');
const authService = require('../server/services/authService');

function httpRequest(port, method, reqPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (_) {}
        resolve({ status: res.statusCode, body: data, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function waitForWsMessage(ws, predicate, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WS message'));
    }, timeoutMs);
    function onMsg(raw) {
      let msg = null;
      try { msg = JSON.parse(raw.toString()); } catch (_) { return; }
      if (predicate(msg)) {
        cleanup();
        resolve(msg);
      }
    }
    function cleanup() {
      clearTimeout(timer);
      ws.off('message', onMsg);
    }
    ws.on('message', onMsg);
  });
}

(async () => {
  console.log('\n=== 1. Testing 11-Language Scripture Localization (Surah Name + Ayah/Range) ===');
  assert.strictEqual(SUPPORTED_LANGS.length, 11, 'Expected 11 supported NoorPath languages');
  const qLabels = buildLocalizedReferenceLabels({ kind: 'quran', surah: 2, ayah: 286 });
  const qRangeLabels = buildLocalizedReferenceLabels({ kind: 'quran', surah: 1, ayah: 2, ayahEnd: 4 });
  const hLabels = buildLocalizedReferenceLabels({ kind: 'hadith', book: 'bukhari', number: 1, grade: 'sahih' });
  for (const lang of SUPPORTED_LANGS) {
    assert.ok(qLabels[lang] && qLabels[lang].includes('286') && !qLabels[lang].includes('2:286'), `Quran label for ${lang} must show Surah name + Ayah without surah-number colon, got: ${qLabels[lang]}`);
    assert.ok(qRangeLabels[lang] && qRangeLabels[lang].includes('2–4'), `Quran range label for ${lang} must show 2–4, got: ${qRangeLabels[lang]}`);
    assert.ok(hLabels[lang] && hLabels[lang].includes('#1'), `Missing Hadith localized label for ${lang}`);
  }
  assert.strictEqual(formatQuranReference(2, 286, 'en'), 'Surah Al-Baqarah, Ayah 286');
  assert.strictEqual(formatQuranReference(1, 2, 'en', 4), 'Surah Al-Fatihah, Ayah 2–4');
  assert.strictEqual(formatQuranReference(2, 286, 'tr'), 'Bakara Suresi, Ayet 286');
  assert.strictEqual(formatQuranReference(2, 286, 'ur'), 'سورۃ البقرة، آیت 286');
  assert.strictEqual(formatHadithReference('bukhari', 1, 'sahih', 'en'), 'Sahih al-Bukhari #1 • Sahih');
  assert.strictEqual(formatHadithReference('bukhari', 1, 'sahih', 'ur'), 'صحیح بخاری #1 • صحیح');
  assert.strictEqual(formatHadithReference('tirmidhi', 1987, 'hasan', 'tr'), 'Sünen-i Tirmizî #1987 • Hasen');
  console.log('✓ All 11 languages verified for Surah Name + Ayah/Range & Hadith books');

  console.log('\n=== 2. Testing Strict 4-Lineup Detector (Quran -> Sahihayn -> 4 Sunan -> External) ===');
  const detector = new ScriptureDetector({ enableLlmVerifier: false, enableExternalLookup: false });
  const stats = await detector.ensureLoaded();
  assert.ok(stats.quranCount >= 6236, `Expected 6236 Quran verses, got ${stats.quranCount}`);
  assert.ok(stats.sahihaynCount >= 14000, `Expected >= 14,000 Sahihayn Hadiths, got ${stats.sahihaynCount}`);
  assert.ok(stats.hadithCount >= 30000, `Expected >= 30,000 Sahih/Hasan Hadiths, got ${stats.hadithCount}`);

  // PHOTO 1 Regression: Continuous Surah Al-Fatihah recitation MUST hit Line 1 Quran ranges (NEVER Abu Dawud #4001 or Ibn Majah #3784!)
  const f24Ar = await detector.detect({
    arabicText: 'الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين',
    englishText: 'All praise is due to Allah, Lord of all worlds, the Most Merciful, the Most Compassionate, Master of the Day of Judgment.'
  });
  assert.strictEqual(f24Ar && f24Ar.refId, 'quran:1:2-4', `Al-Fatihah 2-4 AR+EN must match quran:1:2-4, got ${f24Ar && f24Ar.refId}`);
  assert.strictEqual(f24Ar.labels.en, 'Surah Al-Fatihah, Ayah 2–4');

  const f24En = await detector.detect({
    arabicText: '',
    englishText: 'All praise is due to Allah, Lord of all worlds, the Most Merciful, the Most Compassionate, Master of the Day of Judgment.'
  });
  assert.strictEqual(f24En && f24En.refId, 'quran:1:2-4', `Al-Fatihah 2-4 EN-only must match quran:1:2-4, got ${f24En && f24En.refId}`);

  const f5 = await detector.detect({
    arabicText: 'إياك نعبد وإياك نستعين',
    englishText: 'You alone we worship, and You alone we seek help.'
  });
  assert.strictEqual(f5 && f5.refId, 'quran:1:5');

  const f67 = await detector.detect({
    arabicText: 'اهدنا الصراط المستقيم صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين',
    englishText: 'Guide us to the straight path, the path of those You have blessed, not those who have been made to grieve, nor those who are lost.'
  });
  assert.strictEqual(f67 && f67.refId, 'quran:1:6-7', `Al-Fatihah 6-7 must match quran:1:6-7 (NEVER Ibn Majah #3784), got ${f67 && f67.refId}`);
  assert.strictEqual(f67.labels.en, 'Surah Al-Fatihah, Ayah 6–7');

  // Multi-Ayah Surah spans (Al-Ikhlas 1-4, Ash-Sharh 5-6)
  const ikhlas = await detector.detect({ arabicText: 'قل هو الله أحد الله الصمد لم يلد ولم يولد ولم يكن له كفوا أحد' });
  assert.strictEqual(ikhlas && ikhlas.refId, 'quran:112:1-4');
  const sharh = await detector.detect({ arabicText: 'فإن مع العسر يسرا إن مع العسر يسرا' });
  assert.strictEqual(sharh && sharh.refId, 'quran:94:5-6');

  // PHOTO 2 Regression: "None of you truly believes until he loves for his brother..." MUST hit Line 2 Sahihayn (Bukhari/Muslim — NEVER Ibn Majah #66!)
  const p2Garbled = await detector.detect({
    arabicText: '',
    englishText: 'none of you truly believe that he loves for his brother or he loves for himself.'
  });
  assert.ok(p2Garbled && p2Garbled.kind === 'hadith' && (p2Garbled.book === 'bukhari' || p2Garbled.book === 'muslim'), `Photo 2 must match Line 2 Sahihayn, got ${p2Garbled && p2Garbled.refId}`);

  const p2Clean = await detector.detect({
    arabicText: '',
    englishText: 'None of you truly believes until he loves for his brother what he loves for himself.'
  });
  assert.strictEqual(p2Clean && p2Clean.refId, 'hadith:bukhari:13', `Must prioritize Sahih al-Bukhari #13, got ${p2Clean && p2Clean.refId}`);

  // Quran Arabic + English + Ayat al-Kursi disambiguation + 2-sentence sliding window
  const q1 = await detector.detect({
    arabicText: 'لا يكلف الله نفسا إلا وسعها لها ما كسبت وعليها ما اكتسبت',
    englishText: 'Allah does not burden a soul beyond that it can bear.'
  });
  assert.strictEqual(q1 && q1.refId, 'quran:2:286', 'Should detect Surah Al-Baqarah 2:286');

  const qKursi = await detector.detect({
    arabicText: 'الله لا إله إلا هو الحي القيوم لا تأخذه سنة ولا نوم',
    englishText: 'Allah - there is no deity except Him, the Ever-Living, the Sustainer of all existence.'
  });
  assert.strictEqual(qKursi && qKursi.refId, 'quran:2:255', 'Ayat al-Kursi must match 2:255 (not 3:2)');

  const qEn = await detector.detect({
    arabicText: '',
    englishText: 'By time, indeed mankind is in loss, except for those who have believed and done righteous deeds.'
  });
  assert.ok(qEn && qEn.kind === 'quran' && qEn.surah === 103, 'Should detect Surah Al-Asr from English alone');

  const qWindow = await detector.detect({
    prevArabic: 'لا يكلف الله نفسا',
    arabicText: 'إلا وسعها لها ما كسبت وعليها ما اكتسبت'
  });
  assert.strictEqual(qWindow && qWindow.refId, 'quran:2:286', '2-sentence sliding window must catch split verses');

  // 6-Book Hadiths (Bukhari, Muslim, Tirmidhi, English-only)
  const hBukhari1 = await detector.detect({
    arabicText: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى',
    englishText: 'Actions are only by intentions, and every person will have only what they intended.'
  });
  assert.strictEqual(hBukhari1 && hBukhari1.refId, 'hadith:bukhari:1', 'Must prioritize Sahih al-Bukhari #1');

  const hBukhari10 = await detector.detect({
    arabicText: 'المسلم من سلم المسلمون من لسانه ويده'
  });
  assert.strictEqual(hBukhari10 && hBukhari10.refId, 'hadith:bukhari:10', 'Should detect Sahih al-Bukhari #10');

  const hMuslim = await detector.detect({
    arabicText: 'الدين النصيحة قلنا لمن قال لله ولكتابه ولرسوله ولأئمة المسلمين وعامتهم'
  });
  assert.strictEqual(hMuslim && hMuslim.refId, 'hadith:muslim:196', 'Must detect Sahih Muslim #196 for Ad-Deen An-Nasihah');

  const hNasai = await detector.detect({
    arabicText: 'إنما الدين النصيحة قالوا لمن يا رسول الله قال لله ولكتابه ولرسوله'
  });
  assert.ok(hNasai && hNasai.kind === 'hadith' && (hNasai.book === 'nasai' || hNasai.book === 'muslim'), 'Should detect authentic narration for Ya Rasul Allah variant');

  const hTirmidhi = await detector.detect({
    arabicText: 'اتق الله حيثما كنت وأتبع السيئة الحسنة تمحها وخالق الناس بخلق حسن'
  });
  assert.strictEqual(hTirmidhi && hTirmidhi.refId, 'hadith:tirmidhi:1987', 'Should detect Jami at-Tirmidhi #1987');

  const hTirmidhi2685 = await detector.detect({
    arabicText: 'إن الله وملائكته وأهل السماوات والأرض حتى النملة في جحرها وحتى الحوت ليصلون على معلم الناس الخير',
    englishText: 'Indeed, Allah and His angels and the inhabitants of the heavens and the earth send blessings upon the one who teaches people good.'
  });
  assert.strictEqual(hTirmidhi2685 && hTirmidhi2685.refId, 'hadith:tirmidhi:2685', 'Hadith containing "heavens and the earth" must detect Tirmidhi #2685, not a false Quran verse');

  const hEn = await detector.detect({
    arabicText: '',
    englishText: 'The reward of deeds depends upon the intentions and every person will get the reward according to what he has intended.'
  });
  assert.strictEqual(hEn && hEn.refId, 'hadith:bukhari:1', 'Should detect Bukhari #1 from English alone');

  // Negative & Da'if Suppression (ZERO false positives on mosque screens!)
  assert.strictEqual(await detector.detect({ arabicText: 'بسم الله الرحمن الرحيم', englishText: 'In the name of Allah, the Most Gracious, the Most Merciful.' }), null, 'Must NOT tag Bismillah');
  assert.strictEqual(await detector.detect({ arabicText: 'أعوذ بالله من الشيطان الرجيم' }), null, 'Must NOT tag Ta-awwudh');
  assert.strictEqual(await detector.detect({ arabicText: 'الحمد لله رب العالمين والصلاة والسلام على رسول الله أما بعد أيها الإخوة الكرام' }), null, 'Must NOT tag Khutbah opening praise as Al-Fatihah 1:2');
  assert.strictEqual(await detector.detect({ arabicText: 'طلب العلم فريضة على كل مسلم' }), null, 'Must NOT tag Daif Hadith on live screen');
  assert.strictEqual(await detector.detect({ englishText: 'Please silence your mobile phones and park neatly outside the mosque.' }), null, 'Must NOT tag ordinary announcements');
  console.log('✓ Detection precision, book priority, sliding window, and negative guards passed 100%');

  console.log('\n=== 3. Testing Live Server WS REFERENCE_DETECTED + REST Commentary APIs ===');
  await scriptureDetector.ensureLoaded();
  if (!server.listening) {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  }
  const port = server.address().port;
  const adminToken = authService.issueAdminToken();
  const authHeaders = { Authorization: `Bearer ${adminToken}` };

  const created = await httpRequest(port, 'POST', '/api/session/create', {
    mosqueName: 'Masjid Verification Test',
    primaryLanguage: 'en'
  }, authHeaders);
  assert.strictEqual(created.status, 200);
  const sid = created.json.id;

  const started = await httpRequest(port, 'POST', `/api/session/${sid}/start`, {}, authHeaders);
  assert.strictEqual(started.status, 200);

  const tvWs = new WebSocket(`ws://127.0.0.1:${port}/ws?session=${encodeURIComponent(sid)}&role=tv&lang=en`);
  const mobileWs = new WebSocket(`ws://127.0.0.1:${port}/ws?session=${encodeURIComponent(sid)}&role=attendee&lang=ur`);
  await Promise.all([
    new Promise(r => tvWs.once('open', r)),
    new Promise(r => mobileWs.once('open', r))
  ]);
  tvWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sid, role: 'tv', language: 'en' }));
  mobileWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sid, role: 'attendee', language: 'ur' }));
  await new Promise(r => setTimeout(r, 120));

  // Inject Quran 2:286 and assert BOTH TV and Mobile receive REFERENCE_DETECTED asynchronously
  const tvQuranRefPromise = waitForWsMessage(tvWs, m => m.type === 'REFERENCE_DETECTED' && m.reference && m.reference.refId === 'quran:2:286', 10000);
  const mobQuranRefPromise = waitForWsMessage(mobileWs, m => m.type === 'REFERENCE_DETECTED' && m.reference && m.reference.refId === 'quran:2:286', 10000);
  const inj1 = await httpRequest(port, 'POST', `/api/session/${sid}/inject-text`, {
    text: 'لا يكلف الله نفسا إلا وسعها لها ما كسبت وعليها ما اكتسبت'
  }, authHeaders);
  assert.strictEqual(inj1.status, 200);

  const [tvRef1, mobRef1] = await Promise.all([tvQuranRefPromise, mobQuranRefPromise]);
  assert.strictEqual(tvRef1.reference.labels.en, 'Surah Al-Baqarah, Ayah 286');
  assert.strictEqual(mobRef1.reference.labels.ur, 'سورۃ البقرة، آیت 286');

  // Inject Bukhari #1 Hadith
  const tvHadithRefPromise = waitForWsMessage(tvWs, m => m.type === 'REFERENCE_DETECTED' && m.reference && m.reference.refId === 'hadith:bukhari:1', 10000);
  const inj2 = await httpRequest(port, 'POST', `/api/session/${sid}/inject-text`, {
    text: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى'
  }, authHeaders);
  assert.strictEqual(inj2.status, 200);
  const tvRef2 = await tvHadithRefPromise;
  assert.strictEqual(tvRef2.reference.labels.en, 'Sahih al-Bukhari #1 • Sahih');
  assert.strictEqual(tvRef2.reference.labels.tr, 'Sahih-i Buhârî #1 • Sahih');

  // Verify HTTP /feed includes recentReferences for HTTP-polling Smart TVs
  const feedRes = await httpRequest(port, 'GET', `/api/session/${sid}/feed`);
  assert.strictEqual(feedRes.status, 200);
  assert.ok(Array.isArray(feedRes.json.recentReferences) && feedRes.json.recentReferences.length >= 2, 'HTTP /feed must expose recentReferences');

  const FORBIDDEN_WEBSITE_RE = /(quran\.com|hadeethenc|qaf\.ai|sunnah\.com|turath\.io|https?:\/\/)/i;

  // Verify /api/scripture/explain (authentic book sources with ZERO website names!)
  const expQ = await httpRequest(port, 'POST', '/api/scripture/explain', {
    kind: 'quran',
    surah: 2,
    ayah: 286,
    language: 'en'
  });
  assert.strictEqual(expQ.status, 200);
  assert.strictEqual(expQ.json.success, true);
  assert.strictEqual(expQ.json.sourceType, 'authentic_book', 'Quran commentary must load from authentic Tafsir source');
  assert.ok(!FORBIDDEN_WEBSITE_RE.test(expQ.json.sourceBook), `Quran sourceBook must NOT contain website names, got: ${expQ.json.sourceBook}`);
  assert.strictEqual(expQ.json.sourceUrl, undefined, 'No external sourceUrl should be exposed');
  assert.ok(expQ.json.explanation && expQ.json.explanation.length > 40);

  const expH = await httpRequest(port, 'POST', '/api/scripture/explain', {
    kind: 'hadith',
    book: 'bukhari',
    number: 1,
    grade: 'sahih',
    canonicalArabic: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى',
    language: 'ur'
  });
  assert.strictEqual(expH.status, 200);
  assert.strictEqual(expH.json.success, true);
  assert.strictEqual(expH.json.sourceType, 'authentic_book', 'Hadith commentary must load from authentic Urdu Sharh');
  assert.ok(!FORBIDDEN_WEBSITE_RE.test(expH.json.sourceBook), `Hadith sourceBook must NOT contain website names, got: ${expH.json.sourceBook}`);
  assert.ok(expH.json.explanation && expH.json.explanation.length > 40);

  // Verify /api/scripture/ai-explain (returns real MixRoute AI simple explanation when MIXROUTE_API_KEY is active)
  const aiExp = await httpRequest(port, 'POST', '/api/scripture/ai-explain', {
    text: 'Allah does not burden a soul beyond that it can bear.',
    selectedText: 'burden a soul beyond that it can bear',
    referenceLabel: 'Surah Al-Baqarah 2:286',
    language: 'en'
  });
  assert.strictEqual(aiExp.status, 200);
  assert.strictEqual(aiExp.json.success, true);
  assert.ok(aiExp.json.explanation && aiExp.json.explanation.length > 35);
  if (process.env.MIXROUTE_API_KEY) {
    assert.strictEqual(aiExp.json.aiAvailable, true, 'MixRoute AI must be active when MIXROUTE_API_KEY is set');
    assert.strictEqual(aiExp.json.sourceType, 'ai_simple', 'MixRoute must return real ai_simple explanation');
  }

  // Verify Qaf.ai classical library adapter directly when QAF_API_KEY is configured (with ZERO website branding!)
  const { scriptureCommentary } = require('../server/index');
  if (process.env.QAF_API_KEY) {
    const qafHit = await scriptureCommentary._fetchQafCommentary({
      kind: 'hadith',
      canonicalArabic: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى',
      referenceLabel: 'Sahih al-Bukhari #1',
      language: 'en'
    });
    assert.ok(qafHit && qafHit.sourceType === 'authentic_book', 'Qaf.ai must return authentic_book commentary');
    assert.ok(qafHit.sourceBook && qafHit.sourceBook.length > 6, 'Qaf.ai must return clean classical book citation');
    assert.ok(!FORBIDDEN_WEBSITE_RE.test(qafHit.sourceBook), `Qaf.ai sourceBook must NOT contain website names, got: ${qafHit.sourceBook}`);
    assert.strictEqual(qafHit.sourceUrl, undefined, 'Qaf.ai must NOT expose external website URLs');
    assert.ok(qafHit.explanation && qafHit.explanation.length > 60, 'Qaf.ai must return translated explanation');
  }

  // Verify /api/tts Studio Neural MP3 works across ALL 11 languages (including Urdu, Uzbek, Somali, Bengali!)
  console.log('\n=== 3B. Testing /api/tts Studio Neural MP3 Across All 11 Languages ===');
  const ttsSamples = {
    en: 'Actions are judged by intentions.',
    ar: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى.',
    ur: 'تمام اعمال کا دارومدار نیتوں پر ہے۔',
    bn: 'সমস্ত কাজের ফলাফল নিয়তের উপর নির্ভর করে।',
    tr: 'Ameller niyetlere göredir.',
    uz: 'Barcha amallar niyatga bogliqdir.',
    fr: 'Les actes ne valent que par les intentions.',
    zh: '一切行为皆以举意为准。',
    'zh-TW': '一切行為皆以舉意為準。',
    id: 'Sesungguhnya amal itu tergantung niatnya.',
    so: 'Camallada oo dhan waxay ku xiran yihiin niyada.'
  };
  for (const [langCode, sampleText] of Object.entries(ttsSamples)) {
    const ttsRes = await fetch(`http://127.0.0.1:${port}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: sampleText, language: langCode })
    });
    assert.strictEqual(ttsRes.status, 200, `/api/tts must return 200 for ${langCode}`);
    assert.strictEqual(ttsRes.headers.get('content-type'), 'audio/mpeg', `/api/tts must return audio/mpeg for ${langCode}`);
    const bytes = (await ttsRes.arrayBuffer()).byteLength;
    assert.ok(bytes >= 2000, `/api/tts returned suspiciously small MP3 (${bytes} bytes) for ${langCode}`);
    console.log(`  ✓ TTS [${langCode}] -> ${ttsRes.headers.get('x-tts-provider')} (${bytes} bytes)`);
  }
  // Confirm second Urdu request hits server cache immediately
  const urCached = await fetch(`http://127.0.0.1:${port}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: ttsSamples.ur, language: 'ur' })
  });
  assert.strictEqual(urCached.status, 200);
  assert.strictEqual(urCached.headers.get('x-tts-cache'), 'HIT', 'Repeated Urdu request must hit server LRU MP3 cache');

  // Verify /api/status reports both Qaf.ai and MixRoute status flags cleanly
  const statusRes = await httpRequest(port, 'GET', '/api/status');
  assert.strictEqual(statusRes.status, 200);
  if (process.env.QAF_API_KEY) {
    assert.strictEqual(statusRes.json.providers.qafAdapterConfigured, true);
  }
  if (process.env.MIXROUTE_API_KEY) {
    assert.strictEqual(statusRes.json.providers.mixrouteAiConfigured, true);
    assert.strictEqual(statusRes.json.providers.mixrouteModel, 'gemini-3.5-flash-lite');
  }
  console.log('✓ Live WS REFERENCE_DETECTED, HTTP /feed, clean zero-website-name badges, Qaf.ai, MixRoute AI & all-11-language MP3 TTS passed');

  // Cleanup test session & sockets
  tvWs.close();
  mobileWs.close();
  await httpRequest(port, 'DELETE', `/api/session/${sid}`, null, authHeaders);
  await new Promise(r => server.close(r));

  console.log('\n=== 4. Testing Smart TV & Mobile Markup Invariants ===');
  const displayHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'display.html'), 'utf8');
  const displayJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'display.js'), 'utf8');
  assert.ok(displayHtml.includes('ARCHIVED: VERIFIED QURAN & HADITH INLINE REFERENCE'), 'display.html must archive inline TV reference CSS cleanly in comments');
  assert.ok(displayJs.includes('ARCHIVED: TV INLINE REFERENCE DISPLAY (DISABLED BY REQUEST)'), 'display.js must disable TV references cleanly while preserving code in comments');
  assert.ok(!displayHtml.includes('.tv-ref-pill'), 'display.html must NOT use separate boxed .tv-ref-pill below text');
  assert.ok(!displayHtml.includes('clamp('), 'display.html must NOT use CSS clamp()');
  assert.ok(!displayHtml.includes('-webkit-box'), 'display.html must NOT use -webkit-box');
  assert.ok(!displayHtml.includes('card-explain-drawer'), 'TV display must NOT include interactive explanation drawers');

  const joinHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'join.html'), 'utf8');
  assert.ok(joinHtml.includes('selection-explain-pill'), 'join.html must include floating selection explain pill');
  assert.ok(joinHtml.includes('ai-explain-modal'), 'join.html must include AI explanation bottom sheet');
  assert.ok(joinHtml.includes('.card-explain-drawer'), 'join.html must style inline collapsible commentary drawer');
  assert.ok(joinHtml.includes('.btn-card-ai'), 'join.html must style selected-card AI Explain button');
  console.log('✓ Smart TV & Mobile markup invariants verified');

  console.log('\n✅ ALL SCRIPTURE DETECTOR & COMMENTARY TESTS PASSED 100%!\n');
  process.exit(0);
})().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
