/**
 * Comprehensive Automated Verification Suite:
 *  Part A: Smart TV Pure-Pixel Typography Engine (Zero clamp()/var() dependency,
 *          instant inline + <style> pixel updates across presets, slider, demotions, alignment, screen mode)
 *  Part B: Master Admin Session Editing & Per-Session Password-Protected Sharing
 *          (scrypt hashing, zero secret leakage, strict Imam isolation, non-temporary persistence,
 *          instant password rotation & revocation on HTTP + WebSocket)
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const TEST_PORT = 3079;
const ADMIN_PIN = process.env.ADMIN_PIN || 'mosq2026';

// ─── Minimal Legacy Smart TV DOM Mock for Node VM Execution ───
function createLegacySmartTvDom() {
  function makeEl(id, tagName = 'div') {
    const attrs = {};
    const children = [];
    const el = {
      id: id || '',
      tagName: tagName.toUpperCase(),
      className: '',
      value: '',
      textContent: '',
      innerHTML: '',
      scrollTop: 0,
      scrollHeight: 1000,
      style: {},
      children,
      parentNode: null,
      parentElement: null,
      get firstElementChild() { return children[0] || null; },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      appendChild(child) {
        child.parentNode = el;
        child.parentElement = el;
        children.push(child);
        return child;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx !== -1) children.splice(idx, 1);
        child.parentNode = null;
        child.parentElement = null;
        return child;
      },
      addEventListener() {},
      querySelector(sel) {
        const all = el.querySelectorAll(sel);
        return all[0] || null;
      },
      querySelectorAll(sel) {
        const res = [];
        const seqMatch = sel.match(/^\[data-seq="([^"]+)"\]$/);
        for (const c of children) {
          if (seqMatch) {
            if (c.getAttribute('data-seq') === seqMatch[1]) res.push(c);
          } else {
            const parts = sel.split('.').filter(Boolean);
            const classes = (c.className || '').split(/\s+/).filter(Boolean);
            if (parts.every(p => classes.includes(p))) res.push(c);
          }
        }
        return res;
      }
    };
    return el;
  }

  const headEl = makeEl('head', 'head');
  const dynamicStyleEl = makeEl('tv-dynamic-font-style', 'style');
  headEl.appendChild(dynamicStyleEl);

  const stageEl = makeEl('stage', 'main');
  const arabicCol = makeEl('arabic-col', 'section');
  const arabicFeed = makeEl('arabic-feed', 'div');
  arabicCol.appendChild(arabicFeed);
  const transCol = makeEl('trans-col', 'section');
  const transFeed = makeEl('trans-feed', 'div');
  transCol.appendChild(transFeed);
  stageEl.appendChild(arabicCol);
  stageEl.appendChild(transCol);

  const elsById = {
    'tv-dynamic-font-style': dynamicStyleEl,
    'boot-err': makeEl('boot-err'),
    'mosque-name': makeEl('mosque-name'),
    'stage-status-banner': makeEl('stage-status-banner'),
    'stage-status-text': makeEl('stage-status-text'),
    'live-dot-indicator': makeEl('live-dot-indicator'),
    'source-lang-select': makeEl('source-lang-select', 'select'),
    'target-lang-select': makeEl('target-lang-select', 'select'),
    'screen-mode-select': makeEl('screen-mode-select', 'select'),
    'stage': stageEl,
    'arabic-col': arabicCol,
    'arabic-feed': arabicFeed,
    'trans-col': transCol,
    'trans-feed': transFeed,
    'qr-img': makeEl('qr-img', 'img'),
    'qr-widget': makeEl('qr-widget', 'aside'),
    'btn-fullscreen': makeEl('btn-fullscreen', 'button')
  };

  const cssVars = {};
  const bodyEl = makeEl('body', 'body');

  const documentMock = {
    readyState: 'complete',
    head: headEl,
    body: bodyEl,
    documentElement: {
      clientWidth: 1920,
      style: {
        setProperty(k, v) { cssVars[k] = String(v); }
      }
    },
    getElementById(id) { return elsById[id] || null; },
    getElementsByTagName(tag) { return tag === 'head' ? [headEl] : []; },
    createElement(tag) { return makeEl('', tag); },
    querySelectorAll() { return []; },
    addEventListener() {}
  };

  const storage = {};
  const windowMock = {
    innerWidth: 1920,
    location: { protocol: 'http:', host: 'localhost:3000', search: '?session=tv-font-test' },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
      setItem(k, v) { storage[k] = String(v); },
      removeItem(k) { delete storage[k]; }
    },
    XMLHttpRequest: function () {
      this.open = function () {};
      this.setRequestHeader = function () {};
      this.send = function () {};
    },
    addEventListener() {},
    document: documentMock,
    __cssVars: cssVars,
    __els: { dynamicStyleEl, arabicFeed, transFeed, arabicCol, transCol, stageEl, bodyEl }
  };

  return { windowMock, documentMock };
}

function testSmartTvPurePixelFontSizing() {
  const displayHtml = fs.readFileSync(path.join(ROOT, 'public/display.html'), 'utf8');
  const displayJs = fs.readFileSync(path.join(ROOT, 'public/display.js'), 'utf8');

  // 1. Verify display.html removed unsupported clamp(), removed -webkit-box/flex-direction:column on feed, and includes #tv-dynamic-font-style + cache buster
  assert(!displayHtml.includes('clamp('), 'display.html must NOT use CSS clamp() (unsupported on legacy Smart TVs)');
  assert(!displayHtml.includes('-webkit-box'), 'display.html must NOT use -webkit-box (causes Samsung Tizen vertical overlap)');
  assert(displayHtml.includes('<style id="tv-dynamic-font-style"></style>'), 'display.html must include #tv-dynamic-font-style');
  assert(/src="display\.js\?v=202612\d+-tv[5-9]\d*"/.test(displayHtml), 'display.html must bump display.js cache-buster for Smart TVs');

  // 2. Run display.js in simulated 1920x1080 Smart TV VM
  const { windowMock, documentMock } = createLegacySmartTvDom();
  const sandbox = {
    window: windowMock,
    document: documentMock,
    localStorage: windowMock.localStorage,
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Date,
    RegExp,
    Error,
    JSON,
    encodeURIComponent,
    decodeURIComponent,
    isNaN,
    parseInt,
    parseFloat
  };
  vm.createContext(sandbox);
  vm.runInContext(displayJs, sandbox);

  const api = windowMock.__tvDisplayTest;
  const { dynamicStyleEl, arabicFeed, transFeed } = windowMock.__els;

  // Stream two sentences so we have both .history (index 0) and .current (index 1)
  api.handleIncomingSpeech({
    seq: 1,
    arabic: 'الحمد لله رب العالمين.',
    translations: { en: 'All praise is due to Allah, Lord of the worlds.' }
  }, true);
  api.handleIncomingSpeech({
    seq: 2,
    arabic: 'اللهم اهدنا الصراط المستقيم.',
    translations: { en: 'O Allah, guide us to the straight path.' }
  }, true);

  assert.strictEqual(arabicFeed.children.length, 2, 'Expected 2 Arabic paragraphs');
  assert.strictEqual(transFeed.children.length, 2, 'Expected 2 Translation paragraphs');

  const arHistory = arabicFeed.children[0];
  const arCurrent = arabicFeed.children[1];
  const trHistory = transFeed.children[0];
  const trCurrent = transFeed.children[1];

  // Confirm demoted paragraph immediately got smaller history pixel size vs current AND pure block flow (zero flex shrinking)
  const pxNum = (el) => parseFloat(String(el.style.fontSize || '0'));
  assert.strictEqual(arHistory.style.display, 'block', 'Arabic history item must enforce display:block');
  assert.strictEqual(arHistory.style.position, 'static', 'Arabic history item must enforce position:static');
  assert.strictEqual(arHistory.style.height, 'auto', 'Arabic history item must enforce height:auto');
  assert.strictEqual(trCurrent.style.display, 'block', 'Translation current item must enforce display:block');
  assert.strictEqual(trCurrent.style.height, 'auto', 'Translation current item must enforce height:auto');
  assert(pxNum(arHistory) > 0 && pxNum(arCurrent) > pxNum(arHistory), 'Arabic current px must be larger than demoted history px');
  assert(pxNum(trHistory) > 0 && pxNum(trCurrent) > pxNum(trHistory), 'Translation current px must be larger than demoted history px');

  // Preset: small -> medium -> large -> xlarge must strictly increase both <style> and inline px sizes
  api.applyTvFontSize('small', 18, false);
  const smallAr = pxNum(arCurrent);
  const smallTr = pxNum(trCurrent);
  const smallStyle = dynamicStyleEl.textContent;
  assert(smallStyle.includes(`${smallAr}px !important`), 'Dynamic <style> must declare small Arabic px');
  assert(smallStyle.includes(`${smallTr}px !important`), 'Dynamic <style> must declare small Translation px');

  api.applyTvFontSize('medium', 12, false);
  const medAr = pxNum(arCurrent);
  const medTr = pxNum(trCurrent);
  assert(medAr > smallAr && medTr > smallTr, 'Standard preset must grow inline pixel font size over Compact');

  api.applyTvFontSize('large', 8, false);
  const lgAr = pxNum(arCurrent);
  const lgTr = pxNum(trCurrent);
  assert(lgAr > medAr && lgTr > medTr, 'Large preset must grow inline pixel font size over Standard');

  api.applyTvFontSize('xlarge', 5, false);
  const xlAr = pxNum(arCurrent);
  const xlTr = pxNum(trCurrent);
  assert(xlAr > lgAr && xlTr > lgTr, 'Extra Lg preset must grow inline pixel font size over Large');
  assert(xlTr >= smallTr * 1.8, `Expected >=1.8x pixel jump from small (${smallTr}px) to xlarge (${xlTr}px)`);

  // Numeric slider values (75% vs 145%)
  api.applyTvFontSize(75, 16, false);
  const s75 = pxNum(trCurrent);
  api.applyTvFontSize(145, 8, false);
  const s145 = pxNum(trCurrent);
  assert(s145 > s75 * 1.8, `Numeric slider 145% (${s145}px) must scale far larger than 75% (${s75}px)`);
  assert(dynamicStyleEl.textContent.includes(`${s145}px !important`), 'Dynamic <style> must reflect numeric slider pixel size');

  // Alignment / screen-mode recalculation must rescale pixel font sizes immediately
  api.applyTvFontSize('medium', 12, false);
  api.applyScreenMode('split');
  api.applyTextAlign('center');
  const centerPx = pxNum(trCurrent);
  api.applyTextAlign('left');
  const leftDockPx = pxNum(trCurrent);
  assert(leftDockPx < centerPx, `Split+Left dock (${leftDockPx}px) must auto-scale smaller than Split+Center (${centerPx}px)`);

  api.applyScreenMode('translation-only');
  api.applyTextAlign('center');
  const transOnlyPx = pxNum(trCurrent);
  assert(transOnlyPx > centerPx, `Translation-only Center (${transOnlyPx}px) must auto-scale larger than Split+Center (${centerPx}px)`);

  console.log('  PASS: Smart TV pure-pixel typography engine verified across presets, slider, demotions, & layouts');
}

// ─── HTTP + WS Helpers ───
function reqJson(method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: urlPath,
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, body: json, raw });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function waitForServerReady(timeoutMs = 10000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await reqJson('GET', '/api/status');
        if (res.status === 200) return resolve();
      } catch (_) {}
      if (Date.now() - start > timeoutMs) return reject(new Error('Test server timed out'));
      setTimeout(tick, 150);
    };
    tick();
  });
}

function connectWs(queryStr) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?${queryStr}`);
    const messages = [];
    ws.on('message', (buf) => {
      try { messages.push(JSON.parse(buf.toString())); } catch (_) {}
    });
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function waitForWsMessage(messages, predicate, timeoutMs = 4000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const found = messages.find(predicate);
      if (found) return resolve(found);
      if (Date.now() - start > timeoutMs) return reject(new Error('Timed out waiting for WS message'));
      setTimeout(tick, 30);
    };
    tick();
  });
}

async function run() {
  console.log('\n=== Smart TV Font Sizing & Per-Session Sharing Verification ===');

  // Part A: Pure-Pixel Smart TV Typography Engine
  testSmartTvPurePixelFontSizing();

  // Part A2: Session & Share Password Persistence Across Server Restarts
  {
    const os = require('os');
    const authService = require('../server/services/authService');
    const { SessionManager } = require('../server/sessionManager');
    const tmpFile = path.join(os.tmpdir(), `mosq-sessions-persist-${Date.now()}.json`);
    try {
      const sm1 = new SessionManager({ persistSessions: true, sessionsFile: tmpFile });
      const created = await sm1.createSession({ sessionId: 'persist-masjid-1', mosqueName: 'Masjid Persistence', primaryLanguage: 'en' });
      const secret = authService.hashSessionPassword('imam-persist-77');
      sm1.setSessionSharePassword(created.id, secret);
      sm1.updateTvSettings(created.id, { fontSize: 'xlarge', capacity: 5 });
      await sm1.createSession({ sessionId: 'try-ephemeral-1', mosqueName: 'Temp Trial', isTemporary: true });

      // Simulate server restart with a brand new SessionManager instance
      const sm2 = new SessionManager({ persistSessions: true, sessionsFile: tmpFile });
      const restored = sm2.getSession('persist-masjid-1');
      assert(restored, 'Permanent mosque session must survive server restart');
      assert.strictEqual(restored.mosqueName, 'Masjid Persistence');
      assert.strictEqual(restored.shareEnabled, true);
      assert.strictEqual(restored.tvFontSize, 'xlarge');
      assert.strictEqual(sm2.getSession('try-ephemeral-1'), null, 'Temporary trial sessions must NEVER persist across restarts');
      const restoredSecret = sm2.getSessionShareSecret(restored.id);
      assert(restoredSecret && authService.verifySessionPassword('imam-persist-77', restoredSecret), 'Share password must verify after server restart');
      assert(!authService.verifySessionPassword('wrong-pwd', restoredSecret));
      console.log('  PASS: Permanent mosque sessions, TV font settings, & share passwords survive server restart (temporary trials excluded)');
    } finally {
      try { fs.unlinkSync(tmpFile); } catch (_) {}
    }
  }

  // Part B: Real Server HTTP + WebSocket Verification
  const serverProc = spawn('node', ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(TEST_PORT), NODE_ENV: 'test', ADMIN_PIN },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const openSockets = [];
  try {
    await waitForServerReady();

    // 1. Master Admin login & create Mosque A + Mosque B
    const loginRes = await reqJson('POST', '/api/auth/login', { pin: ADMIN_PIN });
    assert.strictEqual(loginRes.status, 200);
    const adminToken = loginRes.body.token;
    const adminAuth = { Authorization: `Bearer ${adminToken}` };

    const createA = await reqJson('POST', '/api/session/create', {
      sessionId: 'al-noor-mosque',
      mosqueName: 'Al-Noor Mosque',
      primaryLanguage: 'en'
    }, adminAuth);
    assert.strictEqual(createA.status, 200);
    const sidA = createA.body.id;

    const createB = await reqJson('POST', '/api/session/create', {
      sessionId: 'masjid-falah',
      mosqueName: 'Masjid Al-Falah',
      primaryLanguage: 'en'
    }, adminAuth);
    assert.strictEqual(createB.status, 200);
    const sidB = createB.body.id;

    // Connect a TV display to Mosque A to verify live edit + live font-size propagation
    const tvA = await connectWs(`session=${encodeURIComponent(sidA)}&role=tv&lang=en`);
    openSockets.push(tvA.ws);
    tvA.ws.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sidA, role: 'tv', language: 'en' }));
    await waitForWsMessage(tvA.messages, m => m.type === 'JOINED_SUCCESS');

    // 2. Master Admin edits Mosque A (rename + change default language)
    const unauthEdit = await reqJson('PUT', `/api/session/${sidA}`, { mosqueName: 'Hacked' });
    assert.strictEqual(unauthEdit.status, 401, 'Unauthenticated edit must return 401');

    const editRes = await reqJson('PUT', `/api/session/${sidA}`, {
      mosqueName: 'Al-Noor Central Masjid',
      primaryLanguage: 'ur'
    }, adminAuth);
    assert.strictEqual(editRes.status, 200);
    assert.strictEqual(editRes.body.session.mosqueName, 'Al-Noor Central Masjid');
    assert.strictEqual(editRes.body.session.primaryLanguage, 'ur');

    const editBroadcast = await waitForWsMessage(tvA.messages, m => m.type === 'TV_SETTINGS_UPDATE' && m.mosqueName === 'Al-Noor Central Masjid');
    assert.strictEqual(editBroadcast.tvTargetLang, 'ur');
    console.log('  PASS: Master Admin session editing updates metadata & broadcasts live to TV');

    // 3. Before sharing is enabled, share-info shows shareEnabled=false and login is rejected (403)
    const infoBefore = await reqJson('GET', `/api/session/${sidA}/share-info`);
    assert.strictEqual(infoBefore.status, 200);
    assert.strictEqual(infoBefore.body.exists, true);
    assert.strictEqual(infoBefore.body.shareEnabled, false);
    assert.strictEqual(infoBefore.body.mosqueName, 'Al-Noor Central Masjid');

    const loginDisabled = await reqJson('POST', '/api/auth/session-login', {
      sessionId: sidA,
      password: 'any-password'
    });
    assert.strictEqual(loginDisabled.status, 403, 'Login must fail when sharing is not enabled');

    // 4. Master Admin sets share password for Mosque A (short password rejected, valid accepted)
    const unauthShare = await reqJson('POST', `/api/session/${sidA}/share`, { enabled: true, password: 'imam-noor-2026' });
    assert.strictEqual(unauthShare.status, 401);

    const shortPwd = await reqJson('POST', `/api/session/${sidA}/share`, { enabled: true, password: '12' }, adminAuth);
    assert.strictEqual(shortPwd.status, 400, 'Password shorter than 4 chars must be rejected');

    const shareOn = await reqJson('POST', `/api/session/${sidA}/share`, {
      enabled: true,
      password: 'imam-noor-2026'
    }, adminAuth);
    assert.strictEqual(shareOn.status, 200);
    assert.strictEqual(shareOn.body.shareEnabled, true);
    assert(shareOn.body.shareUrl.includes(`/admin.html?session=${encodeURIComponent(sidA)}&shared=1`));

    // Verify ZERO credential/hash/salt leakage across every public & admin API
    const leakChecks = [
      await reqJson('GET', '/api/sessions', null, adminAuth),
      await reqJson('GET', `/api/session/${sidA}`),
      await reqJson('GET', `/api/session/${sidA}/share-info`),
      await reqJson('GET', `/api/session/${sidA}/feed`)
    ];
    for (const r of leakChecks) {
      assert(!r.raw.includes('imam-noor-2026'), 'Plaintext password must NEVER appear in responses');
      assert(!r.raw.includes('shareSecret'), 'shareSecret must NEVER appear in responses');
      assert(!r.raw.includes('"salt"'), 'Password salt must NEVER appear in responses');
      assert(!r.raw.includes('"hash"'), 'Password hash must NEVER appear in responses');
    }
    console.log('  PASS: Per-session share password enabled cleanly with zero secret/hash leakage');

    // 5. Imam logs in with wrong password (401) vs correct password (200 scoped token)
    const wrongLogin = await reqJson('POST', '/api/auth/session-login', {
      sessionId: sidA,
      password: 'wrong-password'
    });
    assert.strictEqual(wrongLogin.status, 401);

    const imamLogin = await reqJson('POST', '/api/auth/session-login', {
      sessionId: sidA,
      password: 'imam-noor-2026'
    });
    assert.strictEqual(imamLogin.status, 200);
    assert.strictEqual(imamLogin.body.role, 'session');
    assert.strictEqual(imamLogin.body.sessionId, sidA);
    const imamToken1 = imamLogin.body.token;
    const imamAuth1 = { Authorization: `Bearer ${imamToken1}` };

    const verifyImam = await reqJson('GET', '/api/auth/verify', null, imamAuth1);
    assert.strictEqual(verifyImam.status, 200);
    assert.strictEqual(verifyImam.body.authenticated, true);
    assert.strictEqual(verifyImam.body.role, 'session');
    assert.strictEqual(verifyImam.body.sessionId, sidA);

    // 6. Imam CAN operate Mosque A console (start, TV font size, speech injection, WS admin join)
    const imamStartA = await reqJson('POST', `/api/session/${sidA}/start`, {}, imamAuth1);
    assert.strictEqual(imamStartA.status, 200);

    const imamFontA = await reqJson('POST', `/api/session/${sidA}/tv-settings`, {
      fontSize: 'xlarge',
      capacity: 5
    }, imamAuth1);
    assert.strictEqual(imamFontA.status, 200);
    assert.strictEqual(imamFontA.body.tvFontSize, 'xlarge');

    const tvFontUpdate = await waitForWsMessage(tvA.messages, m => m.type === 'TV_SETTINGS_UPDATE' && m.tvFontSize === 'xlarge');
    assert.strictEqual(tvFontUpdate.tvCapacity, 5);

    const feedAfterFont = await reqJson('GET', `/api/session/${sidA}/feed`);
    assert.strictEqual(feedAfterFont.body.tvFontSize, 'xlarge');

    const imamWsA = await connectWs(`session=${encodeURIComponent(sidA)}&role=admin&token=${encodeURIComponent(imamToken1)}`);
    openSockets.push(imamWsA.ws);
    imamWsA.ws.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sidA, role: 'admin', token: imamToken1 }));
    await waitForWsMessage(imamWsA.messages, m => m.type === 'JOINED_SUCCESS');

    const injectA = await reqJson('POST', `/api/session/${sidA}/inject-text`, {
      text: 'الحمد لله رب العالمين'
    }, imamAuth1);
    assert.strictEqual(injectA.status, 200);
    console.log('  PASS: Imam with shared password gets full console, WS, live text, & TV font control for Mosque A');

    // 7. STRICT SECURITY ISOLATION: Imam CANNOT list/create/edit/delete/share/archive OR control Mosque B
    assert.strictEqual((await reqJson('GET', '/api/sessions', null, imamAuth1)).status, 403, 'Imam must be denied /api/sessions');
    assert.strictEqual((await reqJson('POST', '/api/session/create', { mosqueName: 'Rogue' }, imamAuth1)).status, 403, 'Imam must be denied session creation');
    assert.strictEqual((await reqJson('PUT', `/api/session/${sidA}`, { mosqueName: 'Hijacked' }, imamAuth1)).status, 403, 'Imam must be denied session rename/edit');
    assert.strictEqual((await reqJson('DELETE', `/api/session/${sidA}`, null, imamAuth1)).status, 403, 'Imam must be denied DELETE on mosque session');
    assert.strictEqual((await reqJson('POST', `/api/session/${sidA}/delete`, {}, imamAuth1)).status, 403, 'Imam must be denied POST /delete on mosque session');
    assert.strictEqual((await reqJson('POST', `/api/session/${sidA}/share`, { enabled: false }, imamAuth1)).status, 403, 'Imam must be denied changing share config');
    assert.strictEqual((await reqJson('GET', '/api/history', null, imamAuth1)).status, 403, 'Imam must be denied global history');
    assert.strictEqual((await reqJson('GET', `/api/session/${sidA}/history`, null, imamAuth1)).status, 403, 'Imam must be denied session history');
    assert.strictEqual((await reqJson('POST', `/api/session/${sidB}/start`, {}, imamAuth1)).status, 403, 'Imam must be denied controlling Mosque B');
    assert.strictEqual((await reqJson('POST', `/api/session/${sidB}/tv-settings`, { fontSize: 'small' }, imamAuth1)).status, 403, 'Imam must be denied TV settings on Mosque B');

    const imamWsB = await connectWs(`session=${encodeURIComponent(sidB)}&role=admin&token=${encodeURIComponent(imamToken1)}`);
    openSockets.push(imamWsB.ws);
    imamWsB.ws.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sidB, role: 'admin', token: imamToken1 }));
    await waitForWsMessage(imamWsB.messages, m => m.type === 'AUTH_REQUIRED');
    console.log('  PASS: Shared Imam token strictly isolated from Master Admin routes, delete, share, & Mosque B (403)');

    // 8. Closing Imam WS must NOT delete Mosque A (unlike temporary trial sessions)
    imamWsA.ws.close();
    await new Promise(r => setTimeout(r, 250));
    const stillExists = await reqJson('GET', `/api/session/${sidA}`);
    assert.strictEqual(stillExists.status, 200, 'Shared mosque session must persist after Imam closes browser tab');

    // 9. Instant Password Rotation & Revocation (old Imam WS kicked; Master Admin WS stays open!)
    const imamWsLive = await connectWs(`session=${encodeURIComponent(sidA)}&role=admin&token=${encodeURIComponent(imamToken1)}`);
    openSockets.push(imamWsLive.ws);
    imamWsLive.ws.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sidA, role: 'admin', token: imamToken1 }));
    await waitForWsMessage(imamWsLive.messages, m => m.type === 'JOINED_SUCCESS');

    const masterWsLive = await connectWs(`session=${encodeURIComponent(sidA)}&role=admin&token=${encodeURIComponent(adminToken)}`);
    openSockets.push(masterWsLive.ws);
    masterWsLive.ws.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: sidA, role: 'admin', token: adminToken }));
    await waitForWsMessage(masterWsLive.messages, m => m.type === 'JOINED_SUCCESS');

    const rotateRes = await reqJson('POST', `/api/session/${sidA}/share`, {
      enabled: true,
      password: 'new-imam-9999'
    }, adminAuth);
    assert.strictEqual(rotateRes.status, 200);

    // Old Imam WS must receive AUTH_REQUIRED immediately; Master Admin WS stays OPEN
    const kickedMsg = await waitForWsMessage(imamWsLive.messages, m => m.type === 'AUTH_REQUIRED');
    assert.strictEqual(kickedMsg.reason, 'share_revoked');
    assert.strictEqual(masterWsLive.ws.readyState, WebSocket.OPEN, 'Master Admin WS must NOT be kicked on Imam password rotation');

    // Old Imam HTTP token must immediately fail with 401
    assert.strictEqual((await reqJson('GET', '/api/auth/verify', null, imamAuth1)).status, 401);
    assert.strictEqual((await reqJson('POST', `/api/session/${sidA}/tv-settings`, { fontSize: 'small' }, imamAuth1)).status, 401);

    // Old password rejected, new password works
    assert.strictEqual((await reqJson('POST', '/api/auth/session-login', { sessionId: sidA, password: 'imam-noor-2026' })).status, 401);
    const imamLogin2 = await reqJson('POST', '/api/auth/session-login', { sessionId: sidA, password: 'new-imam-9999' });
    assert.strictEqual(imamLogin2.status, 200);
    const imamAuth2 = { Authorization: `Bearer ${imamLogin2.body.token}` };
    assert.strictEqual((await reqJson('GET', '/api/auth/verify', null, imamAuth2)).status, 200);

    // 10. Disabling sharing immediately invalidates new Imam token too
    const disableRes = await reqJson('POST', `/api/session/${sidA}/share`, { enabled: false }, adminAuth);
    assert.strictEqual(disableRes.status, 200);
    assert.strictEqual(disableRes.body.shareEnabled, false);
    assert.strictEqual((await reqJson('GET', '/api/auth/verify', null, imamAuth2)).status, 401);
    assert.strictEqual((await reqJson('POST', `/api/session/${sidA}/pause`, {}, imamAuth2)).status, 401);
    assert.strictEqual((await reqJson('GET', `/api/session/${sidA}/share-info`)).body.shareEnabled, false);
    console.log('  PASS: Password rotation & disabling sharing immediately revoke old Imam HTTP + WS access without touching Master Admin');

    console.log('=== ALL SMART TV FONT & SESSION SHARING TESTS PASSED ===\n');
  } finally {
    for (const s of openSockets) {
      try { s.close(); } catch (_) {}
    }
    serverProc.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
