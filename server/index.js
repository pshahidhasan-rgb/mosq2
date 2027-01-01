/**
 * NoorPath - Live Khutbah Translation, TV Display, and Earbuds System
 * Core Server & WebSocket Engine
 */

require('dotenv').config();
const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');

const QRCode = require('qrcode');
const { SessionManager } = require('./sessionManager');
const { STTService } = require('./services/sttService');
const { TranslationService, hasArabicScript, isRawArabicLeak } = require('./services/translationService');
const { TTSService } = require('./services/ttsService');
const { QuranAIDetector } = require('./services/quranAiDetector');
const { ScriptureDetector } = require('./services/scriptureDetector');
const { ScriptureCommentaryService } = require('./services/scriptureCommentaryService');
const { LlmGateway } = require('./services/llmGateway');
const { SubscriptionService } = require('./services/subscriptionService');
const { AffiliateService } = require('./services/affiliateService');
const { GeoService } = require('./services/geoService');
const { WebSearchService } = require('./services/webSearchService');
const { IslamicLibraryService } = require('./services/islamicLibraryService');
const { IslamicAiService } = require('./services/islamicAiService');
const authService = require('./services/authService');

const PORT = process.env.PORT || 3000;
const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const wss = new WebSocketServer({ server, perMessageDeflate: false });

// Middleware
app.use(cors());
app.use(express.json({ limit: '8mb' }));
app.use(express.text({ type: 'text/plain', limit: '64kb' }));

// Prevent aggressive Smart TV browsers (Samsung Tizen, LG webOS) from serving stale HTML/JS/API responses
app.use((req, res, next) => {
  if (
    req.path.startsWith('/api/') ||
    req.path === '/tv' ||
    req.path === '/display' ||
    req.path.endsWith('.html') ||
    req.path.endsWith('.js')
  ) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

app.use(express.static(path.join(__dirname, '../public')));

// Smart TV friendly vanity routes
app.get(['/tv', '/display'], (req, res) => {
  res.sendFile(path.join(__dirname, '../public/display.html'));
});

// Clean mobile join route (web fallback + Universal Links / App Links entry)
app.get('/join', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/join.html'));
});

// Self-service Affiliate Partner Portal vanity route
app.get('/affiliate', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/affiliate.html'));
});

// Short mosque join route (web fallback + Universal Links / App Links entry)
app.get('/s/:id', (req, res) => {
  const id = encodeURIComponent(req.params.id || '');
  const lang = req.query && req.query.lang ? `&lang=${encodeURIComponent(String(req.query.lang))}` : '';
  res.redirect(`/join.html?session=${id}${lang}`);
});

