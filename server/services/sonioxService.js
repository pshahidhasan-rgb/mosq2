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
const fs = require('fs');
const path = require('path');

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

const PARTIAL_THROTTLE_MS = parseInt(process.env.SONIOX_PARTIAL_THROTTLE_MS || '110', 10);
const KEEPALIVE_MS = 5000;
const MAX_QUEUE_BYTES = 16000 * 2 * 15; // 15 seconds of 16kHz 16-bit PCM (480,000 bytes)
const SENTENCE_END = /[.!?؟。！？۔।]\s*/g; // Strict sentence terminators only (never split on commas)
const CARD_MIN_WORDS = parseInt(process.env.CARD_MIN_WORDS || '4', 10);
const CARD_MIN_CHARS = parseInt(process.env.CARD_MIN_CHARS || '18', 10);
const CARD_IDLE_FLUSH_MS = parseInt(process.env.CARD_IDLE_FLUSH_MS || '2500', 10);
const CARD_MAX_CHARS = parseInt(process.env.CARD_MAX_CHARS || '450', 10);
const CARD_COMMIT_ON_ENDPOINT = process.env.CARD_COMMIT_ON_ENDPOINT === 'true';
const MAX_ENDPOINT_DELAY_MS = Math.max(500, Math.min(3000, parseInt(process.env.SONIOX_MAX_ENDPOINT_DELAY_MS || '3000', 10)));
const MAX_CONCURRENT_GATES = parseInt(process.env.SONIOX_MAX_CONCURRENT_STREAMS || '5', 10);
const MAX_OPENS_PER_MIN = parseInt(process.env.SONIOX_MAX_OPENS_PER_MIN || '20', 10);
const SILENCE_AUTO_CLOSE_MS = parseInt(process.env.SONIOX_SILENCE_AUTO_CLOSE_MS || '35000', 10);
const SILENCE_RMS_THRESHOLD = parseInt(process.env.SONIOX_SILENCE_RMS_THRESHOLD || '80', 10); // 16-bit PCM RMS threshold for voice activity
const DEBUG_FRAMES_ENABLED = process.env.SONIOX_DEBUG_FRAMES === '1' || process.env.SONIOX_DEBUG_FRAMES === 'true';
const DEBUG_MAX_FRAMES = 300;
const DEBUG_MAX_PCM_BYTES = SAMPLE_RATE * 2 * 60; // Last 60s of 16kHz 16-bit mono PCM
const DEBUG_OUT_ROOT = path.join(__dirname, '../../data/debug');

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
    { source: 'حديث', target: 'Hadith' },
    { source: 'مالك يوم الدين', target: 'Master of the Day of Judgment' },
    { source: 'الصراط المستقيم', target: 'the straight path' },
    { source: 'يوم يقوم الحساب', target: 'the Day of Reckoning' },
    { source: 'أسألك', target: 'I ask You for' },
    { source: 'التواب الرحيم', target: 'the Accepter of Repentance, the Most Merciful' },
    { source: 'ذا الجلال والإكرام', target: 'O Possessor of Majesty and Honor' }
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

