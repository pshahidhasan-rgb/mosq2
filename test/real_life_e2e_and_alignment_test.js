/**
 * End-to-End Real-Life & TV Screen Alignment Verification Suite
 *
 * Covers:
 *  1. Client JS syntax & strict ES5 compliance (display.js, admin.js, join.js)
 *  2. Admin Console -> Server -> TV Display text alignment (left / center / right)
 *     in BOTH Split Screen and Translation Only modes
 *  3. display.js DOM execution inside Node VM: auto --tv-layout-scale calculation,
 *     body class toggling, column & paragraph textAlign updates, RTL direction safety
 *  4. Real-life interleaved Soniox frames: English Khutbah -> separate-frame
 *     original(ar) + translation(en) Du'a pairs (verifying lastSpokenLang fix prevents
 *     premature language-switch flushing), repetitions & default glossary behavior
 *  5. Live HTTP + WebSocket sync for TV_SETTINGS_UPDATE & /api/session/:id/feed
 */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { fork, execSync } = require('child_process');
const WebSocket = require('ws');

const sonioxService = require('../server/services/sonioxService');

const ROOT = path.join(__dirname, '..');
const TEST_PORT = 3398;

function httpRequest(method, url, bodyObj, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = { ...extraHeaders };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method,
      headers
    }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (_) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function createFakeElement(tag, id) {
  const attrs = {};
  const el = {
    tagName: (tag || 'DIV').toUpperCase(),
    id: id || '',
    className: '',
    textContent: '',
    value: '',
    innerHTML: '',
    children: [],
    style: {},
    parentElement: null,
    parentNode: null,
    firstElementChild: null,
    appendChild(child) {
      child.parentElement = this;
      child.parentNode = this;
      this.children.push(child);
      this.firstElementChild = this.children[0] || null;
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) {
        this.children.splice(idx, 1);
        child.parentElement = null;
        child.parentNode = null;
        this.firstElementChild = this.children[0] || null;
      }
      return child;
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    _listeners: {},
    getAttribute(k) { return attrs[k] || null; },
    addEventListener(type, fn) {
      if (!this._listeners[type]) this._listeners[type] = [];
      this._listeners[type].push(fn);
    },
    dispatchEvent(ev) {
      const list = this._listeners[ev.type] || [];
      for (const fn of list) fn(ev);
    },
    querySelectorAll(selector) {
      const wantPara = selector.includes('.para-item');
      const wantCurrent = selector.includes('.current');
      const wantStreaming = selector.includes('.streaming');
      return this.children.filter(c => {
        const cls = ' ' + (c.className || '') + ' ';
        if (wantPara && !cls.includes(' para-item ')) return false;
        if (wantCurrent && !cls.includes(' current ')) return false;
        if (wantStreaming && !cls.includes(' streaming ')) return false;
        return true;
      });
    },
    querySelector(selector) {
      if (selector.startsWith('[data-seq="')) {
        const seq = selector.slice(11, -2);
        return this.children.find(c => c.getAttribute('data-seq') === seq) || null;
      }
      if (selector.includes('.idle-placeholder')) {
        return this.children.find(c => (' ' + (c.className || '') + ' ').includes(' idle-placeholder ')) || null;
      }
      return this.querySelectorAll(selector)[0] || null;
    }
  };
  return el;
}

function runDisplayJsInVm(displayJsCode) {
  const cssVars = {};
  const elsById = {};
  const mkId = (id, tag) => {
    const el = createFakeElement(tag, id);
    elsById[id] = el;
    return el;
  };
  const bodyEl = mkId('', 'body');
  const docEl = {
    style: {
      setProperty(k, v) { cssVars[k] = String(v); },
      getPropertyValue(k) { return cssVars[k] || ''; }
    }
  };
  const stageEl = mkId('stage', 'main');
  const arabicCol = mkId('arabic-col', 'div');
  const transCol = mkId('trans-col', 'div');
  const arabicFeed = mkId('arabic-feed', 'div');
  const transFeed = mkId('trans-feed', 'div');
  stageEl.appendChild(arabicCol);
  stageEl.appendChild(transCol);
  arabicCol.appendChild(arabicFeed);
  transCol.appendChild(transFeed);
  mkId('stage-status-text', 'span');
  mkId('stage-status-banner', 'div');
  mkId('mosque-name', 'div');
  mkId('screen-mode-select', 'select');
  mkId('target-lang-select', 'select');
  mkId('source-lang-select', 'select');

  const storage = {};
  const documentMock = {
    readyState: 'complete',
    body: bodyEl,
    documentElement: docEl,
    getElementById(id) { return elsById[id] || null; },
    createElement(tag) { return createFakeElement(tag); },
    addEventListener() {}
  };

  const windowMock = {
    innerWidth: 1280,
    location: { protocol: 'http:', host: 'localhost:3000', search: '?session=vm-test&mode=split&align=center' },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
      setItem(k, v) { storage[k] = String(v); }
    },
    addEventListener() {},
    __cssVars: cssVars,
    __els: { bodyEl, stageEl, arabicCol, transCol, arabicFeed, transFeed }
  };

  const ctx = {
    window: windowMock,
    document: documentMock,
    navigator: { userAgent: 'MockTV' },
    localStorage: windowMock.localStorage,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    console: { log() {}, warn() {}, error() {} },
    XMLHttpRequest: function MockXHR() {
      this.open = function () {};
      this.setRequestHeader = function () {};
      this.send = function () {};
    },
    WebSocket: function MockWS() {
      this.readyState = 1;
      this.send = function () {};
      this.close = function () {};
    }
  };
  ctx.self = ctx.window;

  vm.runInNewContext(displayJsCode, ctx, { filename: 'public/display.js' });
  return { windowMock, ctx };
}