// iOS Universal Links (Apple App Site Association) for zero-browser QR deep-linking
app.get('/.well-known/apple-app-site-association', (req, res) => {
  const teamId = (process.env.APPLE_TEAM_ID || 'TEAMID0000').trim();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify({
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.ai.noorpath.mobile`],
          components: [
            { '/': '/join.html', comment: 'NoorPath Mosque QR Join' },
            { '/': '/join', comment: 'NoorPath Clean QR Join' },
            { '/': '/s/*', comment: 'NoorPath Short Join' }
          ]
        }
      ]
    }
  }));
});

// Android App Links (Digital Asset Links) for zero-browser QR deep-linking
app.get('/.well-known/assetlinks.json', (req, res) => {
  const rawFingerprints = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS || '').trim();
  const fingerprints = rawFingerprints
    ? rawFingerprints.split(',').map((fp) => fp.trim()).filter(Boolean)
    : [];
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'ai.noorpath.mobile',
        sha256_cert_fingerprints: fingerprints
      }
    }
  ]));
});

// Core Singletons
const sessionManager = new SessionManager();
const openrouterKey = process.env.OPENROUTER_API_KEY || process.env.GROQ_API_KEY;
const openrouterModel = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct';

const translationService = new TranslationService(openrouterKey, process.env.DEEPL_API_KEY, openrouterModel);
const ttsService = new TTSService(process.env.CARTESIA_API_KEY);
const sttService = new STTService(process.env.GLADIA_API_KEYS || process.env.GLADIA_API_KEY);
const quranAiDetector = new QuranAIDetector(openrouterKey, openrouterModel);
const scriptureDetector = new ScriptureDetector({
  openrouterKey,
  openrouterModel,
  autoLoad: process.env.NODE_ENV !== 'test'
});
const scriptureCommentary = new ScriptureCommentaryService({
  translationService,
  scriptureDetector,
  openrouterKey,
  openrouterModel
});
const llmGateway = new LlmGateway();
const subscriptionService = new SubscriptionService();
const affiliateService = new AffiliateService();
const geoService = new GeoService();
const webSearchService = new WebSearchService();
const islamicLibrary = new IslamicLibraryService({ translationService });
const islamicAi = new IslamicAiService({ llmGateway, islamicLibraryService: islamicLibrary, webSearchService });
const sonioxService = require('./services/sonioxService');
const latencyMetrics = require('./services/latencyMetrics');

// Active session tracking for STT distribution (never pre-seeded with demo/phantom sessions)
let activeLiveSessionId = null;
console.log('[NoorPath] Ready — zero default sessions auto-created (admin creates sessions explicitly).');

// Initialize STT engine (Deepgram Nova-3 / Gladia / Simulator) only when Soniox is not active
if (!sonioxService.isConfigured()) {
  sttService.initSession();
} else {
  console.log('[STT] Soniox Dynamic Language Gates configured — Gladia standby mode (0 duplicate audio streams)');
}

/**
 * Main Real-time Processing Pipeline:
 * Arabic Speech Transcript -> Multi-Language Translation -> Low-Latency Audio -> Broadcast
 * NOTE: Quran detection is disabled — pure translation mode only.
 */
async function processTranscript({ text, isFinal, source, sessionId }) {
  if (!text || text.trim().length === 0) return null;
  const cleanArabic = text.trim();
  const targetSessionId = sessionId || activeLiveSessionId;
  console.log(`[STT -> ${source} -> ${targetSessionId}] Received Arabic: "${cleanArabic}"`);

  const session = sessionManager.getSession(targetSessionId);
  if (!session) {
    console.log(`[Session ${targetSessionId || 'none'}] Ignored speech because session does not exist (no auto-creation).`);
    return null;
  }

  // STRICT SESSION CONTROL: Only broadcast when session is active!
  if (session.status !== 'active') {
    console.log(`[Session ${targetSessionId}] Ignored speech because session status is "${session.status}". Start Khutbah first.`);
    return null;
  }

  // Prevent fallback browser_mic from duplicating a phrase Soniox just committed within 6 seconds
  if (source === 'browser_mic' && session._recentSonioxTexts) {
    const normIn = cleanArabic.toLowerCase().replace(/[\u064B-\u065F\u0670.,!?؟،؛\s]+/g, ' ').trim();
    const now = Date.now();
    const recentlyHandled = session._recentSonioxTexts.some(
      r => (now - r.ts < 6000) && r.norm && (r.norm === normIn || (normIn.length >= 8 && (r.norm.includes(normIn) || normIn.includes(r.norm))))
    );
    if (recentlyHandled) {
      console.log(`[Dedup] Skipping fallback browser_mic duplicate of recent Soniox transcript for "${targetSessionId}"`);
      return null;
    }
  }

  // Quran detection DISABLED — always use pure translation pipeline
  const ayahMatch = null;

  // Step 2: Fast-path English + Arabic broadcast FIRST (never block display on 10 unused languages or TTS)
  const targetLanguages = ['en', 'ar'];
  const translations = await translationService.translateMultiple(cleanArabic, targetLanguages);
  const seq = sonioxService.nextSessionSeq(targetSessionId);
  const ts = new Date().toISOString();

  // Step 3: Instant Multi-Screen Broadcast to THIS specific session room (TTS off critical path)
  const broadcastPayload = {
    seq,
    arabicText: cleanArabic,
    translations,
    ayahData: null,  // Quran detection disabled
    audioByLanguage: {},
    timestamp: ts
  };

  const storedEntry = sessionManager.broadcastTranslations(targetSessionId, broadcastPayload);

  // Post-translation non-blocking Quran & 6-Book Hadith detection (0 ms delay to live captions!)
  triggerAsyncScriptureDetection(targetSessionId, storedEntry);

  // Step 4: Asynchronously translate ONLY other active/activated session languages and send follow-up patches
  const activeTargetLangs = Array.from(new Set([
    ...Array.from(session.activatedLanguages || []),
    ...sessionManager.getLiveRequiredLanguages(targetSessionId)
  ])).filter(l => l && !targetLanguages.includes(l));

  if (activeTargetLangs.length > 0) {
    translationService.translateMultiple(cleanArabic, activeTargetLangs).then((extraResults) => {
      for (const [langCode, textVal] of Object.entries(extraResults || {})) {
        if (!textVal || !textVal.trim() || isCorruptOrMissingText(textVal, langCode)) continue;
        translations[langCode] = textVal;
        if (storedEntry && storedEntry.translations) {
          storedEntry.translations[langCode] = textVal;
        }
        sessionManager.broadcastStreamingToken(targetSessionId, {
          lang: langCode,
          translatedChunk: textVal,
          originalChunk: cleanArabic,
          originalFull: cleanArabic,
          translatedFull: textVal,
          isReplacement: true,
          isFinal: true,
          seq,
          timestamp: ts
        });
      }
    }).catch((err) => {
      console.warn('[Fallback Async Translation] Error:', err.message);
    });
  }

  // Optional async TTS off critical path (opt-in via ENABLE_FALLBACK_TTS=true)
  if (process.env.ENABLE_FALLBACK_TTS === 'true') {
    const stats = sessionManager.getSessionStats(targetSessionId);
    const neededAudioLangs = Object.keys(stats.languageCounts || {});
    if (!neededAudioLangs.includes('en')) neededAudioLangs.push('en');
    Promise.all(neededAudioLangs.map(async (lang) => {
      try {
        const textToSpeak = translations[lang] || translations.en || cleanArabic;
        await ttsService.generateSpeech(textToSpeak, lang);
      } catch (err) {
        console.warn(`[TTS] Failed generating async audio for ${lang}:`, err.message);
      }
    })).catch(() => {});
  }

  return broadcastPayload;
}

sttService.on('transcript', (data) => {
  const sid = data.sessionId || activeLiveSessionId;
  // If Soniox is configured AND actively streaming for this session, skip Gladia/WebSpeech to avoid duplicates.
  // BUT if Soniox is not streaming (e.g. rate-limited, cooling down, or disconnected), allow fallback speech through immediately!
  if (sonioxService.isConfigured() && sonioxService.isStreaming(sid)) {
    console.log(`[Soniox Streaming] Skipping fallback STT transcript pipeline for session "${sid}"`);
    return;
  }
  processTranscript(data).catch(err => console.error('[STT] Processing error:', err.message));
});

/**
 * Gladia end-to-end translation event:
 * When Gladia returns translated text directly, bypass the OpenRouter translation step
 * and broadcast immediately. This is the primary fast path for the live display.
 */
sttService.on('translation', async (data) => {
  const targetSessionId = activeLiveSessionId;
  // Suppress Gladia translation events only when Soniox is actively streaming for this session
  if (sonioxService.isConfigured() && sonioxService.isStreaming(targetSessionId)) return;

  const { arabic, translations, sessionLabel } = data;
  if (!arabic && (!translations || Object.keys(translations).length === 0)) return;

  const session = sessionManager.getSession(targetSessionId);
  if (!session) return;

  if (session.status !== 'active') {
    console.log(`[Gladia Translation] Ignored — session "${targetSessionId}" is not active.`);
    return;
  }

  // Optionally run Quran detection on the Arabic text
  let ayahMatch = null;
  if (arabic && arabic.trim().length > 0) {
    try {
      ayahMatch = await quranAiDetector.detect(arabic.trim());
      if (ayahMatch) {
        console.log(`[Quran Detection] Matched: ${ayahMatch.reference} (${ayahMatch.confidence}%)`);
        // Prefer canonical Quran translations over Gladia output
        Object.assign(translations, ayahMatch.translations);
      }
    } catch (_) {}
  }

  console.log(`[Gladia -> Display] Arabic: "${arabic}" | Langs: ${Object.keys(translations).join(', ')}`);

  sessionManager.broadcastTranslations(targetSessionId, {
    arabicText: arabic || '',
    translations,
    ayahData: ayahMatch,
    audioByLanguage: {},
    timestamp: new Date().toISOString()
  });
});

// ---------------------------------------------------------------------------
// Helper to get active or most recent session for TV auto-discovery
function getActiveOrLatestSession() {
  const allSessions = sessionManager.getAllActiveSessions().filter((s) => !s.isPersonal && !s.isTemporary);
  // 1. Look for any active mosque session
  const liveSession = allSessions.find(s => s.status === 'active');
  if (liveSession) return liveSession;

  // 2. Look for session matching activeLiveSessionId (never personal/temporary)
  if (activeLiveSessionId) {
    const tracked = sessionManager.getSession(activeLiveSessionId);
    if (tracked && !tracked.isPersonal && !tracked.isTemporary) return tracked;
  }

  // 3. Look for paused mosque session
  const pausedSession = allSessions.find(s => s.status === 'paused');
  if (pausedSession) return pausedSession;

  // 4. Return the most recently updated or created mosque session
  if (allSessions.length > 0) {
    return allSessions[allSessions.length - 1];
  }

  return null;
}

// Soniox Dynamic Language Gates Integration
// ---------------------------------------------------------------------------
// Helper to get all active session IDs (with activeLiveSessionId fallback)
function getTargetSessionIds() {
  const activeIds = [];
  for (const [id, s] of sessionManager.sessions.entries()) {
    if (s.status === 'active') activeIds.push(id);
  }
  if (activeIds.length === 0 && activeLiveSessionId) {
    activeIds.push(activeLiveSessionId);
  }
  return activeIds;
}

// Synchronize open Soniox language gates when attendee/TV language selection changes in a room
// STRICT COST CONTROL: Only open gates if the Khutbah session is currently active AND publisher mic is streaming ($0 idle cost)
if (sonioxService.isConfigured()) {
  sonioxService.setSessionValidator((sessionId) => {
    const session = sessionManager.getSession(sessionId);
    return Boolean(session && session.status === 'active');
  });
  sonioxService.setPublisherValidator((sessionId) => {
    return sessionManager.isPublisherActive(sessionId);
  });
}

// Dynamic session tracking & lifecycle handlers
sessionManager.on('session_started', ({ sessionId }) => {
  if (sessionId) {
    const sess = sessionManager.getSession(sessionId);
    if (sess && !sess.isTemporary) {
      activeLiveSessionId = sessionId;
      console.log(`[Lifecycle] Session "${sessionId}" started — dynamic active live session set to "${sessionId}".`);
    } else if (sess && sess.isTemporary) {
      console.log(`[Trial] Temporary session "${sessionId}" started (isolated from mosque auto-discovery).`);
    }
  }
});

sessionManager.on('publisher_state_changed', ({ sessionId, active }) => {
  if (sonioxService.isConfigured() && sessionId) {
    if (!active) {
      console.log(`[Lifecycle] Session "${sessionId}" publisher inactive — closing Soniox gates ($0 cost).`);
      sonioxService.closeSessionGates(sessionId);
    } else {
      const liveLangs = sessionManager.getLiveRequiredLanguages(sessionId);
      sonioxService.syncGates(sessionId, liveLangs);
    }
  }
});

// Ensure Soniox gates close instantly whenever a session changes lifecycle state
sessionManager.on('session_paused', ({ sessionId }) => {
  if (sessionId) {
    sessionManager.setPublisherState(sessionId, false);
  }
  if (sonioxService.isConfigured() && sessionId) {
    console.log(`[Lifecycle] Session "${sessionId}" paused — immediately closing Soniox gates ($0 cost).`);
    sonioxService.closeSessionGates(sessionId);
  }
});

sessionManager.on('session_ended', ({ sessionId }) => {
  if (sessionId) {
    sessionManager.setPublisherState(sessionId, false);
    sonioxService.dumpDebugSession(sessionId);
  }
  if (sonioxService.isConfigured() && sessionId) {
    console.log(`[Lifecycle] Session "${sessionId}" ended — immediately closing Soniox gates ($0 cost).`);
    sonioxService.closeSessionGates(sessionId);
  }
});

sessionManager.on('session_deleted', ({ sessionId }) => {
  if (sessionId) {
    sessionManager.setPublisherState(sessionId, false);
    sonioxService.dumpDebugSession(sessionId);
    latencyMetrics.clearSession(sessionId);
  }
  if (sonioxService.isConfigured() && sessionId) {
    console.log(`[Lifecycle] Session "${sessionId}" deleted — immediately closing Soniox gates ($0 cost).`);
    sonioxService.closeSessionGates(sessionId);
  }
  if (activeLiveSessionId === sessionId) {
    const nextSession = getActiveOrLatestSession();
    activeLiveSessionId = nextSession ? nextSession.id : null;
  }
});

sessionManager.on('languages_demand_changed', ({ sessionId, languages }) => {
  if (sonioxService.isConfigured() && sessionId) {
    const session = sessionManager.getSession(sessionId);
    if (session && session.status === 'active' && sessionManager.isPublisherActive(sessionId)) {
      sonioxService.syncGates(sessionId, languages);
    }
  }
});

sessionManager.on('languages_updated', ({ sessionId, languages }) => {
  if (sonioxService.isConfigured() && sessionId) {
    const session = sessionManager.getSession(sessionId);
    if (session && session.status === 'active' && sessionManager.isPublisherActive(sessionId)) {
      sonioxService.syncGates(sessionId, languages);
    }
  }
});

// Re-synchronize gates when incoming audio resumes after pause/silence
sessionManager.on('session_needs_sync', (sessionId) => {
  if (sonioxService.isConfigured() && sessionId) {
    const session = sessionManager.getSession(sessionId);
    if (session && session.status === 'active' && sessionManager.isPublisherActive(sessionId)) {
      const requiredLangs = sessionManager.getLiveRequiredLanguages(sessionId);
      sonioxService.syncGates(sessionId, requiredLangs);
    }
  }
});

sonioxService.on('session_needs_sync', (sessionId) => {
  if (sonioxService.isConfigured() && sessionId) {
    const session = sessionManager.getSession(sessionId);
    if (session && session.status === 'active' && sessionManager.isPublisherActive(sessionId)) {
      const requiredLangs = sessionManager.getLiveRequiredLanguages(sessionId);
      sonioxService.syncGates(sessionId, requiredLangs);
    }
  }
});

sonioxService.on('degraded', ({ sessionId, reason }) => {
  if (sessionId && sessionId !== 'default') {
    sessionManager.broadcastToSession(sessionId, {
      type: 'SONIOX_STATUS',
      operational: false,
      streaming: false,
      reason
    });
  }
});

sonioxService.on('connected', ({ sessionId, lang }) => {
  if (sessionId && sessionId !== 'default') {
    sessionManager.broadcastToSession(sessionId, {
      type: 'SONIOX_STATUS',
      operational: true,
      streaming: true,
      lang
    });
  }
});

// Throttled rolling translation for indirect targets (e.g. Uzbek, Somali) during live streaming
const lastIndirectPartialTime = new Map();
const sessionRollingRevisions = new Map();

sonioxService.on('soniox_tokens', ({ sessionId, ts }) => {
  if (sessionId && sessionId !== 'default') {
    latencyMetrics.recordFirstToken(sessionId, ts || Date.now());
  }
});

// Broadcast real-time streaming tokens (sub-200ms word-by-word) strictly to the target session room
sonioxService.on('token_stream', ({ sessionId, lang, translatedChunk, originalChunk, originalFull, translatedFull, isReplacement, isFinal, seq, timestamp }) => {
  if (!sessionId || sessionId === 'default') return;
  const sendStart = Date.now();
  sessionManager.broadcastStreamingToken(sessionId, {
    lang,
    translatedChunk,
    originalChunk,
    originalFull,
    translatedFull,
    isReplacement,
    isFinal,
    seq,
    timestamp,
    t: sendStart
  });
  if (isFinal) {
    latencyMetrics.recordWsSend(sessionId, Date.now() - sendStart);
  }

  // For active indirect languages (e.g. uz, so), provide throttled rolling translation during sustained speech
  if (!isFinal && originalFull && originalFull.trim().length > 2) {
    const session = sessionManager.getSession(sessionId);
    if (session && session.status === 'active') {
      const liveLangs = sessionManager.getLiveRequiredLanguages(sessionId);
      const indirectLangs = liveLangs.filter(l => !sonioxService.isLanguageSupported(l));
      if (indirectLangs.length > 0) {
        const now = Date.now();
        const lastRun = lastIndirectPartialTime.get(sessionId) || 0;
        if (now - lastRun >= 450) {
          lastIndirectPartialTime.set(sessionId, now);
          const srcText = originalFull.trim();
          const targetSeq = seq;
          const currentRev = (sessionRollingRevisions.get(sessionId) || 0) + 1;
          sessionRollingRevisions.set(sessionId, currentRev);

          translationService.translateMultiple(srcText, indirectLangs).then(results => {
            // Guard 1: Verify session is still active
            const currentSession = sessionManager.getSession(sessionId);
            if (!currentSession || currentSession.status !== 'active') return;

            // Guard 2: Discard stale rolling translations if a newer revision was already dispatched
            if (sessionRollingRevisions.get(sessionId) !== currentRev) return;

            // Guard 3: Never emit provisional partial if this sequence already finalized!
            const isAlreadyFinal = currentSession.transcripts && currentSession.transcripts.some(
              t => t.seq === targetSeq && t.translations && indirectLangs.some(il => Boolean(t.translations[il]))
            );
            if (isAlreadyFinal) return;

            for (const [nl, nText] of Object.entries(results)) {
              if (nText && nText.trim() && !isCorruptOrMissingText(nText, nl)) {
                sessionManager.broadcastStreamingToken(sessionId, {
                  lang: nl,
                  translatedChunk: '',
                  originalChunk: '',
                  originalFull: srcText,
                  translatedFull: nText,
                  isReplacement: true,
                  isFinal: false,
                  seq: targetSeq,
                  timestamp
                });
              }
            }
          }).catch(() => {});
        }
      }
    }
  }
});

// Helper to determine if a translation is corrupt or raw untranslated source leakage
const isCorruptOrMissingText = (str, targetL) => {
  if (!str || typeof str !== 'string' || !str.trim()) return true;
  if (str.startsWith(`[${targetL.toUpperCase()}]`)) return true;
  if (targetL !== 'ar' && targetL !== 'ur' && isRawArabicLeak(str)) return true;
  return false;
};

/**
 * Post-Translation Non-Blocking Quran (6,236 Ayahs) & Hadith (6 Canonical Books) Detector.
 * Runs strictly AFTER live translation has already rendered on TV & Mobile (0 ms latency impact).
 * When verified against the canonical corpus, attaches entry.reference and broadcasts REFERENCE_DETECTED.
 */
function triggerAsyncScriptureDetection(sessionId, entry) {
  if (!sessionId || !entry || entry.reference) return;
  const session = sessionManager.getSession(sessionId);
  if (!session || session.status !== 'active') return;

  const rawOriginal = (entry.arabic || '').trim();
  const arabicText = hasArabicScript(rawOriginal) ? rawOriginal : '';
  const englishText = (entry.translations && entry.translations.en)
    ? entry.translations.en.trim()
    : (!hasArabicScript(rawOriginal) ? rawOriginal : '');
  if (arabicText.length < 8 && englishText.length < 16) return;

  const checkKey = `${arabicText.length}:${englishText.length}`;
  if (entry._scriptureCheckedKey === checkKey) return;
  entry._scriptureCheckedKey = checkKey;

  // Locate immediate previous finalized sentence for 2-sentence sliding window detection
  let prevArabic = '';
  let prevEnglish = '';
  if (Array.isArray(session.transcripts) && session.transcripts.length >= 2) {
    const idx = session.transcripts.lastIndexOf(entry);
    const prev = idx > 0 ? session.transcripts[idx - 1] : null;
    if (prev) {
      prevArabic = (prev.arabic || '').trim();
      prevEnglish = (prev.translations && prev.translations.en) ? prev.translations.en.trim() : '';
    }
  }

  // Fire-and-forget async check; never throws or delays streaming pipeline
  Promise.resolve()
    .then(() => scriptureDetector.detect({ arabicText, englishText, prevArabic, prevEnglish }))
    .then((reference) => {
      if (!reference) return;
      // Ensure session is still active and has not been cleared while async check ran
      const liveSess = sessionManager.getSession(sessionId);
      if (!liveSess || !Array.isArray(liveSess.transcripts) || !liveSess.transcripts.includes(entry)) return;
      sessionManager.attachScriptureReference(sessionId, {
        seq: entry.seq,
        timestamp: entry.timestamp,
        reference
      });
    })
    .catch((err) => {
      console.warn('[ScriptureDetector] Async detection warning:', err && err.message ? err.message : err);
    });
}

// When a sentence is finalized by Soniox, save to session history for that specific session ONLY.
// DO NOT broadcast LIVE_SUBTITLE here — the STREAMING_TOKEN with isFinal:true
// already finalized the display paragraph. Broadcasting LIVE_SUBTITLE on top of it
// causes a visual collision (text flashes/overwrites/duplicates on the TV display).
// Session transcripts are merged by sequence (seq) so all translated languages accumulate.
sonioxService.on('sentence_finalized', ({ sessionId, lang, translatedText, finalText, originalText, seq, timestamp }) => {
  if (!sessionId || sessionId === 'default') return;
  latencyMetrics.recordCommit(sessionId, Date.now());

  const session = sessionManager.getSession(sessionId);
  if (!session || session.status !== 'active') return;

  const resolvedTranslation = translatedText || finalText || '';
  const ts = timestamp || new Date().toISOString();

  // Track recent Soniox utterances so fallback browser_mic cannot echo them
  if (!session._recentSonioxTexts) session._recentSonioxTexts = [];
  const normOrig = (originalText || resolvedTranslation || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670.,!?؟،؛\s]+/g, ' ')
    .trim();
  if (normOrig) {
    session._recentSonioxTexts.push({ norm: normOrig, ts: Date.now() });
    if (session._recentSonioxTexts.length > 20) session._recentSonioxTexts.shift();
  }

  // Merge translations by sequence number so each transcript contains all languages
  let existing = null;
  if (seq) {
    existing = session.transcripts.find(t => t.seq === seq);
  }
  if (!existing && ts) {
    existing = session.transcripts.find(t => t.timestamp === ts);
  }

  if (existing) {
    if (!existing.translations) existing.translations = {};
    if (lang && resolvedTranslation) existing.translations[lang] = resolvedTranslation;
    if (originalText && (!existing.arabic || originalText.length > existing.arabic.length)) {
      existing.arabic = originalText;
    }
  } else {
    existing = {
      seq: seq || session.transcripts.length + 1,
      arabic: originalText,
      translations: { [lang]: resolvedTranslation },
      ayah: null,
      reference: null,
      timestamp: ts
    };
    session.transcripts.push(existing);
  }

  // Post-translation non-blocking Quran & 6-Book Hadith detection (0 ms delay to live captions!)
  triggerAsyncScriptureDetection(sessionId, existing);

  // Single-flight translation queue per segment: prevent multiple gates from launching redundant jobs
  if (!existing._inFlightTargets) existing._inFlightTargets = new Set();

  // Translate ONLY for active session languages NOT already translated AND NOT handled by an active Soniox gate
  const neededLangs = new Set([
    ...Array.from(session.activatedLanguages || []),
    ...sessionManager.getLiveRequiredLanguages(sessionId)
  ]);
  const pendingLanguages = Array.from(neededLangs).filter(
    l => (!existing.translations || !existing.translations[l] || isCorruptOrMissingText(existing.translations[l], l))
      && !existing._inFlightTargets.has(l)
      && !sonioxService.hasActiveGate(sessionId, l)
  );

  if (pendingLanguages.length > 0) {
    for (const pl of pendingLanguages) {
      existing._inFlightTargets.add(pl);
    }
    const srcText = originalText || resolvedTranslation;
    if (srcText && srcText.trim()) {
      translationService.translateMultiple(srcText, pendingLanguages).then(results => {
        if (!existing.translations) existing.translations = {};
        for (const [nl, nText] of Object.entries(results)) {
          existing._inFlightTargets.delete(nl);
          if (nText && nText.trim() && !isCorruptOrMissingText(nText, nl)) {
            existing.translations[nl] = nText;
            sessionManager.broadcastStreamingToken(sessionId, {
              lang: nl,
              translatedChunk: nText,
              originalChunk: originalText || '',
              originalFull: originalText || '',
              translatedFull: nText,
              isReplacement: true,
              isFinal: true,
              seq: existing.seq,
              timestamp: ts
            });
          }
        }
      }).catch(err => {
        for (const pl of pendingLanguages) {
          existing._inFlightTargets.delete(pl);
        }
        console.warn('[Non-Soniox AutoTranslate] Error:', err.message);
      });
    }
  }

  // Also broadcast to admin panel of that specific session
  const subs = sessionManager.subscribers.get(session.id);
  if (subs) {
    for (const sub of subs) {
      if (sub.ws.readyState === 1 && sub.role === 'admin') {
        sub.ws.send(JSON.stringify({
          type: 'ADMIN_TRANSCRIPT',
          seq: existing.seq,
          arabic: existing.arabic,
          translations: existing.translations,
          ayah: null,
          timestamp: existing.timestamp
        }));
      }
    }
  }
});

/**
 * Asynchronously backfills translations for any past sentences in a session
 * when a new language is activated mid-session.
 */
async function backfillSessionHistory(sessionId, targetLang) {
  if (!sessionId || !targetLang) return;
  const session = sessionManager.getSession(sessionId);
  if (!session || !session.transcripts || session.transcripts.length === 0) return;

  const isCorruptOrMissing = (t, lang) => {
    if (!t.translations || !t.translations[lang] || typeof t.translations[lang] !== 'string') return true;
    const val = t.translations[lang].trim();
    if (!val) return true;
    if (val.startsWith(`[${lang.toUpperCase()}]`)) return true;
    if (lang !== 'ar' && lang !== 'ur' && hasArabicScript(val)) return true;
    return false;
  };

  const missing = session.transcripts.filter(t => isCorruptOrMissing(t, targetLang));

  if (missing.length === 0) return;

  console.log(`[Backfill] Translating ${missing.length} past sentences to newly activated language "${targetLang}" for session "${session.id}"...`);

  // Translate in parallel with a sensible concurrency limit
  const tasks = missing.map(async (t) => {
    try {
      // Pick source text: prefer Arabic, then English, then any available translation
      const source = (t.arabic && t.arabic.trim()) 
        || (t.translations && t.translations.en) 
        || (t.translations && Object.values(t.translations)[0])
        || '';
      if (!source) return;

      const translated = await translationService.translate(source, targetLang, t.translations || {});
      if (translated && !translated.startsWith(`[${targetLang.toUpperCase()}]`)) {
        if (!t.translations) t.translations = {};
        t.translations[targetLang] = translated;
      }
    } catch (err) {
      console.warn(`[Backfill] Failed translating sentence seq ${t.seq} to ${targetLang}:`, err.message);
    }
  });

  await Promise.all(tasks);

  // Broadcast backfilled history strictly to clients subscribed to targetLang or admin
  const subs = sessionManager.subscribers.get(session.id);
  if (subs) {
    const payload = JSON.stringify({
      type: 'SESSION_HISTORY_BACKFILL',
      lang: targetLang,
      transcripts: session.transcripts
    });
    for (const sub of subs) {
      if (sub.ws && sub.ws.readyState === 1 && (sub.language === targetLang || sub.role === 'admin')) {
        try { sub.ws.send(payload); } catch (_) {}
      }
    }
  }
}

// Automatically trigger backfill when any client activates a language
sessionManager.on('language_activated', ({ sessionId, language }) => {
  backfillSessionHistory(sessionId, language).catch(err => {
    console.warn(`[Backfill] Error in language_activated handler:`, err.message);
  });
});


// ---------------------------------------------------------------------------
// Authentication Middleware & Ephemeral Trial Session Lifecycle Manager
// ---------------------------------------------------------------------------
const TRIAL_DISCONNECT_GRACE_MS = parseInt(process.env.TRIAL_DISCONNECT_GRACE_MS || '8000', 10);
const TRIAL_IDLE_TTL_MS = parseInt(process.env.TRIAL_IDLE_TTL_MS || '60000', 10);
const TRIAL_MAX_AGE_MS = authService.TRIAL_TOKEN_TTL_MS;
const trialDisconnectTimers = new Map();

function cancelTrialDisconnectCleanup(sessionId) {
  if (!sessionId) return;
  const timer = trialDisconnectTimers.get(sessionId);
  if (timer) {
    clearTimeout(timer);
    trialDisconnectTimers.delete(sessionId);
  }
}

function destroyTrialSession(sessionId, reason = 'closed') {
  if (!sessionId) return false;
  cancelTrialDisconnectCleanup(sessionId);
  const sess = sessionManager.getSession(sessionId);
  if (!sess || !sess.isTemporary) return false;
  const actualId = sess.id;
  sessionManager.setPublisherState(actualId, false);
  if (sonioxService.isConfigured()) {
    sonioxService.closeSessionGates(actualId);
  }
  sttService.stopSimulation();
  const deleted = sessionManager.deleteSession(actualId);
  if (deleted) {
    console.log(`[Trial] Temporary session "${actualId}" removed (${reason}).`);
  }
  return deleted;
}

function scheduleTrialDisconnectCleanup(sessionId) {
  if (!sessionId) return;
  const sess = sessionManager.getSession(sessionId);
  if (!sess || !sess.isTemporary) return;
  const actualId = sess.id;
  cancelTrialDisconnectCleanup(actualId);
  const timer = setTimeout(() => {
    trialDisconnectTimers.delete(actualId);
    if (!sessionManager.hasActiveAdminSubscriber(actualId)) {
      destroyTrialSession(actualId, 'tab-disconnected');
    }
  }, TRIAL_DISCONNECT_GRACE_MS);
  if (typeof timer.unref === 'function') timer.unref();
  trialDisconnectTimers.set(actualId, timer);
}

// Background safety sweep for orphaned or expired temporary trial sessions
const trialSweepInterval = setInterval(() => {
  const now = Date.now();
  for (const [id, sess] of Array.from(sessionManager.sessions.entries())) {
    if (!sess.isTemporary) continue;
    const createdMs = sess.createdAt ? new Date(sess.createdAt).getTime() : now;
    const lastSeen = sess.trialLastSeenAt || createdMs;
    const hasAdmin = sessionManager.hasActiveAdminSubscriber(id);
    if ((now - createdMs) > TRIAL_MAX_AGE_MS) {
      destroyTrialSession(id, 'max-age-expired');
    } else if (!hasAdmin && (now - lastSeen) > TRIAL_IDLE_TTL_MS) {
      destroyTrialSession(id, 'idle-ttl-expired');
    }
  }
}, 15000);
if (typeof trialSweepInterval.unref === 'function') trialSweepInterval.unref();

function parseBeaconToken(req) {
  const direct = authService.extractTokenFromRequest(req);
  if (direct) return direct;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed.token === 'string') return parsed.token.trim();
    } catch (_) {}
  }
  return null;
}

function isScopedAuthStillActive(auth) {
  if (!auth) return false;
  if (auth.role === 'admin') return true;
  if (auth.role === 'trial') {
    const sess = sessionManager.getSession(auth.sessionId);
    return Boolean(sess && sess.isTemporary);
  }
  if (auth.role === 'session') {
    const sess = sessionManager.getSession(auth.sessionId);
    if (!sess || sess.isTemporary || !sess.shareEnabled) return false;
    const secret = sessionManager.getSessionShareSecret(sess.id);
    if (!secret || !secret.fingerprint) return false;
    return secret.fingerprint === auth.fp;
  }
  return false;
}

function requireAdmin(req, res, next) {
  const auth = authService.authenticateRequest(req);
  if (!auth) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  if (auth.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'Full admin authentication required' });
  }
  req.auth = auth;
  next();
}

function requireSessionOwnerOrAdmin(req, res, next) {
  const token = parseBeaconToken(req);
  const auth = authService.verifyToken(token);
  if (!auth) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  if (!isScopedAuthStillActive(auth)) {
    return res.status(401).json({ success: false, error: 'Session access expired or revoked', revoked: true });
  }
  const canonicalId = sessionManager.getCanonicalId(req.params.id);
  if (!authService.canControlSession(auth, req.params.id, canonicalId)) {
    return res.status(403).json({ success: false, error: 'Not authorized to control this session' });
  }
  if (auth.role === 'trial') {
    sessionManager.touchTrialSession(canonicalId);
    cancelTrialDisconnectCleanup(canonicalId);
  }
  req.auth = auth;
  next();
}

function requireSessionDeleter(req, res, next) {
  const token = parseBeaconToken(req);
  const auth = authService.verifyToken(token);
  if (!auth) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  if (!isScopedAuthStillActive(auth)) {
    return res.status(401).json({ success: false, error: 'Session access expired or revoked', revoked: true });
  }
  if (auth.role === 'session') {
    return res.status(403).json({ success: false, error: 'Only Master Admin can delete a mosque session' });
  }
  const canonicalId = sessionManager.getCanonicalId(req.params.id);
  if (!authService.canControlSession(auth, req.params.id, canonicalId)) {
    return res.status(403).json({ success: false, error: 'Not authorized to delete this session' });
  }
  req.auth = auth;
  next();
}

// Admin / Imam Authentication System
app.post('/api/auth/login', (req, res) => {
  const { pin } = req.body || {};
  if (!pin || typeof pin !== 'string' || !pin.trim()) {
    return res.status(400).json({ success: false, error: 'Passcode required' });
  }

  if (authService.verifyAdminPin(pin)) {
    const token = authService.issueAdminToken();
    return res.json({
      success: true,
      role: 'admin',
      token,
      message: 'Imam / Admin authenticated successfully'
    });
  }

  return res.status(401).json({
    success: false,
    error: 'Incorrect Imam Passcode.'
  });
});

// Ephemeral "Give It a Try" Temporary Trial Session Launcher
app.post('/api/auth/trial', async (req, res) => {
  try {
    const rawName = (req.body && typeof req.body.mosqueName === 'string') ? req.body.mosqueName.trim() : '';
    const mosqueName = rawName ? rawName.slice(0, 60) : 'Temporary Trial Session';
    const primaryLanguage = (req.body && typeof req.body.primaryLanguage === 'string' && req.body.primaryLanguage.trim())
      ? req.body.primaryLanguage.trim()
      : (process.env.DEFAULT_PRIMARY_LANGUAGE || 'en');

    const trialId = `try-${crypto.randomBytes(4).toString('hex')}`;
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const hostUrl = `${protocol}://${req.get('host')}`;

    const session = await sessionManager.createSession({
      sessionId: trialId,
      mosqueName,
      primaryLanguage,
      hostUrl,
      isTemporary: true
    });

    const token = authService.issueTrialToken(session.id);
    console.log(`[Trial] Created temporary session "${session.id}" ("${mosqueName}").`);

    return res.json({
      success: true,
      role: 'trial',
      token,
      sessionId: session.id,
      session,
      message: 'Temporary trial session created — automatically removed when you close the browser tab.'
    });
  } catch (err) {
    console.error('[Trial] Failed to create temporary session:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to create temporary trial session' });
  }
});

