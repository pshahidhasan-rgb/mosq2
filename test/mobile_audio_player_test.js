/**
 * Automated Verification Suite: Mobile Universal Audio Player & Per-Card Single-Play
 *
 * Tests public/join.js inside a full Node VM with mocked SpeechSynthesis & DOM:
 *  1. Universal Play with no selection plays continuously from Card #1 -> #2 -> #3 -> #4 and stays armed for live Card #5
 *  2. Pause & Resume remembers exact paused card (#2) and continues sequentially
 *  3. Selecting Card #3 highlights ONLY Card #3, updates bottom bar ("Play from Card #3"), and Universal Play starts from #3 -> #4 -> #5
 *  4. Per-card Play button on selected Card #2 plays ONLY Card #2 ONCE and stops cleanly (NEVER advances to #3)
 *  5. Clicking Stop on active single card stops immediately; clicking single-card play during continuous play cleanly preempts with zero stale-utterance race
 *  6. Clear Selection ("From #1") and toggling selection on the same card both reset back to Card #1 cleanly
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

function createFakeEl(id, tag = 'div') {
  const attrs = {};
  const listeners = {};
  const el = {
    id: id || '',
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    style: {},
    children: [],
    parentNode: null,
    scrollTop: 0,
    scrollHeight: 800,
    clientHeight: 600,
    get firstElementChild() { return this.children[0] || null; },
    classList: {
      add(c) {
        const parts = String(el.className || '').split(/\s+/).filter(Boolean);
        if (!parts.includes(c)) parts.push(c);
        el.className = parts.join(' ');
      },
      remove(c) {
        const parts = String(el.className || '').split(/\s+/).filter(Boolean).filter(x => x !== c);
        el.className = parts.join(' ');
      },
      contains(c) {
        return String(el.className || '').split(/\s+/).includes(c);
      }
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    appendChild(child) {
      child.parentNode = el;
      el.children.push(child);
      return child;
    },
    removeChild(child) {
      const i = el.children.indexOf(child);
      if (i !== -1) el.children.splice(i, 1);
      child.parentNode = null;
      return child;
    },
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    click(evt = {}) {
      (listeners.click || []).forEach(fn => fn(evt));
    },
    scrollIntoView() {},
    querySelector(sel) {
      if (!sel.startsWith('.')) return null;
      const cls = sel.slice(1);
      const search = (node) => {
        for (const c of node.children || []) {
          if (String(c.className || '').split(/\s+/).includes(cls)) return c;
          const nested = search(c);
          if (nested) return nested;
        }
        return null;
      };
      return search(el);
    },
    querySelectorAll() { return []; }
  };

  let _innerHTML = '';
  Object.defineProperty(el, 'innerHTML', {
    get() { return _innerHTML; },
    set(val) {
      _innerHTML = String(val || '');
      el.children = [];
      if (_innerHTML.includes('trans-card-translation')) {
        const head = createFakeEl('', 'div'); head.className = 'trans-card-head';
        const headLeft = createFakeEl('', 'div'); headLeft.className = 'trans-card-head-left';
        const num = createFakeEl('', 'span'); num.className = 'trans-card-num';
        const pill = createFakeEl('', 'span'); pill.className = 'card-playing-pill';
        const btn = createFakeEl('', 'button'); btn.className = 'btn-card-play';
        headLeft.appendChild(num);
        headLeft.appendChild(pill);
        head.appendChild(headLeft);
        head.appendChild(btn);
        const tr = createFakeEl('', 'div'); tr.className = 'trans-card-translation';
        const dv = createFakeEl('', 'div'); dv.className = 'trans-card-divider';
        const or = createFakeEl('', 'div'); or.className = 'trans-card-original';
        el.appendChild(head);
        el.appendChild(tr);
        el.appendChild(dv);
        el.appendChild(or);
      }
    }
  });
  return el;
}

function run() {
  console.log('\n=== Mobile Universal & Per-Card Audio Player Verification ===');

  const joinJs = fs.readFileSync(path.join(ROOT, 'public/join.js'), 'utf8');
  const ids = [
    'step1', 'step2', 'step3', 's1-mosque-name', 'btn-join', 'btn-confirm-lang',
    'btn-back', 'btn-open-lang-modal', 'lang-modal', 'btn-close-modal',
    'modal-lang-grid', 'current-lang-name', 'manuscript-feed', 'manuscript-history',
    'live-stream-card', 'manuscript-current', 'live-card-divider', 'live-card-original',
    'listening-indicator', 'listening-status-label', 'jump-latest',
    'mobile-session-banner', 'mobile-session-banner-text',
    'btn-toggle-audio', 'btn-clear-selection', 'play-pause-icon',
    'audio-freq-bars', 'player-title', 'player-subtitle'
  ];
  const els = {};
  ids.forEach(id => { els[id] = createFakeEl(id, id === 'manuscript-feed' ? 'main' : 'div'); });
  const playerBar = createFakeEl('universal-player-bar', 'footer');
  const liveBadge = createFakeEl('', 'div');

  const spokenHistory = [];
  let activeUtterance = null;
  let cancelCount = 0;

  function MockUtterance(text) {
    this.text = text;
    this.lang = '';
    this.voice = null;
    this.rate = 1;
    this.pitch = 1;
    this.volume = 1;
    this.onend = null;
    this.onerror = null;
  }

  const speechSynthesisMock = {
    speaking: false,
    paused: false,
    getVoices() {
      return [
        { name: 'Daniel', lang: 'en-GB' },
        { name: 'Salman', lang: 'ur-PK' },
        { name: 'Tarik', lang: 'ar-SA' }
      ];
    },
    resume() { this.paused = false; },
    cancel() {
      cancelCount++;
      this.speaking = false;
      const prev = activeUtterance;
      activeUtterance = null;
      if (prev && typeof prev.onerror === 'function') {
        prev.onerror({ error: 'canceled' });
      }
    },
    speak(u) {
      this.speaking = true;
      activeUtterance = u;
      spokenHistory.push({ text: u.text, lang: u.lang });
    },
    finishCurrent() {
      const u = activeUtterance;
      activeUtterance = null;
      this.speaking = false;
      if (u && typeof u.onend === 'function') u.onend();
    }
  };

  const pendingTimers = [];
  let nextTimerId = 1;
  const flushTimers = () => {
    const batch = pendingTimers.splice(0, pendingTimers.length);
    for (const t of batch) {
      if (!t.cleared && typeof t.fn === 'function') t.fn();
    }
  };

  const storage = {};
  const win = {
    innerWidth: 390,
    location: { protocol: 'http:', host: 'localhost:3000', search: '?session=audio-test&lang=en' },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
      setItem(k, v) { storage[k] = String(v); }
    },
    speechSynthesis: speechSynthesisMock,
    SpeechSynthesisUtterance: MockUtterance,
    addEventListener() {}
  };

  const doc = {
    hidden: false,
    getElementById(id) { return els[id] || null; },
    createElement(tag) { return createFakeEl('', tag); },
    querySelector(sel) {
      if (sel === '.comp-player-bar') return playerBar;
      if (sel === '.comp-live-badge') return liveBadge;
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener() {}
  };

  const ctx = {
    window: win,
    document: doc,
    navigator: { userAgent: 'iPhone Mobile' },
    localStorage: win.localStorage,
    speechSynthesis: speechSynthesisMock,
    SpeechSynthesisUtterance: MockUtterance,
    fetch: () => Promise.resolve({ ok: false }),
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      // Only enqueue short advance timers (<1000ms), ignore long watchdog timers during fast unit flushes
      if ((ms || 0) < 1000) {
        pendingTimers.push({ id, fn, cleared: false });
      }
      return id;
    },
    clearTimeout: (id) => {
      const item = pendingTimers.find(t => t.id === id);
      if (item) item.cleared = true;
    },
    setInterval: () => 0,
    clearInterval: () => {},
    console: { log() {}, warn() {}, error() {} },
    WebSocket: function MockWS() {
      this.readyState = 1;
      this.send = () => {};
      this.close = () => {};
    }
  };
  ctx.WebSocket.OPEN = 1;
  ctx.WebSocket.CONNECTING = 0;
  ctx.WebSocket.CLOSED = 3;
  ctx.WebSocket.CLOSING = 2;

  vm.runInNewContext(joinJs, ctx, { filename: 'public/join.js' });
  const api = win.__mobileJoinTest;
  assert(api, 'Expected window.__mobileJoinTest');

  // Seed 4 finalized sermon cards
  const seedCards = [
    { seq: 1, arabic: 'الحمد لله رب العالمين', translatedFull: 'First sentence praise Allah.', lang: 'en', isFinal: true },
    { seq: 2, arabic: 'الرحمن الرحيم', translatedFull: 'Second sentence the Most Merciful.', lang: 'en', isFinal: true },
    { seq: 3, arabic: 'مالك يوم الدين', translatedFull: 'Third sentence Master of the Day.', lang: 'en', isFinal: true },
    { seq: 4, arabic: 'إياك نعبد وإياك نستعين', translatedFull: 'Fourth sentence You alone we worship.', lang: 'en', isFinal: true }
  ];
  seedCards.forEach(c => api.commitSentence(c));
  assert.strictEqual(els['manuscript-history'].children.length, 4, 'Expected 4 rendered cards');
  assert(els['player-title'].textContent.includes('Listen from Start'), 'Default bar should prompt Listen from Start');

  // 1. Universal Play with NO card selected -> starts from Card #1 and plays sequentially #1 -> #2 -> #3 -> #4
  api.toggleUniversalAudio();
  assert.strictEqual(api.getAudioState().playbackMode, 'continuous');
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_1');
  assert.strictEqual(spokenHistory[spokenHistory.length - 1].text, 'First sentence praise Allah.');
  assert.strictEqual(els['play-pause-icon'].textContent, '⏸');

  speechSynthesisMock.finishCurrent();
  flushTimers();
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_2');
  assert.strictEqual(spokenHistory[spokenHistory.length - 1].text, 'Second sentence the Most Merciful.');

  // Pause mid-way on Card #2 -> resumes right on Card #2
  api.toggleUniversalAudio();
  assert.strictEqual(api.getAudioState().playbackMode, 'idle');
  assert.strictEqual(api.getAudioState().pausedResumeKey, 'seq_2');
  assert(els['player-title'].textContent.includes('Paused at Card #2'), 'Expected Paused at Card #2 title');

  api.toggleUniversalAudio();
  assert.strictEqual(api.getAudioState().playbackMode, 'continuous');
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_2', 'Resume must pick up at Card #2');

  // Finish #2 -> #3 -> #4 -> Caught up live
  speechSynthesisMock.finishCurrent(); flushTimers();
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_3');
  speechSynthesisMock.finishCurrent(); flushTimers();
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_4');
  speechSynthesisMock.finishCurrent(); flushTimers();
  assert.strictEqual(api.getAudioState().playbackMode, 'continuous', 'Must remain armed in live continuous mode');
  assert.strictEqual(api.getAudioState().currentPlayingKey, null);
  assert(els['player-title'].textContent.includes('Listening Live'));

  // Brand-new live Card #5 arrives while armed -> speaks automatically!
  api.commitSentence({ seq: 5, arabic: 'اهدنا الصراط المستقيم', translatedFull: 'Fifth live sentence guide us.', lang: 'en', isFinal: true });
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_5', 'Live incoming Card #5 must auto-play when armed');
  assert.strictEqual(spokenHistory[spokenHistory.length - 1].text, 'Fifth live sentence guide us.');
  console.log('  PASS: Universal Play plays from Card #1 sequentially, pauses/resumes cleanly, & auto-plays live incoming cards');

  // 2. Stop playback -> Select Card #3 -> Universal Play starts from Card #3 -> #4 -> #5
  api.toggleUniversalAudio();
  api.selectCard('seq_3');
  assert.strictEqual(api.getAudioState().selectedCardKey, 'seq_3');
  assert(els['manuscript-history'].children[2].classList.contains('selected'), 'Card #3 must have .selected class');
  assert(!els['manuscript-history'].children[0].classList.contains('selected'), 'Card #1 must NOT have .selected class');
  assert(els['player-title'].textContent.includes('Play from Card #3'), 'Bottom bar must show Play from Card #3');
  assert.strictEqual(els['btn-clear-selection'].style.display, 'inline-flex', 'From #1 reset button must show when Card #3 selected');

  const countBeforeSelectedPlay = spokenHistory.length;
  api.toggleUniversalAudio();
  assert.strictEqual(api.getAudioState().playbackMode, 'continuous');
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_3', 'Universal Play must start from selected Card #3');
  assert.strictEqual(spokenHistory[countBeforeSelectedPlay].text, 'Third sentence Master of the Day.');
  speechSynthesisMock.finishCurrent(); flushTimers();
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_4', 'Universal Play from selected card must continue to Card #4');
  console.log('  PASS: Selecting a specific card makes Universal Play start from that card and continue forward');

  // 3. Per-card Play Button plays ONLY that single card ONCE and stops (even when preempting continuous playback!)
  const countBeforeSingle = spokenHistory.length;
  api.playSingleCard('seq_2');
  flushTimers(); // flush 45ms cancel-yield when preempting active speech
  assert.strictEqual(api.getAudioState().playbackMode, 'single');
  assert.strictEqual(api.getAudioState().selectedCardKey, 'seq_2');
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_2');
  assert.strictEqual(spokenHistory[countBeforeSingle].text, 'Second sentence the Most Merciful.');
  assert(els['player-title'].textContent.includes('Playing Card #2 (Once)'));
  const card2PlayBtn = els['manuscript-history'].children[1].querySelector('.btn-card-play');
  assert.strictEqual(card2PlayBtn.textContent, '⏹ Stop', 'Selected card play button must show Stop while playing');

  // Finish Card #2 -> MUST STOP and NEVER advance to Card #3!
  speechSynthesisMock.finishCurrent();
  flushTimers();
  assert.strictEqual(api.getAudioState().playbackMode, 'idle', 'Single-card playback must stop after playing once');
  assert.strictEqual(api.getAudioState().currentPlayingKey, null);
  assert.strictEqual(spokenHistory.length, countBeforeSingle + 1, 'Single-card playback must NOT play Card #3');
  assert.strictEqual(card2PlayBtn.textContent, '▶ Play card', 'Card play button must reset after finishing');

  // Clicking single-card button twice stops immediately
  api.playSingleCard('seq_2');
  assert.strictEqual(api.getAudioState().playbackMode, 'single');
  api.playSingleCard('seq_2');
  assert.strictEqual(api.getAudioState().playbackMode, 'idle');
  console.log('  PASS: Per-card Play button plays ONLY that card once, stops cleanly, and supports instant Stop toggle');

  // 4. Clear Selection ("From #1") resets Universal Play back to Card #1
  api.clearCardSelection();
  assert.strictEqual(api.getAudioState().selectedCardKey, null);
  assert.strictEqual(els['btn-clear-selection'].style.display, 'none');
  api.toggleUniversalAudio();
  assert.strictEqual(api.getAudioState().currentPlayingKey, 'seq_1', 'After clearing selection, Universal Play starts from Card #1 again');
  api.stopPlayback();

  // Tapping already-selected card deselects it
  api.selectCard('seq_4');
  assert.strictEqual(api.getAudioState().selectedCardKey, 'seq_4');
  api.selectCard('seq_4');
  assert.strictEqual(api.getAudioState().selectedCardKey, null);
  console.log('  PASS: Clear selection and re-tap deselect both cleanly reset Universal Play to Card #1');

  console.log('=== ALL MOBILE UNIVERSAL & PER-CARD AUDIO TESTS PASSED ===\n');
}

run();
