/**
 * Soniox Real-Time Speech Translation Service
 * 
 * Implements the "Dynamic Language Gates" Audio Fan-Out Architecture with Multi-Session Isolation:
 *  - Full Multi-Session Support: gates and audio streams are partitioned per sessionId.
 *  - Two or more sessions running on different laptops never cross-talk or conflict.
 *  - Dynamic On-Demand Gates: opens 1 Soniox WebSocket stream per active language in each session.
 *  - Audio Fan-Out: duplicates PCM audio in server memory and pipes to active gates of the target session.
 *  - Append-and-Replace Live Streaming:
 *      * Finalized tokens (is_final: true) are appended permanently to stable text.
 *      * Provisional tokens (is_final: false) replace the live tail every frame.
 *      * Continuous sentence commits on punctuation (. ! ? ؟ ۔) without waiting for pauses.
 *      * Monotonic sequence (seq) numbering for rock-solid ordering and deduplication.
 *  - Zero Data Loss on Reconnect: commits pending text on disconnect and buffers up to
 *    15s of audio frames during socket reconnects.
 *  - Keepalive pings every 5s prevent idle stream timeouts during Khutbah pauses.
 *  - Auto-closes gates on inactivity ($0 cost for unused languages) per session.
 */

const WebSocket = require('ws');
const EventEmitter = require('events');

const SONIOX_WS_ENDPOINT = 'wss://stt-rt.soniox.com/transcribe-websocket';
const DEFAULT_MODEL = process.env.SONIOX_MODEL || 'stt-rt-v5';
const SAMPLE_RATE = 16000;
const NUM_CHANNELS = 1;

// Soniox only accepts base ISO-639-1 codes (no regional subtags like zh-TW).
// Map app language codes → Soniox accepted translation target codes.
const SONIOX_LANG_MAP = {
  'zh-TW': 'zh',  // Traditional Chinese → same Soniox zh gate (Mandarin model handles both scripts)
};

// Whitelist of translation target languages supported natively by Soniox.
// Languages not in this list (e.g. 'so' Somali, 'uz' Uzbek) reject with HTTP 400
// and are automatically translated via the server's neural translation pipeline.
const SONIOX_SUPPORTED_TRANSLATION_LANGUAGES = new Set([
  'en', 'tr', 'ur', 'bn', 'fr', 'zh', 'zh-TW', 'id', 'es', 'de', 'it', 'pt', 'ar', 'ru', 'ja', 'ko', 'hi'
]);

let s2t = null;
try {
  s2t = require('chinese-s2t').s2t;
} catch (_) {}

const PARTIAL_THROTTLE_MS = 60;
const KEEPALIVE_MS = 5000;
const MAX_QUEUE_BYTES = 16000 * 2 * 15; // 15 seconds of 16kHz 16-bit PCM (480,000 bytes)
const SENTENCE_END = /[.!?؟。！？۔।]\s*/g; // Sentence punctuation (incl. Arabic ؟, Urdu ۔, Bengali ।, Chinese 。！？)
const CLAUSE_END = /[,،;؛]\s*/g; // Clause/Du'a comma boundary when reciting continuously
const MAX_SEGMENT_CHARS = 120; // Compact card-friendly cap for continuous speech without punctuation
const MAX_CONCURRENT_GATES = parseInt(process.env.SONIOX_MAX_CONCURRENT_STREAMS || '5', 10);
const SILENCE_AUTO_CLOSE_MS = 12000; // 12 seconds of silence -> close gate to stop Soniox billing ($0 idle cost)
const SILENCE_RMS_THRESHOLD = parseInt(process.env.SONIOX_SILENCE_RMS_THRESHOLD || '80', 10); // 16-bit PCM RMS threshold for voice activity

/**
 * Calculates Root Mean Square (RMS) sound energy of 16-bit PCM mono audio.
 * Ambient room silence is typically < 100-150. Human speech is 800 - 15,000+.
 */
function calculateRMS(pcmBuffer) {
  if (!pcmBuffer || pcmBuffer.length < 2) return 0;
  let sum = 0;
  const samples = Math.floor(pcmBuffer.length / 2);
  for (let i = 0; i < samples * 2; i += 2) {
    const sample = pcmBuffer.readInt16LE(i);
    sum += sample * sample;
  }
  return Math.sqrt(sum / samples);
}

// Per-language glossaries (carefully phrased to prevent unwanted replacements)
const GLOSSARY = {
  en: [
    { source: 'صلاة', target: 'Salah' },
    { source: 'زكاة', target: 'Zakat' },
    { source: 'تقوى', target: 'Taqwa' },
    { source: 'الجنة', target: 'Jannah' },
    { source: 'جهنم', target: 'Jahannam' },
    { source: 'السنة النبوية', target: 'the Sunnah' },
    { source: 'صلى الله عليه وسلم', target: 'ﷺ' },
    { source: 'رضي الله عنه', target: '(may Allah be pleased with him)' },
    { source: 'عز وجل', target: '(the Mighty and Majestic)' },
    { source: 'سبحان الله', target: 'SubhanAllah' },
    { source: 'الحمد لله', target: 'Alhamdulillah' },
    { source: 'إن شاء الله', target: "In sha' Allah" },
    { source: 'الله أكبر', target: 'Allahu Akbar' },
    { source: 'خطبة', target: 'Khutbah' },
    { source: 'مسجد', target: 'Masjid' },
    { source: 'إمام', target: 'Imam' },
    { source: 'دعاء', target: "Du'a" },
    { source: 'حديث', target: 'Hadith' }
  ]
};

function isSpecialToken(text) {
  if (!text) return true;
  const t = text.trim();
  return t === '<end>' || t === '<fin>' || /^<.*>$/.test(t);
}

/**
 * Normalize transcript text for cross-gate alignment (strips diacritics, punctuation, case).
 */