app.get('/api/auth/verify', (req, res) => {
  const auth = authService.authenticateRequest(req);
  if (!auth) {
    return res.status(401).json({ authenticated: false });
  }
  if (!isScopedAuthStillActive(auth)) {
    return res.status(401).json({ authenticated: false, expired: true, revoked: auth.role === 'session' });
  }
  let mosqueName = null;
  if (auth.role === 'trial' || auth.role === 'session') {
    const sess = sessionManager.getSession(auth.sessionId);
    if (sess) {
      mosqueName = sess.mosqueName;
      if (auth.role === 'trial') {
        sessionManager.touchTrialSession(sess.id);
      }
    }
  }
  return res.json({
    authenticated: true,
    role: auth.role,
    sessionId: auth.sessionId || null,
    mosqueName
  });
});

// Public safe lookup for a shared session link (never leaks password hash/salt)
app.get('/api/session/:id/share-info', (req, res) => {
  const sess = sessionManager.getSession(req.params.id);
  if (!sess || sess.isTemporary) {
    return res.json({ exists: false, sessionId: null, mosqueName: null, shareEnabled: false });
  }
  return res.json({
    exists: true,
    sessionId: sess.id,
    mosqueName: sess.mosqueName,
    shareEnabled: Boolean(sess.shareEnabled)
  });
});

