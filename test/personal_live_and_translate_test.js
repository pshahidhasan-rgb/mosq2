'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3479;
const BASE = `http://127.0.0.1:${PORT}`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE}/api/status`);
      if (res.ok) return await res.json();
    } catch (_) {}
    await sleep(250);
  }
  throw new Error('Server did not start in time');
}

async function run() {
  const proc = spawn('node', [path.join(__dirname, '..', 'server', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  proc.stdout.on('data', (d) => (logs += d.toString()));
  proc.stderr.on('data', (d) => (logs += d.toString()));

  try {
    const status = await waitForServer();
    assert.strictEqual(status.providers && status.providers.liveTranslatePersonal, true, 'Expected providers.liveTranslatePersonal: true');
    assert.strictEqual(status.providers && status.providers.geoProxy, true, 'Expected providers.geoProxy: true');

    // 1. Geo validation
    const geoBad = await fetch(`${BASE}/api/geo/search?q=a`);
    assert.strictEqual(geoBad.status, 400);

    // 2. Text translate validation
    const trEmpty = await fetch(`${BASE}/api/translate/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    assert.strictEqual(trEmpty.status, 400);

    const trLong = await fetch(`${BASE}/api/translate/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'a'.repeat(1600), targetLang: 'bn' }),
    });
    assert.strictEqual(trLong.status, 400);

    // 3. Same-language instant echo / fast translate
    const trSame = await fetch(`${BASE}/api/translate/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Assalamu Alaikum', sourceLang: 'en', targetLang: 'en', refine: false }),
    });
    assert.strictEqual(trSame.status, 200);
    const sameJson = await trSame.json();
    assert.strictEqual(sameJson.success, true);
    assert.ok(sameJson.translation.toLowerCase().includes('assalamu'));

    // 4. Repeat hits cache
    const trSame2 = await fetch(`${BASE}/api/translate/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Assalamu Alaikum', sourceLang: 'en', targetLang: 'en', refine: false }),
    });
    const sameJson2 = await trSame2.json();
    assert.strictEqual(sameJson2.cached, true);

    // 5. Personal live start returns token & sessionId and does NOT appear in active public sessions
    const liveRes = await fetch(`${BASE}/api/mobile/live/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'test_device_v12',
        sourceLang: 'auto',
        targetLang: 'en',
        demo: false,
      }),
    });
    assert.strictEqual(liveRes.status, 200);
    const liveData = await liveRes.json();
    assert.strictEqual(liveData.success, true);
    assert.ok(liveData.sessionId.startsWith('pl-'), `Expected pl-* sessionId, got ${liveData.sessionId}`);
    assert.ok(liveData.token, 'Expected trial/personal token');
    assert.strictEqual(liveData.wsPath, '/ws');

    // Verify WebSocket connection with token & sessionId works
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?session=${encodeURIComponent(liveData.sessionId)}&token=${encodeURIComponent(liveData.token)}&role=speaker`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS handshake timed out'));
      }, 4000);
      ws.on('open', () => {
        clearTimeout(timer);
        ws.close();
        resolve();
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    // Public session listing must NOT expose personal live sessions
    const activeRes = await fetch(`${BASE}/api/sessions/public`);
    if (activeRes.ok) {
      const pub = await activeRes.json();
      const list = Array.isArray(pub) ? pub : pub.sessions || [];
      assert.ok(!list.some((s) => s.id === liveData.sessionId), 'Personal session leaked to public list');
    }

    // Starting a second session for the same device replaces the previous one cleanly
    const liveRes2 = await fetch(`${BASE}/api/mobile/live/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'test_device_v12',
        sourceLang: 'ar',
        targetLang: 'bn',
        demo: true,
      }),
    });
    const liveData2 = await liveRes2.json();
    assert.strictEqual(liveData2.success, true);
    assert.notStrictEqual(liveData2.sessionId, liveData.sessionId);
    assert.strictEqual(liveData2.demo, true);

    // 6. Verify Soniox personal zh config has strict language hint and ZERO Arabic Khutbah bias
    const sonioxService = require('../server/services/sonioxService');
    sonioxService.setSourceLanguage('pl-zh-test', 'zh', { isPersonal: true });
    const zhCfg = sonioxService.buildConfig('en', 'pl-zh-test');
    assert.deepStrictEqual(zhCfg.language_hints, ['zh'], 'Personal zh must lock language_hints to [zh]');
    assert.strictEqual(zhCfg.language_hints_strict, true, 'Personal zh must enable language_hints_strict');
    assert.strictEqual(zhCfg.context, undefined, 'Personal zh must NOT inject Arabic Khutbah context terms');

    sonioxService.setSourceLanguage('pl-auto-test', 'auto', { isPersonal: true });
    const autoCfg = sonioxService.buildConfig('en', 'pl-auto-test');
    assert.strictEqual(autoCfg.enable_language_identification, true, 'Personal auto must enable language identification');
    assert.strictEqual(autoCfg.language_hints, undefined, 'Personal auto must NOT force language_hints');
    assert.strictEqual(autoCfg.context, undefined, 'Personal auto must NOT inject Arabic Khutbah context terms');

    // 7. Verify Six Great Books appear first in Hadith shelf & Bengali localization
    const catBnRes = await fetch(`${BASE}/api/library/catalog?lang=bn`);
    const catBn = await catBnRes.json();
    const hadithShelf = catBn.shelves.find((s) => s.id === 'hadith');
    assert.strictEqual(hadithShelf.items[0].id, 'bukhari');
    assert.strictEqual(hadithShelf.items[1].id, 'muslim');
    assert.strictEqual(hadithShelf.items[2].id, 'abudawud');
    assert.strictEqual(hadithShelf.items[3].id, 'tirmidhi');
    assert.strictEqual(hadithShelf.items[4].id, 'nasai');
    assert.strictEqual(hadithShelf.items[5].id, 'ibnmajah');
    assert.ok(/[\u0980-\u09FF]/.test(hadithShelf.title), 'Hadith shelf title should be in Bengali');

    const surahsBnRes = await fetch(`${BASE}/api/library/quran/surahs?lang=bn`);
    const surahsBn = await surahsBnRes.json();
    assert.ok(/[\u0980-\u09FF]/.test(surahsBn.surahs[0].localizedName), 'Surah names should be localized in Bengali');

    // 8. Verify Invite QR generator returns PNG data URL
    const qrRes = await fetch(`${BASE}/api/invite/qr?code=TEST`);
    const qrJson = await qrRes.json();
    assert.strictEqual(qrJson.success, true);
    assert.ok(qrJson.dataUrl.startsWith('data:image/png;base64,'));

    // 9. Verify AI Research endpoint responds cleanly
    const resRes = await fetch(`${BASE}/api/ai/research`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Surah Al-Fatihah lessons', language: 'en' }),
    });
    assert.strictEqual(resRes.status, 200);
    const resJson = await resRes.json();
    assert.strictEqual(resJson.success, true);
    assert.ok(resJson.summary || (resJson.sections && resJson.sections.length > 0));

    console.log('ALL TRANSLATE TEXT, SONIOX ZH, LIBRARY BN, QR, RESEARCH & PERSONAL LIVE TESTS PASSED!');
  } finally {
    proc.kill('SIGTERM');
    await sleep(300);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
