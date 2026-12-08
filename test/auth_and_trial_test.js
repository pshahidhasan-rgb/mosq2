/**
 * Mishkah AI — Authentication Lock & Ephemeral "Give It a Try" Session E2E Test Suite
 *
 * Verifies:
 *  1. Strict auth lock: unauthenticated requests & forged tokens get 401 on all admin/session-control routes & WS
 *  2. Weak '1234' backdoor is removed; valid Admin PIN issues signed HMAC token with full access
 *  3. "Give It a Try" (POST /api/auth/trial) creates an isolated temporary session (try-xxxx) with scoped trial token
 *  4. Trial user gets full console controls (start, tv-settings, inject-text, WS admin, QR code & TV display)
 *  5. Trial user CANNOT list/create/control real mosque sessions or view/delete real history (403 Forbidden)
 *  6. Trial session is invisible in Admin's /api/sessions and does NOT hijack /api/session/current
 *  7. Tab-close cleanup #1: POST /api/session/:id/trial-close immediately deletes session, broadcasts SESSION_DELETED,
 *     invalidates token, and leaves data/history.json untouched
 *  8. Tab-close cleanup #2: closing admin WS without sendBeacon triggers grace-timer auto-deletion
 */

const assert = require('assert');
const http = require('http');
const path = require('path');
const { fork } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const TEST_PORT = 3397;
const BASE = `http://127.0.0.1:${TEST_PORT}`;