async function run() {
  console.log('\n=== Real-Life Scenario & TV Alignment Verification ===');

  // 1. Client JS syntax & ES5 checks
  execSync(`node "${path.join(ROOT, 'test/es5_syntax_test.js')}"`, { stdio: 'inherit' });
  execSync(`node --check "${path.join(ROOT, 'public/admin.js')}"`);
  execSync(`node --check "${path.join(ROOT, 'public/pcm-worklet.js')}"`);
  execSync(`node --check "${path.join(ROOT, 'public/join.js')}"`);
  console.log('  PASS: display.js (strict ES5), admin.js, pcm-worklet.js, and join.js syntax checks passed');

  // 2. Verify Admin HTML/JS & Display HTML alignment controls exist
  const adminHtml = fs.readFileSync(path.join(ROOT, 'public/admin.html'), 'utf8');
  const displayHtml = fs.readFileSync(path.join(ROOT, 'public/display.html'), 'utf8');
  const displayJs = fs.readFileSync(path.join(ROOT, 'public/display.js'), 'utf8');

  assert(adminHtml.includes('id="btn-align-left"'), 'admin.html missing #btn-align-left');
  assert(adminHtml.includes('id="btn-align-center"'), 'admin.html missing #btn-align-center');
  assert(adminHtml.includes('id="btn-align-right"'), 'admin.html missing #btn-align-right');
  assert(adminHtml.includes('id="badge-current-text-align"'), 'admin.html missing #badge-current-text-align');
  assert(displayHtml.includes('--tv-layout-scale: 1'), 'display.html missing --tv-layout-scale');
  assert(displayHtml.includes('body:not(.screen-mode-trans-only).tv-align-left #stage'), 'display.html missing split left stage rule');
  assert(displayHtml.includes('body:not(.screen-mode-trans-only).tv-align-right #stage'), 'display.html missing split right stage rule');
  assert(displayHtml.includes('body.screen-mode-trans-only.tv-align-left #trans-col'), 'display.html missing trans-only left rule');
  assert(displayHtml.includes('body.screen-mode-trans-only.tv-align-right #trans-col'), 'display.html missing trans-only right rule');
  assert(displayHtml.includes('</head>'), 'display.html must properly close </head> for Smart TV HTML parsers');
  assert(displayHtml.includes('position: absolute;') && displayHtml.includes('width: 50%;') && displayHtml.includes('left: 50%;') && displayHtml.includes('min-width: 0;'), 'display.html must use flexbox-independent absolute 50%/50% split columns for Smart TV browsers');
  assert(!displayHtml.includes('-webkit-box'), 'display.html must NOT use legacy -webkit-box on feed/columns (causes Samsung Tizen paragraph overlap)');
  assert(displayHtml.includes('.feed-container {\n      display: block;'), 'display.html must use pure display: block on .feed-container to prevent vertical text overlap');
  assert(displayHtml.includes('src="display.js?v='), 'display.html must cache-bust display.js for Smart TV browsers');
  assert(displayHtml.includes('.qr-brand') && displayHtml.includes('class="qr-brand">Mishkah AI'), 'display.html must center Mishkah AI with .qr-brand for Smart TV alignment');
  assert(displayHtml.includes('line-height: 72px;') && displayHtml.includes('right: 28%;'), 'display.html must use flexbox-independent 3-zone #topbar layout for Smart TVs');
  const enCfgCheck = sonioxService.buildConfig('en', 'test-demo-context');
  assert(enCfgCheck.context.terms.includes('مالك يوم الدين') && enCfgCheck.context.terms.includes('إياك نعبد وإياك نستعين'), 'Soniox context must include Surah Al-Fatihah terms');
  assert(enCfgCheck.context.terms.includes('اللهم إني أسألك الجنة') && enCfgCheck.context.terms.includes('ربي إني لما أنزلت إلي من خير فقير'), 'Soniox context must include core Prophetic/Quranic Du\'as');
  assert(enCfgCheck.context.translation_terms.some(t => t.source === 'مالك يوم الدين'), 'Soniox glossary must include Master of the Day of Judgment');
  assert(enCfgCheck.context.translation_terms.some(t => t.source === 'يوم يقوم الحساب' && t.target === 'the Day of Reckoning'), 'Soniox glossary must map يوم يقوم الحساب to the Day of Reckoning');
  assert(enCfgCheck.context.translation_terms.some(t => t.source === 'أسألك' && t.target === 'I ask You for'), 'Soniox glossary must map أسألك to I ask You for');
  assert.deepStrictEqual(enCfgCheck.language_hints, ['ar', 'en'], 'Default auto-detect mode must bias toward Arabic and English without drifting into Urdu');
  console.log('  PASS: Admin & Display alignment + Smart TV topbar/QR/CSS + Soniox Al-Fatihah context present');

  // 3. VM test of display.js alignment & automatic scaling in both screen modes
  const { windowMock } = runDisplayJsInVm(displayJs);
  const api = windowMock.__tvDisplayTest;
  const { bodyEl, stageEl, arabicCol, transCol, arabicFeed, transFeed } = windowMock.__els;

  // Stream a sentence first so we test dynamic re-alignment on existing paragraphs too
  api.handleIncomingSpeech({
    seq: 1,
    arabic: 'اللهم انصر الإسلام وعز المسلمين.',
    translations: { en: 'O Allah, grant victory to Islam and honour the Muslims.' }
  }, true);
  assert(transFeed.children.length >= 1, 'Expected streamed sentence in transFeed');

  // Split Screen + Left (wide 1280px -> scale 0.72)
  windowMock.innerWidth = 1280;
  api.applyScreenMode('split');
  api.applyTextAlign('left');
  assert(!bodyEl.className.includes('screen-mode-trans-only'), 'Expected split screen mode');
  assert(bodyEl.className.includes('tv-align-left'), 'Expected tv-align-left class');
  assert.strictEqual(api.computeAutoLayoutScale(), 0.72);
  assert.strictEqual(windowMock.__cssVars['--tv-layout-scale'], '0.72');
  assert.strictEqual(arabicCol.style.textAlign, 'left');
  assert.strictEqual(transCol.style.textAlign, 'left');
  assert.strictEqual(transFeed.children[0].style.textAlign, 'left');

  // Split Screen + Right (narrow 760px -> scale 0.9)
  windowMock.innerWidth = 760;
  api.applyTextAlign('right');
  assert(bodyEl.className.includes('tv-align-right'));
  assert.strictEqual(api.computeAutoLayoutScale(), 0.9);
  assert.strictEqual(transFeed.children[0].style.textAlign, 'right');

  // Split Screen + Center (wide 1280px -> scale 1)
  windowMock.innerWidth = 1280;
  api.applyTextAlign('center');
  assert(bodyEl.className.includes('tv-align-center'));
  assert.strictEqual(api.computeAutoLayoutScale(), 1);
  assert.strictEqual(transFeed.children[0].style.textAlign, 'center');

  // Translation Only + Left / Right / Center
  api.applyScreenMode('translation-only');
  assert(bodyEl.className.includes('screen-mode-trans-only'));

  api.applyTextAlign('left');
  assert.strictEqual(api.computeAutoLayoutScale(), 0.85);
  assert.strictEqual(windowMock.__cssVars['--tv-layout-scale'], '0.85');
  assert.strictEqual(transFeed.children[0].style.textAlign, 'left');

  windowMock.innerWidth = 760;
  api.applyTextAlign('right');
  assert.strictEqual(api.computeAutoLayoutScale(), 0.95);
  assert.strictEqual(transFeed.children[0].style.textAlign, 'right');

  windowMock.innerWidth = 1280;
  api.applyTextAlign('center');
  assert.strictEqual(api.computeAutoLayoutScale(), 1.08);
  assert.strictEqual(windowMock.__cssVars['--tv-layout-scale'], '1.08');
  assert.strictEqual(transFeed.children[0].style.textAlign, 'center');
  assert.strictEqual(arabicCol.style.display, 'none', 'Translation-only mode must explicitly hide #arabic-col inline');
  assert.strictEqual(transCol.style.width, '100%', 'Translation-only center mode must explicitly size #trans-col to 100%');
  assert.strictEqual(transCol.style.left, '0', 'Translation-only center mode must anchor #trans-col at left:0');

  // Switch back to Split Screen -> MUST restore explicit inline 50% | 50% absolute Smart TV layout & LTR container + RTL feed
  api.applyScreenMode('split');
  assert(bodyEl.className.includes('screen-mode-split') && !bodyEl.className.includes('screen-mode-trans-only'));
  assert.strictEqual(arabicCol.style.display, 'block', 'Split mode must explicitly restore #arabic-col display:block inline (zero flexbox shrinking)');
  assert.strictEqual(arabicCol.style.position, 'absolute', 'Split mode must position #arabic-col absolutely');
  assert.strictEqual(arabicCol.style.left, '0', 'Split mode must anchor #arabic-col at left:0');
  assert.strictEqual(arabicCol.style.width, '50%', 'Split mode must explicitly set #arabic-col width:50%');
  assert.strictEqual(transCol.style.position, 'absolute', 'Split mode must position #trans-col absolutely');
  assert.strictEqual(transCol.style.left, '50%', 'Split mode must anchor #trans-col at left:50%');
  assert.strictEqual(transCol.style.width, '50%', 'Split mode must explicitly set #trans-col width:50%');
  assert.strictEqual(arabicCol.style.direction, 'ltr', '#arabic-col column container must stay direction:ltr for Tizen/WebKit stability');
  assert.strictEqual(arabicFeed.style.direction, 'rtl', '#arabic-feed inner container must hold direction:rtl');
  assert.strictEqual(stageEl.style.width, '100%');
  console.log('  PASS: display.js auto-scaling, alignment, & Smart TV inline split/trans-only enforcement verified');

  // 4. Real-life Soniox multi-frame simulation (interleaved English sermon -> Arabic original -> EN translation)
  const interleavedCommits = [];
  const onCommit = (ev) => {
    if (ev.sessionId === 'test-reallife-stream') interleavedCommits.push(ev);
  };
  sonioxService.on('commit', onCommit);

  const fakeGate = {
    gateKey: 'test-reallife-stream:en',
    sessionId: 'test-reallife-stream',
    lang: 'en',
    subLanguages: new Set(['en']),
    stableTr: '',
    liveTr: '',
    stableOr: '',
    liveOr: '',
    lastSpokenLang: null,
    emitTimer: null,
    ws: null
  };

  // Frame 1: Imam finishes speaking in English
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'Dear brothers and sisters, raise your hands in dua.', language: 'en', translation_status: 'none', is_final: true }
    ]
  });

  // Frame 2: Imam starts fast Arabic Du'a; Soniox emits original(ar) FIRST in its own frame (with full stops)
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'اللهم انصر الإسلام وعز المسلمين. اللهم فك أسر بيت المقدس يا رب العالمين. ', language: 'ar', translation_status: 'original', is_final: true }
    ]
  });

  // Frame 3: Soniox emits translation(en) tokens in the NEXT frame (must NOT split away from Frame 2!)
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'O Allah, grant victory to Islam and honour the Muslims. O Allah, liberate Bayt al-Maqdis, O Lord of the worlds.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });

  // Frame 4: Repetition + Allahu Akbar + concluding dua with full stops & endpoint
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'الله أكبر، يا رحمن يا رحيم، اللهم فك أسر بيت المقدس يا رب العالمين. اللهم بارك لنا في أولادنا.', language: 'ar', translation_status: 'original', is_final: true },
      { text: ' Allahu Akbar, Ya Rahman Ya Rahim, O Allah, liberate Bayt al-Maqdis, O Lord of the worlds. O Allah, bless our children.', language: 'en', translation_status: 'translation', is_final: true },
      { text: '<end>', is_final: true }
    ]
  });

  sonioxService.removeListener('commit', onCommit);
  if (fakeGate.emitTimer) {
    clearTimeout(fakeGate.emitTimer);
    fakeGate.emitTimer = null;
  }
  if (fakeGate.idleFlushTimer) {
    clearTimeout(fakeGate.idleFlushTimer);
    fakeGate.idleFlushTimer = null;
  }

  assert.strictEqual(interleavedCommits.length, 5, `Expected 5 commits (1 English + 4 full-stop Arabic Du'as), got ${interleavedCommits.length}: ${JSON.stringify(interleavedCommits.map(c => c.translated))}`);
  assert.strictEqual(interleavedCommits[0].translated, 'Dear brothers and sisters, raise your hands in dua.');
  assert(
    interleavedCommits[1].arabic.includes('اللهم انصر الإسلام') &&
    interleavedCommits[1].translated.includes('grant victory to Islam'),
    `Expected paired Arabic+English for interleaved frame, got ar="${interleavedCommits[1].arabic}" tr="${interleavedCommits[1].translated}"`
  );
  assert(
    interleavedCommits.some(c => c.translated.includes('Allahu Akbar')),
    'Expected Soniox commit to pass translation through cleanly without overriding Allahu Akbar'
  );

  // Verify custom 99 Names & Takbir dictionary overrides are removed AND Step 2 Soniox config improvements are active
  assert(!fs.existsSync(path.join(ROOT, 'server/services/islamicTerms.js')), 'islamicTerms.js custom dictionary must be removed');
  const defaultCfg = sonioxService.buildConfig('en', 'test-default-cfg');
  assert(!defaultCfg.context.text, 'Soniox config must not inject 99 Names instruction text');
  assert.strictEqual(defaultCfg.max_endpoint_delay_ms, 3000, 'Soniox buildConfig must set max_endpoint_delay_ms=3000');
  assert(
    defaultCfg.context.terms.some(t => t.includes('ربنا اغفر لي ولوالدي وللمؤمنين')),
    'Soniox context.terms must include common Du\'a recognition hints'
  );
  assert(
    !defaultCfg.context.general.some(g => g.key === 'takbir_rule' || g.key === 'names_of_allah'),
    'Soniox context.general must not inject takbir_rule or names_of_allah'
  );
  assert(
    defaultCfg.context.translation_terms.some(t => t.source === 'الله أكبر' && t.target === 'Allahu Akbar'),
    'Soniox GLOSSARY.en must restore original Allahu Akbar mapping'
  );
  console.log('  PASS: Interleaved Soniox frames pair original(ar)+translation(en) by sentence terminators, and Soniox config verified');

  // 4b. Async Arabic-ahead-of-English & short repeated Du'a splitting (must NOT steal remaining Arabic for Card 1!)
  const asyncCommits = [];
  const onAsyncCommit = (ev) => {
    if (ev.sessionId === 'test-async-ar') asyncCommits.push(ev);
  };
  sonioxService.on('commit', onAsyncCommit);

  const asyncGate = {
    gateKey: 'test-async-ar:en',
    sessionId: 'test-async-ar',
    lang: 'en',
    subLanguages: new Set(['en']),
    stableTr: '',
    liveTr: '',
    stableOr: '',
    liveOr: '',
    lastSpokenLang: null,
    emitTimer: null,
    idleFlushTimer: null,
    ws: null
  };

  // Arabic NMT lag simulation: Soniox finalizes ALL 3 full-stop Arabic Du'as FIRST,
  // then English translation finishes Card 1 while Cards 2-3 arrive in next frame!
  sonioxService.handleSonioxMessage(asyncGate, {
    tokens: [
      { text: 'اللهم بارك لنا في أولادنا. اللهم بارك لنا في أزواجنا. اللهم بارك لنا في أزواجنا.', language: 'ar', translation_status: 'original', is_final: true }
    ]
  });
  sonioxService.handleSonioxMessage(asyncGate, {
    tokens: [
      { text: 'O Allah, bless us in our children.', language: 'en', translation_status: 'translation', is_final: true },
      { text: ' O Allah, bless us in our spouses', language: 'en', translation_status: 'translation', is_final: false }
    ]
  });
  sonioxService.handleSonioxMessage(asyncGate, {
    tokens: [
      { text: ' O Allah, bless us in our spouses. O Allah, bless us in our spouses.', language: 'en', translation_status: 'translation', is_final: true },
      { text: '<end>', is_final: true }
    ]
  });

  sonioxService.removeListener('commit', onAsyncCommit);
  if (asyncGate.emitTimer) {
    clearTimeout(asyncGate.emitTimer);
    asyncGate.emitTimer = null;
  }
  if (asyncGate.idleFlushTimer) {
    clearTimeout(asyncGate.idleFlushTimer);
    asyncGate.idleFlushTimer = null;
  }

  assert.strictEqual(asyncCommits.length, 3, `Expected 3 distinct full-stop Du'a cards under NMT lag, got ${asyncCommits.length}: ${JSON.stringify(asyncCommits)}`);
  assert(
    asyncCommits[0].arabic.includes('أولادنا') && !asyncCommits[0].arabic.includes('أزواجنا'),
    `Card 1 must NOT steal Cards 2-3 Arabic when English lags! Got: "${asyncCommits[0].arabic}"`
  );
  assert(
    asyncCommits[1].arabic.includes('أزواجنا') && asyncCommits[2].arabic.includes('أزواجنا'),
    `Repeated Du'a Cards 2 and 3 must both retain their Arabic text! Got Card2="${asyncCommits[1].arabic}", Card3="${asyncCommits[2].arabic}"`
  );
  console.log('  PASS: NMT-lagged Arabic Du\'as split 1-to-1 by sentence terminators with zero stolen Arabic & zero collapsed repetitions');

  // 4c. Real-life VM execution of public/join.js mobile card system with full Khutbah + Jumu'ah Du'a stream
  const joinJsCode = fs.readFileSync(path.join(ROOT, 'public/join.js'), 'utf8');
  const joinEls = {};
  const mkJoinEl = (id, tag) => {
    const el = createFakeElement(tag, id);
    if (tag === 'div' && id === 'manuscript-feed') {
      el.scrollHeight = 500;
      el.scrollTop = 480;
      el.clientHeight = 500;
      el.scrollTo = () => {};
    }
    joinEls[id] = el;
    return el;
  };
  const joinIds = [
    'step1', 'step2', 'step3', 's1-mosque-name', 'btn-join', 'btn-confirm-lang',
    'btn-back', 'btn-open-lang-modal', 'lang-modal', 'btn-close-modal',
    'modal-lang-grid', 'current-lang-name', 'manuscript-feed', 'manuscript-history',
    'live-stream-card', 'manuscript-current', 'live-card-divider', 'live-card-original',
    'listening-indicator', 'listening-status-label', 'jump-latest',
    'mobile-session-banner', 'mobile-session-banner-text',
    'btn-toggle-audio', 'play-pause-icon', 'audio-freq-bars', 'player-title', 'player-subtitle'
  ];
  joinIds.forEach(id => mkJoinEl(id, id === 'manuscript-feed' ? 'main' : 'div'));
  // Patch innerHTML card builder helper for join.js VM DOM mock
  const buildCardMock = (tag) => {
    const card = createFakeElement(tag);
    const origSetInnerHtmlDescriptor = Object.getOwnPropertyDescriptor(card, 'innerHTML');
    let _html = '';
    Object.defineProperty(card, 'innerHTML', {
      get() { return _html; },
      set(val) {
        _html = val;
        card.children = [];
        if (val && val.includes('trans-card-translation')) {
          const head = createFakeElement('div'); head.className = 'trans-card-head';
          const tr = createFakeElement('div'); tr.className = 'trans-card-translation';
          const dv = createFakeElement('div'); dv.className = 'trans-card-divider';
          const or = createFakeElement('div'); or.className = 'trans-card-original';
          card.appendChild(head); card.appendChild(tr); card.appendChild(dv); card.appendChild(or);
        }
      }
    });
    const origQS = card.querySelector.bind(card);
    card.querySelector = (sel) => {
      if (sel.startsWith('.')) {
        const targetCls = sel.slice(1);
        return card.children.find(c => (' ' + (c.className || '') + ' ').includes(' ' + targetCls + ' ')) || null;
      }
      return origQS(sel);
    };
    if (origSetInnerHtmlDescriptor) {}
    return card;
  };
  joinEls.step1.classList = { add() {}, remove() {} };
  joinEls.step2.classList = { add() {}, remove() {} };
  joinEls.step3.classList = { add() {}, remove() {} };
  joinEls['lang-modal'].classList = { add() {}, remove() {} };
  joinEls['audio-freq-bars'].classList = { add() {}, remove() {} };
  const badgeEl = createFakeElement('div');
  const playerBarEl = createFakeElement('footer');
  const joinStorage = {};
  const joinWin = {
    innerWidth: 390,
    location: { protocol: 'http:', host: 'localhost:3000', search: '?session=friday-live&lang=en' },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(joinStorage, k) ? joinStorage[k] : null; },
      setItem(k, v) { joinStorage[k] = String(v); }
    },
    addEventListener() {}
  };
  const joinDoc = {
    hidden: false,
    getElementById(id) { return joinEls[id] || null; },
    createElement(tag) { return buildCardMock(tag); },
    querySelector(sel) {
      if (sel === '.comp-live-badge') return badgeEl;
      if (sel === '.comp-player-bar') return playerBarEl;
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener() {}
  };
  const pendingTimeouts = [];
  const joinCtx = {
    window: joinWin,
    document: joinDoc,
    navigator: { userAgent: 'iPhone Mobile' },
    localStorage: joinWin.localStorage,
    fetch: () => Promise.resolve({ ok: false }),
    setTimeout: (fn) => {
      const id = pendingTimeouts.length + 1;
      pendingTimeouts.push({ id, fn, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const item = pendingTimeouts.find(t => t.id === id);
      if (item) item.cleared = true;
    },
    setInterval: () => 0,
    clearInterval: () => {},
    console: { log() {}, warn() {}, error() {} },
    WebSocket: function MockMobileWS() {
      this.readyState = 1;
      this.send = () => {};
      this.close = () => {};
    }
  };
  let _feedScrollTop = 800;
  joinEls['manuscript-feed'].scrollHeight = 1400;
  joinEls['manuscript-feed'].clientHeight = 600;
  Object.defineProperty(joinEls['manuscript-feed'], 'scrollTop', {
    get() { return _feedScrollTop; },
    set(val) {
      const maxTop = Math.max(0, joinEls['manuscript-feed'].scrollHeight - joinEls['manuscript-feed'].clientHeight);
      _feedScrollTop = Math.max(0, Math.min(Number(val) || 0, maxTop));
    }
  });
  joinEls['manuscript-feed'].scrollTo = ({ top }) => {
    joinEls['manuscript-feed'].scrollTop = top;
    joinEls['manuscript-feed'].dispatchEvent({ type: 'scroll' });
  };
  const flushJoinTimeouts = () => {
    while (pendingTimeouts.length > 0) {
      const t = pendingTimeouts.shift();
      if (!t.cleared && typeof t.fn === 'function') t.fn();
    }
  };
  joinCtx.WebSocket.OPEN = 1;
  joinCtx.WebSocket.CONNECTING = 0;
  joinCtx.WebSocket.CLOSED = 3;
  joinCtx.WebSocket.CLOSING = 2;

  vm.runInNewContext(joinJsCode, joinCtx, { filename: 'public/join.js' });
  const mApi = joinWin.__mobileJoinTest;
  assert(mApi, 'Expected window.__mobileJoinTest exported');

  // 1) English sermon sentence (same original/translation -> divider MUST stay hidden)
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 1, isFinal: true, isReplacement: true,
    originalFull: 'Today we ask Allah to soften our hearts before Him.',
    translatedFull: 'Today we ask Allah to soften our hearts before Him.'
  });

  // 2) Live streaming partial Arabic Du'a -> should show live card with translation on top + Arabic below
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 2, isFinal: false, isReplacement: true,
    originalFull: 'اللهم انصر الإسلام',
    translatedFull: 'O Allah, grant victory to Islam'
  });
  assert.strictEqual(joinEls['live-stream-card'].style.display, 'block');
  assert.strictEqual(joinEls['live-card-divider'].style.display, 'block');
  assert.strictEqual(joinEls['live-card-original'].textContent, 'اللهم انصر الإسلام');

  // 3) Finalize multiple real Jumu'ah Du'a petitions including repetitions
  const duaSamples = [
    { seq: 2, ar: 'اللهم انصر الإسلام وعز المسلمين،', en: 'O Allah, grant victory to Islam and honour the Muslims.' },
    { seq: 3, ar: 'اللهم فك أسر بيت المقدس يا رب العالمين،', en: 'O Allah, liberate Bayt al-Maqdis, O Lord of the worlds.' },
    { seq: 4, ar: 'اللهم فك أسر بيت المقدس يا رب العالمين،', en: 'O Allah, liberate Bayt al-Maqdis, O Lord of the worlds.' },
    { seq: 5, ar: 'اللهم أطعم جائعهم،', en: 'O Allah, feed their hungry.' },
    { seq: 6, ar: 'وآمن خائفهم،', en: 'And grant security to their fearful.' },
    { seq: 7, ar: 'اللهم احفظهم بحفظك يا رب العالمين،', en: 'O Allah, protect them with Your protection, O Lord of the worlds.' },
    { seq: 8, ar: 'اللهم احفظهم بحفظك يا رب العالمين،', en: 'O Allah, protect them with Your protection, O Lord of the worlds.' },
    { seq: 9, ar: 'وصلِّ اللهم وسلِّم وبارك على نبيك محمد.', en: 'And send prayers, peace, and blessings upon Your Prophet Muhammad.' }
  ];
  for (const d of duaSamples) {
    mApi.handleStreamingTokenMobile({
      lang: 'en', seq: d.seq, isFinal: true, isReplacement: true,
      originalFull: d.ar, translatedFull: d.en
    });
  }

  // 4) Start partial for seq 10, then deliver late async update to seq 5 -> must NOT clear seq 10 live card!
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 10, isFinal: false, isReplacement: true,
    originalFull: 'ربنا تقبل منا',
    translatedFull: 'Our Lord, accept from us'
  });
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 5, isFinal: true, isReplacement: true,
    originalFull: 'اللهم أطعم جائعهم،',
    translatedFull: 'O Allah, feed those among them who are hungry.'
  });
  assert.strictEqual(joinEls['live-stream-card'].style.display, 'block', 'Delayed earlier seq finalize must not erase newer seq=10 live card');
  assert.strictEqual(joinEls['manuscript-current'].textContent, 'Our Lord, accept from us');

  const histCards = joinEls['manuscript-history'].children;
  assert.strictEqual(histCards.length, 9, `Expected 9 mobile cards (1 English + 8 Du'as incl. repetitions), got ${histCards.length}`);
  // Card 0 = English Khutbah -> divider hidden
  assert.strictEqual(histCards[0].querySelector('.trans-card-divider').style.display, 'none');
  // Cards 1..8 = Arabic Du'as -> translation on top, divider visible, RTL Arabic below
  assert.strictEqual(histCards[1].querySelector('.trans-card-divider').style.display, 'block');
  assert(histCards[1].querySelector('.trans-card-original').className.includes('arabic-rtl'));
  assert.strictEqual(histCards[2].querySelector('.trans-card-translation').textContent, 'O Allah, liberate Bayt al-Maqdis, O Lord of the worlds.');
  assert.strictEqual(histCards[3].querySelector('.trans-card-translation').textContent, 'O Allah, liberate Bayt al-Maqdis, O Lord of the worlds.');
  console.log('  PASS: Mobile card system renders Khutbah + Jumu\'ah Du\'a cards line-by-line without losing Arabic or collapsing repetitions');

  // 4d. Multi-gate canonical seq unification (3 gates hearing 1 utterance -> SAME seq=1; genuine repetition -> separate seqs)
  const multiCommits = [];
  const onMultiCommit = (ev) => {
    if (ev.sessionId === 'test-multigate-dedup') multiCommits.push(ev);
  };
  sonioxService.on('commit', onMultiCommit);

  const mkGate = (lang) => ({
    gateKey: `test-multigate-dedup:${lang}`,
    sessionId: 'test-multigate-dedup',
    lang,
    subLanguages: new Set([lang]),
    stableTr: '',
    liveTr: '',
    stableOr: '',
    liveOr: '',
    lastSpokenLang: null,
    emitTimer: null,
    ws: null
  });
  const gEn = mkGate('en');
  const gAr = mkGate('ar');
  const gBn = mkGate('bn');

  // Same single phrase heard simultaneously by 3 Soniox gates (en, ar, bn)
  sonioxService.handleSonioxMessage(gEn, {
    tokens: [
      { text: 'أعوذ بالله من الشيطان الرجيم.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'I seek refuge in Allah from the accursed Satan.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });
  // Before gAr finalizes, gAr partial must resolve to canonical seq=1 (NOT seq=2!)
  assert.strictEqual(
    sonioxService.resolvePartialSeq(gAr, 'أعوذ بالله من الشيطان الرجيم', 'أعوذ بالله من الشيطان الرجيم'),
    1,
    'Non-anchor gate partial must align to canonical seq=1 rather than creating orphan seq=2'
  );
  sonioxService.handleSonioxMessage(gAr, {
    tokens: [
      { text: 'أعوذ بالله من الشيطان الرجيم.', language: 'ar', translation_status: 'none', is_final: true }
    ]
  });
  sonioxService.handleSonioxMessage(gBn, {
    tokens: [
      { text: 'أعوذ بالله من الشيطان الرجيم.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'আমি বিতাড়িত শয়তান থেকে আল্লাহর আশ্রয় প্রার্থনা করছি।', language: 'bn', translation_status: 'translation', is_final: true }
    ]
  });

  // Now simulate GENUINE Imam repetition ("اللهم فك أسر بيت المقدس." twice) heard by both en & ar
  sonioxService.handleSonioxMessage(gEn, {
    tokens: [
      { text: 'اللهم فك أسر بيت المقدس.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'O Allah, liberate Bayt al-Maqdis.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });
  sonioxService.handleSonioxMessage(gEn, {
    tokens: [
      { text: 'اللهم فك أسر بيت المقدس.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'O Allah, liberate Bayt al-Maqdis.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });
  sonioxService.handleSonioxMessage(gAr, {
    tokens: [
      { text: 'اللهم فك أسر بيت المقدس.', language: 'ar', translation_status: 'none', is_final: true }
    ]
  });

  sonioxService.removeListener('commit', onMultiCommit);

  const enSeqs = multiCommits.filter(c => c.lang === 'en').map(c => c.seq);
  const arSeqs = multiCommits.filter(c => c.lang === 'ar').map(c => c.seq);
  const bnSeqs = multiCommits.filter(c => c.lang === 'bn').map(c => c.seq);
  assert.deepStrictEqual(enSeqs, [1, 2, 3], `Expected en seqs [1, 2, 3], got ${JSON.stringify(enSeqs)}`);
  assert.deepStrictEqual(arSeqs, [1, 2], `Expected ar seqs [1, 2] aligned with en, got ${JSON.stringify(arSeqs)}`);
  assert.deepStrictEqual(bnSeqs, [1], `Expected bn seq [1] aligned with en, got ${JSON.stringify(bnSeqs)}`);

  // 4e. Single-gate closeGate + finalize/finished echo & gen1->gen2 handoff deduplication
  // Reproduces exact live failure ("بسم الله الرحمن الرحيم" without "." on gate-close, then WITH "." on finalize/gen2)
  const SonioxGateManager = sonioxService.constructor;
  const dedupMgr = new SonioxGateManager('test-api-key-1234567890');
  dedupMgr.activeGates.clear();
  const singleGateFinalized = [];
  dedupMgr.on('sentence_finalized', (ev) => {
    if (ev.sessionId === 'single-close-dedup') singleGateFinalized.push(ev);
  });

  const sentClosePayloads = [];
  const fakeClosingWs = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send(payload) { sentClosePayloads.push(payload); },
    close() {
      this.readyState = WebSocket.CLOSED;
      if (typeof this._onClose === 'function') this._onClose();
    },
    terminate() { this.readyState = WebSocket.CLOSED; },
    once(ev, fn) { if (ev === 'close') this._onClose = fn; }
  };

  const gateGen1 = {
    gateKey: 'single-close-dedup:en',
    sessionId: 'single-close-dedup',
    lang: 'en',
    subLanguages: new Set(['en']),
    generation: ++dedupMgr.gateGenerationCounter,
    ws: fakeClosingWs,
    status: 'open',
    closing: false,
    stableTr: '',
    liveTr: '',
    stableOr: '',
    liveOr: '',
    seq: 0,
    lastSpokenLang: null,
    emitTimer: null,
    keepaliveTimer: null,
    reconnectTimer: null,
    forceTerminationTimer: null
  };
  dedupMgr.activeGates.set(gateGen1.gateKey, gateGen1);

  // Feed non-final live buffers BEFORE inactivity close
  dedupMgr.handleSonioxMessage(gateGen1, {
    tokens: [
      { text: 'بسم الله الرحمن الرحيم', language: 'ar', translation_status: 'original', is_final: false },
      { text: 'In the name of Allah, the Most Gracious, the Most Merciful.', language: 'en', translation_status: 'translation', is_final: false }
    ]
  });

  // Trigger closeGate (commits 'gate-close' unpunctuated live buffer AND sends { type: 'finalize' })
  const closePromise = dedupMgr.closeGate('single-close-dedup', 'en');
  assert.strictEqual(singleGateFinalized.length, 1, 'Expected initial gate-close commit');
  assert.strictEqual(singleGateFinalized[0].seq, 1);

  // Simulate Soniox reply to { type: 'finalize' } BEFORE 300ms close finishes (adds trailing ".")
  dedupMgr.handleSonioxMessage(gateGen1, {
    tokens: [
      { text: 'بسم الله الرحمن الرحيم.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'In the name of Allah, the Most Gracious, the Most Merciful.', language: 'en', translation_status: 'translation', is_final: true }
    ],
    finished: true
  });
  await closePromise;

  // Simulate immediate reconnect / new gate generation (gen 2) on same language 'en' flushing tail overlap (<4.5s)
  const gateGen2 = {
    gateKey: 'single-close-dedup:en',
    sessionId: 'single-close-dedup',
    lang: 'en',
    subLanguages: new Set(['en']),
    generation: ++dedupMgr.gateGenerationCounter,
    ws: null,
    status: 'open',
    closing: false,
    stableTr: '',
    liveTr: '',
    stableOr: '',
    liveOr: '',
    seq: 1,
    lastSpokenLang: null,
    emitTimer: null
  };
  dedupMgr.handleSonioxMessage(gateGen2, {
    tokens: [
      { text: 'بسم الله الرحمن الرحيم.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'In the name of Allah, the Most Gracious, the Most Merciful.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });

  assert(
    singleGateFinalized.every(f => f.seq === 1),
    `Expected all close/finalize/gen2 echoes of same utterance to share seq=1, got ${JSON.stringify(singleGateFinalized.map(f => ({ seq: f.seq, reason: f.reason, ar: f.originalText })))}`
  );

  // Verify gen 2 STILL keeps TWO genuine live repetitions on distinct sequences (seq 2, seq 3)
  dedupMgr.handleSonioxMessage(gateGen2, {
    tokens: [
      { text: 'اللهم فك أسر بيت المقدس.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'O Allah, liberate Bayt al-Maqdis.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });
  dedupMgr.handleSonioxMessage(gateGen2, {
    tokens: [
      { text: 'اللهم فك أسر بيت المقدس.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'O Allah, liberate Bayt al-Maqdis.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });
  const liveRepSeqs = singleGateFinalized
    .filter(f => f.originalText && f.originalText.includes('بيت المقدس'))
    .map(f => f.seq);
  assert.deepStrictEqual(liveRepSeqs, [2, 3], `Genuine sequential repetitions on active gen 2 must stay seqs [2, 3], got ${JSON.stringify(liveRepSeqs)}`);

  // Feed all close/finalize emissions into display.js VM -> MUST produce 1 TV row updated in-place!
  const { windowMock: singleTvWin } = runDisplayJsInVm(displayJs);
  const singleTvApi = singleTvWin.__tvDisplayTest;
  for (const ev of singleGateFinalized.filter(f => f.seq === 1)) {
    singleTvApi.handleStreamingToken({
      lang: 'en',
      seq: ev.seq,
      isReplacement: true,
      isFinal: true,
      originalFull: ev.originalText,
      translatedFull: ev.finalText
    });
  }
  assert.strictEqual(singleTvWin.__els.arabicFeed.children.length, 1, 'TV Arabic column must collapse close+finalize seq=1 into 1 row');
  assert.strictEqual(singleTvWin.__els.transFeed.children.length, 1, 'TV Translation column must collapse close+finalize seq=1 into 1 row');
  assert(singleTvWin.__els.arabicFeed.children[0].textContent.endsWith('.'), 'TV row must upgrade in-place with finalized period');

  // 4f. Mobile join.html / join.js vertical scroll, pause auto-follow, unread Latest badge & click-to-latest
  const joinHtmlContent = fs.readFileSync(path.join(ROOT, 'public/join.html'), 'utf8');
  assert(joinHtmlContent.includes('min-height: 0'), 'join.html #manuscript-feed must include min-height: 0 for flex scrolling');
  assert(joinHtmlContent.includes('touch-action: pan-y'), 'join.html #manuscript-feed must allow touch-action: pan-y');

  flushJoinTimeouts();
  const feedEl = joinEls['manuscript-feed'];
  const jumpBtn = joinEls['jump-latest'];
  feedEl.scrollHeight = 1800;
  feedEl.clientHeight = 600;
  feedEl.scrollTop = 1200; // currently at bottom

  // User scrolls UP (simulate wheel up + scrollTop decrease)
  feedEl.dispatchEvent({ type: 'wheel', deltaY: -120 });
  feedEl.scrollTop = 450;
  feedEl.dispatchEvent({ type: 'scroll' });
  assert.strictEqual(mApi.getScrollState().userScrolledUp, true, 'Scrolling up must pause mobile auto-follow');
  assert.strictEqual(jumpBtn.style.display, 'inline-flex', 'Jump to Latest button must appear when scrolled up');
  assert.strictEqual(jumpBtn.textContent, '↓ Latest');

  // While scrolled up, two new cards + live partial arrive -> must NOT yank scrollTop down AND must increment unread count!
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 11, isFinal: false, isReplacement: true,
    originalFull: 'ربنا آتنا في الدنيا حسنة', translatedFull: 'Our Lord, give us good in this world'
  });
  assert.strictEqual(feedEl.scrollTop, 450, 'Live partial must not pull user back down while scrolled up');

  feedEl.scrollHeight = 2000;
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 11, isFinal: true, isReplacement: true,
    originalFull: 'ربنا آتنا في الدنيا حسنة', translatedFull: 'Our Lord, give us good in this world.'
  });
  feedEl.scrollHeight = 2200;
  mApi.handleStreamingTokenMobile({
    lang: 'en', seq: 12, isFinal: true, isReplacement: true,
    originalFull: 'وفي الآخرة حسنة', translatedFull: 'And good in the Hereafter.'
  });
  assert.strictEqual(feedEl.scrollTop, 450, 'New committed cards must keep user at scrolled-up reading position');
  assert.strictEqual(mApi.getScrollState().unseenNewCards, 2, 'Expected 2 unseen cards counted while scrolled up');
  assert.strictEqual(jumpBtn.textContent, '↓ Latest (2)');

  // Click "↓ Latest (2)" -> jumps smoothly to bottom, resets unread count & hides button
  jumpBtn.dispatchEvent({ type: 'click' });
  flushJoinTimeouts();
  assert.strictEqual(feedEl.scrollTop, 1600, 'Clicking Latest button must scroll back to bottom (scrollHeight - clientHeight)');
  assert.strictEqual(mApi.getScrollState().distanceFromBottom, 0);
  assert.strictEqual(mApi.getScrollState().userScrolledUp, false);
  assert.strictEqual(mApi.getScrollState().unseenNewCards, 0);
  assert.strictEqual(jumpBtn.style.display, 'none');
  console.log('  PASS: Single-gate close/finalize dedup & mobile scroll/Latest button verified');

  // 4g. Audit Plan Acceptance Tests:
  //   - Scenarios A/B/C/D (full-stop-only card policy, zero fragmentation on pauses/commas/tiny stops/flips)
  //   - Step 6 strict same-language seq-merge (two similar short du'as MUST keep distinct seqs!)
  //   - Step 5.3 transient 400 "No audio received" handling
  //   - Step 0 SONIOX_DEBUG_FRAMES ring buffer + WAV/JSON dump
  //   - Step 3 Admin FIR anti-aliasing downsampler + UI DSP controls
  //   - Step 5.1/5.2 broadcastStreamingToken single stringify & never dropping isFinal for slow clients
  //   - Step 5.6 mobile MAX_DOM_CARDS=150 DOM pruning
  {
    const auditMgr = new SonioxGateManager('test-api-key-audit-9876543210');
    auditMgr.activeGates.clear();
    const auditCommits = [];
    auditMgr.on('commit', (ev) => {
      if (ev.sessionId.startsWith('audit-')) auditCommits.push(ev);
    });
    const mkAuditGate = (sid, gen = 1) => ({
      gateKey: `${sid}:en`,
      sessionId: sid,
      lang: 'en',
      subLanguages: new Set(['en']),
      generation: gen,
      commitsInGen: 0,
      stableTr: '',
      liveTr: '',
      stableOr: '',
      liveOr: '',
      lastSpokenLang: null,
      emitTimer: null,
      idleFlushTimer: null,
      ws: null,
      closing: false
    });
    const T = (text, language, translation_status, is_final = true) => ({ text, language, translation_status, is_final });

    // Scenario A: 1 Du'a with 3 <end> pauses, commas inside, 1 final full stop -> 1 card
    auditCommits.length = 0;
    const gA = mkAuditGate('audit-scen-a');
    auditMgr.handleSonioxMessage(gA, { tokens: [T('رب اجعلني مقيم الصلاة', 'ar', 'original'), T('My Lord, make me an establisher of prayer,', 'en', 'translation')] });
    auditMgr.handleSonioxMessage(gA, { tokens: [T('<end>', 'ar', 'none')] });
    auditMgr.handleSonioxMessage(gA, { tokens: [T('ومن ذريتي', 'ar', 'original'), T('and from my descendants,', 'en', 'translation')] });
    auditMgr.handleSonioxMessage(gA, { tokens: [T('<end>', 'ar', 'none')] });
    auditMgr.handleSonioxMessage(gA, { tokens: [T('ربنا وتقبل دعاء.', 'ar', 'original'), T('our Lord, and accept my supplication.', 'en', 'translation')] });
    auditMgr.handleSonioxMessage(gA, { tokens: [T('<end>', 'ar', 'none')] });
    if (gA.idleFlushTimer) clearTimeout(gA.idleFlushTimer);
    assert.strictEqual(auditCommits.length, 1, `Scenario A must produce 1 card, got ${auditCommits.length}`);
    assert(auditCommits[0].arabic.includes('مقيم الصلاة ومن ذريتي ربنا وتقبل دعاء'), `Scenario A Arabic must join cleanly with spaces, got "${auditCommits[0].arabic}"`);

    // Scenario B: 1 long Du'a with commas only (no full stop, no pauses) -> 1 card on idle flush, 0 mid-comma cuts
    auditCommits.length = 0;
    const gB = mkAuditGate('audit-scen-b');
    auditMgr.handleSonioxMessage(gB, {
      tokens: [
        T('ربنا اغفر لي ولوالدي وللمؤمنين يوم يقوم الحساب، ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار', 'ar', 'original'),
        T('Our Lord, forgive me and my parents and the believers on the Day the account is established, our Lord, give us good in this world and good in the Hereafter and protect us from the torment of the Fire', 'en', 'translation')
      ]
    });
    assert.strictEqual(auditCommits.length, 0, 'Scenario B commas must NOT prematurely commit before full stop or idle flush');
    auditMgr.commit(gB, 'idle-flush', false);
    assert.strictEqual(auditCommits.length, 1, 'Scenario B idle flush must emit exactly 1 unified card');

    // Scenario C: Tiny ASR full-stop fragments (< 4 words) merge forward cleanly instead of creating 1-2 word cards
    auditCommits.length = 0;
    const gC = mkAuditGate('audit-scen-c');
    auditMgr.handleSonioxMessage(gC, { tokens: [T('ربي.', 'ar', 'original'), T('My Lord.', 'en', 'translation')] });
    assert.strictEqual(auditCommits.length, 0, 'Tiny 2-word fragment "My Lord." must NOT commit as standalone card');
    auditMgr.handleSonioxMessage(gC, { tokens: [T('من صلاتي ومن ذريتي.', 'ar', 'original'), T('From my prayer and my descendants.', 'en', 'translation')] });
    assert.strictEqual(auditCommits.length, 1, 'Merged fragment + sentence must commit as 1 card');
    assert(auditCommits[0].translated.includes('My Lord.') && auditCommits[0].translated.includes('descendants.'));
    auditMgr.handleSonioxMessage(gC, { tokens: [T('يا ربنا.', 'ar', 'original'), T('O our Lord.', 'en', 'translation')] });
    assert.strictEqual(auditCommits.length, 1, 'Tiny 3-word fragment "O our Lord." must stay buffered for forward merge');
    auditMgr.handleSonioxMessage(gC, { tokens: [T('ربنا اغفر لي ولوالدي وللمؤمنين يوم يقوم الحساب.', 'ar', 'original'), T('Forgive me and my parents and the believers on the Day of Reckoning.', 'en', 'translation')] });
    if (gC.idleFlushTimer) clearTimeout(gC.idleFlushTimer);
    assert.strictEqual(auditCommits.length, 2, 'Short fragment "O our Lord." must merge forward into next sentence -> 2 total full cards, zero tiny cards');
    assert(auditCommits[1].translated.includes('O our Lord.') && auditCommits[1].translated.includes('Day of Reckoning.'));

    // Scenario D: Language flip en -> ar -> en without full stop -> 0 cuts at flip, 1 card on flush
    auditCommits.length = 0;
    const gD = mkAuditGate('audit-scen-d');
    auditMgr.handleSonioxMessage(gD, { tokens: [T('Now let us make dua together and say ameen after every', 'en', 'none')] });
    auditMgr.handleSonioxMessage(gD, { tokens: [T('اللهم اغفر لنا وارحمنا', 'ar', 'original'), T('O Allah forgive us and have mercy on us', 'en', 'translation')] });
    auditMgr.handleSonioxMessage(gD, { tokens: [T('and say ameen', 'en', 'none')] });
    assert.strictEqual(auditCommits.length, 0, 'Scenario D language flips without full stop must NOT force premature cards');
    auditMgr.commit(gD, 'idle-flush', false);
    assert.strictEqual(auditCommits.length, 1, 'Scenario D must flush as 1 single card');

    // Step 6: Strict same-language seq-merge — two DIFFERENT short du'as sharing most words within 1s across gen boundary MUST NOT merge!
    auditCommits.length = 0;
    const gMerge1 = mkAuditGate('audit-strict-merge', 1);
    const gMerge2 = mkAuditGate('audit-strict-merge', 2);
    auditMgr.handleSonioxMessage(gMerge1, {
      tokens: [
        T('اللهم ارحم موتانا وموتى المسلمين.', 'ar', 'original'),
        T('O Allah, have mercy on our deceased and all Muslim deceased.', 'en', 'translation')
      ]
    });
    auditMgr.handleSonioxMessage(gMerge2, {
      tokens: [
        T('اللهم ارحم موتانا وموتى المؤمنين.', 'ar', 'original'),
        T('O Allah, have mercy on our deceased and all believing deceased.', 'en', 'translation')
      ]
    });
    if (gMerge1.idleFlushTimer) clearTimeout(gMerge1.idleFlushTimer);
    if (gMerge2.idleFlushTimer) clearTimeout(gMerge2.idleFlushTimer);
    assert.strictEqual(auditCommits.length, 2);
    assert.notStrictEqual(
      auditCommits[0].seq,
      auditCommits[1].seq,
      'Two different short du\'as sharing words must NEVER overwrite each other under same seq'
    );

    // Step 5.3: 400 "No audio received." closes quietly as transient idle (not unsupported language error)
    const g400 = mkAuditGate('audit-400-transient', 1);
    g400.ws = { close() {} };
    auditMgr.activeGates.set(g400.gateKey, g400);
    auditMgr.handleSonioxMessage(g400, { error_code: 400, error_message: 'No audio received.' });
    assert.strictEqual(g400.status, 'closed');
    assert(!auditMgr.activeGates.has(g400.gateKey), 'Transient 400 idle gate must remove itself cleanly');

    // Step 0: SONIOX_DEBUG_FRAMES ring buffer + WAV/JSON dump
    auditMgr.debugEnabled = true;
    auditMgr.recordDebugPcm('audit-dbg', Buffer.alloc(6400));
    auditMgr.recordDebugFrame('audit-dbg', 'audit-dbg:en', { tokens: [{ text: 'test', is_final: true }] });
    const dbgDir = auditMgr.dumpDebugSession('audit-dbg');
    assert(dbgDir && fs.existsSync(path.join(dbgDir, 'frames.json')), 'Debug dump must create frames.json');
    assert(fs.existsSync(path.join(dbgDir, 'audio.wav')), 'Debug dump must create playable audio.wav');
    const wavHeader = fs.readFileSync(path.join(dbgDir, 'audio.wav')).slice(0, 4).toString('ascii');
    assert.strictEqual(wavHeader, 'RIFF', 'Debug audio.wav must contain valid RIFF WAV header');
    fs.rmSync(dbgDir, { recursive: true, force: true });
    auditMgr.debugEnabled = false;

    // Step 5.1 & 5.2: broadcastStreamingToken pre-serializes once, never drops isFinal, drops partials > 64KB
    const { SessionManager } = require('../server/sessionManager');
    const smBench = new SessionManager();
    await smBench.createSession({ sessionId: 'bench-100', mosqueName: 'Bench Masjid', primaryLanguage: 'en' });
    const fastMsgs = [];
    const slowMsgs = [];
    const slowWs = { readyState: 1, bufferedAmount: 200 * 1024, send: (m) => slowMsgs.push(JSON.parse(m)) };
    smBench.addSubscriber('bench-100', slowWs, { role: 'attendee', language: 'en', clientId: 'slow-1' });
    for (let i = 0; i < 100; i++) {
      smBench.addSubscriber('bench-100', {
        readyState: 1,
        bufferedAmount: 0,
        send: (m) => { if (i === 0) fastMsgs.push(JSON.parse(m)); }
      }, { role: 'attendee', language: 'en', clientId: `fast-${i}` });
    }
    const benchStart = Date.now();
    smBench.broadcastStreamingToken('bench-100', {
      lang: 'en', originalFull: 'بسم الله', translatedFull: 'In the name', isReplacement: true, isFinal: false, seq: 1
    });
    smBench.broadcastStreamingToken('bench-100', {
      lang: 'en', originalFull: 'بسم الله الرحمن الرحيم.', translatedFull: 'In the name of Allah, the Most Gracious, the Most Merciful.', isReplacement: true, isFinal: true, seq: 1
    });
    const benchElapsed = Date.now() - benchStart;
    const fastTokens = fastMsgs.filter(m => m.type === 'STREAMING_TOKEN');
    const slowTokens = slowMsgs.filter(m => m.type === 'STREAMING_TOKEN');
    assert.strictEqual(fastTokens.length, 2, 'Fast attendee must receive both partial and final');
    assert.strictEqual(typeof fastTokens[1].t, 'number', 'Outgoing STREAMING_TOKEN must stamp numeric server timestamp t');
    assert.strictEqual(slowTokens.length, 1, 'Slow client (>64KB buffered) must skip partial but NEVER drop isFinal');
    assert.strictEqual(slowTokens[0].isFinal, true, 'Slow client must still receive finalized card');
    assert(benchElapsed < 100, `100-listener fan-out must stay fast (<100ms), took ${benchElapsed}ms`);

    // Step 3: Admin HTML mic DSP toggle & FIR anti-aliasing downsampler check
    assert(adminHtml.includes('id="chk-mic-dsp"'), 'admin.html must include DSP toggle checkbox');
    assert(adminHtml.includes('id="mic-level-status"'), 'admin.html must include mic level status badge');
    assert(adminHtml.includes('id="mic-health-warning"'), 'admin.html must include mic health warning banner');
    // Test FIR downsampler in isolation: 48kHz -> 16kHz must preserve DC (0.5) & strongly attenuate 14kHz alias!
    const adminJsSrc = fs.readFileSync(path.join(ROOT, 'public/admin.js'), 'utf8');
    const firSrcMatch = adminJsSrc.match(/const firKernelCache[\s\S]*?return output;\n\}/);
    assert(firSrcMatch, 'admin.js must define FIR downsampleTo16kPCM');
    const firSandbox = { Map, Float32Array, Int16Array, Math };
    vm.runInNewContext(`${firSrcMatch[0]}; this.downsampleTo16kPCM = downsampleTo16kPCM;`, firSandbox);
    const dcIn = new Float32Array(4800).fill(0.5);
    const dcOut = firSandbox.downsampleTo16kPCM(dcIn, 48000, 16000);
    assert.strictEqual(dcOut.length, 1600);
    assert(Math.abs(dcOut[800] - Math.round(0.5 * 0x7FFF)) <= 10, 'FIR downsampler must preserve DC gain accurately');
    // 14kHz tone at 48kHz (above 8kHz Nyquist of 16kHz!) must be heavily attenuated (< 15% of full scale)
    const aliasIn = new Float32Array(4800);
    for (let i = 0; i < aliasIn.length; i++) aliasIn[i] = Math.sin(2 * Math.PI * 14000 * (i / 48000));
    const aliasOut = firSandbox.downsampleTo16kPCM(aliasIn, 48000, 16000);
    let maxAlias = 0;
    for (let i = 50; i < aliasOut.length - 50; i++) maxAlias = Math.max(maxAlias, Math.abs(aliasOut[i]) / 0x7FFF);
    assert(maxAlias < 0.15, `FIR anti-alias filter must suppress 14kHz tone before 16kHz decimation (peak=${maxAlias.toFixed(3)})`);

    // Step 5.6: Mobile DOM card pruning (MAX_DOM_CARDS = 150) while preserving segments Map
    for (let seqNum = 20; seqNum < 185; seqNum++) {
      mApi.handleStreamingTokenMobile({
        lang: 'en', seq: seqNum, isFinal: true, isReplacement: true,
        originalFull: `اللهم بارك لنا رقم ${seqNum}.`,
        translatedFull: `O Allah, bless us in sentence number ${seqNum}.`
      });
    }
    assert(joinEls['manuscript-history'].children.length <= 150, `Mobile DOM must prune cards beyond 150, got ${joinEls['manuscript-history'].children.length}`);
    assert(mApi.segments.size >= 165, 'Mobile segments Map must retain full history in memory');

    console.log('  PASS: Audit plan acceptance tests (Scenarios A–D, strict seq-merge, 400 idle, debug WAV, FIR filter, 100-listener fan-out, mobile 150-card cap) verified');
  }

  // Verify admin.js suppresses Web Speech during normal pauses & checks isSonioxDegraded
  const adminJsCode = fs.readFileSync(path.join(ROOT, 'public/admin.js'), 'utf8');
  assert(!adminJsCode.includes('lastSonioxTokenTime < 3500'), 'admin.js must not re-enable Web Speech on 3.5s pause');
  assert(adminJsCode.includes('isSonioxDegraded'), 'admin.js must track SONIOX_STATUS degradation explicitly');

  // Verify TV Display (display.js VM) adopts un-sequenced LIVE_SUBTITLE when STREAMING_TOKEN arrives right after
  const { windowMock: tvDupWin } = runDisplayJsInVm(displayJs);
  const tvDupApi = tvDupWin.__tvDisplayTest;
  tvDupApi.handleIncomingSpeech({
    arabic: 'أعوذ بالله من الشيطان الرجيم',
    translations: { en: 'I seek refuge in Allah from the accursed Satan' }
  }, true);
  tvDupApi.handleStreamingToken({
    lang: 'en',
    seq: 77,
    isReplacement: true,
    isFinal: true,
    originalFull: 'أعوذ بالله من الشيطان الرجيم.',
    translatedFull: 'I seek refuge in Allah from the accursed Satan.'
  });
  assert.strictEqual(tvDupWin.__els.arabicFeed.children.length, 1, 'TV Arabic column must not duplicate LIVE_SUBTITLE + STREAMING_TOKEN');
  assert.strictEqual(tvDupWin.__els.transFeed.children.length, 1, 'TV Translation column must not duplicate LIVE_SUBTITLE + STREAMING_TOKEN');
  console.log('  PASS: Multi-gate 3-stream seq alignment, repetition preservation, & hybrid fallback dedup verified');

  // 5. Live HTTP + WebSocket server test for tvTextAlign, tvScreenMode & mobile attendee WS stream
  const serverProc = fork(path.join(ROOT, 'server/index.js'), [], {
    env: { ...process.env, PORT: String(TEST_PORT), NODE_ENV: 'test' },
    stdio: 'pipe'
  });

  await new Promise(r => setTimeout(r, 2000));
  let createdSessionId = null;
  let tvWs = null;
  let adminWs = null;
  let attendeeWs = null;

  let adminToken = null;
  let authHeaders = {};

  try {
    // Authenticate as Admin first for protected session management endpoints
    const loginRes = await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/auth/login`, {
      pin: process.env.ADMIN_PIN || 'mosq2026'
    });
    assert.strictEqual(loginRes.status, 200, 'Expected admin login to succeed');
    adminToken = loginRes.data.token;
    authHeaders = { Authorization: `Bearer ${adminToken}` };

    // 5a. Verify ZERO default/phantom sessions are auto-created on boot, on /api/session/current, or on stale WS JOIN_ROOM
    const initialSessionsRes = await httpRequest('GET', `http://127.0.0.1:${TEST_PORT}/api/sessions`, null, authHeaders);
    assert.strictEqual(initialSessionsRes.status, 200);
    assert.strictEqual(initialSessionsRes.data.length, 0, 'Server must start with 0 auto-created sessions');

    const emptyCurrentRes = await httpRequest('GET', `http://127.0.0.1:${TEST_PORT}/api/session/current`);
    assert.strictEqual(emptyCurrentRes.status, 404, 'GET /api/session/current must return 404 when no sessions exist');

    const staleWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=myo-youth&role=attendee&lang=en`);
    const staleReply = await new Promise((resolve, reject) => {
      staleWs.on('open', () => {
        staleWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: 'myo-youth', role: 'attendee', language: 'en' }));
      });
      staleWs.on('message', (raw) => resolve(JSON.parse(raw.toString())));
      staleWs.on('error', reject);
    });
    assert.strictEqual(staleReply.type, 'SESSION_NOT_FOUND', 'Stale JOIN_ROOM must return SESSION_NOT_FOUND');
    try { staleWs.close(); } catch (_) {}

    const afterStaleRes = await httpRequest('GET', `http://127.0.0.1:${TEST_PORT}/api/sessions`, null, authHeaders);
    assert.strictEqual(afterStaleRes.data.length, 0, 'Stale WS JOIN_ROOM and /api/session/current must NEVER auto-create sessions');
    console.log('  PASS: Zero phantom/default sessions auto-created on startup, /api/session/current, or stale WS JOIN_ROOM');

    const createRes = await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/session/create`, {
      sessionId: 'align-e2e-test',
      mosqueName: 'Alignment Test Masjid',
      primaryLanguage: 'en'
    }, authHeaders);
    assert.strictEqual(createRes.status, 200);
    createdSessionId = createRes.data.id || createRes.data.sessionId;
    assert(createdSessionId, 'Expected created session ID');
    assert.strictEqual(createRes.data.tvScreenMode, 'split');
    assert.strictEqual(createRes.data.tvTextAlign, 'center');

    const startRes = await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}/start`, {}, authHeaders);
    assert.strictEqual(startRes.status, 200);

    // Check /api/status latency & cardConfig telemetry + browser_mic fallback suppression
    const statusRes = await httpRequest('GET', `http://127.0.0.1:${TEST_PORT}/api/status`);
    assert.strictEqual(statusRes.status, 200);
    assert(statusRes.data && typeof statusRes.data.latency === 'object', '/api/status must expose latency telemetry object');
    assert(statusRes.data.sonioxGates && statusRes.data.sonioxGates.cardConfig, '/api/status must expose sonioxGates.cardConfig');
    assert.strictEqual(statusRes.data.sonioxGates.cardConfig.minWords, 4);
    assert.strictEqual(statusRes.data.sonioxGates.cardConfig.idleFlushMs, 2500);
    assert.strictEqual(statusRes.data.sonioxGates.cardConfig.commitOnEndpoint, false);
    if (statusRes.data && statusRes.data.providers && statusRes.data.providers.sonioxConfigured) {
      await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}/publisher-lease`, {
        active: true,
        leaseDurationMs: 10000
      }, authHeaders);
      const supRes = await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}/inject-text`, {
        text: 'أعوذ بالله من الشيطان الرجيم',
        source: 'browser_mic'
      }, authHeaders);
      assert.strictEqual(supRes.status, 200);
      assert.strictEqual(supRes.data.suppressed, true, 'browser_mic must be suppressed while publisher is active and Soniox is healthy');
    }

    const tvMessages = [];
    tvWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(createdSessionId)}&role=tv&lang=en`);
    await new Promise((resolve, reject) => {
      tvWs.on('open', () => {
        tvWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: createdSessionId, role: 'tv', language: 'en' }));
      });
      tvWs.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        tvMessages.push(msg);
        if (msg.type === 'JOINED_SUCCESS') resolve();
      });
      tvWs.on('error', reject);
    });

    const attMessages = [];
    attendeeWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(createdSessionId)}&role=attendee&lang=en`);
    await new Promise((resolve, reject) => {
      attendeeWs.on('open', () => {
        attendeeWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: createdSessionId, role: 'attendee', language: 'en', deviceType: 'phone' }));
      });
      attendeeWs.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        attMessages.push(msg);
        if (msg.type === 'JOINED_SUCCESS') resolve();
      });
      attendeeWs.on('error', reject);
    });

    const joined = tvMessages.find(m => m.type === 'JOINED_SUCCESS');
    assert.strictEqual(joined.session.tvTextAlign, 'center');
    assert.strictEqual(joined.session.tvScreenMode, 'split');

    // Inject manual Du'a phrase while active and verify mobile attendee receives LIVE_SUBTITLE with both Arabic + English
    const injectRes = await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}/inject-text`, {
      text: 'اللهم بارك لنا في أولادنا'
    }, authHeaders);
    assert.strictEqual(injectRes.status, 200);
    await new Promise(r => setTimeout(r, 400));
    const subMsg = attMessages.find(m => m.type === 'LIVE_SUBTITLE');
    assert(subMsg, 'Mobile attendee WS must receive LIVE_SUBTITLE after live inject-text');
    assert(subMsg.arabic && subMsg.arabic.includes('اللهم بارك'), 'Mobile LIVE_SUBTITLE must carry original Arabic');

    // Update via HTTP POST /api/session/:id/tv-settings
    const postRes = await httpRequest('POST', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}/tv-settings`, {
      tvScreenMode: 'split',
      tvTextAlign: 'left'
    }, authHeaders);
    assert.strictEqual(postRes.status, 200);
    assert.strictEqual(postRes.data.tvTextAlign, 'left');

    await new Promise(r => setTimeout(r, 200));
    let lastSettingsUpdate = [...tvMessages].reverse().find(m => m.type === 'TV_SETTINGS_UPDATE');
    assert(lastSettingsUpdate, 'TV WS should receive TV_SETTINGS_UPDATE after HTTP post');
    assert.strictEqual(lastSettingsUpdate.tvTextAlign, 'left');
    assert.strictEqual(lastSettingsUpdate.tvScreenMode, 'split');

    // Update via Admin WebSocket -> translation-only + right (with signed admin token)
    adminWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(createdSessionId)}&role=admin&lang=en&token=${encodeURIComponent(adminToken)}`);
    await new Promise((resolve, reject) => {
      adminWs.on('open', () => {
        adminWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: createdSessionId, role: 'admin', language: 'en', token: adminToken }));
      });
      adminWs.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'JOINED_SUCCESS') {
          adminWs.send(JSON.stringify({
            type: 'UPDATE_TV_SETTINGS',
            sessionId: createdSessionId,
            tvScreenMode: 'translation-only',
            tvTextAlign: 'right'
          }));
          resolve();
        }
      });
      adminWs.on('error', reject);
    });

    await new Promise(r => setTimeout(r, 250));
    lastSettingsUpdate = [...tvMessages].reverse().find(m => m.type === 'TV_SETTINGS_UPDATE');
    assert(lastSettingsUpdate, 'TV WS should receive TV_SETTINGS_UPDATE from Admin WS');
    assert.strictEqual(lastSettingsUpdate.tvScreenMode, 'translation-only');
    assert.strictEqual(lastSettingsUpdate.tvTextAlign, 'right');

    // Verify GET /api/session/:id/feed includes updated alignment & screen mode
    const feedRes = await httpRequest('GET', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}/feed`);
    assert.strictEqual(feedRes.status, 200);
    assert.strictEqual(feedRes.data.tvScreenMode, 'translation-only');
    assert.strictEqual(feedRes.data.tvTextAlign, 'right');

    // Verify deleting the only session leaves 0 sessions and stale reconnects do NOT resurrect it
    const delRes = await httpRequest('DELETE', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}`, null, authHeaders);
    assert.strictEqual(delRes.status, 200);
    const resurrectWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws?session=${encodeURIComponent(createdSessionId)}&role=tv&lang=en`);
    const resurrectReply = await new Promise((resolve, reject) => {
      resurrectWs.on('open', () => {
        resurrectWs.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId: createdSessionId, role: 'tv', language: 'en' }));
      });
      resurrectWs.on('message', (raw) => resolve(JSON.parse(raw.toString())));
      resurrectWs.on('error', reject);
    });
    assert.strictEqual(resurrectReply.type, 'SESSION_NOT_FOUND', 'Deleted session must NOT be resurrected by WS JOIN_ROOM');
    try { resurrectWs.close(); } catch (_) {}
    const afterDeleteRes = await httpRequest('GET', `http://127.0.0.1:${TEST_PORT}/api/sessions`, null, authHeaders);
    assert.strictEqual(afterDeleteRes.data.length, 0, 'Session list must stay empty after deletion');
    createdSessionId = null;

    console.log('  PASS: Live HTTP + WebSocket tvTextAlign, tvScreenMode, no-resurrection & mobile attendee Du\'a sync verified');
  } finally {
    if (tvWs) try { tvWs.close(); } catch (_) {}
    if (adminWs) try { adminWs.close(); } catch (_) {}
    if (attendeeWs) try { attendeeWs.close(); } catch (_) {}
    if (createdSessionId) {
      try {
        await httpRequest('DELETE', `http://127.0.0.1:${TEST_PORT}/api/session/${createdSessionId}`, null, authHeaders);
      } catch (_) {}
    }
    serverProc.kill();
  }

  console.log('=== ALL REAL-LIFE & TV ALIGNMENT TESTS PASSED ===\n');
  process.exit(0);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