// Shared Mosque Session Login (Imam enters per-session password -> gets scoped token for THAT session only)
app.post('/api/auth/session-login', (req, res) => {
  const { sessionId, password } = req.body || {};
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) {
    return res.status(400).json({ success: false, error: 'Session ID is required' });
  }
  if (!password || typeof password !== 'string' || !password.trim()) {
    return res.status(400).json({ success: false, error: 'Session password is required' });
  }

  const sess = sessionManager.getSession(sessionId.trim());
  if (!sess || sess.isTemporary) {
    return res.status(404).json({ success: false, error: 'Session not found' });
  }
  const secret = sessionManager.getSessionShareSecret(sess.id);
  if (!sess.shareEnabled || !secret) {
    return res.status(403).json({ success: false, error: 'Sharing is not enabled for this session.' });
  }

  if (!authService.verifySessionPassword(password, secret)) {
    return res.status(401).json({ success: false, error: 'Incorrect session password.' });
  }

  const token = authService.issueSessionToken(sess.id, secret.fingerprint);
  return res.json({
    success: true,
    role: 'session',
    token,
    sessionId: sess.id,
    mosqueName: sess.mosqueName,
    message: 'Signed in to shared mosque console'
  });
});

// Trial liveness heartbeat & immediate tab-close cleanup endpoints
app.post('/api/session/:id/trial-heartbeat', requireSessionOwnerOrAdmin, (req, res) => {
  const sess = sessionManager.getSession(req.params.id);
  if (!sess || !sess.isTemporary) {
    return res.status(404).json({ success: false, error: 'Temporary session not found' });
  }
  sessionManager.touchTrialSession(sess.id);
  cancelTrialDisconnectCleanup(sess.id);
  return res.json({ success: true, active: true, sessionId: sess.id });
});

app.post('/api/session/:id/trial-close', requireSessionOwnerOrAdmin, (req, res) => {
  const canonicalId = sessionManager.getCanonicalId(req.params.id);
  const deleted = destroyTrialSession(canonicalId, 'tab-closed');
  return res.json({ success: true, deleted });
});

// System Status and configured AI providers
const isKeyActive = (k) => Boolean(k && !k.includes('your_') && !k.includes('placeholder') && k.trim() !== '');

app.get('/api/status', (req, res) => {
  const sttStatus = sttService.getStatus ? sttService.getStatus() : {};
  res.json({
    status: 'online',
    providers: {
      gladiaSTT: (sttStatus.keyPool && sttStatus.keyPool.total > 0),
      gladiaKeyPool: sttStatus.keyPool || {},
      openrouterTranslation: isKeyActive(openrouterKey),
      openrouterModel,
      deeplTranslation: isKeyActive(process.env.DEEPL_API_KEY),
      quranAiModel: isKeyActive(openrouterKey),
      cartesiaTTS: isKeyActive(process.env.CARTESIA_API_KEY),
      sonioxStreaming: sonioxService.isConfigured() && sonioxService.isStreaming(),
      sonioxConfigured: sonioxService.isConfigured(),
      scriptureDetector: scriptureDetector.getStats(),
      qafAdapterConfigured: Boolean(scriptureCommentary.qafApiKey),
      mixrouteAiConfigured: Boolean(scriptureCommentary.mixrouteKey),
      mixrouteModel: scriptureCommentary.mixrouteKey ? scriptureCommentary.mixrouteModel : null,
      geminiDirectConfigured: Boolean(llmGateway.geminiKey),
      geminiModel: llmGateway.geminiKey ? llmGateway.geminiModel : null,
      libraryReady: true,
      superAppEndpoints: true,
      affiliateSystem: true,
      liveTranslatePersonal: true,
      geoProxy: true,
      researchAssistant: true,
      universalScanner: true
    },
    sonioxGates: sonioxService.getStatus(),
    latency: latencyMetrics.getSummary(),
    activeSessionId: activeLiveSessionId,
    timestamp: new Date().toISOString()
  });
});

// Get active or latest existing session (TV zero-config auto-discovery; NEVER auto-creates phantom sessions)
app.get('/api/session/current', async (req, res) => {
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const hostUrl = `${protocol}://${req.get('host')}`;
  let session = getActiveOrLatestSession();
  if (!session) {
    return res.status(404).json({
      error: 'No active session found',
      sessionId: null,
      isLive: false
    });
  }
  session = await sessionManager.updateHostUrl(session.id, hostUrl);
  const stats = sessionManager.getSessionStats(session.id);
  const isLive = session.status === 'active';
  res.json({
    ...session,
    sessionId: session.id,
    isLive,
    stats
  });
});

// Get specific session
app.get('/api/session/:id', async (req, res) => {
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const hostUrl = `${protocol}://${req.get('host')}`;
  let session = sessionManager.getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  session = await sessionManager.updateHostUrl(req.params.id, hostUrl);
  const stats = sessionManager.getSessionStats(req.params.id);
  res.json({ ...session, stats });
});