function normalizeUtteranceText(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSameSpokenUtterance(normA, normB) {
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const minLen = Math.min(normA.length, normB.length);
  const maxLen = Math.max(normA.length, normB.length);
  if (minLen >= 8 && (normA.includes(normB) || normB.includes(normA)) && (minLen / maxLen) >= 0.72) {
    return true;
  }
  const wordsA = normA.split(' ').filter(Boolean);
  const wordsB = normB.split(' ').filter(Boolean);
  if (wordsA.length < 2 || wordsB.length < 2) return false;
  const setB = new Set(wordsB);
  let shared = 0;
  for (const w of wordsA) {
    if (setB.has(w)) shared++;
  }
  return (shared / Math.max(wordsA.length, wordsB.length)) >= 0.75;
}

class SonioxGateManager extends EventEmitter {
  constructor(apiKey = process.env.SONIOX_API_KEY) {
    super();
    this.apiKey = (apiKey || '').trim();
    // Key format: "${sessionId}:${langCode}" -> gate object
    this.activeGates = new Map();
    // Key format: "${sessionId}:${langCode}" -> timer
    this.gateRemovalTimers = new Map();
    // Key format: "${sessionId}" -> timer (auto-close inactive session gates)
    this.sessionInactivityTimers = new Map();
    // Key format: "${sessionId}" -> { lang: string, hints: string[] }
    this.sessionSourceLanguages = new Map();
    // Key format: "${sessionId}" -> monotonic sequence counter
    this.sessionSequences = new Map();
    // Key format: "${sessionId}" -> Array<{ seq, normOr, normTr, gatesCommitted: Set, ts }>
    this.sessionCanonicalLog = new Map();
    this.isRateLimited = false;
    this.rateLimitedUntil = 0;
    this.gateGenerationCounter = 0;
    this.sessionValidator = null; // Optional validator callback (sessionId) => boolean
    this.publisherValidator = null; // Optional validator callback (sessionId) => boolean
    this.isOperational = this.validateApiKey(this.apiKey);

    if (this.isOperational) {
      console.log('[Soniox] Dynamic Language Gates initialized with active API key.');
    } else {
      console.log('[Soniox] No valid SONIOX_API_KEY provided. Running in fallback mode.');
    }
  }

  setSessionValidator(validatorFn) {
    if (typeof validatorFn === 'function') {
      this.sessionValidator = validatorFn;
    }
  }

  setPublisherValidator(validatorFn) {
    if (typeof validatorFn === 'function') {
      this.publisherValidator = validatorFn;
    }
  }

  isSessionActive(sessionId) {
    if (!this.sessionValidator || !sessionId) return true;
    try {
      return Boolean(this.sessionValidator(sessionId));
    } catch (_) {
      return true;
    }
  }

  isPublisherActive(sessionId) {
    if (!sessionId) return false;
    if (!this.publisherValidator) return true;
    try {
      return Boolean(this.publisherValidator(sessionId));
    } catch (_) {
      return false;
    }
  }

  isCooldownActive() {
    if (this.isRateLimited) {
      if (this.rateLimitedUntil && Date.now() < this.rateLimitedUntil) {
        return true;
      }
      // Cooldown deadline passed: reset flag and allow gates to reconnect
      this.isRateLimited = false;
      this.rateLimitedUntil = 0;
    }
    return false;
  }

  isGateEligible(sessionId, lang) {
    if (!this.isOperational) return false;
    if (!sessionId || sessionId === 'default') return false;
    if (!this.isSessionActive(sessionId)) return false;
    if (!this.isPublisherActive(sessionId)) return false;
    if (!this.isLanguageSupported(lang)) return false;
    if (this.isCooldownActive()) return false;
    return true;
  }

  validateApiKey(key) {
    if (!key || key.length < 20) return false;
    if (key.includes('your_') || key.includes('placeholder')) return false;
    return true;
  }

  isConfigured() {
    return this.isOperational;
  }

  /**
   * Returns true only if Soniox has a healthy, connected WebSocket gate actively streaming for sessionId.
   * If Soniox is disconnected, in cool-off, or rate-limited, returns false so hot fallback (browser_mic/Gladia) activates.
   */
  isStreaming(sessionId = null) {
    if (!this.isOperational) return false;
    if (this.isCooldownActive()) return false;

    for (const [_, gate] of this.activeGates.entries()) {
      if (!sessionId || gate.sessionId === sessionId) {
        if (gate.status === 'open' && gate.ws && gate.ws.readyState === WebSocket.OPEN) {
          return true;
        }
      }
    }
    return false;
  }

  setApiKey(key) {
    this.apiKey = (key || '').trim();
    this.isOperational = this.validateApiKey(this.apiKey);
  }

  getSourceLanguageHints(sessionId) {
    const entry = this.sessionSourceLanguages.get(sessionId || 'default');
    return entry ? entry.hints : [];
  }

  getSessionSeq(sessionId) {
    return this.sessionSequences.get(sessionId || 'default') || 0;
  }

  nextSessionSeq(sessionId) {
    const sid = sessionId || 'default';
    const next = (this.sessionSequences.get(sid) || 0) + 1;
    this.sessionSequences.set(sid, next);
    return next;
  }

  hasActiveGate(sessionId, lang) {
    if (!this.isOperational || !sessionId || !lang) return false;
    const sonioxLang = SONIOX_LANG_MAP[lang] || lang;
    const gate = this.activeGates.get(`${sessionId}:${sonioxLang}`);
    return Boolean(gate && !gate.closing && (gate.status === 'open' || gate.status === 'connecting'));
  }

  getSourceLanguage(sessionId) {
    const entry = this.sessionSourceLanguages.get(sessionId || 'default');
    return entry ? entry.lang : 'auto';
  }

  setSourceLanguage(sessionIdOrLang, maybeLang) {
    const sid = maybeLang ? sessionIdOrLang : 'default';
    const langCode = maybeLang || sessionIdOrLang;
    const current = this.getSourceLanguage(sid);
    const target = (!langCode || langCode === 'auto') ? 'auto' : langCode;

    // NO-OP GUARD: If source language is unchanged, keep active streams uninterrupted
    if (current === target) {
      return;
    }

    if (!langCode || langCode === 'auto') {
      this.sessionSourceLanguages.set(sid, { lang: 'auto', hints: [] });
      console.log(`[Soniox] Source language for session "${sid}" set to: auto-detect`);
    } else {
      const normalised = SONIOX_LANG_MAP[langCode] || langCode;
      // Include Arabic ('ar') as secondary hint for mosque sermons so final Arabic Du'as & Ayahs transcribe seamlessly
      const hints = normalised === 'ar' ? ['ar'] : [normalised, 'ar'];
      this.sessionSourceLanguages.set(sid, { lang: langCode, hints });
      console.log(`[Soniox] Source language for session "${sid}" set to: ${normalised} (${langCode}, hints=${hints.join(',')})`);
    }

    // Reconnect all active gates for this session to apply new language_hints
    for (const [_, gate] of this.activeGates.entries()) {
      if (gate.sessionId === sid && (gate.status === 'open' || gate.status === 'connecting')) {
        console.log(`[Soniox Gate ${gate.gateKey}] Reconnecting to apply new source language...`);
        this.commit(gate, 'source-language-change', true);
        try { gate.ws && gate.ws.close(1000, 'Source language changed'); } catch (_) {}
      }
    }
  }

  /**
   * Build clean, documented Soniox real-time config payload.
   */
  buildConfig(lang, sessionId = 'default') {
    const sonioxLang = SONIOX_LANG_MAP[lang] || lang;
    const config = {
      api_key: this.apiKey,
      model: DEFAULT_MODEL,
      audio_format: 'pcm_s16le',
      sample_rate: SAMPLE_RATE,
      num_channels: NUM_CHANNELS,
      enable_endpoint_detection: true, // Used as commit hint, never as display gate
      context: {
        general: [
          { key: 'domain', value: 'Islamic sermon (Khutbah)' },
          { key: 'setting', value: 'Friday prayer in a mosque' }
        ],
        terms: ['خطبة', 'الجمعة', 'التقوى', 'رسول الله'],
        translation_terms: GLOSSARY[lang] || []
      },
      translation: {
        type: 'one_way',
        target_language: sonioxLang
      }
    };
    const hints = this.getSourceLanguageHints(sessionId);
    if (hints && hints.length > 0) {
      config.language_hints = hints;
    }
    return config;
  }

  /**
   * Synchronize active language gates with the currently required languages for a session.
   * Debounces gate closure by 10s to prevent thrashing when attendees reload/switch.
   * @param {string|Array<string>} sessionIdOrLangs - Target sessionId or list of languages
   * @param {Array<string>|Set<string>} maybeLangs - List of active language codes if sessionId passed first
   */
  /**
   * Synchronize active language gates with the currently required languages for a session.
   * Debounces gate closure by 10s to prevent thrashing when attendees reload/switch.
   * @param {string|Array<string>} sessionIdOrLangs - Target sessionId or list of languages
   * @param {Array<string>|Set<string>} maybeLangs - List of active language codes if sessionId passed first
   */
  syncGates(sessionIdOrLangs, maybeLangs) {
    if (!this.isOperational) return;

    const sid = (maybeLangs !== undefined && typeof sessionIdOrLangs === 'string')
      ? sessionIdOrLangs
      : 'default';

    // STRICT SESSION & PUBLISHER ACTIVE GATE:
    // If Khutbah session is not active OR publisher is not actively streaming mic ($0 idle cost),
    // immediately close any gates and refuse new ones.
    if (!this.isSessionActive(sid) || !this.isPublisherActive(sid)) {
      for (const [gateKey, gate] of this.activeGates.entries()) {
        if (gate.sessionId === sid) {
          console.log(`[Soniox] Session "${sid}" mic is not active — closing gate "${gateKey}" ($0 cost).`);
          this.closeGate(gate.sessionId, gate.lang);
        }
      }
      return;
    }

    const rawLangs = maybeLangs !== undefined ? maybeLangs : sessionIdOrLangs;
    const reqSet = new Set(Array.from(rawLangs || []).filter(l => l && typeof l === 'string'));

    // Distinguish languages supported natively by Soniox vs indirect languages
    const supportedLangs = Array.from(reqSet).filter(l => this.isLanguageSupported(l));
    const indirectLangs = Array.from(reqSet).filter(l => !this.isLanguageSupported(l));

    // If there is active listener demand but NO natively supported language is in the demand (e.g. only 'uz' or 'so'),
    // we maintain an anchor gate ('en') so Soniox streams live speech tokens and original text.
    let anchorLang = null;
    if (supportedLangs.length === 0 && reqSet.size > 0) {
      anchorLang = 'en';
    }

    const langsToEnsure = new Set(supportedLangs);
    if (anchorLang) {
      langsToEnsure.add(anchorLang);
    }

    // 1. Open newly requested gates for this session and cancel pending close timers
    for (const lang of langsToEnsure) {
      const sonioxLang = SONIOX_LANG_MAP[lang] || lang;
      const gateKey = `${sid}:${sonioxLang}`;
      if (this.gateRemovalTimers.has(gateKey)) {
        clearTimeout(this.gateRemovalTimers.get(gateKey));
        this.gateRemovalTimers.delete(gateKey);
      }
      const gate = this.ensureGate(sid, lang);
      if (gate && anchorLang && sonioxLang === anchorLang) {
        gate.isAnchor = true;
        if (!gate.indirectLanguages) gate.indirectLanguages = new Set();
        for (const ind of indirectLangs) gate.indirectLanguages.add(ind);
      }
    }

    // 2. Debounce closure for gates in this session that have 0 listeners
    for (const [gateKey, gate] of this.activeGates.entries()) {
      if (gate.sessionId !== sid) continue;
      const matchingLangs = Array.from(reqSet).filter(l => (SONIOX_LANG_MAP[l] || l) === gate.lang);
      const isNeededAsAnchor = Boolean(gate.isAnchor && indirectLangs.length > 0);

      if (matchingLangs.length === 0 && !isNeededAsAnchor) {
        if (!this.gateRemovalTimers.has(gateKey)) {
          const timer = setTimeout(() => {
            this.gateRemovalTimers.delete(gateKey);
            console.log(`[Soniox Gate] 0 listeners remaining for "${gate.lang}" in session "${sid}" — closing gate ($0 cost).`);
            this.closeGate(sid, gate.lang);
          }, 10000); // 10-second debounce
          this.gateRemovalTimers.set(gateKey, timer);
        }
      } else {
        if (this.gateRemovalTimers.has(gateKey)) {
          clearTimeout(this.gateRemovalTimers.get(gateKey));
          this.gateRemovalTimers.delete(gateKey);
        }
        gate.subLanguages = new Set(matchingLangs);
        if (isNeededAsAnchor) {
          gate.indirectLanguages = new Set(indirectLangs);
        }
      }
    }
  }

  isLanguageSupported(lang) {
    if (!lang) return false;
    const base = SONIOX_LANG_MAP[lang] || lang;
    return SONIOX_SUPPORTED_TRANSLATION_LANGUAGES.has(base) || SONIOX_SUPPORTED_TRANSLATION_LANGUAGES.has(lang);
  }

  /**
   * Ensures a dedicated Soniox WebSocket stream exists for a specific session and target language.
   * Deduplicates regional variants (e.g. zh-TW maps to single zh stream).
   * @param {string} sessionIdOrLang
   * @param {string} maybeLang
   */
  ensureGate(sessionIdOrLang, maybeLang) {
    if (!this.isOperational) return null;

    const sid = maybeLang ? sessionIdOrLang : 'default';
    const langCode = maybeLang || sessionIdOrLang;
    if (!langCode) return null;

    if (!this.isGateEligible(sid, langCode)) {
      return null;
    }

    // STRICT ORGANIZATION CONCURRENCY PROTECTION:
    // Close any gates from older/different sessions to avoid exceeding concurrency limits
    for (const [key, g] of Array.from(this.activeGates.entries())) {
      if (g.sessionId !== sid) {
        console.log(`[Soniox] Closing stale gate "${key}" of session "${g.sessionId}" to maintain organization concurrency limit.`);
        this.closeGate(g.sessionId, g.lang);
      }
    }

    const sonioxLang = SONIOX_LANG_MAP[langCode] || langCode;
    const gateKey = `${sid}:${sonioxLang}`;
    const existing = this.activeGates.get(gateKey);
    if (existing) {
      if (!existing.subLanguages) existing.subLanguages = new Set();
      existing.subLanguages.add(langCode);
      if (existing.status === 'open' || existing.status === 'connecting') {
        return existing;
      }
      // If reconnecting or in error, cancel pending reconnect timer to prevent gate duplication
      if (existing.reconnectTimer) {
        clearTimeout(existing.reconnectTimer);
        existing.reconnectTimer = null;
      }
      try { existing.ws && existing.ws.close(); } catch (_) {}
    }

    // Check if we reached the maximum concurrent streams allowed for this account
    if (this.activeGates.size >= MAX_CONCURRENT_GATES) {
      console.log(`[Soniox] Concurrency cap (${MAX_CONCURRENT_GATES}) reached. Target language "${langCode}" will be handled via fast neural translation.`);
      return null;
    }

    console.log(`[Soniox Gate] Opening dynamic gate for session "${sid}" target language: "${sonioxLang}" (requested: "${langCode}")...`);

    const gate = {
      gateKey,
      sessionId: sid,
      lang: sonioxLang,
      subLanguages: new Set([langCode]),
      generation: ++this.gateGenerationCounter,
      ws: null,
      status: 'connecting',
      closing: false,
      audioQueue: [],
      queuedBytes: 0,
      lastAudioAt: Date.now(),
      lastVoiceAt: Date.now(),
      // Translation buffers:
      stableTr: '',
      liveTr: '',
      // Original speech buffers:
      stableOr: '',
      liveOr: '',
      currentOriginalText: '',
      currentTranslatedText: '',
      seq: this.getSessionSeq(sid),
      emitTimer: null,
      keepaliveTimer: null,
      reconnectTimer: null,
      forceTerminationTimer: null,
      reconnectAttempts: 0,
      createdAt: Date.now()
    };

    this.activeGates.set(gateKey, gate);
    this.connectGate(gate);
    return gate;
  }

  connectGate(gate) {
    if (!this.isOperational || gate.closing) return;

    try {
      const ws = new WebSocket(SONIOX_WS_ENDPOINT, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`
        },
        perMessageDeflate: false
      });
      gate.ws = ws;
      gate.status = 'connecting';
      ws.generation = gate.generation;

      ws.on('open', () => {
        // Identity check: verify this ws belongs to the currently active gate instance
        if (gate.closing || this.activeGates.get(gate.gateKey) !== gate || gate.generation !== ws.generation) {
          try { ws.close(); } catch (_) {}
          return;
        }

        gate.status = 'open';
        gate.reconnectAttempts = 0;
        console.log(`[Soniox Gate] Connected & ready for session "${gate.sessionId}" language "${gate.lang}".`);
        this.emit('connected', { sessionId: gate.sessionId, lang: gate.lang });

        // Send start configuration payload
        ws.send(JSON.stringify(this.buildConfig(gate.lang, gate.sessionId)));

        // Flush any audio captured while socket was connecting/reconnecting -> zero lost speech
        if (gate.audioQueue.length > 0) {
          console.log(`[Soniox Gate ${gate.gateKey}] Flushing ${gate.audioQueue.length} buffered audio chunks (${gate.queuedBytes} bytes)...`);
          for (const chunk of gate.audioQueue) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(chunk, { binary: true });
            }
          }
          gate.audioQueue = [];
          gate.queuedBytes = 0;
        }

        // Keepalive timer: ping every 5s during brief speech pauses (< 12s).
        // If silence exceeds 12s, close gate immediately to stop billing ($0 idle cost).
        clearInterval(gate.keepaliveTimer);
        gate.keepaliveTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            const silenceMs = Date.now() - gate.lastAudioAt;
            if (silenceMs >= SILENCE_AUTO_CLOSE_MS) {
              console.log(`[Soniox Gate ${gate.gateKey}] Silence for ${Math.round(silenceMs/1000)}s — closing gate to stop billing ($0 cost).`);
              this.closeGate(gate.sessionId, gate.lang);
            } else if (silenceMs >= KEEPALIVE_MS) {
              try {
                ws.send(JSON.stringify({ type: 'keepalive' }));
              } catch (_) {}
            }
          }
        }, KEEPALIVE_MS);
      });

      ws.on('message', (raw) => {
        this.onSonioxMessage(gate, raw);
      });

      ws.on('error', (err) => {
        console.warn(`[Soniox Gate ${gate.gateKey}] WS Error:`, err.message);
      });

      ws.on('close', (code, reason) => {
        clearInterval(gate.keepaliveTimer);
        if (gate.forceTerminationTimer) {
          clearTimeout(gate.forceTerminationTimer);
          gate.forceTerminationTimer = null;
        }

        // Never lose finalized words: commit everything we currently have
        this.commit(gate, 'socket-close', /* includeLive */ true);

        // Identity check: ONLY delete or mutate activeGates if this gate is STILL the one in activeGates!
        const currentActiveGate = this.activeGates.get(gate.gateKey);
        const isCurrentActive = (currentActiveGate === gate && currentActiveGate.generation === gate.generation);

        if (gate.closing || !this.isOperational) {
          gate.status = 'closed';
          if (isCurrentActive) {
            this.activeGates.delete(gate.gateKey);
          }
          return;
        }

        // If rate-limited, do not reconnect immediately to avoid DDoS loop
        if (this.isCooldownActive()) {
          gate.status = 'closed';
          gate.closing = true;
          if (isCurrentActive) {
            this.activeGates.delete(gate.gateKey);
          }
          return;
        }

        // STRICT COST PROTECTION: Only auto-reconnect if session & publisher are still active
        // AND audio was actively being streamed (within last 5 seconds)
        const canReconnect = this.isGateEligible(gate.sessionId, gate.lang);
        const wasRecentlyActive = (Date.now() - gate.lastAudioAt) < 5000;
        if (!canReconnect || !wasRecentlyActive) {
          console.log(`[Soniox Gate ${gate.gateKey}] Socket closed (eligible=${canReconnect}, recent=${wasRecentlyActive}) — staying closed ($0 cost).`);
          gate.status = 'closed';
          gate.closing = true;
          if (isCurrentActive) {
            this.activeGates.delete(gate.gateKey);
          }
          return;
        }

        gate.status = 'reconnecting';
        const delay = Math.min(1000 * Math.pow(2, gate.reconnectAttempts++), 30000);
        console.warn(`[Soniox Gate ${gate.gateKey}] WS Closed during active speech (${code}: ${reason || 'Blip'}); auto-reconnect in ${delay}ms...`);

        gate.reconnectTimer = setTimeout(() => {
          gate.reconnectTimer = null;
          if (!gate.closing && this.isOperational && !this.isCooldownActive()) {
            const liveGate = this.activeGates.get(gate.gateKey);
            if (liveGate === gate && liveGate.generation === gate.generation && this.isGateEligible(gate.sessionId, gate.lang)) {
              this.connectGate(gate);
            }
          }
        }, delay);
      });

    } catch (err) {
      console.error(`[Soniox Gate ${gate.gateKey}] Connection exception:`, err.message);
      gate.status = 'error';
    }
  }

  /**
   * Parse Soniox streaming tokens and dispatch in real time.
   */
  onSonioxMessage(gate, raw) {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.error_code || data.error_message || data.error) {
      console.error(`[Soniox Gate ${gate.gateKey}] API Error:`, data.error_code, data.error_message || data.error);
      if (data.error_code === 401 || data.error_type === 'unauthenticated') {
        console.error('[Soniox] Authentication error (401 Incorrect API Key). Please verify SONIOX_API_KEY in .env.');
        this.isOperational = false;
        this.closeAllGates();
        return;
      }
      if (data.error_code === 402 || data.error_type === 'organization_balance_exhausted') {
        console.error('[Soniox] Balance exhausted. Disabling Soniox gates.');
        this.isOperational = false;
        this.closeAllGates();
        return;
      }
      if (data.error_code === 429 || (typeof data.error_message === 'string' && data.error_message.includes('limit for real-time transcription has been exceeded'))) {
        console.warn(`[Soniox Gate ${gate.gateKey}] Soniox 429 limit exceeded (rate or concurrency). Pausing Soniox reconnects for 30s to allow rate limits to reset. Hot fallback to browser mic / Gladia.`);
        this.isRateLimited = true;
        this.rateLimitedUntil = Date.now() + 30000;
        gate.closing = true;
        gate.status = 'closed';
        if (gate.reconnectTimer) {
          clearTimeout(gate.reconnectTimer);
          gate.reconnectTimer = null;
        }
        try { gate.ws && gate.ws.close(); } catch (_) {}
        this.activeGates.delete(gate.gateKey);
        this.emit('degraded', { sessionId: gate.sessionId, reason: '429_rate_limit' });
        return;
      }
      // If error is 400 or invalid target_language, close permanently without looping reconnects
      if (data.error_code === 400 || (typeof data.error_message === 'string' && data.error_message.includes('target_language'))) {
        console.warn(`[Soniox Gate ${gate.gateKey}] Unsupported language target "${gate.lang}". Closing gate permanently without reconnecting.`);
        gate.closing = true;
        gate.status = 'closed';
        if (gate.reconnectTimer) clearTimeout(gate.reconnectTimer);
        try { gate.ws.close(); } catch (_) {}
        this.activeGates.delete(gate.gateKey);
        return;
      }
      // Non-fatal API error: close socket to trigger clean reconnect
      try { gate.ws.close(); } catch (_) {}
      return;
    }

    const tokens = data.tokens || (data.result && data.result.tokens) || [];
    const hasTokens = Array.isArray(tokens) && tokens.length > 0;

    if (!hasTokens && !data.finished) return;

    let liveTr = '';
    let liveOr = '';
    let endpoint = false;

    if (hasTokens) {
      for (const t of tokens) {
        if (!t.text) continue;
        if (t.text === '<end>' || t.text === '<fin>') {
          endpoint = true;
          continue;
        }
        if (isSpecialToken(t.text)) continue;

        const isTr = t.translation_status === 'translation';
        const isSameLangPassthrough = t.translation_status === 'none' && t.language && t.language === gate.lang;
        const tokenText = t.text;
        if (t.is_final) {
          // Track SPOKEN language transitions only (!isTr) so translation tokens never split their own original pair
          if (!isTr && t.language) {
            if (gate.lastSpokenLang && gate.lastSpokenLang !== t.language) {
              const wasArabic = gate.lastSpokenLang === 'ar';
              const isArabicNow = t.language === 'ar';
              if (wasArabic !== isArabicNow && (gate.stableTr.trim().length >= 15 || gate.stableOr.trim().length >= 15)) {
                this.commitCompletedSentences(gate);
                if (gate.stableTr.trim().length >= 15 || gate.stableOr.trim().length >= 15) {
                  this.commit(gate, 'language-switch', false);
                }
              }
            }
            gate.lastSpokenLang = t.language;
          }

          // FINAL: append permanently once
          if (isTr) {
            gate.stableTr += tokenText;
          } else {
            gate.stableOr += tokenText;
            if (isSameLangPassthrough) gate.stableTr += tokenText;
          }
        } else {
          // NON-FINAL: provisional tail, replaced every message
          if (isTr) {
            liveTr += tokenText;
          } else {
            liveOr += tokenText;
            if (isSameLangPassthrough) liveTr += tokenText;
          }
        }
      }

      gate.liveTr = liveTr;
      gate.liveOr = liveOr;

      this.commitCompletedSentences(gate);
      if (endpoint) {
        this.commit(gate, 'endpoint', /* includeLive */ false);
      }

      // Schedule partial streaming token update only while gate is active (never after closeGate starts)
      if (!gate.closing) {
        this.schedulePartial(gate);
      }
    }

    if (data.finished) {
      this.commit(gate, 'stream-finished', true);
      try { gate.ws && gate.ws.close(); } catch (_) {}
    }
  }

  handleSonioxMessage(gate, data) {
    this.onSonioxMessage(gate, Buffer.from(JSON.stringify(data)));
  }

  /**
   * Find the next clean card/sentence boundary inside finalized translation buffer `s`.
   * Splits fast continuous Arabic Du'as petition-by-petition so congregants know what they say Amin to.
   */
  findNextCommitCut(s) {
    if (!s || s.length === 0) return null;

    let firstHard = null;
    let m;
    SENTENCE_END.lastIndex = 0;
    while ((m = SENTENCE_END.exec(s)) !== null) {
      const cut = m.index + m[0].length;
      if (s.slice(0, m.index).trim().length >= 3) {
        firstHard = { cut, reason: 'sentence-punctuation' };
        break;
      }
    }

    const searchLimit = firstHard ? firstHard.cut : s.length;
    const head = s.slice(0, searchLimit);
    let bestEarly = null;

    // New Du'a petition starter ("O Allah", "Our Lord", "اللهم", "ربنا") after at least one complete phrase
    const invocationRe = /[\s,،;؛]+((?:O\s+(?:Allah|our\s+Lord)|Our\s+Lord|Ya\s+(?:Allah|Rabb)|اللهم|ربنا)\b)/gi;
    invocationRe.lastIndex = 0;
    while ((m = invocationRe.exec(head)) !== null) {
      const startOfNext = m.index + m[0].length - m[1].length;
      const headPrefix = head.slice(0, startOfNext).trim();
      const hasPunctBeforeNext = /[,،;؛.!?؟]\s*$/.test(head.slice(m.index, startOfNext));
      const isBareVocativeOnly = /^(?:O\s+(?:Allah|our\s+Lord)|Our\s+Lord|Ya\s+(?:Allah|Rabb)|اللهم|ربنا)[,،;؛\s]*$/i.test(headPrefix);
      const minLen = hasPunctBeforeNext ? 12 : 22;
      if (!isBareVocativeOnly && headPrefix.length >= minLen) {
        bestEarly = { cut: startOfNext, reason: 'dua-petition' };
        break;
      }
    }

    // Clause comma split ONLY for long continuous sentences/Du'as (>75 chars without a sentence end)
    // so short cohesive sermon sentences ("Dear brothers and sisters, raise your hands.") stay in one card.
    const needsClauseBreak = !firstHard || firstHard.cut > 75;
    if (needsClauseBreak && head.length >= 52) {
      CLAUSE_END.lastIndex = 0;
      while ((m = CLAUSE_END.exec(head)) !== null) {
        const cut = m.index + m[0].length;
        const prefix = head.slice(0, m.index).trim();
        const suffix = s.slice(cut).trim();
        const isTrailingRabbVocative = /^(?:O\s+Lord\s+of\s+the\s+worlds|Ya\s+Rabb|يا\s+رب)/i.test(suffix);
        if (prefix.length >= 24 && suffix.length >= 16 && !isTrailingRabbVocative) {
          if (!bestEarly || cut < bestEarly.cut) {
            bestEarly = { cut, reason: 'clause-comma' };
          }
          break;
        }
      }
    }

    if (bestEarly) return bestEarly;
    if (firstHard) return firstHard;

    // Hard length cap on continuous unpunctuated speech
    if (s.length > MAX_SEGMENT_CHARS) {
      const sp = s.lastIndexOf(' ', MAX_SEGMENT_CHARS);
      const cut = sp > 30 ? sp + 1 : MAX_SEGMENT_CHARS;
      return { cut, reason: 'length-cap' };
    }

    return null;
  }

  /**
   * Commit full sentences & individual Du'a petitions as soon as finalized, without merging multiple into one block.
   */
  commitCompletedSentences(gate) {
    let iterations = 0;
    while (gate.stableTr && gate.stableTr.length > 0 && iterations < 12) {
      iterations++;
      const s = gate.stableTr;
      const boundary = this.findNextCommitCut(s);
      if (!boundary) break;

      const { cut, reason } = boundary;
      const segmentToCommit = s.slice(0, cut);
      const remainingTr = s.slice(cut);
      const cutRatio = cut / s.length;
      const arabicToCommit = this.takeArabicPrefix(gate, remainingTr.trim().length > 0 ? cutRatio : 1, segmentToCommit, remainingTr);

      gate.stableTr = remainingTr.trimStart();
      this.emitCommit(gate, segmentToCommit, arabicToCommit, reason);
    }
  }

  /**
   * Collect clean petition/sentence boundary offsets in original Arabic/source text.
   */
  collectSourceBoundaries(ar) {
    if (!ar || ar.length < 10) return [];
    const cuts = [];
    const boundaryRe = /[.!?؟؛。۔،,;]\s*/g;
    let m;
    while ((m = boundaryRe.exec(ar)) !== null) {
      const idx = m.index + m[0].length;
      const before = ar.slice(0, m.index).trim();
      const after = ar.slice(idx).trim();
      if (before.length >= 10 && after.length >= 10) {
        cuts.push(idx);
      }
    }
    const duaRe = /\s+(?=(?:اللهم|ربنا|يا\s+رب)\b)/g;
    while ((m = duaRe.exec(ar)) !== null) {
      const idx = m.index + 1;
      const before = ar.slice(0, m.index).trim();
      const after = ar.slice(idx).trim();
      if (before.length >= 10 && after.length >= 10 && !cuts.some(c => Math.abs(c - idx) <= 4)) {
        cuts.push(idx);
      }
    }
    cuts.sort((a, b) => a - b);
    return cuts;
  }

  takeArabicPrefix(gate, cutRatio = 1, segmentTr = '', remainingTr = '') {
    const ar = gate.stableOr || '';
    if (!ar) return '';

    const hasArabicChars = /[\u0600-\u06FF]/.test(ar);
    const arBoundaries = this.collectSourceBoundaries(ar);
    const totalTrLen = (segmentTr ? segmentTr.length : 0) + (remainingTr ? remainingTr.length : 0);

    // Detect if Soniox finalized multiple Arabic Du'a clauses BEFORE their English NMT translations arrived:
    // If remainingTr is empty but gate.stableOr still holds extra sentences beyond segmentTr, avoid stealing them!
    let targetIdx = null;
    if (cutRatio >= 0.92) {
      const liveAhead = Boolean(gate.liveTr && gate.liveTr.trim().length > 0);
      const trimSegLen = (segmentTr || '').trim().length;
      const significantlyLongerAr = trimSegLen > 0 && ar.length > Math.max(42, trimSegLen * 1.15);
      if (arBoundaries.length > 0 && (liveAhead || significantlyLongerAr)) {
        const expectedScale = hasArabicChars ? 0.72 : 1.0;
        targetIdx = Math.max(10, Math.min(ar.length - 10, Math.round(trimSegLen * expectedScale)));
      } else {
        gate.stableOr = '';
        return ar;
      }
    } else if (segmentTr && hasArabicChars && totalTrLen > 0) {
      // Count how many distinct translated clauses exist in totalTr vs Arabic boundaries in gate.stableOr
      const trBoundaries = this.collectSourceBoundaries(segmentTr + remainingTr);
      if (arBoundaries.length > trBoundaries.length + 1) {
        targetIdx = Math.max(10, Math.min(ar.length - 10, Math.round(segmentTr.trim().length * 0.72)));
      }
    }

    // Proportional boundary alignment when synchronized clauses exist
    if (targetIdx === null) {
      targetIdx = Math.max(4, Math.min(ar.length - 1, Math.round(ar.length * cutRatio)));
    }
    const minSearch = Math.max(4, Math.round(targetIdx * 0.45));
    const maxSearch = Math.min(ar.length, Math.round(targetIdx * 1.55));
    const windowSlice = ar.slice(minSearch, maxSearch);

    let arCut = -1;
    const punctRe = /[.!?؟،,;؛]\s*/g;
    let bestDist = Infinity;
    let pm;
    while ((pm = punctRe.exec(windowSlice)) !== null) {
      const candidate = minSearch + pm.index + pm[0].length;
      const dist = Math.abs(candidate - targetIdx);
      if (dist < bestDist) {
        bestDist = dist;
        arCut = candidate;
      }
    }

    if (arCut === -1) {
      const duaStartRe = /\s+(?=(?:اللهم|ربنا|يا\s+رب)\b)/g;
      let dm;
      while ((dm = duaStartRe.exec(windowSlice)) !== null) {
        const candidate = minSearch + dm.index + 1;
        const dist = Math.abs(candidate - targetIdx);
        if (dist < bestDist) {
          bestDist = dist;
          arCut = candidate;
        }
      }
    }

    if (arCut === -1) {
      const spBefore = ar.lastIndexOf(' ', targetIdx);
      const spAfter = ar.indexOf(' ', targetIdx);
      if (spBefore >= minSearch && spBefore <= maxSearch) arCut = spBefore + 1;
      else if (spAfter >= minSearch && spAfter <= maxSearch) arCut = spAfter + 1;
      else arCut = targetIdx;
    }

    const prefix = ar.slice(0, arCut).trim();
    gate.stableOr = ar.slice(arCut).trimStart();
    return prefix;
  }

  commit(gate, reason = 'endpoint', includeLive = false) {
    if (includeLive) {
      if (gate.liveTr) gate.stableTr = (gate.stableTr || '') + gate.liveTr;
      if (gate.liveOr) gate.stableOr = (gate.stableOr || '') + gate.liveOr;
      gate.liveTr = '';
      gate.liveOr = '';
    }
    this.commitCompletedSentences(gate);
    const tr = (gate.stableTr || '').trim();
    const ar = (gate.stableOr || '').trim();
    gate.stableTr = '';
    gate.stableOr = '';
    if (tr || ar) {
      this.emitCommit(gate, tr, ar, reason);
    }
  }

  /**
   * Locate a matching canonical log entry from either a sibling language gate or a
   * closing/previous-generation gate boundary so close+finalize echoes never mint duplicate seqs.
   */
  findMatchingCanonicalEntry(log, gate, normOr, normTr, now, isCloseCommit = false) {
    if (!log || log.length === 0) return null;
    for (let i = 0; i < log.length; i++) {
      const entry = log[i];
      const ageMs = now - entry.ts;
      if (ageMs > 15000) continue;

      const isSameLang = entry.gatesCommitted.has(gate.lang);
      const isCloseOrGenBoundary = Boolean(
        gate.closing || isCloseCommit || entry.viaClose || entry.gen !== gate.generation
      );

      // Different gate language matches up to 15s; same-language matches only across a close/finalize or gate-generation transition (<= 4.5s)
      if (isSameLang && (!isCloseOrGenBoundary || ageMs > 4500)) continue;

      const matchOr = normOr && entry.normOr && isSameSpokenUtterance(entry.normOr, normOr);
      const matchTr = (!normOr || !entry.normOr) && normTr && entry.normTr && isSameSpokenUtterance(entry.normTr, normTr);
      if (matchOr || matchTr) {
        return entry;
      }
    }
    return null;
  }

  /**
   * Assign a canonical per-utterance seq across all active Soniox gates of a session so
   * multiple language streams or close/finalize transitions share one seq instead of multiplying into N cards.
   */
  resolveCommitSeq(gate, translated, arabic, reason = 'sentence') {
    const sid = gate.sessionId || 'default';
    if (!this.sessionCanonicalLog) this.sessionCanonicalLog = new Map();
    let log = this.sessionCanonicalLog.get(sid);
    if (!log) {
      log = [];
      this.sessionCanonicalLog.set(sid, log);
    }

    const normOr = normalizeUtteranceText(arabic);
    const normTr = normalizeUtteranceText(translated);
    const now = Date.now();
    const isCloseCommit = Boolean(
      gate.closing || reason === 'gate-close' || reason === 'socket-close' || reason === 'stream-finished'
    );

    const matched = this.findMatchingCanonicalEntry(log, gate, normOr, normTr, now, isCloseCommit);
    if (matched) {
      matched.gatesCommitted.add(gate.lang);
      matched.ts = now;
      matched.gen = gate.generation;
      if (isCloseCommit) matched.viaClose = true;
      if (normOr && normOr.length >= (matched.normOr ? matched.normOr.length : 0)) matched.normOr = normOr;
      if (normTr && normTr.length >= (matched.normTr ? matched.normTr.length : 0)) matched.normTr = normTr;
      return matched.seq;
    }

    const seq = this.nextSessionSeq(sid);
    log.push({
      seq,
      normOr,
      normTr,
      gatesCommitted: new Set([gate.lang]),
      gen: gate.generation,
      viaClose: isCloseCommit,
      ts: now
    });
    if (log.length > 24) log.shift();
    return seq;
  }

  resolvePartialSeq(gate, originalFull, translatedFull) {
    const sid = gate.sessionId || 'default';
    const log = this.sessionCanonicalLog ? this.sessionCanonicalLog.get(sid) : null;
    if (log && log.length > 0) {
      const normOr = normalizeUtteranceText(originalFull);
      const normTr = normalizeUtteranceText(translatedFull);
      const matched = this.findMatchingCanonicalEntry(log, gate, normOr, normTr, Date.now(), Boolean(gate.closing));
      if (matched) {
        return matched.seq;
      }
    }
    return (this.getSessionSeq(sid) || gate.seq) + 1;
  }

  emitCommit(gate, translated, arabic, reason = 'sentence') {
    translated = (translated || '').trim();
    arabic = (arabic || '').trim();
    if (!translated && !arabic) return;

    const seq = this.resolveCommitSeq(gate, translated, arabic, reason);
    gate.seq = Math.max(gate.seq || 0, seq);
    const ts = new Date().toISOString();

    const targets = (gate.subLanguages && gate.subLanguages.size > 0)
      ? Array.from(gate.subLanguages)
      : [gate.lang];

    for (const subLang of targets) {
      let subTranslated = translated;
      if (subLang === 'zh-TW' && s2t) {
        subTranslated = s2t(subTranslated);
      }

      // 1. Emit token_stream with isFinal: true so TV display locks in the completed sentence immediately
      this.emit('token_stream', {
        sessionId: gate.sessionId,
        lang: subLang,
        originalFull: arabic,
        translatedFull: subTranslated,
        originalChunk: '',
        translatedChunk: '',
        isReplacement: true,
        isFinal: true,
        seq,
        timestamp: ts
      });

      // 2. Emit sentence_finalized for history storage and admin transcript
      this.emit('sentence_finalized', {
        sessionId: gate.sessionId,
        lang: subLang,
        seq,
        finalText: subTranslated,
        translatedText: subTranslated,
        originalText: arabic,
        reason,
        timestamp: ts
      });

      // 3. Emit modern commit event
      this.emit('commit', {
        sessionId: gate.sessionId,
        lang: subLang,
        seq,
        translated: subTranslated,
        arabic,
        reason,
        t: Date.now()
      });
    }
  }

  schedulePartial(gate) {
    if (gate.emitTimer) return;

    gate.emitTimer = setTimeout(() => {
      gate.emitTimer = null;

      const originalFull = (gate.stableOr + gate.liveOr).trimStart();
      const translatedFull = (gate.stableTr + gate.liveTr).trimStart();

      gate.currentOriginalText = originalFull;
      gate.currentTranslatedText = translatedFull;

      const ts = new Date().toISOString();

      const targets = (gate.subLanguages && gate.subLanguages.size > 0)
        ? Array.from(gate.subLanguages)
        : [gate.lang];

      const targetSeq = this.resolvePartialSeq(gate, originalFull, translatedFull);

      for (const subLang of targets) {
        let subTranslatedFull = translatedFull;
        let subLive = gate.liveTr;
        let subStable = gate.stableTr;
        if (subLang === 'zh-TW' && s2t) {
          subTranslatedFull = s2t(subTranslatedFull);
          subLive = s2t(subLive);
          subStable = s2t(subStable);
        }

        // Emit full-replacement token_stream for display.js and join.js
        this.emit('token_stream', {
          sessionId: gate.sessionId,
          lang: subLang,
          originalFull,
          translatedFull: subTranslatedFull,
          originalChunk: '',
          translatedChunk: '',
          isReplacement: true,
          isFinal: false,
          seq: targetSeq,
          timestamp: ts
        });

        // Emit modern partial event
        this.emit('partial', {
          sessionId: gate.sessionId,
          lang: subLang,
          seq: targetSeq,
          stable: subStable,
          live: subLive,
          arabicStable: gate.stableOr,
          arabicLive: gate.liveOr,
          t: Date.now()
        });
      }

      // If this gate is an anchor for indirect languages (e.g. uz, so),
      // forward original speech tokens to their rooms so the display updates in real time
      if (gate.indirectLanguages && gate.indirectLanguages.size > 0) {
        for (const indLang of gate.indirectLanguages) {
          this.emit('token_stream', {
            sessionId: gate.sessionId,
            lang: indLang,
            originalFull,
            translatedFull: '',
            originalChunk: '',
            translatedChunk: '',
            isReplacement: true,
            isFinal: false,
            seq: targetSeq,
            timestamp: ts
          });
        }
      }
    }, PARTIAL_THROTTLE_MS);
  }

  touchSessionAudio(sid) {
    if (!this.sessionInactivityTimers) this.sessionInactivityTimers = new Map();
    if (this.sessionInactivityTimers.has(sid)) {
      clearTimeout(this.sessionInactivityTimers.get(sid));
    }
    // 12-second inactivity timeout: close all session gates promptly when speech stops ($0 idle cost)
    const timer = setTimeout(() => {
      this.sessionInactivityTimers.delete(sid);
      console.log(`[Soniox] Inactivity timeout: 12 seconds of silence for session "${sid}". Closing gates to stop billing ($0 cost).`);
      this.closeSessionGates(sid);
    }, SILENCE_AUTO_CLOSE_MS);
    this.sessionInactivityTimers.set(sid, timer);
  }

  /**
   * Broadcast audio buffer to open language gates belonging to the target session ONLY.
   * Buffers up to 15s of audio during reconnects so zero words are lost.
   * @param {Buffer} pcmBuffer - 16kHz, 16-bit mono PCM audio
   * @param {string|null} sessionId - Session ID the audio belongs to
   */
  broadcastAudio(pcmBuffer, sessionId = null) {
    if (!this.isOperational || !pcmBuffer || !Buffer.isBuffer(pcmBuffer)) return;
    if (pcmBuffer.length < 2) return;

    if (pcmBuffer.length % 2 !== 0) {
      pcmBuffer = pcmBuffer.subarray(0, pcmBuffer.length - 1);
    }
    if (pcmBuffer.length < 2) return;

    if (!sessionId || sessionId === 'default') {
      return;
    }

    const sid = sessionId;

    // STRICT SESSION AND PUBLISHER ACTIVE GATE:
    // Drop audio and close lingering gates if session or publisher (mic) is not active ($0 idle cost)
    if (!this.isSessionActive(sid) || !this.isPublisherActive(sid)) {
      this.closeSessionGates(sid);
      return;
    }

    // Voice Activity Detection (VAD) via RMS sound energy calculation
    const rms = calculateRMS(pcmBuffer);
    const isVoice = (rms >= SILENCE_RMS_THRESHOLD);

    if (isVoice) {
      // Touch session inactivity timer ONLY on real speech ($0 idle cost during silence)
      this.touchSessionAudio(sid);
    }

    // If no gate exists yet for this session (e.g. after pause or fresh start), request full resync ONLY on real speech
    let sessionHasGates = false;
    for (const [_, gate] of this.activeGates.entries()) {
      if (gate.sessionId === sid && (gate.status === 'open' || gate.status === 'connecting')) {
        sessionHasGates = true;
        break;
      }
    }
    if (!sessionHasGates) {
      if (isVoice) {
        this.emit('session_needs_sync', sid);
      } else {
        // Do not open new gates for pure silence
        return;
      }
    }

    for (const [_, gate] of this.activeGates.entries()) {
      // STRICT SESSION ISOLATION: Never send audio to gates of another session!
      if (gate.sessionId !== sid) {
        continue;
      }

      if (isVoice) {
        gate.lastAudioAt = Date.now();
        gate.lastVoiceAt = Date.now();
      }

      const silenceDuration = Date.now() - (gate.lastVoiceAt || gate.lastAudioAt);

      // If prolonged silence (> 3 seconds), suppress sending continuous empty silence frames to Soniox
      if (!isVoice && silenceDuration > 3000) {
        continue;
      }

      if (gate.status === 'open' && gate.ws && gate.ws.readyState === WebSocket.OPEN) {
        if (gate.ws.bufferedAmount > 512 * 1024) {
          console.warn(`[Soniox Gate ${gate.gateKey}] WebSocket backpressure warning (${gate.ws.bufferedAmount} bytes buffered)`);
        }
        try {
          gate.ws.send(pcmBuffer, { binary: true });
        } catch (e) {
          console.warn(`[Soniox Gate ${gate.gateKey}] Send error:`, e.message);
        }
      } else if (gate.queuedBytes < MAX_QUEUE_BYTES && isVoice) {
        gate.audioQueue.push(pcmBuffer);
        gate.queuedBytes += pcmBuffer.length;
      }
    }
  }

  pushAudio(pcmBuffer, sessionId = null) {
    this.broadcastAudio(pcmBuffer, sessionId);
  }

  /**
   * Called immediately when microphone is stopped/disabled.
   * Shuts down all active Soniox gates for the session with 0ms delay ($0 cost).
   */
  onMicrophoneOff(sessionId) {
    const sid = sessionId || 'default';
    console.log(`[Soniox] Microphone turned OFF for session "${sid}" — immediately closing all gates ($0 cost).`);
    return this.closeSessionGates(sid);
  }

  /**
   * Close a specific language gate gracefully for a session with a 1500ms hard safety deadline.
   */
  closeGate(sessionIdOrLang, maybeLang) {
    const sid = maybeLang ? sessionIdOrLang : 'default';
    const rawLang = maybeLang || sessionIdOrLang;
    const sonioxLang = SONIOX_LANG_MAP[rawLang] || rawLang;
    const gateKey = `${sid}:${sonioxLang}`;
    const gate = this.activeGates.get(gateKey);
    if (!gate) return Promise.resolve(false);

    gate.closing = true;
    gate.status = 'closing';
    clearInterval(gate.keepaliveTimer);
    if (gate.emitTimer) {
      clearTimeout(gate.emitTimer);
      gate.emitTimer = null;
    }
    if (gate.reconnectTimer) {
      clearTimeout(gate.reconnectTimer);
      gate.reconnectTimer = null;
    }

    // Commit any remaining text before closing
    this.commit(gate, 'gate-close', true);

    // Identity check before delete from activeGates
    if (this.activeGates.get(gateKey) === gate) {
      this.activeGates.delete(gateKey);
    }

    return new Promise((resolve) => {
      const ws = gate.ws;
      if (!ws) {
        gate.status = 'closed';
        return resolve(true);
      }

      let resolved = false;
      const cleanup = () => {
        if (!resolved) {
          resolved = true;
          gate.status = 'closed';
          if (gate.forceTerminationTimer) {
            clearTimeout(gate.forceTerminationTimer);
            gate.forceTerminationTimer = null;
          }
          resolve(true);
        }
      };

      // 1500ms safety deadline: force terminate if WS closing handshake stalls
      gate.forceTerminationTimer = setTimeout(() => {
        console.warn(`[Soniox Gate ${gate.gateKey}] WS termination deadline reached (1500ms); forcing ws.terminate().`);
        try { ws.terminate(); } catch (_) {}
        cleanup();
      }, 1500);

      if (typeof ws.once === 'function') {
        ws.once('close', cleanup);
      } else if (typeof ws.on === 'function') {
        ws.on('close', cleanup);
      }

      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'finalize' }));
          ws.send(''); // Empty frame = graceful end of audio stream
          setTimeout(() => {
            try { ws.close(1000, 'Gate closed by manager'); } catch (_) {}
          }, 300);
        } else if (ws.readyState === WebSocket.CONNECTING) {
          ws.terminate();
          cleanup();
        } else {
          cleanup();
        }
      } catch (_) {
        try { ws.terminate(); } catch (_) {}
        cleanup();
      }
    });
  }

  /**
   * Close all active gates for a specific session.
   */
  closeSessionGates(sessionId) {
    const sid = sessionId || 'default';
    if (this.sessionInactivityTimers && this.sessionInactivityTimers.has(sid)) {
      clearTimeout(this.sessionInactivityTimers.get(sid));
      this.sessionInactivityTimers.delete(sid);
    }
    const promises = [];
    for (const [key, gate] of Array.from(this.activeGates.entries())) {
      if (gate.sessionId === sid) {
        promises.push(this.closeGate(gate.sessionId, gate.lang));
      }
    }
    return Promise.all(promises);
  }

  /**
   * Close all active gates across all sessions.
   */
  closeAllGates() {
    if (this.sessionInactivityTimers) {
      for (const timer of this.sessionInactivityTimers.values()) {
        clearTimeout(timer);
      }
      this.sessionInactivityTimers.clear();
    }
    for (const timer of this.gateRemovalTimers.values()) {
      clearTimeout(timer);
    }
    this.gateRemovalTimers.clear();

    const promises = [];
    for (const [_, gate] of Array.from(this.activeGates.entries())) {
      promises.push(this.closeGate(gate.sessionId, gate.lang));
    }
    this.activeGates.clear();
    return Promise.all(promises);
  }

  getStatus(sessionId = null) {
    const activeLanguages = new Set();
    let gateCount = 0;
    for (const [_, gate] of this.activeGates.entries()) {
      if (!sessionId || gate.sessionId === sessionId) {
        activeLanguages.add(gate.lang);
        gateCount++;
      }
    }
    return {
      operational: this.isOperational,
      activeGateCount: gateCount,
      activeLanguages: Array.from(activeLanguages),
      sourceLang: sessionId ? this.getSourceLanguage(sessionId) : 'auto',
      estimatedHourlyCost: (gateCount * 0.18).toFixed(2) + ' USD/hr'
    };
  }
}

module.exports = new SonioxGateManager();
