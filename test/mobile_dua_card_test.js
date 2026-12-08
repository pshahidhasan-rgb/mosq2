/**
 * Verification Suite:
 *  1. Bilingual English + Arabic hints on Soniox
 *  2. Fast continuous Arabic Du'a petition-by-petition commits (repetitions kept separate)
 *  3. Mid-stream English Khutbah -> Arabic Du'a transition flush
 *  4. sessionManager sends originalFull & originalChunk to mobile attendees
 *  5. join.html / join.js real-time card layout & script validity
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { SessionManager } = require('../server/sessionManager');
const sonioxService = require('../server/services/sonioxService');

const ROOT = path.join(__dirname, '..');

async function run() {
  console.log('\n=== Mobile Du\'a Card System & Real-Time Segmentation Verification ===');

  // 1. Check join.js JS syntax validity
  execSync(`node --check "${path.join(ROOT, 'public/join.js')}"`);
  console.log('  PASS: public/join.js syntax valid');

  // 2. Bilingual hints for English Khutbah + Arabic Du'a
  sonioxService.setSourceLanguage('test-bilingual-sess', 'en');
  assert.deepStrictEqual(sonioxService.getSourceLanguageHints('test-bilingual-sess'), ['en', 'ar']);
  sonioxService.setSourceLanguage('test-bilingual-sess', 'ar');
  assert.deepStrictEqual(sonioxService.getSourceLanguageHints('test-bilingual-sess'), ['ar']);
  sonioxService.setSourceLanguage('test-bilingual-sess', 'auto');
  assert.deepStrictEqual(sonioxService.getSourceLanguageHints('test-bilingual-sess'), ['ar', 'en']);
  console.log('  PASS: Bilingual ["en", "ar"] hints configured for English Khutbah + Arabic Du\'a');

  // 3. Full-stop Du'a card splitting (commas stay in one card; full stops create new cards; repetitions preserved)
  const commits = [];
  const listener = (ev) => {
    if (ev.sessionId === 'test-dua-sess') commits.push(ev);
  };
  sonioxService.on('commit', listener);

  const fakeGate = {
    gateKey: 'test-dua-sess:en',
    sessionId: 'test-dua-sess',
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

  // First simulate English sermon sentence ending in full stop, followed by 3 full-stop Arabic Du'a sentences (incl. repetition)
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'Let us now raise our hands in dua.', language: 'en', translation_status: 'none', is_final: true },
      { text: 'اللهم انصر الإسلام وعز المسلمين. اللهم فك أسر بيت المقدس يا رب العالمين. اللهم فك أسر بيت المقدس يا رب العالمين.', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'O Allah, grant victory to Islam and honour the Muslims. O Allah, liberate Bayt al-Maqdis, O Lord of the worlds. O Allah, liberate Bayt al-Maqdis, O Lord of the worlds.', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });

  // Verify comma-only Du'a does NOT prematurely split into multiple cards
  const commaCommitsBefore = commits.length;
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'ربنا اغفر لي ولوالدي وللمؤمنين، ربنا آتنا في الدنيا حسنة،', language: 'ar', translation_status: 'original', is_final: true },
      { text: 'Our Lord, forgive me and my parents and the believers, our Lord, give us good in this world,', language: 'en', translation_status: 'translation', is_final: true }
    ]
  });
  assert.strictEqual(commits.length, commaCommitsBefore, 'Commas without full stop must NOT create a new card');

  sonioxService.removeListener('commit', listener);
  if (fakeGate.emitTimer) {
    clearTimeout(fakeGate.emitTimer);
    fakeGate.emitTimer = null;
  }
  if (fakeGate.idleFlushTimer) {
    clearTimeout(fakeGate.idleFlushTimer);
    fakeGate.idleFlushTimer = null;
  }

  // Should produce:
  // Commit 0: English transition sentence ("Let us now raise our hands in dua.")
  // Commit 1: "O Allah, grant victory to Islam and honour the Muslims." (with Arabic 1)
  // Commit 2: "O Allah, liberate Bayt al-Maqdis, O Lord of the worlds." (with Arabic 2)
  // Commit 3: "O Allah, liberate Bayt al-Maqdis, O Lord of the worlds." (with Arabic 3, repetition preserved!)
  assert.strictEqual(commits.length, 4, `Expected 4 separate card commits (1 English + 3 full-stop Du'as incl. repetition), got ${commits.length}: ${JSON.stringify(commits.map(c => c.translated))}`);
  assert.strictEqual(commits[0].translated, 'Let us now raise our hands in dua.');
  assert(commits[1].translated.includes('grant victory to Islam') && commits[1].arabic.includes('اللهم انصر الإسلام'));
  assert(commits[2].translated.includes('liberate Bayt al-Maqdis') && commits[2].translated.includes('O Lord of the worlds'));
  assert(commits[3].translated.includes('liberate Bayt al-Maqdis') && commits[3].translated.includes('O Lord of the worlds'));
  console.log('  PASS: Full-stop Arabic Du\'a split card-by-card with commas kept together, repetitions & aligned Arabic preserved');

  // 4. SessionManager sends originalFull & originalChunk to mobile attendees
  const sm = new SessionManager();
  await sm.createSession({ sessionId: 'mob-test', mosqueName: 'Test Mosque', primaryLanguage: 'en' });
  const received = [];
  const fakeWs = {
    readyState: 1,
    bufferedAmount: 0,
    send: (msg) => received.push(JSON.parse(msg))
  };
  sm.addSubscriber('mob-test', fakeWs, { role: 'attendee', language: 'en', clientId: 'c1', deviceType: 'phone' });
  sm.broadcastStreamingToken('mob-test', {
    lang: 'en',
    translatedChunk: '',
    originalChunk: '',
    originalFull: 'اللهم بارك لنا في أولادنا',
    translatedFull: 'O Allah, bless our children.',
    isReplacement: true,
    isFinal: true,
    seq: 1,
    timestamp: new Date().toISOString()
  });

  const tokenMsg = received.find(m => m.type === 'STREAMING_TOKEN');
  assert(tokenMsg, 'Attendee must receive STREAMING_TOKEN');
  assert.strictEqual(tokenMsg.originalFull, 'اللهم بارك لنا في أولادنا');
  assert.strictEqual(tokenMsg.translatedFull, 'O Allah, bless our children.');
  console.log('  PASS: SessionManager forwards originalFull + translatedFull to mobile attendees');

  // 5. Check HTML/CSS card elements & hidden audio bar
  const joinHtml = fs.readFileSync(path.join(ROOT, 'public/join.html'), 'utf8');
  assert(joinHtml.includes('class="trans-card live-card"'), 'join.html must include live card element');
  assert(joinHtml.includes('.trans-card-translation'), 'join.html must define .trans-card-translation');
  assert(joinHtml.includes('.trans-card-divider'), 'join.html must define .trans-card-divider');
  assert(joinHtml.includes('.trans-card-original'), 'join.html must define .trans-card-original');
  assert(joinHtml.includes('<footer class="comp-player-bar" hidden aria-hidden="true" style="display: none;">'), 'join.html must keep audio bar hidden from mobile UI');
  assert(joinHtml.includes('display: none !important;'), 'join.html CSS must force-hide .comp-player-bar');
  assert(joinHtml.includes('id="btn-toggle-audio"'), 'join.html must preserve #btn-toggle-audio for future use');
  assert(!joinHtml.includes('Audio off') && !joinHtml.includes('Tap play to stream audio') && !joinHtml.includes('earbuds') && !joinHtml.includes('Translations and audio'), 'join.html must not show audio/earbud UI text');
  console.log('  PASS: Mobile card UI markup, CSS, and hidden audio bar verified');

  console.log('=== ALL MOBILE DU\'A CARD TESTS PASSED ===\n');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