// Dynamic QR code generator (renders directly as PNG)
app.get('/api/qrcode', async (req, res) => {
  const text = req.query.text || '';
  if (!text) return res.status(400).send('Text parameter required');
  try {
    const dataUrl = await QRCode.toDataURL(text, {
      margin: 1,
      width: 320,
      color: { dark: '#000000', light: '#ffffff' }
    });
    const imgBuffer = Buffer.from(dataUrl.split(',')[1], 'base64');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(imgBuffer);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

// Public mosque discovery endpoint for native mobile app (excludes temporary trials & secrets)
app.get('/api/sessions/public', (req, res) => {
  const activeSessions = sessionManager.getAllActiveSessions({ includeTemporary: false });
  res.json({
    sessions: activeSessions.map((s) => {
      const stats = s.stats || sessionManager.getSessionStats(s.id);
      return {
        id: s.id,
        mosqueName: s.mosqueName,
        status: s.status,
        isLive: s.status === 'active',
        primaryLanguage: s.primaryLanguage || 'en',
        activeListeners: (stats && typeof stats.activeListeners === 'number') ? stats.activeListeners : 0,
        createdAt: s.createdAt
      };
    }),
    serverTime: Date.now()
  });
});

// List all mosque sessions (Admin only — excludes ephemeral trial sessions)
app.get('/api/sessions', requireAdmin, (req, res) => {
  res.json(sessionManager.getAllActiveSessions());
});

// Create custom session with secure unique ID (Admin only)
app.post('/api/session/create', requireAdmin, async (req, res) => {
  const { sessionId, mosqueName, primaryLanguage } = req.body;
  
  let cleanId = (sessionId || mosqueName || 'mosque')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');

  if (!cleanId) cleanId = 'mosque';
  // Ensure secure random token is attached (e.g. east-london-8f3a9e)
  if (!/-[a-z0-9]{5,8}$/.test(cleanId)) {
    const token = Math.random().toString(36).substring(2, 8);
    cleanId = `${cleanId}-${token}`;
  }

  const session = await sessionManager.createSession({
    sessionId: cleanId,
    mosqueName: mosqueName || 'Masjid Al-Noor',
    primaryLanguage: primaryLanguage || 'en',
    hostUrl: `${req.protocol}://${req.get('host')}`
  });

  res.json(session);
});

// Edit Mosque Session Details (Master Admin only)
app.put('/api/session/:id', requireAdmin, (req, res) => {
  const { mosqueName, primaryLanguage } = req.body || {};
  if ((!mosqueName || !String(mosqueName).trim()) && (!primaryLanguage || !String(primaryLanguage).trim())) {
    return res.status(400).json({ success: false, error: 'Provide mosqueName or primaryLanguage to update.' });
  }
  const existing = sessionManager.getSession(req.params.id);
  if (!existing) return res.status(404).json({ success: false, error: 'Session not found' });
  if (existing.isTemporary) {
    return res.status(400).json({ success: false, error: 'Temporary trial sessions cannot be edited here.' });
  }
  const updated = sessionManager.updateSessionDetails(existing.id, { mosqueName, primaryLanguage });
  res.json({ success: true, session: updated });
});

// Configure Per-Session Password-Protected Sharing (Master Admin only)
app.post('/api/session/:id/share', requireAdmin, (req, res) => {
  const existing = sessionManager.getSession(req.params.id);
  if (!existing) return res.status(404).json({ success: false, error: 'Session not found' });
  if (existing.isTemporary) {
    return res.status(400).json({ success: false, error: 'Temporary trial sessions cannot be shared.' });
  }

  const { enabled, password } = req.body || {};
  if (enabled === false) {
    sessionManager.disableSessionSharing(existing.id);
    return res.json({
      success: true,
      sessionId: existing.id,
      mosqueName: existing.mosqueName,
      shareEnabled: false,
      shareUpdatedAt: null,
      shareUrl: null
    });
  }

  if (!password || typeof password !== 'string' || password.trim().length < 4 || password.trim().length > 128) {
    return res.status(400).json({
      success: false,
      error: 'Please set a session password (4 to 128 characters).'
    });
  }

  try {
    const secretObj = authService.hashSessionPassword(password);
    const updated = sessionManager.setSessionSharePassword(existing.id, secretObj);
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const hostUrl = `${protocol}://${req.get('host')}`;
    const shareUrl = `${hostUrl}/admin.html?session=${encodeURIComponent(updated.id)}&shared=1`;
    return res.json({
      success: true,
      sessionId: updated.id,
      mosqueName: updated.mosqueName,
      shareEnabled: true,
      shareUpdatedAt: updated.shareUpdatedAt,
      shareUrl
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

// Start Session
app.post('/api/session/:id/start', requireSessionOwnerOrAdmin, (req, res) => {
  if (sonioxService.isConfigured()) {
    for (const [key, gate] of Array.from(sonioxService.activeGates.entries())) {
      if (gate.sessionId !== req.params.id) {
        console.log(`[Session Start] Closing gate for older session "${gate.sessionId}" to maintain concurrency limits.`);
        sonioxService.closeSessionGates(gate.sessionId);
      }
    }
  }
  const session = sessionManager.startSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  // STRICT COST CONTROL: Do NOT open Soniox gates on start. Gates open ONLY when live mic begins streaming!
  res.json(session);
});

// Resume Session (alias to start)
app.post('/api/session/:id/resume', requireSessionOwnerOrAdmin, (req, res) => {
  if (sonioxService.isConfigured()) {
    for (const [key, gate] of Array.from(sonioxService.activeGates.entries())) {
      if (gate.sessionId !== req.params.id) {
        console.log(`[Session Resume] Closing gate for older session "${gate.sessionId}" to maintain concurrency limits.`);
        sonioxService.closeSessionGates(gate.sessionId);
      }
    }
  }
  const session = sessionManager.startSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  // STRICT COST CONTROL: Do NOT open Soniox gates on resume. Gates open ONLY when live mic begins streaming!
  res.json(session);
});

// Pause Session
app.post('/api/session/:id/pause', requireSessionOwnerOrAdmin, (req, res) => {
  sessionManager.setPublisherState(req.params.id, false);
  if (sonioxService.isConfigured()) {
    sonioxService.closeSessionGates(req.params.id);
  }
  const session = sessionManager.pauseSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json(session);
});

// End Session
app.post('/api/session/:id/end', requireSessionOwnerOrAdmin, (req, res) => {
  sessionManager.setPublisherState(req.params.id, false);
  if (sonioxService.isConfigured()) {
    sonioxService.closeSessionGates(req.params.id);
  }
  sttService.stopSimulation();
  const session = sessionManager.endSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json(session);
});

// Publisher Lease Renewal / State
app.post('/api/session/:id/publisher-lease', requireSessionOwnerOrAdmin, (req, res) => {
  const session = sessionManager.getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  const { active, leaseDurationMs } = req.body || {};
  if (active === true || (!session.publisherActive && active !== false)) {
    sessionManager.setPublisherState(req.params.id, true, leaseDurationMs || 10000);
  } else if (active === false) {
    sessionManager.setPublisherState(req.params.id, false);
    if (sonioxService.isConfigured()) {
      sonioxService.closeSessionGates(req.params.id);
    }
  } else {
    sessionManager.touchPublisherLease(req.params.id, leaseDurationMs || 10000);
  }
  res.json({
    success: true,
    publisherActive: sessionManager.isPublisherActive(req.params.id),
    leaseUntil: session.publisherLeaseUntil
  });
});

// Clear current screen text and transcripts for a session (TV and Mobile)
app.post('/api/session/:id/clear', requireSessionOwnerOrAdmin, (req, res) => {
  const session = sessionManager.clearSessionText(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json({ success: true, message: 'Screen text cleared for session' });
});

// Microphone stopped / disabled endpoint
app.post('/api/session/:id/mic-off', requireSessionOwnerOrAdmin, (req, res) => {
  sessionManager.setPublisherState(req.params.id, false);
  if (sonioxService.isConfigured()) {
    sonioxService.onMicrophoneOff(req.params.id);
  }
  res.json({ success: true, message: 'Microphone turned off and Soniox gates shut' });
});

// Delete Session (Master Admin, or Trial user deleting their own temporary session; Shared Imam strictly denied)
app.delete('/api/session/:id', requireSessionDeleter, (req, res) => {
  cancelTrialDisconnectCleanup(sessionManager.getCanonicalId(req.params.id));
  if (sonioxService.isConfigured()) {
    sonioxService.closeSessionGates(req.params.id);
  }
  const success = sessionManager.deleteSession(req.params.id);
  if (!success) return res.status(404).json({ error: 'Session not found' });
  res.json({ success: true, message: 'Session deleted successfully' });
});

app.post('/api/session/:id/delete', requireSessionDeleter, (req, res) => {
  cancelTrialDisconnectCleanup(sessionManager.getCanonicalId(req.params.id));
  if (sonioxService.isConfigured()) {
    sonioxService.closeSessionGates(req.params.id);
  }
  const success = sessionManager.deleteSession(req.params.id);
  if (!success) return res.status(404).json({ error: 'Session not found' });
  res.json({ success: true, message: 'Session deleted successfully' });
});

// Simulation Controls
app.post('/api/session/:id/simulate/start', requireSessionOwnerOrAdmin, (req, res) => {
  const session = sessionManager.getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  sessionManager.startSession(req.params.id);
  sttService.startSimulation(req.body.intervalMs || 4000);
  res.json({ message: 'Simulation started', sessionId: req.params.id });
});

app.post('/api/session/:id/simulate/stop', requireSessionOwnerOrAdmin, (req, res) => {
  sttService.stopSimulation();
  res.json({ message: 'Simulation stopped' });
});

// Direct test text injection (strictly guarded: only allowed when session is active)
app.post('/api/session/:id/inject-text', requireSessionOwnerOrAdmin, async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: 'Text required' });

  const session = sessionManager.getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status !== 'active') {
    return res.status(400).json({
      error: 'Session is not active. Click "Start" or "Resume" first to enable live translation.'
    });
  }

  // Suppress browser Web Speech fallback whenever Soniox is configured, publisher is active,
  // and Soniox is NOT in rate-limit/degraded cooldown (even while gate is reconnecting after 12s silence!).
  const sonioxHandling = sonioxService.isConfigured()
    && (sonioxService.isStreaming(req.params.id) || (sessionManager.isPublisherActive(req.params.id) && !sonioxService.isCooldownActive()));
  if (sonioxHandling && req.body.source === 'browser_mic') {
    return res.json({ success: true, suppressed: true, reason: 'Soniox handles real-time speech stream' });
  }

  const result = await processTranscript({
    text,
    isFinal: true,
    source: req.body.source || 'manual_injection',
    sessionId: req.params.id
  });

  res.json({ success: true, result });
});

// TV Screen Font Size, Layout & Language Settings
app.post('/api/session/:id/tv-settings', requireSessionOwnerOrAdmin, (req, res) => {
  const { fontSize, capacity, audioEnabled, showQr, tvTargetLang, tvScreenMode, tvTextAlign, sourceLanguage } = req.body;
  if (sourceLanguage && sonioxService.isConfigured()) {
    sonioxService.setSourceLanguage(req.params.id, sourceLanguage);
  }
  const session = sessionManager.updateTvSettings(req.params.id, {
    fontSize,
    capacity,
    audioEnabled,
    showQr,
    tvTargetLang,
    tvScreenMode,
    tvTextAlign,
    sourceLanguage
  });
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json({
    success: true,
    tvFontSize: session.tvFontSize,
    tvCapacity: session.tvCapacity,
    tvAudioEnabled: session.tvAudioEnabled,
    tvShowQr: session.tvShowQr !== undefined ? session.tvShowQr : true,
    tvTargetLang: session.tvLanguage,
    tvScreenMode: session.tvScreenMode || 'split',
    tvTextAlign: session.tvTextAlign || 'center',
    sourceLanguage: session.sourceLanguage || 'auto'
  });
});

// Khutbah Archives History (Admin only)
app.get('/api/history', requireAdmin, (req, res) => {
  res.json(sessionManager.history);
});

// Session-specific history runs (multi-day, Admin only)
app.get('/api/session/:id/history', requireAdmin, (req, res) => {
  const runs = sessionManager.getSessionHistory(req.params.id);
  res.json(runs);
});

// Manual archive current session run (Admin only)
app.post('/api/session/:id/archive-current', requireAdmin, (req, res) => {
  const record = sessionManager.archiveSessionRun(req.params.id);
  if (!record) {
    return res.status(400).json({ success: false, error: 'No speech transcripts to archive for this session yet.' });
  }
  res.json({ success: true, record });
});

// Delete specific history record (Admin only)
app.delete('/api/history/:id', requireAdmin, (req, res) => {
  const success = sessionManager.deleteHistoryRecord(req.params.id);
  res.json({ success });
});

// Helper to format feed responses with delta sequence support and full TV settings
function sendSessionFeed(session, req, res) {
  const since = req.query.since;
  const sinceSeq = req.query.since_seq !== undefined ? Number(req.query.since_seq) : null;
  let transcripts = session.transcripts || [];

  if (sinceSeq !== null && !isNaN(sinceSeq)) {
    transcripts = transcripts.filter(t => (t.seq || 0) > sinceSeq);
  } else if (since) {
    const sinceDate = new Date(since).getTime();
    if (!isNaN(sinceDate)) {
      transcripts = transcripts.filter(t => new Date(t.timestamp).getTime() > sinceDate);
    }
  }

  const stats = sessionManager.getSessionStats(session.id);
  const isLive = session.status === 'active';

  const recentReferences = (session.transcripts || [])
    .filter(t => t && t.reference)
    .slice(-25)
    .map(t => ({
      seq: t.seq || null,
      timestamp: t.timestamp || null,
      reference: t.reference
    }));

  res.json({
    sessionId: session.id,
    status: session.status,
    isLive,
    mosqueName: session.mosqueName,
    tvLanguage: session.tvLanguage || session.primaryLanguage || 'en',
    tvScreenMode: session.tvScreenMode || 'split',
    tvTextAlign: session.tvTextAlign || 'center',
    sourceLanguage: session.sourceLanguage || 'auto',
    startedAt: session.startedAt,
    latestAyah: session.detectedAyahs && session.detectedAyahs.length > 0
      ? session.detectedAyahs[session.detectedAyahs.length - 1]
      : null,
    tvFontSize: session.tvFontSize,
    tvCapacity: session.tvCapacity,
    tvAudioEnabled: session.tvAudioEnabled,
    tvShowQr: session.tvShowQr !== undefined ? session.tvShowQr : true,
    transcripts,
    recentReferences,
    stats,
    serverTime: new Date().toISOString()
  });
}

// Live resilient polling feed endpoint for active session (TV zero-config auto-discovery)
app.get('/api/session/current/feed', (req, res) => {
  const session = getActiveOrLatestSession();
  if (!session) return res.status(404).json({ error: 'No active session found' });
  sendSessionFeed(session, req, res);
});

// Live resilient polling feed endpoint for specific session
app.get('/api/session/:id/feed', (req, res) => {
  const session = sessionManager.getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  sendSessionFeed(session, req, res);
});

// Retroactive history backfill endpoint for newly selected languages
app.post('/api/session/:id/backfill', async (req, res) => {
  const { lang } = req.body;
  const session = sessionManager.getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (lang) {
    sessionManager.activateLanguage(session.id, lang);
    await backfillSessionHistory(session.id, lang);
  }
  return res.json({ success: true, transcripts: session.transcripts });
});

// Client presence heartbeat ping (tracks active browser tabs in real time)
app.post('/api/session/:id/ping', (req, res) => {
  const { clientId, role, deviceType, language } = req.body;
  if (clientId) {
    sessionManager.recordHttpPing(req.params.id, {
      clientId,
      role: role || 'attendee',
      deviceType: deviceType || 'phone',
      language: language || 'en'
    });
  }
  const stats = sessionManager.getSessionStats(req.params.id);
  res.json({ success: true, stats });
});

// On-Demand Cached Studio Neural MP3 Endpoint (Edge Neural -> Cartesia Sonic-3 -> Google TTS; LRU cached + in-flight deduplicated)
const ttsAudioCache = new Map();
const ttsInFlight = new Map();
const MAX_TTS_CACHE_ITEMS = 350;

app.post('/api/tts', async (req, res) => {
  const rawText = (req.body && typeof req.body.text === 'string') ? req.body.text.trim() : '';
  const lang = (req.body && typeof req.body.language === 'string' && req.body.language.trim())
    ? req.body.language.trim().slice(0, 10)
    : 'en';
  if (!rawText) {
    return res.status(400).json({ error: 'Text is required' });
  }
  const cleanText = rawText.slice(0, 600);
  const cacheKey = `${lang}:${cleanText}`;

  if (ttsAudioCache.has(cacheKey)) {
    const cached = ttsAudioCache.get(cacheKey);
    // Refresh LRU order
    ttsAudioCache.delete(cacheKey);
    ttsAudioCache.set(cacheKey, cached);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-TTS-Provider', cached.provider || 'cached');
    res.setHeader('X-TTS-Cache', 'HIT');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(cached.buffer);
  }

  try {
    let pending = ttsInFlight.get(cacheKey);
    if (!pending) {
      pending = ttsService.generateMp3WithMeta(cleanText, lang)
        .finally(() => ttsInFlight.delete(cacheKey));
      ttsInFlight.set(cacheKey, pending);
    }
    const result = await pending;
    if (!result || !result.buffer || result.buffer.length < 128) {
      return res.status(503).json({ error: 'Cloud TTS unavailable' });
    }
    ttsAudioCache.set(cacheKey, result);
    while (ttsAudioCache.size > MAX_TTS_CACHE_ITEMS) {
      const oldestKey = ttsAudioCache.keys().next().value;
      ttsAudioCache.delete(oldestKey);
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-TTS-Provider', result.provider || 'neural');
    res.setHeader('X-TTS-Cache', 'MISS');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(result.buffer);
  } catch (err) {
    return res.status(500).json({ error: 'TTS synthesis failed' });
  }
});

// Simple per-IP sliding window rate limiter for public mobile commentary & AI endpoints
const scriptureRateBuckets = new Map();
function allowScriptureRequest(req, maxPerMin = 45) {
  const ip = req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
  const now = Date.now();
  let bucket = scriptureRateBuckets.get(ip);
  if (!bucket || now - bucket.windowStart > 60000) {
    bucket = { windowStart: now, count: 1 };
    scriptureRateBuckets.set(ip, bucket);
    if (scriptureRateBuckets.size > 2000) {
      const oldest = scriptureRateBuckets.keys().next().value;
      scriptureRateBuckets.delete(oldest);
    }
    return true;
  }
  bucket.count += 1;
  return bucket.count <= maxPerMin;
}

// On-Demand Authentic Tafsir / Hadith Sharh (with book citation + localized translation + AI fallback)
app.post('/api/scripture/explain', async (req, res) => {
  if (!allowScriptureRequest(req, 45)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
  }
  const body = req.body || {};
  const kind = body.kind === 'hadith' ? 'hadith' : (body.kind === 'quran' ? 'quran' : '');
  if (!kind) {
    return res.status(400).json({ error: 'Valid scripture kind ("quran" or "hadith") is required.' });
  }
  try {
    const result = await scriptureCommentary.getAuthenticCommentary({
      kind,
      surah: body.surah,
      ayah: body.ayah,
      ayahEnd: body.ayahEnd || null,
      book: body.book,
      bookTitle: typeof body.bookTitle === 'string' ? body.bookTitle.slice(0, 80) : null,
      number: body.number,
      grade: body.grade,
      canonicalArabic: typeof body.canonicalArabic === 'string' ? body.canonicalArabic.slice(0, 700) : '',
      canonicalEnglish: typeof body.canonicalEnglish === 'string' ? body.canonicalEnglish.slice(0, 700) : '',
      cardText: typeof body.cardText === 'string' ? body.cardText.slice(0, 700) : '',
      language: typeof body.language === 'string' ? body.language.trim().slice(0, 10) : 'en'
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(500).json({ error: 'Unable to load commentary right now.' });
  }
});

// On-Demand Simple Everyday AI Explanation (for commentary simplification, selected card, or highlighted text)
app.post('/api/scripture/ai-explain', async (req, res) => {
  if (!allowScriptureRequest(req, 45)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
  }
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 800) : '';
  const selectedText = typeof body.selectedText === 'string' ? body.selectedText.trim().slice(0, 450) : '';
  const contextArabic = typeof body.contextArabic === 'string' ? body.contextArabic.trim().slice(0, 500) : '';
  const existingCommentary = typeof body.existingCommentary === 'string' ? body.existingCommentary.trim().slice(0, 900) : '';
  const referenceLabel = typeof body.referenceLabel === 'string' ? body.referenceLabel.trim().slice(0, 120) : '';
  const referenceKind = body.referenceKind === 'quran' || body.referenceKind === 'hadith' ? body.referenceKind : '';
  const language = typeof body.language === 'string' && body.language.trim() ? body.language.trim().slice(0, 10) : 'en';

  if (!text && !selectedText && !contextArabic) {
    return res.status(400).json({ error: 'Please provide text or highlighted selection to explain.' });
  }

  try {
    const result = await scriptureCommentary.getSimpleAiExplanation({
      text,
      selectedText,
      contextArabic,
      referenceLabel,
      referenceKind,
      existingCommentary,
      language
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(500).json({ error: 'Unable to generate AI explanation right now.' });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// NOORPATH SUPER-APP ENDPOINTS (Library, AI Scholar, Debater, Halal, Paywall)
// ═══════════════════════════════════════════════════════════════════════

app.get('/api/library/catalog', (req, res) => {
  const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
  return res.json({ success: true, ...islamicLibrary.getCatalog(lang) });
});

app.get('/api/library/quran/surahs', (req, res) => {
  const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
  return res.json({ success: true, surahs: islamicLibrary.getSurahs(lang) });
});

app.get('/api/library/quran/surah/:num', async (req, res) => {
  const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
  const page = Number(req.query.page) || 1;
  const pageSize = Number(req.query.pageSize) || 40;
  try {
    const detail = await islamicLibrary.getSurahDetail(req.params.num, { lang, page, pageSize });
    if (!detail) return res.status(404).json({ error: 'Surah not found' });
    return res.json({ success: true, ...detail });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load Surah' });
  }
});

app.get('/api/library/hadith/books', (req, res) => {
  const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
  return res.json({ success: true, books: islamicLibrary.getHadithBooks(lang) });
});

app.get('/api/library/hadith/book/:bookId', async (req, res) => {
  const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
  const page = Number(req.query.page) || 1;
  const pageSize = Number(req.query.pageSize) || 20;
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  try {
    const data = await islamicLibrary.getHadithCollection(req.params.bookId, { page, pageSize, query, lang });
    if (!data) return res.status(404).json({ error: 'Hadith collection not found' });
    return res.json({ success: true, ...data });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load Hadith collection' });
  }
});

app.get('/api/library/book/:bookId', async (req, res) => {
  const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'en';
  try {
    const book = await islamicLibrary.getCuratedBook(req.params.bookId, lang);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    return res.json({ success: true, book });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load book' });
  }
});

app.post('/api/library/search', async (req, res) => {
  if (!allowScriptureRequest(req, 45)) {
    return res.status(429).json({ error: 'Too many requests. Please slow down.' });
  }
  const body = req.body || {};
  try {
    const out = await islamicLibrary.searchLibrary({
      query: typeof body.query === 'string' ? body.query.slice(0, 200) : '',
      genre: typeof body.genre === 'string' ? body.genre : 'all',
      limit: Math.min(25, Math.max(1, Number(body.limit) || 15))
    });
    return res.json({ success: true, ...out });
  } catch (err) {
    return res.status(500).json({ error: 'Library search failed' });
  }
});

// Subscriptions, Quotas & Halal Native Ads
app.get('/api/mobile/entitlement', (req, res) => {
  const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : 'anonymous';
  return res.json({ success: true, entitlement: subscriptionService.getEntitlement(deviceId) });
});

function requireAffiliate(req, res, next) {
  const auth = authService.authenticateRequest(req);
  if (!auth) {
    return res.status(401).json({ success: false, error: 'Partner authentication required' });
  }
  if (auth.role !== 'affiliate') {
    return res.status(403).json({ success: false, error: 'Affiliate partner token required' });
  }
  req.auth = auth;
  next();
}

// Mobile coupon validation (10% discount default, configurable per affiliate)
app.post('/api/mobile/coupon/validate', (req, res) => {
  if (!allowScriptureRequest(req, 45)) {
    return res.status(429).json({ success: false, valid: false, error: 'Too many requests. Please slow down.' });
  }
  const body = req.body || {};
  const result = affiliateService.validateCoupon(body.code, body.plan || 'annual');
  if (!result.valid) {
    return res.status(400).json({ success: false, ...result });
  }
  return res.json({ success: true, ...result });
});

app.post('/api/mobile/subscription/activate', (req, res) => {
  const body = req.body || {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : 'anonymous';
  const plan = typeof body.plan === 'string' ? body.plan : 'annual';
  const rawCoupon = typeof body.couponCode === 'string' ? body.couponCode.trim() : '';

  let appliedCoupon = null;
  let redemption = null;

  if (rawCoupon) {
    const check = affiliateService.validateCoupon(rawCoupon, plan);
    if (!check.valid) {
      return res.status(400).json({
        success: false,
        error: check.error || 'Invalid or inactive coupon code.',
        couponError: true
      });
    }
    const recorded = affiliateService.recordRedemption({
      code: check.code,
      deviceId,
      plan
    });
    redemption = recorded.redemption;
    appliedCoupon = {
      code: check.code,
      affiliateId: check.affiliateId,
      affiliateName: check.affiliateName,
      discountPercent: check.discountPercent,
      originalPrice: check.selectedPlanPricing.originalPrice,
      discountAmount: check.selectedPlanPricing.discountAmount,
      finalPrice: check.selectedPlanPricing.finalPrice
    };
  }

  const entitlement = subscriptionService.activatePlan(deviceId, {
    plan,
    receiptToken: body.receiptToken,
    coupon: appliedCoupon
  });
  return res.json({ success: true, entitlement, appliedCoupon, redemption });
});

// ═══════════════════════════════════════════════════════════════════════
// AFFILIATE & COUPON MANAGEMENT (Master Admin + Self-Service Partner)
// ═══════════════════════════════════════════════════════════════════════

app.get('/api/admin/affiliates/dashboard', requireAdmin, (req, res) => {
  const dashboard = affiliateService.getAdminDashboard({
    affiliateId: typeof req.query.affiliateId === 'string' ? req.query.affiliateId : '',
    code: typeof req.query.code === 'string' ? req.query.code : '',
    search: typeof req.query.search === 'string' ? req.query.search : ''
  });
  return res.json({ success: true, ...dashboard });
});

app.post('/api/admin/affiliates', requireAdmin, (req, res) => {
  try {
    const affiliate = affiliateService.createAffiliate({ ...(req.body || {}), source: 'admin' });
    return res.status(201).json({ success: true, affiliate });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Could not create affiliate' });
  }
});

app.patch('/api/admin/affiliates/:id', requireAdmin, (req, res) => {
  try {
    const affiliate = affiliateService.updateAffiliate(req.params.id, req.body || {});
    return res.json({ success: true, affiliate });
  } catch (err) {
    const status = err.message === 'Affiliate not found.' ? 404 : 400;
    return res.status(status).json({ success: false, error: err.message || 'Could not update affiliate' });
  }
});

app.delete('/api/admin/affiliates/:id', requireAdmin, (req, res) => {
  try {
    const deleted = affiliateService.deleteAffiliate(req.params.id);
    return res.json({ success: true, deleted });
  } catch (err) {
    return res.status(404).json({ success: false, error: err.message || 'Affiliate not found' });
  }
});

app.post('/api/admin/affiliates/:id/mark-paid', requireAdmin, (req, res) => {
  try {
    const out = affiliateService.markAffiliateCommissionsPaid(req.params.id, {
      note: req.body && typeof req.body.note === 'string' ? req.body.note : ''
    });
    return res.json({ success: true, ...out });
  } catch (err) {
    return res.status(404).json({ success: false, error: err.message || 'Affiliate not found' });
  }
});

app.get('/api/admin/affiliates/export.csv', requireAdmin, (req, res) => {
  const csv = affiliateService.exportRedemptionsCsv({
    affiliateId: typeof req.query.affiliateId === 'string' ? req.query.affiliateId : '',
    code: typeof req.query.code === 'string' ? req.query.code : ''
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="noorpath-affiliate-redemptions.csv"');
  return res.send(csv);
});

// Self-service Affiliate Partner endpoints
app.get('/api/affiliate/check-code', (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  return res.json(affiliateService.isCodeAvailable(code));
});

app.post('/api/affiliate/signup', (req, res) => {
  if (!allowScriptureRequest(req, 20)) {
    return res.status(429).json({ success: false, error: 'Too many signup attempts. Please wait a moment.' });
  }
  try {
    const aff = affiliateService.signupAffiliate(req.body || {});
    const token = authService.issueAffiliateToken(aff.id);
    const dashboard = affiliateService.getPartnerDashboard(aff.id);
    return res.status(201).json({ success: true, token, dashboard });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Could not complete signup' });
  }
});

app.post('/api/affiliate/login', (req, res) => {
  if (!allowScriptureRequest(req, 30)) {
    return res.status(429).json({ success: false, error: 'Too many login attempts. Please wait a moment.' });
  }
  const body = req.body || {};
  const identifier = body.identifier || body.email || body.code || '';
  const aff = affiliateService.authenticateAffiliate({ identifier, password: body.password });
  if (!aff) {
    return res.status(401).json({ success: false, error: 'Invalid email/code or password.' });
  }
  const token = authService.issueAffiliateToken(aff.id);
  const dashboard = affiliateService.getPartnerDashboard(aff.id);
  return res.json({ success: true, token, dashboard });
});

app.get('/api/affiliate/me', requireAffiliate, (req, res) => {
  const dashboard = affiliateService.getPartnerDashboard(req.auth.affiliateId);
  if (!dashboard) {
    return res.status(404).json({ success: false, error: 'Partner account no longer exists.' });
  }
  return res.json({ success: true, dashboard });
});

app.post('/api/mobile/subscription/downgrade', (req, res) => {
  const body = req.body || {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : 'anonymous';
  const entitlement = subscriptionService.downgradeToFree(deviceId);
  return res.json({ success: true, entitlement });
});

app.get('/api/mobile/halal-ads', (req, res) => {
  const placement = typeof req.query.placement === 'string' ? req.query.placement : 'library';
  return res.json({ success: true, ads: subscriptionService.getHalalNativeAds(placement) });
});

// AI Scholar Companion ("AI Mufti" Research Assistant)
app.post('/api/ai/scholar', async (req, res) => {
  if (!allowScriptureRequest(req, 30)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const body = req.body || {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : 'anonymous';
  const quota = subscriptionService.consumeQuota(deviceId, 'scholar', 1);
  if (!quota.allowed) {
    return res.status(402).json({
      success: false,
      quotaExceeded: true,
      error: quota.upgradeReason,
      entitlement: quota.entitlement
    });
  }
  try {
    const result = await islamicAi.askScholar({
      question: body.question,
      history: body.history,
      madhhab: body.madhhab || 'general',
      language: body.language || 'en'
    });
    return res.json({ success: true, ...result, entitlement: quota.entitlement });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Unable to answer right now' });
  }
});

// Non-Muslim Explore Islam, Religious Debater & Dawah Practice Simulator
app.post('/api/ai/debater', async (req, res) => {
  if (!allowScriptureRequest(req, 30)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const body = req.body || {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : 'anonymous';
  const mode = typeof body.mode === 'string' ? body.mode : 'seeker';
  const currentEnt = subscriptionService.getEntitlement(deviceId);
  if (mode === 'dawah_practice' && !currentEnt.isPro) {
    return res.status(402).json({
      success: false,
      proRequired: true,
      error: 'The Dawah Practice Simulator is part of NoorPath Pro. Switch to Pro to practice realistic roleplay with live coaching.',
      entitlement: currentEnt
    });
  }
  const quota = subscriptionService.consumeQuota(deviceId, 'debater', 1);
  if (!quota.allowed) {
    return res.status(402).json({
      success: false,
      quotaExceeded: true,
      error: quota.upgradeReason,
      entitlement: quota.entitlement
    });
  }
  try {
    const result = await islamicAi.askDebater({
      message: body.message,
      history: body.history,
      mode,
      worldview: body.worldview || 'agnostic',
      topic: body.topic || '',
      language: body.language || 'en'
    });
    return res.json({ success: true, ...result, entitlement: quota.entitlement });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Unable to respond right now' });
  }
});

// AI Halal Camera Ingredient Label, Barcode & E-Number Scanner
app.post('/api/ai/halal-scan', async (req, res) => {
  if (!allowScriptureRequest(req, 30)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const body = req.body || {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : 'anonymous';
  const quota = subscriptionService.consumeQuota(deviceId, 'halalScan', 1);
  if (!quota.allowed) {
    return res.status(402).json({
      success: false,
      quotaExceeded: true,
      error: quota.upgradeReason,
      entitlement: quota.entitlement
    });
  }
  try {
    const result = await islamicAi.analyzeHalal({
      imageBase64: typeof body.imageBase64 === 'string' ? body.imageBase64 : '',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg',
      ingredientsText: typeof body.ingredientsText === 'string' ? body.ingredientsText.slice(0, 3000) : '',
      barcode: typeof body.barcode === 'string' ? body.barcode.trim() : '',
      userQuery: typeof body.userQuery === 'string' ? body.userQuery.slice(0, 600) : '',
      enableWebSearch: body.enableWebSearch !== false,
      madhhab: body.madhhab || 'general',
      language: body.language || 'en'
    });
    return res.json({ success: true, ...result, entitlement: quota.entitlement });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Halal analysis failed' });
  }
});

// AI Islamic Research & Study Assistant (unlimited during testing)
app.post('/api/ai/research', async (req, res) => {
  if (!allowScriptureRequest(req, 30)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const body = req.body || {};
  try {
    const result = await islamicAi.askResearch({
      query: typeof body.query === 'string' ? body.query : '',
      history: Array.isArray(body.history) ? body.history : [],
      focus: typeof body.focus === 'string' ? body.focus : 'all',
      madhhab: body.madhhab || 'general',
      language: body.language || 'en'
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Research request failed' });
  }
});

// Invite a Friend QR Code generator (real scannable QR PNG data URL)
app.get('/api/invite/qr', async (req, res) => {
  try {
    const rawCode = typeof req.query.code === 'string' ? req.query.code.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : '';
    const baseInvite = 'https://mishkah-apk.187.52.124.4.sslip.io/';
    const inviteUrl = rawCode ? `${baseInvite}?ref=${encodeURIComponent(rawCode)}` : baseInvite;
    const dataUrl = await QRCode.toDataURL(inviteUrl, { width: 320, margin: 1, color: { dark: '#0b1f17', light: '#ffffff' } });
    return res.json({ success: true, inviteUrl, dataUrl });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Could not generate QR code' });
  }
});

// AI Friday Khutbah Digest, Action Plan & Family Quiz
app.post('/api/ai/khutbah-digest', async (req, res) => {
  if (!allowScriptureRequest(req, 20)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const body = req.body || {};
  try {
    const digest = await islamicAi.generateKhutbahDigest({
      mosqueName: typeof body.mosqueName === 'string' ? body.mosqueName.slice(0, 120) : 'Friday Khutbah',
      transcripts: Array.isArray(body.transcripts) ? body.transcripts.slice(0, 120) : [],
      language: body.language || 'en'
    });
    return res.json({ success: true, digest });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Unable to generate digest' });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// GEOCODING PROXY (Free Key-Less Search & Reverse Geocode for Map Picker)
// ═══════════════════════════════════════════════════════════════════════

app.get('/api/geo/search', async (req, res) => {
  if (!allowScriptureRequest(req, 60)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';
  try {
    const out = await geoService.searchPlaces(q, lang);
    return res.json({ success: true, ...out });
  } catch (err) {
    return res.status(400).json({ success: false, results: [], error: err.message || 'Invalid search query' });
  }
});

app.get('/api/geo/reverse', async (req, res) => {
  if (!allowScriptureRequest(req, 60)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const lat = req.query.lat;
  const lon = req.query.lon ?? req.query.lng;
  const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';
  try {
    const place = await geoService.reverseGeocode(lat, lon, lang);
    return res.json({ success: true, place });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Invalid coordinates' });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// REAL-TIME PERSONAL LIVE TRANSLATE (Soniox Streaming + Instant Text)
// ═══════════════════════════════════════════════════════════════════════

const textTranslateCache = new Map();
const TEXT_TRANSLATE_CACHE_MAX = 1000;

app.post('/api/mobile/live/start', async (req, res) => {
  if (!allowScriptureRequest(req, 30)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }
  const body = req.body || {};
  const deviceId = String(body.deviceId || 'anonymous').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'anonymous';
  const sourceLang = typeof body.sourceLang === 'string' && body.sourceLang.trim() ? body.sourceLang.trim() : 'auto';
  const targetLang = typeof body.targetLang === 'string' && body.targetLang.trim() ? body.targetLang.trim() : 'en';
  const demo = Boolean(body.demo);

  try {
    // Enforce max 1 active personal session per device
    for (const [id, sess] of Array.from(sessionManager.sessions.entries())) {
      if (sess.isPersonal && sess.ownerDeviceId === deviceId) {
        destroyTrialSession(id, 'replaced-by-new-personal-live');
      }
    }

    const sessionId = `pl-${crypto.randomBytes(4).toString('hex')}`;
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const hostUrl = `${protocol}://${req.get('host')}`;

    const session = await sessionManager.createSession({
      sessionId,
      mosqueName: demo ? 'NoorPath Voice Preview' : 'NoorPath Live Translate',
      primaryLanguage: targetLang,
      hostUrl,
      isTemporary: true
    });
    session.isPersonal = true;
    session.ownerDeviceId = deviceId;
    session.demo = demo;
    session.sourceLanguage = sourceLang;

    // Start directly WITHOUT closing existing Mosque sessions
    sessionManager.startSession(session.id);

    if (sonioxService.isConfigured()) {
      sonioxService.setSourceLanguage(session.id, sourceLang, { isPersonal: true });
    }

    const token = authService.issueTrialToken(session.id);
    const entitlement = subscriptionService.getEntitlement(deviceId);

    return res.json({
      success: true,
      sessionId: session.id,
      token,
      wsPath: '/ws',
      sourceLang,
      targetLang,
      demo,
      sonioxConfigured: sonioxService.isConfigured(),
      entitlement
    });
  } catch (err) {
    console.error('[PersonalLive] Start failed:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to start live translation session' });
  }
});

app.post('/api/translate/text', async (req, res) => {
  if (!allowScriptureRequest(req, 120)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ success: false, error: 'Text is required.' });
  }
  if (text.length > 1500) {
    return res.status(400).json({ success: false, error: 'Text must be 1,500 characters or fewer.' });
  }
  const sourceLang = typeof body.sourceLang === 'string' && body.sourceLang.trim() ? body.sourceLang.trim() : 'auto';
  const targetLang = typeof body.targetLang === 'string' && body.targetLang.trim() ? body.targetLang.trim() : 'en';
  const refine = Boolean(body.refine);

  const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);
  const cacheKey = `${sourceLang}|${targetLang}|${refine ? 'ref' : 'fast'}|${hash}`;
  if (textTranslateCache.has(cacheKey)) {
    return res.json({ success: true, ...textTranslateCache.get(cacheKey), cached: true });
  }

  try {
    const fast = await translationService.translateAny(text, targetLang, sourceLang);
    let finalTranslation = fast.translation;
    let quality = 'fast';
    let detectedLang = fast.detectedLang || null;

    if (refine && sourceLang !== targetLang && text.length >= 4 && !(sourceLang === 'auto' && detectedLang && detectedLang.toLowerCase().split('-')[0] === targetLang.toLowerCase().split('-')[0])) {
      if (llmGateway.isConfigured()) {
        try {
          const llmRes = await llmGateway.chat({
            systemPrompt: `You are a professional translator specializing in everyday speech and Islamic content (Khutbah, Qur'an, Hadith, Du'a). Translate faithfully into language code "${targetLang}". Preserve Islamic terms accurately. Output ONLY the translated text with zero explanations or quotes.`,
            messages: [{ role: 'user', content: text }],
            temperature: 0.15,
            maxTokens: 600,
            timeoutMs: 6000
          });
          if (llmRes && llmRes.text && llmRes.text.trim()) {
            finalTranslation = llmRes.text.trim().replace(/^["']|["']$/g, '');
            quality = 'refined';
          }
        } catch (_) {
          // Keep fast translation on LLM timeout/failure
        }
      }
    }

    let reference = null;
    if (refine) {
      try {
        reference = await scriptureDetector.detect({
          arabicText: /[\u0600-\u06FF]/.test(text) ? text : '',
          englishText: targetLang === 'en' ? finalTranslation : text
        });
      } catch (_) {}
    }

    const result = {
      translation: finalTranslation,
      detectedLang,
      quality,
      reference
    };
    textTranslateCache.set(cacheKey, result);
    while (textTranslateCache.size > TEXT_TRANSLATE_CACHE_MAX) {
      const oldest = textTranslateCache.keys().next().value;
      textTranslateCache.delete(oldest);
    }
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Translation failed. Please retry.' });
  }
});

// "NoorPath Live Translate" Fallback Clip Endpoint (unlimited during testing)
app.post('/api/mobile/transcribe-clip', async (req, res) => {
  if (!allowScriptureRequest(req, 60)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  const body = req.body || {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : 'anonymous';
  const targetLang = typeof body.targetLang === 'string' && body.targetLang.trim() ? body.targetLang.trim() : 'en';
  const sourceLang = typeof body.sourceLang === 'string' && body.sourceLang.trim() ? body.sourceLang.trim() : 'auto';
  const entitlement = subscriptionService.getEntitlement(deviceId);
  const quota = { allowed: true, entitlement };

  let transcript = typeof body.textOverride === 'string' ? body.textOverride.trim() : '';
  let sttProvider = 'text-input';

  if (!transcript && body.audioBase64) {
    const sttRes = await llmGateway.transcribeAudio({
      audioBase64: body.audioBase64,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'audio/m4a',
      sourceLang
    });
    if (sttRes && sttRes.transcript) {
      transcript = sttRes.transcript;
      sttProvider = sttRes.provider;
    } else {
      return res.json({
        success: true,
        transcript: '',
        translation: '',
        reference: null,
        requiresGeminiKey: !llmGateway.geminiKey && !llmGateway.deepgramKey,
        sttProvider: 'unavailable',
        entitlement: quota.entitlement
      });
    }
  }

  if (!transcript) {
    return res.json({
      success: true,
      transcript: '',
      translation: '',
      reference: null,
      sttProvider,
      entitlement: quota.entitlement
    });
  }

  let translation = transcript;
  if (targetLang !== sourceLang && translationService && typeof translationService.translate === 'function') {
    try {
      const tr = await translationService.translate(transcript, targetLang);
      if (tr && !tr.startsWith(`[${targetLang.toUpperCase()}]`)) {
        translation = tr.trim();
      }
    } catch (_) {}
  }

  let reference = null;
  try {
    reference = await scriptureDetector.detect({
      arabicText: /[\u0600-\u06FF]/.test(transcript) ? transcript : '',
      englishText: targetLang === 'en' ? translation : transcript
    });
  } catch (_) {}

  return res.json({
    success: true,
    transcript,
    translation,
    reference,
    sttProvider,
    entitlement: quota.entitlement
  });
});

// WebSocket Connection Handler
wss.on('connection', (ws, req) => {
  let userSessionId = null;
  let userRole = 'attendee';
  let userLanguage = 'en';
  let wsAuth = null;

  const isAuthorizedForSession = (sid) => {
    if (!wsAuth || !sid) return false;
    if (!isScopedAuthStillActive(wsAuth)) return false;
    return authService.canControlSession(wsAuth, sid, sessionManager.getCanonicalId(sid));
  };

  // Parse connection URL query string for immediate session, role, and token binding
  if (req && req.url) {
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      const urlSession = parsedUrl.searchParams.get('session');
      const urlRole = parsedUrl.searchParams.get('role');
      const urlLang = parsedUrl.searchParams.get('lang');
      const urlToken = parsedUrl.searchParams.get('token');
      if (urlToken) {
        wsAuth = authService.verifyToken(urlToken);
      }
      if (urlRole && urlRole !== 'admin') {
        userRole = urlRole;
      } else if (urlRole === 'admin' && wsAuth) {
        userRole = 'admin';
      }
      if (urlLang) userLanguage = urlLang;
      if (urlSession) {
        if (urlSession === 'current') {
          const current = getActiveOrLatestSession();
          userSessionId = current ? current.id : null;
        } else {
          const resolved = sessionManager.getSession(urlSession);
          userSessionId = resolved ? resolved.id : null;
        }
      }
    } catch (_) {}
  }

  ws.on('message', async (raw, isBinary) => {
    try {
      // Check if message is binary audio chunk from microphone
      if (isBinary) {
        if (Buffer.isBuffer(raw) && raw.length >= 2) {
          const pcm = raw.length % 2 === 0 ? raw : raw.subarray(0, raw.length - 1);
          if (pcm.length >= 2) {
            // STRICT AUTHENTICATION, SESSION ISOLATION & BILLING PROTECTION:
            // Drop binary audio unless authenticated as admin/trial owner for this active session
            if (!userSessionId || userRole !== 'admin' || !isAuthorizedForSession(userSessionId)) {
              return;
            }
            const session = sessionManager.getSession(userSessionId);
            if (!session || session.status !== 'active') {
              return;
            }
            if (session.isTemporary) {
              sessionManager.touchTrialSession(session.id);
            }
            // Demo voice preview (Settings text size demo box) caps at 35s; normal live sessions are unlimited during testing
            if (session.isPersonal && session.demo) {
              session._pcmBytes = (session._pcmBytes || 0) + pcm.length;
              if (session._pcmBytes / 32000 > 35) {
                try { ws.send(JSON.stringify({ type: 'SESSION_LIMIT', reason: 'demo' })); } catch (_) {}
                sessionManager.setPublisherState(session.id, false);
                if (sonioxService.isConfigured()) sonioxService.onMicrophoneOff(session.id);
                return;
              }
            }
            // Ensure publisher lease is active and touched
            if (!sessionManager.isPublisherActive(userSessionId)) {
              sessionManager.setPublisherState(userSessionId, true, 10000);
            } else {
              sessionManager.touchPublisherLease(userSessionId, 10000);
            }
            if (sonioxService.isConfigured()) {
              latencyMetrics.recordPcmChunk(session.id, true);
              sonioxService.broadcastAudio(pcm, session.id);
            } else {
              latencyMetrics.recordPcmChunk(session.id, true);
              sttService.sendAudioChunk(pcm);
            }
          }
        }
        return;
      }

      const msg = JSON.parse(raw.toString());

      if (msg.token && typeof msg.token === 'string') {
        const verified = authService.verifyToken(msg.token);
        if (verified) wsAuth = verified;
      }

      if (msg.type === 'JOIN_ROOM') {
        let requestedSessionId = msg.sessionId || userSessionId;
        if (!requestedSessionId || requestedSessionId === 'current') {
          const current = getActiveOrLatestSession();
          requestedSessionId = current ? current.id : activeLiveSessionId;
        }
        if (!requestedSessionId) {
          console.warn('[WS] JOIN_ROOM received without sessionId; ignoring.');
          return;
        }
        const requestedRole = msg.role || userRole || 'attendee';
        userLanguage = msg.language || userLanguage || 'en';

        // Resolve canonical session ID — NEVER auto-create a phantom session for stale/deleted IDs
        const resolvedSession = sessionManager.getSession(requestedSessionId);
        if (!resolvedSession) {
          console.log(`[WS] JOIN_ROOM rejected for non-existent/deleted session "${requestedSessionId}" (no auto-creation).`);
          try {
            ws.send(JSON.stringify({
              type: 'SESSION_NOT_FOUND',
              sessionId: requestedSessionId,
              error: 'Session does not exist or has been deleted'
            }));
          } catch (_) {}
          return;
        }

        // Admin/publisher room join requires valid signed admin or scoped trial token
        if (requestedRole === 'admin' && !isAuthorizedForSession(resolvedSession.id)) {
          try {
            ws.send(JSON.stringify({
              type: 'AUTH_REQUIRED',
              error: 'Authentication required for admin console access'
            }));
          } catch (_) {}
          return;
        }

        userRole = requestedRole;
        userSessionId = resolvedSession.id;

        sessionManager.addSubscriber(userSessionId, ws, {
          role: userRole,
          language: userLanguage,
          clientId: msg.clientId,
          deviceType: msg.deviceType,
          authRole: (userRole === 'admin' && wsAuth) ? wsAuth.role : null,
          authFp: (userRole === 'admin' && wsAuth) ? (wsAuth.fp || null) : null
        });

        if (userRole === 'admin' && resolvedSession.isTemporary) {
          cancelTrialDisconnectCleanup(resolvedSession.id);
          sessionManager.touchTrialSession(resolvedSession.id);
        }

        // Send confirmation and current session info
        const currentSession = sessionManager.getSession(userSessionId);
        ws.send(JSON.stringify({
          type: 'JOINED_SUCCESS',
          sessionId: userSessionId,
          session: currentSession,
          stats: sessionManager.getSessionStats(userSessionId),
          serverTime: Date.now()
        }));
      }

      if (msg.type === 'HEARTBEAT' || msg.type === 'PING') {
        sessionManager.touchSubscriber(userSessionId, ws, {
          deviceType: msg.deviceType,
          language: msg.language,
          clientId: msg.clientId
        });
        if (userRole === 'admin' && userSessionId && isAuthorizedForSession(userSessionId)) {
          sessionManager.touchTrialSession(userSessionId);
        }
        if (typeof msg.latencyP95Ms === 'number') {
          latencyMetrics.recordClientHeartbeat(userSessionId, msg.role || userRole, msg.latencyP95Ms);
        }
        ws.send(JSON.stringify({ type: 'PONG', serverTime: Date.now() }));
      }

      if (msg.type === 'CHANGE_LANGUAGE') {
        userLanguage = msg.language || 'en';
        const rawSid = msg.sessionId || userSessionId;
        const targetSid = sessionManager.getCanonicalId(rawSid) || rawSid;
        if (targetSid) {
          userSessionId = targetSid;
          sessionManager.updateSubscriberLanguage(targetSid, ws, userLanguage);
          sessionManager.activateLanguage(targetSid, userLanguage);
          ws.send(JSON.stringify({
            type: 'LANGUAGE_CHANGED',
            sessionId: targetSid,
            language: userLanguage,
            stats: sessionManager.getSessionStats(targetSid)
          }));
        }
      }

      if (msg.type === 'SET_SOURCE_LANGUAGE') {
        const sourceLang = msg.sourceLang || 'auto';
        const targetSessionId = msg.sessionId || userSessionId;
        if (!isAuthorizedForSession(targetSessionId)) {
          try { ws.send(JSON.stringify({ type: 'AUTH_REQUIRED', error: 'Authentication required' })); } catch (_) {}
          return;
        }
        const currentSession = sessionManager.getSession(targetSessionId);
        if (currentSession) {
          currentSession.sourceLanguage = sourceLang;
        }
        if (sonioxService.isConfigured()) {
          sonioxService.setSourceLanguage(targetSessionId, sourceLang, {
            isPersonal: Boolean(currentSession && currentSession.isPersonal)
          });
        }
        sessionManager.broadcastToSession(targetSessionId, {
          type: 'SOURCE_LANGUAGE_CHANGED',
          sourceLang
        });
      }

      if (msg.type === 'UPDATE_TV_SETTINGS') {
        const { fontSize, capacity, audioEnabled, showQr, sessionId, tvTargetLang, tvScreenMode, tvTextAlign, sourceLanguage } = msg;
        const targetSessionId = sessionId || userSessionId;
        if (!isAuthorizedForSession(targetSessionId)) {
          try { ws.send(JSON.stringify({ type: 'AUTH_REQUIRED', error: 'Authentication required' })); } catch (_) {}
          return;
        }
        if (sourceLanguage) {
          if (sonioxService.isConfigured()) {
            sonioxService.setSourceLanguage(targetSessionId, sourceLanguage);
          }
          sessionManager.broadcastToSession(targetSessionId, {
            type: 'SOURCE_LANGUAGE_CHANGED',
            sourceLang: sourceLanguage
          });
        }
        sessionManager.updateTvSettings(targetSessionId, {
          fontSize,
          capacity,
          audioEnabled,
          showQr,
          tvTargetLang,
          tvScreenMode,
          tvTextAlign,
          sourceLanguage
        });
      }

      if (msg.type === 'CLEAR_SESSION_TEXT') {
        const targetSessionId = msg.sessionId || userSessionId;
        if (!isAuthorizedForSession(targetSessionId)) {
          try { ws.send(JSON.stringify({ type: 'AUTH_REQUIRED', error: 'Authentication required' })); } catch (_) {}
          return;
        }
        sessionManager.clearSessionText(targetSessionId);
      }

      if (msg.type === 'PUBLISHER_HEARTBEAT') {
        const targetSid = msg.sessionId || userSessionId;
        if (targetSid && userRole === 'admin' && isAuthorizedForSession(targetSid)) {
          sessionManager.touchPublisherLease(targetSid, 10000);
          sessionManager.touchTrialSession(targetSid);
          latencyMetrics.recordAdminHeartbeat(targetSid, {
            lateFrames: msg.lateFrames,
            tabHidden: msg.tabHidden,
            sampleRate: msg.sampleRate,
            usingWorklet: msg.usingWorklet
          });
        }
      }

      if (msg.type === 'MIC_OFF') {
        const targetSessionId = msg.sessionId || userSessionId;
        if (targetSessionId && isAuthorizedForSession(targetSessionId)) {
          sessionManager.setPublisherState(targetSessionId, false);
          if (sonioxService.isConfigured()) {
            sonioxService.onMicrophoneOff(targetSessionId);
          }
        }
      }

      if (msg.type === 'AUDIO_DATA') {
        // Base64 audio chunk from browser WebRTC/MediaRecorder
        if (msg.base64Audio) {
          const sid = msg.sessionId || userSessionId;
          if (!sid || userRole !== 'admin' || !isAuthorizedForSession(sid)) {
            return;
          }
          const session = sessionManager.getSession(sid);
          if (!session || session.status !== 'active') {
            return;
          }
          if (session.isTemporary) {
            sessionManager.touchTrialSession(session.id);
          }
          if (!sessionManager.isPublisherActive(session.id)) {
            sessionManager.setPublisherState(session.id, true, 10000);
          } else {
            sessionManager.touchPublisherLease(session.id, 10000);
          }
          const audioBuffer = Buffer.from(msg.base64Audio, 'base64');
          latencyMetrics.recordPcmChunk(session.id, true);
          if (sonioxService.isConfigured()) {
            sonioxService.broadcastAudio(audioBuffer, session.id);
          } else {
            sttService.sendAudioChunk(audioBuffer);
          }
        }
      }

      if (msg.type === 'DIRECT_SPEECH') {
        // Direct speech from browser Web Speech API
        if (msg.text && userSessionId && userRole === 'admin' && isAuthorizedForSession(userSessionId)) {
          sttService.emit('transcript', {
            text: msg.text,
            isFinal: true,
            source: 'browser_mic',
            sessionId: userSessionId
          });
        }
      }
    } catch (err) {
      console.warn('[WS] Error processing message:', err.message);
    }
  });

  ws.on('close', () => {
    const closedSid = userSessionId;
    const closedRole = userRole;
    sessionManager.removeSubscriber(closedSid, ws);
    if (closedRole === 'admin' && closedSid) {
      const sess = sessionManager.getSession(closedSid);
      if (sess && sess.isTemporary && !sessionManager.hasActiveAdminSubscriber(closedSid)) {
        scheduleTrialDisconnectCleanup(closedSid);
      }
    }
  });
});

if (!process.env.VERCEL) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(` NoorPath Live Khutbah Translation Platform is LIVE `);
    console.log(` Port: http://0.0.0.0:${PORT}                         `);
    console.log(` Admin Control Panel: http://localhost:${PORT}/admin.html`);
    console.log(` Live TV Display:     http://localhost:${PORT}/display.html`);
    console.log(` Mobile Attendee Join: http://localhost:${PORT}/join.html`);
    console.log(`====================================================`);
  });
}

module.exports = { app, server, sessionManager, sttService, scriptureDetector, scriptureCommentary };
