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

    console.log('ALL TRANSLATE TEXT & PERSONAL LIVE TESTS PASSED!');
  } finally {
    proc.kill('SIGTERM');
    await sleep(300);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