function reqJson(method, pathname, bodyObj, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj !== undefined && bodyObj !== null ? JSON.stringify(bodyObj) : null;
    const reqHeaders = { ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: pathname,
      method,
      headers: reqHeaders
    }, (res) => {
      let out = '';
      res.on('data', c => { out += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(out) });
        } catch (_) {
          resolve({ status: res.statusCode, body: out });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  console.log('\n=== Authentication Lock & Temporary Trial Session Verification ===');

  const serverProc = fork(path.join(ROOT, 'server/index.js'), [], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: 'test',
      ADMIN_PIN: 'testpin2026',
      TRIAL_DISCONNECT_GRACE_MS: '600'
    },
    stdio: 'pipe'
  });

  await new Promise(r => setTimeout(r, 2000));

  try {
    // 1. Unauthenticated & forged token lockout
    const unauthSessions = await reqJson('GET', '/api/sessions');
    assert.strictEqual(unauthSessions.status, 401, 'GET /api/sessions must require auth');

    const unauthCreate = await reqJson('POST', '/api/session/create', { mosqueName: 'Hack Mosque' });
    assert.strictEqual(unauthCreate.status, 401, 'POST /api/session/create must require auth');

    const unauthHistory = await reqJson('GET', '/api/history');
    assert.strictEqual(unauthHistory.status, 401, 'GET /api/history must require auth');

    const forgedVerify = await reqJson('GET', '/api/auth/verify', null, { Authorization: 'Bearer fake_forged_token_12345678' });
    assert.strictEqual(forgedVerify.status, 401, 'Forged bearer token must fail /api/auth/verify');

    const backdoorLogin = await reqJson('POST', '/api/auth/login', { pin: '1234' });
    assert.strictEqual(backdoorLogin.status, 401, 'Legacy 1234 backdoor PIN must be rejected');

    const wrongLogin = await reqJson('POST', '/api/auth/login', { pin: 'wrong' });
    assert.strictEqual(wrongLogin.status, 401);
    assert(!String(wrongLogin.data.error || '').includes('mosq2026'), 'Error message must not leak default PIN');
    console.log('  PASS: Unauthenticated endpoints, forged tokens, and weak PINs strictly rejected (401)');

    // 2. Valid Admin login & real mosque session creation
    const adminLogin = await reqJson('POST', '/api/auth/login', { pin: 'testpin2026' });
    assert.strictEqual(adminLogin.status, 200);
    assert.strictEqual(adminLogin.data.role, 'admin');
    const adminToken = adminLogin.data.token;
    assert(adminToken && adminToken.includes('.'), 'Expected signed HMAC token');
    const adminAuth = { Authorization: `Bearer ${adminToken}` };

    const verifyAdmin = await reqJson('GET', '/api/auth/verify', null, adminAuth);
    assert.strictEqual(verifyAdmin.status, 200);
    assert.strictEqual(verifyAdmin.data.authenticated, true);
    assert.strictEqual(verifyAdmin.data.role, 'admin');

    const realCreate = await reqJson('POST', '/api/session/create', {
      sessionId: 'real-mosque-auth',
      mosqueName: 'Al-Falah Mosque',
      primaryLanguage: 'en'
    }, adminAuth);
    assert.strictEqual(realCreate.status, 200);
    const realSessionId = realCreate.data.id;

    // Unauthenticated WS admin join on real session must be rejected with AUTH_REQUIRED
    const badAdminWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(realSessionId)}&role=admin`);
    const badWsReply = await new Promise((resolve, reject) => {
      badAdminWs.on('open', () => badAdminWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: realSessionId, role: 'admin' })));
      badAdminWs.on('message', (raw) => resolve(JSON.parse(raw.toString())));
      badAdminWs.on('error', reject);
    });
    assert.strictEqual(badWsReply.type, 'AUTH_REQUIRED', 'Unauthenticated WS admin join must receive AUTH_REQUIRED');
    try { badAdminWs.close(); } catch (_) {}
    console.log('  PASS: Signed Admin auth works and unauthenticated WS admin join rejected');

    // 3. "Give It a Try" temporary session creation (no Admin PIN needed)
    const trialRes = await reqJson('POST', '/api/auth/trial', { mosqueName: 'My Live Demo' });
    assert.strictEqual(trialRes.status, 200);
    assert.strictEqual(trialRes.data.success, true);
    assert.strictEqual(trialRes.data.role, 'trial');
    const trialToken = trialRes.data.token;
    const trialSid = trialRes.data.sessionId;
    assert(trialSid.startsWith('try-'), `Expected try-* sessionId, got ${trialSid}`);
    assert.strictEqual(trialRes.data.session.isTemporary, true);
    const trialAuth = { Authorization: `Bearer ${trialToken}` };

    // Trial session must NOT appear in Admin's /api/sessions list & must NOT hijack /api/session/current
    const adminList = await reqJson('GET', '/api/sessions', null, adminAuth);
    assert.strictEqual(adminList.status, 200);
    assert.strictEqual(adminList.data.length, 1);
    assert.strictEqual(adminList.data[0].id, realSessionId);

    const currentRes = await reqJson('GET', '/api/session/current');
    assert.strictEqual(currentRes.status, 200);
    assert.strictEqual(currentRes.data.sessionId, realSessionId, 'Trial session must never hijack /api/session/current');
    console.log('  PASS: Give It a Try creates isolated temporary session invisible to mosque list & TV auto-discovery');

    // 4. Trial user isolation: CANNOT access admin routes or control real mosque session (403)
    const trialListAttempt = await reqJson('GET', '/api/sessions', null, trialAuth);
    assert.strictEqual(trialListAttempt.status, 403, 'Trial token must be denied GET /api/sessions (403)');
    const trialHistAttempt = await reqJson('GET', '/api/history', null, trialAuth);
    assert.strictEqual(trialHistAttempt.status, 403, 'Trial token must be denied GET /api/history (403)');
    const trialCreateAttempt = await reqJson('POST', '/api/session/create', { mosqueName: 'Sneaky' }, trialAuth);
    assert.strictEqual(trialCreateAttempt.status, 403, 'Trial token must be denied POST /api/session/create (403)');
    const trialHijackAttempt = await reqJson('POST', `/api/session/${realSessionId}/start`, {}, trialAuth);
    assert.strictEqual(trialHijackAttempt.status, 403, 'Trial token must be denied controlling another session (403)');
    console.log('  PASS: Trial token strictly isolated from admin routes & other sessions (403)');

    // 5. Trial user CAN fully control own temporary session + QR code + TV display + Mobile attendee
    const trialStart = await reqJson('POST', `/api/session/${trialSid}/start`, {}, trialAuth);
    assert.strictEqual(trialStart.status, 200);
    assert.strictEqual(trialStart.data.status, 'active');

    const trialTvSettings = await reqJson('POST', `/api/session/${trialSid}/tv-settings`, {
      tvScreenMode: 'split',
      tvTextAlign: 'center',
      tvShowQr: true
    }, trialAuth);
    assert.strictEqual(trialTvSettings.status, 200);

    // Connect public TV display WS + Trial Admin WS to temporary session
    const trialTvMessages = [];
    const trialTvWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(trialSid)}&role=tv&lang=en`);
    await new Promise((resolve, reject) => {
      trialTvWs.on('open', () => trialTvWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: trialSid, role: 'tv', language: 'en' })));
      trialTvWs.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        trialTvMessages.push(m);
        if (m.type === 'JOINED_SUCCESS') resolve();
      });
      trialTvWs.on('error', reject);
    });

    const trialAdminWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(trialSid)}&role=admin&token=${encodeURIComponent(trialToken)}`);
    await new Promise((resolve, reject) => {
      trialAdminWs.on('open', () => trialAdminWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: trialSid, role: 'admin', token: trialToken })));
      trialAdminWs.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === 'JOINED_SUCCESS') resolve();
      });
      trialAdminWs.on('error', reject);
    });

    const injectRes = await reqJson('POST', `/api/session/${trialSid}/inject-text`, { text: 'بسم الله الرحمن الرحيم' }, trialAuth);
    assert.strictEqual(injectRes.status, 200);
    await new Promise(r => setTimeout(r, 350));
    assert(trialTvMessages.some(m => m.type === 'LIVE_SUBTITLE'), 'Trial TV display must receive LIVE_SUBTITLE');

    // Verify QR code endpoint works for trial join URL
    const trialInfo = await reqJson('GET', `/api/session/${trialSid}`);
    assert.strictEqual(trialInfo.status, 200);
    assert(trialInfo.data.qrCodeDataUrl && trialInfo.data.qrCodeDataUrl.startsWith('data:image/png'), 'Trial session must provide QR code');
    console.log('  PASS: Trial session provides full console, TV display, live translation, and QR code');

    // 6. Tab-close cleanup #1: sendBeacon POST /trial-close immediately deletes session & notifies TV
    const historyBefore = (await reqJson('GET', '/api/history', null, adminAuth)).data.length;
    const closeRes = await reqJson('POST', `/api/session/${trialSid}/trial-close`, { token: trialToken });
    assert.strictEqual(closeRes.status, 200);
    assert.strictEqual(closeRes.data.deleted, true);

    await new Promise(r => setTimeout(r, 200));
    assert(trialTvMessages.some(m => m.type === 'SESSION_DELETED'), 'Open trial TV must receive SESSION_DELETED on tab close');

    const afterCloseGet = await reqJson('GET', `/api/session/${trialSid}`);
    assert.strictEqual(afterCloseGet.status, 404, 'Closed trial session must return 404');

    const afterCloseVerify = await reqJson('GET', '/api/auth/verify', null, trialAuth);
    assert.strictEqual(afterCloseVerify.status, 401, 'Closed trial token must no longer verify');

    const historyAfter = (await reqJson('GET', '/api/history', null, adminAuth)).data.length;
    assert.strictEqual(historyAfter, historyBefore, 'Temporary trial session must NEVER be archived into mosque history');

    try { trialTvWs.close(); } catch (_) {}
    try { trialAdminWs.close(); } catch (_) {}
    console.log('  PASS: Tab-close beacon immediately deletes temporary session, notifies TV, and leaves archives clean');

    // 7. Tab-close cleanup #2: abrupt WS disconnect (without sendBeacon) auto-deletes after grace window
    const trial2Res = await reqJson('POST', '/api/auth/trial', {});
    const trial2Sid = trial2Res.data.sessionId;
    const trial2Tok = trial2Res.data.token;
    const trial2AdminWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(trial2Sid)}&role=admin&token=${encodeURIComponent(trial2Tok)}`);
    await new Promise((resolve, reject) => {
      trial2AdminWs.on('open', () => trial2AdminWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: trial2Sid, role: 'admin', token: trial2Tok })));
      trial2AdminWs.on('message', (raw) => {
        if (JSON.parse(raw.toString()).type === 'JOINED_SUCCESS') resolve();
      });
      trial2AdminWs.on('error', reject);
    });
    // Abruptly close admin WS without calling /trial-close
    trial2AdminWs.close();
    await new Promise(r => setTimeout(r, 950)); // > 600ms grace window
    const afterDisconnectGet = await reqJson('GET', `/api/session/${trial2Sid}`);
    assert.strictEqual(afterDisconnectGet.status, 404, 'Abruptly closed trial tab must auto-delete after grace timeout');
    console.log('  PASS: Abrupt browser/tab disconnect auto-cleans temporary trial session after grace window');

    // Clean up real mosque session
    await reqJson('DELETE', `/api/session/${realSessionId}`, null, adminAuth);

    console.log('=== ALL AUTH LOCK & TEMPORARY TRIAL TESTS PASSED ===\n');
  } finally {
    serverProc.kill('SIGTERM');
  }
}

run().catch(err => {
  console.error('AUTH/TRIAL TEST FAILED:', err);
  process.exit(1);
});