function isExactOrSubstringMatch(normA, normB) {
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const minLen = Math.min(normA.length, normB.length);
  return minLen >= 8 && (normA.includes(normB) || normB.includes(normA));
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

function countWords(str) {
  if (!str || typeof str !== 'string') return 0;
  return str.trim().split(/\s+/).filter(Boolean).length;
}

function meetsMinCardSize(str) {
  const clean = (str || '').trim();
  if (!clean) return false;
  // CJK scripts do not delimit words with spaces
  if (/[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(clean)) {
    return clean.length >= Math.max(8, Math.ceil(CARD_MIN_CHARS / 2));
  }
  return countWords(clean) >= CARD_MIN_WORDS && clean.length >= CARD_MIN_CHARS;
}

function appendJoinedText(existing, tokenText, forceSpace = false) {
  if (!tokenText) return existing || '';
  if (!existing) return tokenText;
  if (/^\s/.test(tokenText) || /\s$/.test(existing)) {
    return existing + tokenText;
  }
  const punctJoin = /[.!?؟。！？۔।،,;؛]$/.test(existing) && !/\d\.$/.test(existing);
  const lastIsArabic = /[\u0600-\u06FF]$/.test(existing);
  const nextIsArabic = /^[\u0600-\u06FF]/.test(tokenText);
  const lastIsLatin = /[A-Za-z0-9]$/.test(existing);
  const nextIsLatin = /^[A-Za-z0-9]/.test(tokenText);
  const scriptBoundary = (lastIsArabic && nextIsLatin) || (lastIsLatin && nextIsArabic);
  if (forceSpace || punctJoin || scriptBoundary) {
    return `${existing} ${tokenText}`;
  }
  return existing + tokenText;
}

function createWavHeader(pcmByteLength, sampleRate = SAMPLE_RATE) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmByteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20);  // PCM format
  header.writeUInt16LE(1, 22);  // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  header.writeUInt16LE(2, 32);  // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcmByteLength, 40);
  return header;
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
    // Key format: "${sessionId}" -> Array<{ seq, normOr, normTr, gatesCommitted: Set, gen, viaClose, ts }>
    this.sessionCanonicalLog = new Map();
    // Optional debug ring buffers (only populated when SONIOX_DEBUG_FRAMES=1)
    this.debugEnabled = DEBUG_FRAMES_ENABLED;
    this.debugBuffers = new Map();
    // Per-minute stream-open budget timestamps to prevent Soniox 429 storms
    this.recentGateOpenTimestamps = [];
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
    return entry ? entry.hints : ['ar', 'en'];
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

  setSourceLanguage(sessionIdOrLang, maybeLang, options = {}) {
    const sid = maybeLang !== undefined ? sessionIdOrLang : 'default';
    const langCode = maybeLang !== undefined ? maybeLang : sessionIdOrLang;
    const isPersonal = Boolean(options && options.isPersonal);
    const prevEntry = this.sessionSourceLanguages.get(sid);
    const current = prevEntry ? prevEntry.lang : 'auto';
    const currentPersonal = Boolean(prevEntry && prevEntry.isPersonal);
    const effectivePersonal = isPersonal || currentPersonal;
    const target = (!langCode || langCode === 'auto') ? 'auto' : langCode;

    // NO-OP GUARD: If source language and mode are unchanged, keep active streams uninterrupted
    if (current === target && currentPersonal === effectivePersonal) {
      return;
    }

    if (!langCode || langCode === 'auto') {
      // Personal Live Translate uses unconstrained auto-detect across all languages;
      // Mosque sessions default to ['ar', 'en'] hints.
      const hints = effectivePersonal ? [] : ['ar', 'en'];
      this.sessionSourceLanguages.set(sid, { lang: 'auto', hints, isPersonal: effectivePersonal });
      console.log(`[Soniox] Source language for session "${sid}" set to: auto-detect (hints=${hints.length ? hints.join(',') : 'none/all'}, personal=${effectivePersonal})`);
    } else {
      const normalised = SONIOX_LANG_MAP[langCode] || langCode;
      // Mosque sermons keep 'ar' as secondary hint for final Du'as/Ayahs; personal sessions stay focused on chosen language
      const hints = (effectivePersonal || normalised === 'ar') ? [normalised] : [normalised, 'ar'];
      this.sessionSourceLanguages.set(sid, { lang: langCode, hints, isPersonal: effectivePersonal });
      console.log(`[Soniox] Source language for session "${sid}" set to: ${normalised} (${langCode}, hints=${hints.join(',')}, personal=${effectivePersonal})`);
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

  isDebugFramesEnabled() {
    return Boolean(this.debugEnabled || process.env.SONIOX_DEBUG_FRAMES === '1' || process.env.SONIOX_DEBUG_FRAMES === 'true');
  }

  _getDebugBucket(sid) {
    if (!this.debugBuffers.has(sid)) {
      this.debugBuffers.set(sid, { frames: [], pcmChunks: [], pcmBytes: 0 });
    }
    return this.debugBuffers.get(sid);
  }

  recordDebugPcm(sid, pcmBuffer) {
    if (!this.isDebugFramesEnabled() || !sid || !pcmBuffer || !Buffer.isBuffer(pcmBuffer)) return;
    const bucket = this._getDebugBucket(sid);
    const copy = Buffer.from(pcmBuffer);
    bucket.pcmChunks.push(copy);
    bucket.pcmBytes += copy.length;
    while (bucket.pcmBytes > DEBUG_MAX_PCM_BYTES && bucket.pcmChunks.length > 0) {
      const removed = bucket.pcmChunks.shift();
      bucket.pcmBytes -= removed.length;
    }
  }

  recordDebugFrame(sid, gateKey, parsedData) {
    if (!this.isDebugFramesEnabled() || !sid) return;
    const bucket = this._getDebugBucket(sid);
    bucket.frames.push({ ts: Date.now(), gateKey, data: parsedData });
    while (bucket.frames.length > DEBUG_MAX_FRAMES) {
      bucket.frames.shift();
    }
  }

  dumpDebugSession(sid) {
    if (!this.isDebugFramesEnabled() || !sid) return null;
    const bucket = this.debugBuffers.get(sid);
    if (!bucket || (bucket.frames.length === 0 && bucket.pcmBytes === 0)) {
      this.debugBuffers.delete(sid);
      return null;
    }
    try {
      const safeSid = String(sid).replace(/[^a-zA-Z0-9_-]/g, '_');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const outDir = path.join(DEBUG_OUT_ROOT, `${safeSid}-${stamp}`);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'frames.json'), JSON.stringify(bucket.frames, null, 2), 'utf8');
      if (bucket.pcmChunks.length > 0) {
        const pcmAll = Buffer.concat(bucket.pcmChunks, bucket.pcmBytes);
        fs.writeFileSync(path.join(outDir, 'audio.pcm'), pcmAll);
        const wavAll = Buffer.concat([createWavHeader(pcmAll.length, SAMPLE_RATE), pcmAll]);
        fs.writeFileSync(path.join(outDir, 'audio.wav'), wavAll);
      }
      this.debugBuffers.delete(sid);
      console.log(`[Soniox Debug] Dumped ${bucket.frames.length} frames & ${bucket.pcmBytes} PCM bytes to ${outDir}`);
      return outDir;
    } catch (err) {
      console.warn(`[Soniox Debug] Failed dumping debug capture for "${sid}":`, err.message);
      return null;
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
      enable_endpoint_detection: true, // Helps Soniox finalize tokens; never forces premature card cuts
      max_endpoint_delay_ms: MAX_ENDPOINT_DELAY_MS,
      context: {
        general: [
          { key: 'domain', value: 'Islamic sermon (Khutbah) and Arabic Du\'a recitation' },
          { key: 'setting', value: 'Friday prayer in a mosque' }
        ],
        terms: [
          'خطبة', 'الجمعة', 'التقوى', 'رسول الله',
          'أعوذ بالله من الشيطان الرجيم',
          'بسم الله الرحمن الرحيم',
          'الحمد لله رب العالمين',
          'الرحمن الرحيم',
          'مالك يوم الدين',
          'إياك نعبد وإياك نستعين',
          'اهدنا الصراط المستقيم',
          'صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين',
          'إن الحمد لله نحمده ونستعينه ونستغفره',
          'وأشهد أن لا إله إلا الله وحده لا شريك له',
          'أوصيكم ونفسي بتقوى الله',
          'رب اجعلني مقيم الصلاة ومن ذريتي',
          'ربنا وتقبل دعاء',
          'ربنا اغفر لي ولوالدي وللمؤمنين يوم يقوم الحساب',
          'ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار',
          'ربنا آتنا من لدنك رحمة وهيئ لنا من أمرنا رشدا',
          'ربنا تقبل منا إنك أنت السميع العليم وتب علينا إنك أنت التواب الرحيم',
          'ربي إني لما أنزلت إلي من خير فقير',
          'لا إله إلا أنت سبحانك إني كنت من الظالمين',
          'اللهم أنت السلام ومنك السلام تباركت يا ذا الجلال والإكرام',
          'اللهم إني أسألك الجنة',
          'اللهم إني أسألك الفردوس',
          'اللهم إني أسألك العافية',
          'اللهم إني أسألك علماً نافعاً ورزقاً طيباً وعملاً متقبلاً',
          'يا رزاق ارزقني رزقاً حلالاً طيباً يغنيني عمن سواك',
          'سبحان ربك رب العزة عما يصفون وسلام على المرسلين',
          'لا إله إلا الله وحده لا شريك له له الملك وله الحمد وهو على كل شيء قدير',
          'اللهم انصر الإسلام وأعز المسلمين',
          'اللهم بارك لنا في أولادنا وأزواجنا',
          'اللهم اغفر لنا وارحمنا',
          'اللهم اهدنا فيمن هديت',
          'يا رب العالمين',
          'وصل اللهم وسلم وبارك على نبينا محمد'
        ],
        translation_terms: GLOSSARY[lang] || []
      },
      translation: {
        type: 'one_way',
        target_language: sonioxLang
      }
    };
    const sourceEntry = this.sessionSourceLanguages.get(sessionId || 'default');
    const isPersonal = Boolean(sourceEntry && sourceEntry.isPersonal);
    const sourceLang = sourceEntry ? sourceEntry.lang : 'auto';
    const normSource = sourceLang === 'auto' ? 'auto' : (SONIOX_LANG_MAP[sourceLang] || sourceLang);
    // Personal Live Translate sessions: remove Arabic Khutbah bias for auto & non-Arabic languages,
    // and lock language_hints_strict=true when a specific spoken language (e.g. zh, en, bn) is selected.
    if (isPersonal) {
      if (normSource === 'auto') {
        config.enable_language_identification = true;
        delete config.context;
      } else {
        config.language_hints = [normSource];
        config.language_hints_strict = true;
        if (normSource !== 'ar') {
          delete config.context;
        }
        if (normSource === sonioxLang) {
          delete config.translation;
        }
      }
    } else {
      const hints = this.getSourceLanguageHints(sessionId);
      if (hints && hints.length > 0) {
        config.language_hints = hints;
      }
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

    // Per-minute stream-open budget guard to prevent Soniox 429 rate-limit lockouts
    const nowTs = Date.now();
    this.recentGateOpenTimestamps = this.recentGateOpenTimestamps.filter(t => (nowTs - t) < 60000);
    if (this.recentGateOpenTimestamps.length >= MAX_OPENS_PER_MIN) {
      console.warn(`[Soniox] Stream-open budget (${MAX_OPENS_PER_MIN}/min) reached — deferring gate "${gateKey}" to avoid 429.`);
      return null;
    }
    this.recentGateOpenTimestamps.push(nowTs);

    console.log(`[Soniox Gate] Opening dynamic gate for session "${sid}" target language: "${sonioxLang}" (requested: "${langCode}")...`);

    const gate = {
      gateKey,
      sessionId: sid,
      lang: sonioxLang,
      subLanguages: new Set([langCode]),
      generation: ++this.gateGenerationCounter,
      commitsInGen: 0,
      ws: null,
      status: 'connecting',
      closing: false,
      audioQueue: [],
      queuedBytes: 0,
      lastAudioAt: Date.now(),
      lastVoiceAt: Date.now(),
      lastPartialEmitAt: 0,
      endpointSeenAt: 0,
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
      idleFlushTimer: null,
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
        if (gate.idleFlushTimer) {
          clearTimeout(gate.idleFlushTimer);
          gate.idleFlushTimer = null;
        }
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

    if (this.isDebugFramesEnabled()) {
      this.recordDebugFrame(gate.sessionId, gate.gateKey, data);
    }

    if (data.error_code || data.error_message || data.error) {
      const errMsgRaw = String(data.error_message || data.error || '');
      const errMsgLower = errMsgRaw.toLowerCase();
      console.error(`[Soniox Gate ${gate.gateKey}] API Error:`, data.error_code, errMsgRaw);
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
      if (data.error_code === 429 || errMsgLower.includes('limit for real-time transcription has been exceeded')) {
        console.warn(`[Soniox Gate ${gate.gateKey}] Soniox 429 limit exceeded (rate or concurrency). Pausing Soniox reconnects for 30s to allow rate limits to reset. Hot fallback to browser mic / Gladia.`);
        this.isRateLimited = true;
        this.rateLimitedUntil = Date.now() + 30000;
        gate.closing = true;
        gate.status = 'closed';
        if (gate.reconnectTimer) {
          clearTimeout(gate.reconnectTimer);
          gate.reconnectTimer = null;
        }
        if (gate.idleFlushTimer) {
          clearTimeout(gate.idleFlushTimer);
          gate.idleFlushTimer = null;
        }
        try { gate.ws && gate.ws.close(); } catch (_) {}
        if (this.activeGates.get(gate.gateKey) === gate) {
          this.activeGates.delete(gate.gateKey);
        }
        this.emit('degraded', { sessionId: gate.sessionId, reason: '429_rate_limit' });
        return;
      }
      // Transient 400 "No audio received" / audio timeout: close quietly; gate will reopen when voice resumes
      if (data.error_code === 400 && (errMsgLower.includes('no audio received') || errMsgLower.includes('audio timeout') || errMsgLower.includes('no audio'))) {
        console.log(`[Soniox Gate ${gate.gateKey}] Transient idle error (${errMsgRaw}) — closing cleanly until voice resumes ($0 cost).`);
        gate.closing = true;
        gate.status = 'closed';
        if (gate.reconnectTimer) {
          clearTimeout(gate.reconnectTimer);
          gate.reconnectTimer = null;
        }
        if (gate.idleFlushTimer) {
          clearTimeout(gate.idleFlushTimer);
          gate.idleFlushTimer = null;
        }
        try { gate.ws && gate.ws.close(); } catch (_) {}
        if (this.activeGates.get(gate.gateKey) === gate) {
          this.activeGates.delete(gate.gateKey);
        }
        return;
      }
      // Genuine unsupported language error: close permanently without looping reconnects
      if (errMsgLower.includes('target_language') || errMsgLower.includes('unsupported language') || errMsgLower.includes('invalid language')) {
        console.warn(`[Soniox Gate ${gate.gateKey}] Unsupported language target "${gate.lang}". Closing gate permanently without reconnecting.`);
        gate.closing = true;
        gate.status = 'closed';
        if (gate.reconnectTimer) clearTimeout(gate.reconnectTimer);
        if (gate.idleFlushTimer) clearTimeout(gate.idleFlushTimer);
        try { gate.ws && gate.ws.close(); } catch (_) {}
        if (this.activeGates.get(gate.gateKey) === gate) {
          this.activeGates.delete(gate.gateKey);
        }
        return;
      }
      // Non-fatal API error: close socket to trigger clean backoff reconnect
      try { gate.ws && gate.ws.close(); } catch (_) {}
      return;
    }

    const tokens = data.tokens || (data.result && data.result.tokens) || [];
    const hasTokens = Array.isArray(tokens) && tokens.length > 0;

    if (!hasTokens && !data.finished) return;

    let liveTr = '';
    let liveOr = '';
    let endpoint = false;

    if (hasTokens) {
      this.emit('soniox_tokens', { sessionId: gate.sessionId, lang: gate.lang, ts: Date.now() });
      if (gate.idleFlushTimer) {
        clearTimeout(gate.idleFlushTimer);
        gate.idleFlushTimer = null;
      }

      for (const t of tokens) {
        if (!t.text) continue;
        if (t.text === '<end>' || t.text === '<fin>') {
          endpoint = true;
          gate.endpointSeenAt = Date.now();
          gate.needsSpaceTr = true;
          gate.needsSpaceOr = true;
          continue;
        }
        if (isSpecialToken(t.text)) continue;

        const isTr = t.translation_status === 'translation';
        const isTranscriptionOnly = this.sessionSourceLanguages.get(gate.sessionId)?.isPersonal &&
          (() => {
            const se = this.sessionSourceLanguages.get(gate.sessionId);
            if (!se || se.lang === 'auto') return false;
            return (SONIOX_LANG_MAP[se.lang] || se.lang) === gate.lang;
          })();
        const isSameLangPassthrough = (t.translation_status === 'none' && t.language && t.language === gate.lang) || isTranscriptionOnly;
        const tokenText = t.text;
        if (t.is_final) {
          // Language flip: do NOT split mid-sentence. Only flush if buffered text >= 15 chars AND already ends with sentence punctuation.
          if (!isTr && t.language) {
            if (gate.lastSpokenLang && gate.lastSpokenLang !== t.language) {
              const wasArabic = gate.lastSpokenLang === 'ar';
              const isArabicNow = t.language === 'ar';
              const trTrim = (gate.stableTr || '').trim();
              const orTrim = (gate.stableOr || '').trim();
              const endsWithStop = (str) => /[.!?؟。！？۔।]\s*$/.test(str);
              if (
                wasArabic !== isArabicNow &&
                ((trTrim.length >= 15 && endsWithStop(trTrim)) || (orTrim.length >= 15 && endsWithStop(orTrim)))
              ) {
                this.commitCompletedSentences(gate);
                const trRem = (gate.stableTr || '').trim();
                const orRem = (gate.stableOr || '').trim();
                if ((trRem.length >= 15 && endsWithStop(trRem)) || (orRem.length >= 15 && endsWithStop(orRem))) {
                  this.commit(gate, 'language-switch', false);
                }
              }
              gate.needsSpaceTr = true;
              gate.needsSpaceOr = true;
            }
            gate.lastSpokenLang = t.language;
          }

          // FINAL: append permanently once
          if (isTr) {
            gate.stableTr = appendJoinedText(gate.stableTr, tokenText, Boolean(gate.needsSpaceTr));
            gate.needsSpaceTr = false;
          } else {
            gate.stableOr = appendJoinedText(gate.stableOr, tokenText, Boolean(gate.needsSpaceOr));
            gate.needsSpaceOr = false;
            if (isSameLangPassthrough) {
              gate.stableTr = appendJoinedText(gate.stableTr, tokenText, Boolean(gate.needsSpaceTr));
              gate.needsSpaceTr = false;
            }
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
      if (endpoint && CARD_COMMIT_ON_ENDPOINT) {
        this.commit(gate, 'endpoint', /* includeLive */ false);
      }

      // Schedule idle flush if finalized text remains buffered (covers imam finishing without a full stop)
      if (!gate.closing && ((gate.stableTr && gate.stableTr.trim()) || (gate.stableOr && gate.stableOr.trim()))) {
        this.scheduleIdleFlush(gate);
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

  scheduleIdleFlush(gate) {
    if (gate.idleFlushTimer) {
      clearTimeout(gate.idleFlushTimer);
      gate.idleFlushTimer = null;
    }
    if (CARD_IDLE_FLUSH_MS <= 0 || gate.closing) return;
    gate.idleFlushTimer = setTimeout(() => {
      gate.idleFlushTimer = null;
      if (gate.closing) return;
      if ((gate.stableTr && gate.stableTr.trim()) || (gate.stableOr && gate.stableOr.trim())) {
        this.commit(gate, 'idle-flush', false);
      }
    }, CARD_IDLE_FLUSH_MS);
    if (typeof gate.idleFlushTimer.unref === 'function') {
      gate.idleFlushTimer.unref();
    }
  }

  handleSonioxMessage(gate, data) {
    this.onSonioxMessage(gate, Buffer.from(JSON.stringify(data)));
  }

  /**
   * Collect strict sentence-terminator cut offsets ([.!?؟。！？۔।]) — never commas or clauses.
   */
  collectSentenceEndOffsets(text) {
    if (!text || text.length === 0) return [];
    const cuts = [];
    const re = new RegExp(SENTENCE_END.source, 'g');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (text.slice(0, m.index).trim().length > 0) {
        cuts.push(m.index + m[0].length);
      }
    }
    return cuts;
  }

  /**
   * Find the next clean card boundary inside finalized translation buffer `s`.
   * Strict rule: ONLY full-stop sentence terminators meeting minimum card size (>= CARD_MIN_WORDS and >= CARD_MIN_CHARS)
   * create a new card; commas, pauses, and tiny 1-3 word fragments merge forward.
   * Runaway unpunctuated speech is bounded only by CARD_MAX_CHARS (450).
   */
  findNextCommitCut(s) {
    if (!s || s.length === 0) return null;

    const re = new RegExp(SENTENCE_END.source, 'g');
    let m;
    while ((m = re.exec(s)) !== null) {
      const cut = m.index + m[0].length;
      const candidate = s.slice(0, cut).trim();
      if (meetsMinCardSize(candidate)) {
        return { cut, reason: 'sentence-punctuation' };
      }
    }

    // Safety cap only for runaway speech with no full stop at all (never for commas)
    if (s.length > CARD_MAX_CHARS) {
      const sp = s.lastIndexOf(' ', CARD_MAX_CHARS);
      const cut = sp > 80 ? sp + 1 : CARD_MAX_CHARS;
      return { cut, reason: 'length-cap' };
    }

    return null;
  }

  /**
   * Commit full sentences when finalized. Pairs Arabic strictly by sentence-terminator count
   * (never slicing by character ratio or commas); if counts diverge while more text is pending,
   * holds both buffers to commit cleanly together on the next synced sentence end or idle flush.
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
      const paired = this.takeArabicPrefix(gate, segmentToCommit, remainingTr, reason);
      if (paired && paired.hold) {
        // Sentence terminator counts between Arabic and English temporarily diverge; hold for synced commit / idle flush
        break;
      }
      const arabicToCommit = paired ? paired.text : '';

      gate.stableTr = remainingTr.trimStart();
      this.emitCommit(gate, segmentToCommit, arabicToCommit, reason);
    }
  }

  /**
   * Pair original Arabic/source text strictly by sentence terminator count (no ratio slicing, no comma cuts).
   * Returns { text, hold: boolean }.
   */
  takeArabicPrefix(gate, segmentTr = '', remainingTr = '', reason = 'sentence-punctuation') {
    const ar = gate.stableOr || '';
    if (!ar.trim()) {
      gate.stableOr = '';
      return { text: '', hold: false };
    }

    // Same-language passthrough (e.g. English->English or Arabic->Arabic): buffers are identical
    if (ar === gate.stableTr) {
      const prefix = segmentTr.trim();
      gate.stableOr = remainingTr.trimStart();
      return { text: prefix, hold: false };
    }

    const hasRemainingTr = remainingTr.trim().length > 0;
    const hasLiveTr = Boolean(gate.liveTr && gate.liveTr.trim().length > 0);
    const hasLiveOr = Boolean(gate.liveOr && gate.liveOr.trim().length > 0);
    const segTrEnds = this.collectSentenceEndOffsets(segmentTr).length;
    const totalTrEnds = this.collectSentenceEndOffsets(segmentTr + remainingTr).length;
    const arEndOffsets = this.collectSentenceEndOffsets(ar);

    // Runaway length-cap fallback: only slice at Arabic sentence end or whitespace near CARD_MAX_CHARS
    if (reason === 'length-cap') {
      if (!hasRemainingTr && !hasLiveTr) {
        gate.stableOr = '';
        return { text: ar.trim(), hold: false };
      }
      const boundedEnd = arEndOffsets.find(idx => idx >= 12 && idx <= CARD_MAX_CHARS);
      if (boundedEnd) {
        const prefix = ar.slice(0, boundedEnd).trim();
        gate.stableOr = ar.slice(boundedEnd).trimStart();
        return { text: prefix, hold: false };
      }
      if (ar.length > CARD_MAX_CHARS) {
        const sp = ar.lastIndexOf(' ', CARD_MAX_CHARS);
        const arCut = sp > 40 ? sp + 1 : CARD_MAX_CHARS;
        const prefix = ar.slice(0, arCut).trim();
        gate.stableOr = ar.slice(arCut).trimStart();
        return { text: prefix, hold: false };
      }
      return { text: '', hold: true };
    }

    // All translation is finalized and nothing else is streaming -> pair with full stableOr unless Arabic clearly has extra trailing sentences
    if (!hasRemainingTr && !hasLiveTr) {
      if (hasLiveOr && segTrEnds > 0 && arEndOffsets.length > segTrEnds) {
        const arCut = arEndOffsets[segTrEnds - 1];
        const prefix = ar.slice(0, arCut).trim();
        gate.stableOr = ar.slice(arCut).trimStart();
        return { text: prefix, hold: false };
      }
      gate.stableOr = '';
      return { text: ar.trim(), hold: false };
    }

    // Multiple sentences finalized or live translation in progress: strictly match sentence terminator counts
    if (segTrEnds > 0 && arEndOffsets.length >= segTrEnds) {
      if (!hasRemainingTr || arEndOffsets.length === totalTrEnds) {
        const arCut = arEndOffsets[segTrEnds - 1];
        const prefix = ar.slice(0, arCut).trim();
        gate.stableOr = ar.slice(arCut).trimStart();
        return { text: prefix, hold: false };
      }
    }

    // Terminator counts differ while more speech is active -> hold both so idle flush or next terminator commits them cleanly together
    return { text: '', hold: true };
  }

  commit(gate, reason = 'endpoint', includeLive = false) {
    if (gate.idleFlushTimer) {
      clearTimeout(gate.idleFlushTimer);
      gate.idleFlushTimer = null;
    }
    if (includeLive) {
      if (gate.liveTr) gate.stableTr = appendJoinedText(gate.stableTr, gate.liveTr);
      if (gate.liveOr) gate.stableOr = appendJoinedText(gate.stableOr, gate.liveOr);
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
   * strict close/finalize or first-commit-of-new-generation boundary.
   */
  findMatchingCanonicalEntry(log, gate, normOr, normTr, now, isCloseCommit = false) {
    if (!log || log.length === 0) return null;
    for (let i = 0; i < log.length; i++) {
      const entry = log[i];
      const ageMs = now - entry.ts;
      if (ageMs > 15000) continue;

      const isSameLang = entry.gatesCommitted.has(gate.lang);
      if (isSameLang) {
        // Strict same-language dedup: ONLY close/finalize echo OR very first commit of a new gate generation,
        // within 1500ms, and ONLY exact or substring match (never fuzzy word-overlap!)
        const isCloseEcho = Boolean(gate.closing || isCloseCommit);
        const isFirstOfNewGen = Boolean((gate.commitsInGen || 0) === 0 && entry.gen !== gate.generation);
        if ((!isCloseEcho && !isFirstOfNewGen) || ageMs > 1500) continue;

        const strictOr = normOr && entry.normOr && isExactOrSubstringMatch(entry.normOr, normOr);
        const strictTr = (!normOr || !entry.normOr) && normTr && entry.normTr && isExactOrSubstringMatch(entry.normTr, normTr);
        if (strictOr || strictTr) {
          return entry;
        }
        continue;
      }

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
    gate.commitsInGen = (gate.commitsInGen || 0) + 1;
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

    const now = Date.now();
    const elapsed = now - (gate.lastPartialEmitAt || 0);
    const delayMs = elapsed >= PARTIAL_THROTTLE_MS ? 10 : Math.max(10, PARTIAL_THROTTLE_MS - elapsed);

    gate.emitTimer = setTimeout(() => {
      gate.emitTimer = null;
      gate.lastPartialEmitAt = Date.now();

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
    }, delayMs);
    if (typeof gate.emitTimer.unref === 'function') {
      gate.emitTimer.unref();
    }
  }

  touchSessionAudio(sid) {
    if (!this.sessionInactivityTimers) this.sessionInactivityTimers = new Map();
    if (this.sessionInactivityTimers.has(sid)) {
      clearTimeout(this.sessionInactivityTimers.get(sid));
    }
    const secs = Math.round(SILENCE_AUTO_CLOSE_MS / 1000);
    const timer = setTimeout(() => {
      this.sessionInactivityTimers.delete(sid);
      console.log(`[Soniox] Inactivity timeout: ${secs} seconds of silence for session "${sid}". Closing gates to stop billing ($0 cost).`);
      this.closeSessionGates(sid);
    }, SILENCE_AUTO_CLOSE_MS);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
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

    // Optional debug ring capture of raw PCM sent to Soniox (enabled only when SONIOX_DEBUG_FRAMES=1)
    if (this.isDebugFramesEnabled()) {
      this.recordDebugPcm(sid, pcmBuffer);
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
    if (gate.idleFlushTimer) {
      clearTimeout(gate.idleFlushTimer);
      gate.idleFlushTimer = null;
    }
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
    const nowTs = Date.now();
    const opensLastMinute = (this.recentGateOpenTimestamps || []).filter(t => (nowTs - t) < 60000).length;
    return {
      operational: this.isOperational,
      activeGateCount: gateCount,
      activeLanguages: Array.from(activeLanguages),
      sourceLang: sessionId ? this.getSourceLanguage(sessionId) : 'auto',
      estimatedHourlyCost: (gateCount * 0.18).toFixed(2) + ' USD/hr',
      opensLastMinute,
      maxOpensPerMinute: MAX_OPENS_PER_MIN,
      cardConfig: {
        minWords: CARD_MIN_WORDS,
        minChars: CARD_MIN_CHARS,
        idleFlushMs: CARD_IDLE_FLUSH_MS,
        maxChars: CARD_MAX_CHARS,
        commitOnEndpoint: CARD_COMMIT_ON_ENDPOINT,
        maxEndpointDelayMs: MAX_ENDPOINT_DELAY_MS,
        silenceAutoCloseMs: SILENCE_AUTO_CLOSE_MS,
        partialThrottleMs: PARTIAL_THROTTLE_MS,
        debugFramesEnabled: this.isDebugFramesEnabled()
      }
    };
  }
}

module.exports = new SonioxGateManager();
