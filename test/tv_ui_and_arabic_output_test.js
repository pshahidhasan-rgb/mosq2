/**
 * Regression Tests:
 * 1. TV status badge (#stage-status-banner) moved to top-left header (no transcript overlap)
 * 2. Boot connecting overlay (#boot-msg / "Connecting to Live TV Display") completely removed
 * 3. Arabic ('ar') supported as an output/translation language across UI & backend
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function run() {
  console.log('\n=== TV UI & Arabic Output Language Verification ===');

  const displayHtml = fs.readFileSync(path.join(ROOT, 'public/display.html'), 'utf8');
  const displayJs = fs.readFileSync(path.join(ROOT, 'public/display.js'), 'utf8');
  const adminHtml = fs.readFileSync(path.join(ROOT, 'public/admin.html'), 'utf8');
  const joinHtml = fs.readFileSync(path.join(ROOT, 'public/join.html'), 'utf8');
  const joinJs = fs.readFileSync(path.join(ROOT, 'public/join.js'), 'utf8');
  const serverIndex = fs.readFileSync(path.join(ROOT, 'server/index.js'), 'utf8');

  // 1. Connecting to Live TV Display completely removed
  assert(!displayHtml.includes('id="boot-msg"'), 'display.html must not contain #boot-msg');
  assert(!displayHtml.includes('Connecting to Live TV Display'), 'display.html must not contain "Connecting to Live TV Display"');
  assert(!displayJs.includes('bootMsgEl'), 'display.js must not reference bootMsgEl');
  console.log('  PASS: #boot-msg and "Connecting to Live TV Display" completely removed');

  // 2. Status banner sits inside #topbar .left-status-wrapper (top-left), not fixed over stage
  const topbarMatch = displayHtml.match(/<header id="topbar">[\s\S]*?<\/header>/);
  assert(topbarMatch, 'display.html must contain #topbar');
  assert(topbarMatch[0].includes('class="left-status-wrapper"'), '#topbar must contain .left-status-wrapper');
  assert(topbarMatch[0].includes('id="stage-status-banner"'), '#stage-status-banner must be inside #topbar top-left slot');
  assert(!displayHtml.includes('top: 84px'), '#stage-status-banner must not float at top: 84px over transcript stage');
  console.log('  PASS: #stage-status-banner positioned cleanly in top-left #topbar');

  // 3. Arabic output option present in Admin, Display, Join, and Server
  const tvTargetSelectMatch = adminHtml.match(/<select id="admin-tv-target-lang"[\s\S]*?<\/select>/);
  assert(tvTargetSelectMatch && tvTargetSelectMatch[0].includes('value="ar"'), 'admin-tv-target-lang must include Arabic (ar)');
  const newPrimarySelectMatch = adminHtml.match(/<select id="new-primary-lang"[\s\S]*?<\/select>/);
  assert(newPrimarySelectMatch && newPrimarySelectMatch[0].includes('value="ar"'), 'new-primary-lang must include Arabic (ar)');
  assert(/VALID_LANGS\s*=\s*\[[^\]]*'ar'/.test(displayJs), 'display.js VALID_LANGS must include ar');
  assert(joinHtml.includes('data-lang="ar"'), 'join.html must include Arabic option');
  assert(/code:\s*'ar'/.test(joinJs), 'join.js LANGUAGES must include Arabic');
  assert(/targetLanguages\s*=\s*\[[^\]]*'ar'/.test(serverIndex), 'server/index.js targetLanguages must include ar');
  console.log('  PASS: Arabic (ar) added to all output/translation language selectors and pipelines');

  // 4. Soniox passthrough for same-language spoken tokens (translation_status === 'none' && t.language === gate.lang)
  const sonioxService = require('../server/services/sonioxService');
  const fakeGate = {
    gateKey: 'test-ar:ar',
    sessionId: 'test-ar',
    lang: 'ar',
    subLanguages: new Set(['ar']),
    stableTr: '',
    liveTr: '',
    stableOr: '',
    liveOr: '',
    emitTimer: null,
    ws: null
  };
  let emittedFinal = null;
  sonioxService.once('token_stream', (ev) => {
    if (ev.sessionId === 'test-ar' && ev.isFinal) emittedFinal = ev;
  });
  sonioxService.handleSonioxMessage(fakeGate, {
    tokens: [
      { text: 'الحمد لله رب العالمين.', language: 'ar', translation_status: 'none', is_final: true }
    ]
  });
  assert(emittedFinal, 'Same-language passthrough token with sentence punctuation must emit final token_stream');
  assert.strictEqual(emittedFinal.translatedFull, 'الحمد لله رب العالمين.');
  console.log('  PASS: Soniox passthrough handles same-language Arabic output');

  console.log('=== ALL CHECKS PASSED ===\n');
}

run();
