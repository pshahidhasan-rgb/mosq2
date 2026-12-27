const { fork } = require('child_process');
const http = require('http');
const assert = require('assert');
const path = require('path');

const TEST_PORT = 3409;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            data: JSON.parse(body),
          });
        } catch (err) {
          resolve({ status: res.statusCode, headers: res.headers, body });
        }
      });
    }).on('error', reject);
  });
}

function postJson(url, payload, headers = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload || {});
    const req = http.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...headers,
        },
      },
      (res) => {
        let out = '';
        res.on('data', (chunk) => (out += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(out) });
          } catch {
            resolve({ status: res.statusCode, body: out });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

async function run() {
  console.log(`Starting server on port ${TEST_PORT} for mobile API & deep-link testing...`);
  const serverProc = fork(path.join(__dirname, '../server/index.js'), [], {
    env: { ...process.env, PORT: TEST_PORT, NODE_ENV: 'test' },
  });

  await new Promise((r) => setTimeout(r, 2000));

  try {
    // 1. Clean join route
    const joinRes = await fetchText(`http://localhost:${TEST_PORT}/join?session=demo`);
    assert.strictEqual(joinRes.status, 200);
    assert(joinRes.body.includes('Live Khutbah Translation'), 'GET /join must serve join.html');
    console.log('  PASS: GET /join serves join.html');

    // 2. Apple App Site Association
    const aasaRes = await fetchJson(
      `http://localhost:${TEST_PORT}/.well-known/apple-app-site-association`
    );
    assert.strictEqual(aasaRes.status, 200);
    assert(
      String(aasaRes.headers['content-type'] || '').includes('application/json'),
      'AASA must return application/json'
    );
    assert(Array.isArray(aasaRes.data.applinks.details), 'Expected applinks.details array');
    const paths = aasaRes.data.applinks.details[0].components.map((c) => c['/']);
    assert(paths.includes('/join.html') && paths.includes('/join'), 'Expected /join.html and /join in AASA');
    console.log('  PASS: GET /.well-known/apple-app-site-association valid');

    // 3. Android Asset Links
    const assetRes = await fetchJson(`http://localhost:${TEST_PORT}/.well-known/assetlinks.json`);
    assert.strictEqual(assetRes.status, 200);
    assert(Array.isArray(assetRes.data), 'assetlinks.json must return JSON array');
    assert.strictEqual(assetRes.data[0].target.package_name, 'ai.noorpath.mobile');
    console.log('  PASS: GET /.well-known/assetlinks.json valid');

    // 4. Create one permanent mosque session + one share password + one temporary trial session
    const loginRes = await postJson(`http://localhost:${TEST_PORT}/api/auth/login`, {
      pin: process.env.ADMIN_PIN || 'mosq2026',
    });
    assert.strictEqual(loginRes.status, 200);
    const authHeaders = { Authorization: `Bearer ${loginRes.data.token}` };

    const createPerm = await postJson(
      `http://localhost:${TEST_PORT}/api/session/create`,
      {
        sessionId: 'mobile-perm-masjid',
        mosqueName: 'Masjid Mobile Test',
        primaryLanguage: 'en',
      },
      authHeaders
    );
    assert.strictEqual(createPerm.status, 200);
    const permId = createPerm.data.sessionId || createPerm.data.id || (createPerm.data.session && createPerm.data.session.id);

    // Enable share password to ensure secrets NEVER leak in /api/sessions/public
    const shareRes = await postJson(
      `http://localhost:${TEST_PORT}/api/session/${permId}/share`,
      { enabled: true, password: 'secret-imam-password' },
      authHeaders
    );
    assert.strictEqual(shareRes.status, 200);

    // Create ephemeral trial session to ensure trials NEVER leak in public discovery
    const trialRes = await postJson(`http://localhost:${TEST_PORT}/api/auth/trial`, {
      mosqueName: 'Temp Trial Mosque',
    });
    assert.strictEqual(trialRes.status, 200);

    const publicRes = await fetchJson(`http://localhost:${TEST_PORT}/api/sessions/public`);
    assert.strictEqual(publicRes.status, 200);
    assert(Array.isArray(publicRes.data.sessions), 'Expected sessions array');
    assert(
      publicRes.data.sessions.some((s) => s.id === permId && s.mosqueName === 'Masjid Mobile Test'),
      'Expected permanent session in /api/sessions/public'
    );
    assert(
      !publicRes.data.sessions.some((s) => s.id === trialRes.data.session.id),
      'Temporary trial sessions must NOT appear in /api/sessions/public'
    );

    for (const s of publicRes.data.sessions) {
      assert.strictEqual('sharePasswordHash' in s, false, 'Must never expose sharePasswordHash');
      assert.strictEqual('shareEnabled' in s, false, 'Must never expose shareEnabled');
      assert.strictEqual(typeof s.activeListeners, 'number', 'Expected numeric activeListeners');
      assert.strictEqual(typeof s.isLive, 'boolean', 'Expected boolean isLive');
    }
    console.log('  PASS: GET /api/sessions/public exposes safe permanent sessions only');

    console.log('\n=== ALL MOBILE API & DEEP-LINK TESTS PASSED ===\n');
  } finally {
    serverProc.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('Mobile API test failed:', err);
  process.exit(1);
});
