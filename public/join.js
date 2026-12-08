// MosqAI — Attendee Mobile App
// Continuous manuscript view · persistent history · first-sentence-reliable audio
'use strict';

function getQueryParam(name) {
  if (typeof window !== 'undefined' && window.location) {
    if (window.URLSearchParams) {
      try {
        var p = new URLSearchParams(window.location.search);
        return p.get(name);
      } catch (_) {}
    }
    var regex = new RegExp('[?&]' + name + '(=([^&#]*)|&|#|$)');
    var results = regex.exec(window.location.search);
    if (!results || !results[2]) return null;
    return decodeURIComponent(results[2].replace(/\+/g, ' '));
  }
  return null;
}

let sessionId = getQueryParam('session') || null;
let currentLanguage = getQueryParam('lang') || 'en';
let currentMosqueName = 'Live Sermon';

const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', flag: '🇬🇧' },
  { code: 'ar', name: 'Arabic', native: 'العربية', flag: '🇸🇦' },
  { code: 'uz', name: 'Uzbek', native: 'O‘zbekcha', flag: '🇺🇿' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', flag: '🇹🇷' },
  { code: 'ur', name: 'Urdu', native: 'اردو', flag: '🇵🇰' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', flag: '🇧🇩' },
  { code: 'fr', name: 'French', native: 'Français', flag: '🇫🇷' },
  { code: 'zh', name: 'Chinese (Mandarin)', native: '中文 (普通话)', flag: '🇨🇳' },
  { code: 'zh-TW', name: 'Traditional Chinese', native: '中文 (繁體)', flag: '🇹🇼' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa', flag: '🇮🇩' },
  { code: 'so', name: 'Somali', native: 'Soomaali', flag: '🇸🇴' }
];
const RTL_LANGS = new Set(['ur', 'ar']);

const LANG_BCP47_MAP = {
  en: 'en-US', uz: 'uz-UZ', tr: 'tr-TR', ur: 'ur-PK', bn: 'bn-BD', fr: 'fr-FR',
  zh: 'zh-CN', 'zh-TW': 'zh-TW', id: 'id-ID', so: 'so-SO', ar: 'ar-SA'
};
const MALE_VOICE_KEYWORDS = ['male','david','mark','george','guy','paul','daniel','thomas','alex','fred','oliver','arthur','aaron','james','nathan','rishi','tarik','mehdi','salman','ali','hakan','berk','cem','deep','baritone'];
const FEMALE_VOICE_KEYWORDS = ['female','zira','susan','samantha','victoria','karen','moira','fiona','tessa','veena','yelda','filiz','amira','zeina','salma','camille','clara','marie','anna','helena','eva','laura','lucia'];

// ═════════════════════════════════════════════
// STATE — Single Source of Truth
// ═════════════════════════════════════════════
const segments = new Map();      // key -> { key, translations:{}, text, arabic, ayah, ts, order }
const keyAlias = new Map();      // alternate key (timestamp) -> canonical key
const renderedCards = new Map(); // key -> DOM card element (prevents full DOM rebuild flicker)
let segmentOrder = 0;
let liveText = '';               // current provisional translation hypothesis (current language)
let liveOriginalText = '';       // current provisional original speech (e.g. Arabic Du'a)
let lastLiveSeq = 0;
let highestCommittedSeq = 0;
let lastSonioxCommitAt = 0;
let lastSyncTime = null;

let ws = null;

// DOM Helpers
const $ = (id) => document.getElementById(id);
const step1 = $('step1'), step2 = $('step2'), step3 = $('step3');
const s1MosqueName = $('s1-mosque-name');
const btnJoin = $('btn-join');
const btnConfirmLang = $('btn-confirm-lang');
const btnBack = $('btn-back');
const btnOpenLangModal = $('btn-open-lang-modal');
const langModal = $('lang-modal');
const btnCloseModal = $('btn-close-modal');
const modalLangGrid = $('modal-lang-grid');
const currentLangNameEl = $('current-lang-name');
const feedEl = $('manuscript-feed');
const historyEl = $('manuscript-history');
const liveStreamCard = $('live-stream-card');
const currentEl = $('manuscript-current');
const liveCardDivider = $('live-card-divider');
const liveCardOriginal = $('live-card-original');
const listeningEl = $('listening-indicator');
const listeningStatusLabel = $('listening-status-label');
const jumpLatestBtn = $('jump-latest');
const compLiveBadge = document.querySelector('.comp-live-badge');
const mobileSessionBanner = $('mobile-session-banner');
const mobileSessionBannerText = $('mobile-session-banner-text');
const btnToggleAudio = $('btn-toggle-audio');
const playPauseIcon = $('play-pause-icon');
const audioFreqBars = $('audio-freq-bars');
const playerTitle = $('player-title');
const playerSubtitle = $('player-subtitle');

// ═════════════════════════════════════════════
// IDENTITY & DEVICE HELPERS
// ═════════════════════════════════════════════
function detectDeviceType() {
  const ua = navigator.userAgent || '';
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)
    || (window.innerWidth <= 800 && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window));
  return isMobile ? 'phone' : 'computer';
}

function getClientId() {
  try {
    let cid = localStorage.getItem('mosq_client_id');
    if (!cid) {
      cid = 'att_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
      localStorage.setItem('mosq_client_id', cid);
    }
    return cid;
  } catch (e) {
    return 'att_' + Math.random().toString(36).slice(2, 9);
  }
}
const myClientId = getClientId();
const myDeviceType = detectDeviceType();

function getLangName(code) {
  const item = LANGUAGES.find(l => l.code === code);
  return item ? item.name : (code ? code.toUpperCase() : 'English');
}

function updateLangDisplay() {
  if (currentLangNameEl) currentLangNameEl.textContent = getLangName(currentLanguage);
  if (playerSubtitle && isAudioEnabled) {
    playerSubtitle.textContent = `Streaming in ${getLangName(currentLanguage)}`;
  }
}

// ═════════════════════════════════════════════
// KEYS & DEDUPLICATION
// ═════════════════════════════════════════════
function segKey(obj) {
  if (!obj) return null;
  if (obj.seq !== undefined && obj.seq !== null) return `seq_${obj.seq}`;
  if (obj.timestamp) return `ts_${obj.timestamp}`;
  return null;
}

function registerAlias(key, obj) {
  if (obj && obj.timestamp) keyAlias.set(`ts_${obj.timestamp}`, key);
  if (obj && obj.seq) keyAlias.set(`seq_${obj.seq}`, key);
}

const hasArabicScript = (text) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text || '');

// ═════════════════════════════════════════════
// TEXT EXTRACTION
// ═════════════════════════════════════════════
function pickText(item, lang) {
  if (!item) return '';
  const isArabicTarget = (lang === 'ar' || lang === 'ur');
  const isCorrupt = (str) => {
    if (!str || typeof str !== 'string' || !str.trim()) return true;
    if (str.startsWith(`[${lang.toUpperCase()}]`)) return true;
    if (!isArabicTarget && hasArabicScript(str)) return true;
    return false;
  };

  if (item.ayah) {
    if (item.ayah.translations) {
      if (item.ayah.translations[lang] && !isCorrupt(item.ayah.translations[lang])) return item.ayah.translations[lang];
      if (item.ayah.translations.en && !isCorrupt(item.ayah.translations.en)) return item.ayah.translations.en;
    }
    if (item.ayah.translation && !isCorrupt(item.ayah.translation)) return item.ayah.translation;
  }
  if (item.translations && typeof item.translations === 'object') {
    if (item.translations[lang] && !isCorrupt(item.translations[lang])) return item.translations[lang];
    if (item.translations.en && !isCorrupt(item.translations.en)) return item.translations.en;
    const firstVal = Object.values(item.translations).find(v => !isCorrupt(v));
    if (firstVal) return firstVal;
    return '';
  }
  if (item.translated && !isCorrupt(item.translated)) return item.translated;
  if (item.text && !hasArabicScript(item.text)) return item.text;
  if (lang === 'ar' || lang === 'auto') return item.arabic || '';
  return '';
}

// ═════════════════════════════════════════════
// CARD RENDERING (Line-by-Line Card System)
// ═════════════════════════════════════════════
function normForCompare(str) {
  return (str || '').toLowerCase().replace(/[\s.,!?'"؛،\-]+/g, ' ').trim();
}

function shouldShowOriginalInCard(originalText, translatedText) {
  const orig = (originalText || '').trim();
  if (!orig) return false;
  const trans = (translatedText || '').trim();
  if (!trans) return true;
  if (hasArabicScript(orig) && currentLanguage !== 'ar') return true;
  return normForCompare(orig) !== normForCompare(trans);
}

function populateCardContents(cardEl, translatedText, originalText) {
  const transEl = cardEl.querySelector('.trans-card-translation');
  const divEl = cardEl.querySelector('.trans-card-divider');
  const origEl = cardEl.querySelector('.trans-card-original');

  const cleanTrans = (translatedText || '').trim();
  const cleanOrig = (originalText || '').trim();
  const showOrig = shouldShowOriginalInCard(cleanOrig, cleanTrans);

  if (transEl) {
    transEl.className = `trans-card-translation ${RTL_LANGS.has(currentLanguage) ? 'rtl' : ''}${cleanTrans ? '' : ' translating'}`;
    transEl.textContent = cleanTrans || 'Translating…';
  }

  if (divEl && origEl) {
    if (showOrig) {
      divEl.style.display = 'block';
      origEl.style.display = 'block';
      origEl.className = `trans-card-original ${hasArabicScript(cleanOrig) ? 'arabic-rtl' : ''}`;
      origEl.textContent = cleanOrig;
    } else {
      divEl.style.display = 'none';
      origEl.style.display = 'none';
      origEl.textContent = '';
    }
  }
}

function buildCardElement(seg) {
  const card = document.createElement('article');
  card.className = 'trans-card';
  card.setAttribute('data-seg-key', seg.key);
  card.innerHTML =
    '<div class="trans-card-head">' +
      '<span class="trans-card-glyph"><img src="/logo-icon.png" alt="" /></span>' +
    '</div>' +
    '<div class="trans-card-translation"></div>' +
    '<div class="trans-card-divider" style="display:none;"></div>' +
    '<div class="trans-card-original" style="display:none;"></div>';
  populateCardContents(card, pickText(seg, currentLanguage), seg.arabic || '');
  return card;
}

const MAX_DOM_CARDS = 150;
let liveRenderRafId = null;

function pruneExcessDomCards() {
  if (!historyEl) return;
  while (historyEl.children && historyEl.children.length > MAX_DOM_CARDS) {
    const oldest = historyEl.firstElementChild || historyEl.children[0];
    if (!oldest) break;
    const oldKey = typeof oldest.getAttribute === 'function' ? oldest.getAttribute('data-seg-key') : null;
    if (oldKey) renderedCards.delete(oldKey);
    historyEl.removeChild(oldest);
  }
}

function upsertCard(seg) {
  if (!historyEl || !seg) return;
  const transText = pickText(seg, currentLanguage).trim();
  const origText = (seg.arabic || '').trim();
  if (!transText && !origText) return;

  const followBefore = isFollowingBottom();
  const existingCard = renderedCards.get(seg.key);
  let isNewCard = false;
  if (existingCard && existingCard.parentNode === historyEl) {
    populateCardContents(existingCard, transText, origText);
  } else {
    isNewCard = true;
    const card = buildCardElement(seg);
    renderedCards.set(seg.key, card);
    historyEl.appendChild(card);
    pruneExcessDomCards();
  }
  scrollFeedToBottom(false, isNewCard, followBefore);
}

function renderManuscript() {
  if (!historyEl) return;
  const followBefore = isFollowingBottom();
  historyEl.innerHTML = '';
  renderedCards.clear();

  const sorted = Array.from(segments.values()).sort((a, b) => (a.order || 0) - (b.order || 0));
  if (sorted.length === 0) {
    updateJumpLatestButton();
    return;
  }

  const visibleSlice = sorted.length > MAX_DOM_CARDS ? sorted.slice(sorted.length - MAX_DOM_CARDS) : sorted;
  visibleSlice.forEach((seg) => {
    const transText = pickText(seg, currentLanguage).trim();
    const origText = (seg.arabic || '').trim();
    if (!transText && !origText) return;
    const card = buildCardElement(seg);
    renderedCards.set(seg.key, card);
    historyEl.appendChild(card);
  });

  if (followBefore) {
    scrollFeedToBottom(true);
  } else {
    updateJumpLatestButton();
  }
}

function flushLiveStreamViewNow() {
  liveRenderRafId = null;
  if (!liveStreamCard || !currentEl) return;
  // Avoid forced layout reads (scrollHeight) on rapid partials when user is already scrolled up
  const followBefore = userScrolledUp ? false : isFollowingBottom();
  const cleanTrans = (liveText || '').trim();
  const cleanOrig = (liveOriginalText || '').trim();

  if (!cleanTrans && !cleanOrig) {
    liveStreamCard.style.display = 'none';
    currentEl.textContent = '';
    currentEl.className = 'trans-card-translation';
    if (liveCardDivider) liveCardDivider.style.display = 'none';
    if (liveCardOriginal) {
      liveCardOriginal.style.display = 'none';
      liveCardOriginal.textContent = '';
    }
    if (!userScrolledUp) updateJumpLatestButton();
    return;
  }

  liveStreamCard.style.display = 'block';
  if (cleanTrans) {
    currentEl.className = `trans-card-translation streaming ${RTL_LANGS.has(currentLanguage) ? 'rtl' : ''}`;
    currentEl.textContent = cleanTrans;
  } else {
    currentEl.className = 'trans-card-translation translating';
    currentEl.textContent = 'Translating…';
  }

  const showOrig = shouldShowOriginalInCard(cleanOrig, cleanTrans);
  if (liveCardDivider && liveCardOriginal) {
    if (showOrig) {
      liveCardDivider.style.display = 'block';
      liveCardOriginal.style.display = 'block';
      liveCardOriginal.className = `trans-card-original ${hasArabicScript(cleanOrig) ? 'arabic-rtl' : ''}`;
      liveCardOriginal.textContent = cleanOrig;
    } else {
      liveCardDivider.style.display = 'none';
      liveCardOriginal.style.display = 'none';
      liveCardOriginal.textContent = '';
    }
  }

  if (followBefore) {
    scrollFeedToBottom(false, false, true);
  }
}

function updateLiveStreamView(immediate = false) {
  if (immediate || typeof requestAnimationFrame !== 'function') {
    if (liveRenderRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(liveRenderRafId);
      liveRenderRafId = null;
    }
    flushLiveStreamViewNow();
    return;
  }
  if (liveRenderRafId !== null) return;
  liveRenderRafId = requestAnimationFrame(flushLiveStreamViewNow);
}

let userScrolledUp = false;
let unseenNewCards = 0;
let lastKnownScrollTop = 0;
let isProgrammaticScroll = false;
let programmaticScrollTimer = null;
let touchStartY = null;

function getDistanceFromBottom() {
  if (!feedEl) return 0;
  return Math.max(0, feedEl.scrollHeight - feedEl.scrollTop - feedEl.clientHeight);
}

function isFollowingBottom() {
  if (!feedEl) return true;
  if (userScrolledUp) return false;
  return getDistanceFromBottom() <= 80;
}

function updateJumpLatestButton() {
  if (!jumpLatestBtn || !feedEl) return;
  if (isProgrammaticScroll) {
    jumpLatestBtn.style.display = 'none';
    return;
  }
  const canScroll = feedEl.scrollHeight > feedEl.clientHeight + 24;
  const dist = getDistanceFromBottom();
  if (canScroll && (userScrolledUp || dist > 64)) {
    jumpLatestBtn.style.display = 'inline-flex';
    jumpLatestBtn.textContent = unseenNewCards > 0 ? `↓ Latest (${unseenNewCards})` : '↓ Latest';
  } else {
    jumpLatestBtn.style.display = 'none';
    if (dist <= 32 && !isProgrammaticScroll) {
      userScrolledUp = false;
      unseenNewCards = 0;
    }
  }
}

function cancelProgrammaticScroll() {
  if (programmaticScrollTimer) {
    clearTimeout(programmaticScrollTimer);
    programmaticScrollTimer = null;
  }
  isProgrammaticScroll = false;
}

function scrollFeedToBottom(force = false, isNewCard = false, followBefore = null) {
  if (!feedEl) return;
  const canAutoFollow = followBefore !== null ? (followBefore && !userScrolledUp) : isFollowingBottom();
  if (!force && !canAutoFollow) {
    if (isNewCard) {
      unseenNewCards++;
    }
    updateJumpLatestButton();
    return;
  }

  userScrolledUp = false;
  unseenNewCards = 0;
  cancelProgrammaticScroll();
  isProgrammaticScroll = true;

  if (force && typeof feedEl.scrollTo === 'function') {
    feedEl.scrollTo({ top: feedEl.scrollHeight, behavior: 'smooth' });
    programmaticScrollTimer = setTimeout(() => {
      isProgrammaticScroll = false;
      programmaticScrollTimer = null;
      if (!userScrolledUp && feedEl) {
        feedEl.scrollTop = feedEl.scrollHeight;
        lastKnownScrollTop = feedEl.scrollTop;
      }
      updateJumpLatestButton();
    }, 420);
  } else {
    feedEl.scrollTop = feedEl.scrollHeight;
    lastKnownScrollTop = feedEl.scrollTop;
    programmaticScrollTimer = setTimeout(() => {
      isProgrammaticScroll = false;
      programmaticScrollTimer = null;
      updateJumpLatestButton();
    }, 80);
  }

  if (jumpLatestBtn) {
    jumpLatestBtn.style.display = 'none';
  }
}

if (jumpLatestBtn) {
  jumpLatestBtn.addEventListener('click', () => {
    scrollFeedToBottom(true);
  });
}

if (feedEl) {
  feedEl.addEventListener('scroll', () => {
    const currentTop = feedEl.scrollTop;
    const dist = getDistanceFromBottom();
    if (!isProgrammaticScroll) {
      if (currentTop < lastKnownScrollTop - 2 || dist > 48) {
        userScrolledUp = true;
      } else if (dist <= 24) {
        userScrolledUp = false;
        unseenNewCards = 0;
      }
    }
    lastKnownScrollTop = currentTop;
    updateJumpLatestButton();
  }, { passive: true });

  feedEl.addEventListener('wheel', (e) => {
    if (e.deltaY < 0) {
      cancelProgrammaticScroll();
      userScrolledUp = true;
      updateJumpLatestButton();
    }
  }, { passive: true });

  feedEl.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches[0]) {
      touchStartY = e.touches[0].clientY;
    }
  }, { passive: true });

  feedEl.addEventListener('touchmove', (e) => {
    if (touchStartY !== null && e.touches && e.touches[0]) {
      if (e.touches[0].clientY > touchStartY + 8) {
        cancelProgrammaticScroll();
        userScrolledUp = true;
        updateJumpLatestButton();
      }
    }
  }, { passive: true });
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', updateJumpLatestButton);
}

// ═════════════════════════════════════════════
// AUDIO SYNTHESIS & ROBUST QUEUE
// ═════════════════════════════════════════════
let isAudioEnabled = false;
let audioCtx = null;
let keepAliveSource = null;
const audioQueue = [];
let isPlayingAudio = false;
let currentUtterance = null;
window.__activeUtterance = null;
const spokenKeys = new Set();
let cachedVoices = [];

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  try {
    cachedVoices = window.speechSynthesis.getVoices() || [];
  } catch (_) {}
}
if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function hasVoiceForLang(langCode) {
  if (!('speechSynthesis' in window)) return false;
  if (!cachedVoices.length) loadVoices();
  // Always permit synthesis attempt; modern mobile browsers route BCP-47 to online synthesis
  return true;
}

function getBestVoice(langCode) {
  if (!cachedVoices.length) loadVoices();
  const targetPrefix = (langCode || 'en').toLowerCase().split('-')[0];
  const matching = cachedVoices.filter(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(targetPrefix));
  if (matching.length > 0) {
    for (const voice of matching) {
      const nameLower = voice.name.toLowerCase();
      const isMale = MALE_VOICE_KEYWORDS.some(kw => nameLower.includes(kw));
      const isFemale = FEMALE_VOICE_KEYWORDS.some(kw => nameLower.includes(kw));
      if (isMale && !isFemale) return voice;
    }
    return matching[0];
  }
  return null;
}

function startBluetoothKeepAlive() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtx.onstatechange = () => {
        if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
          audioCtx.resume().catch(() => {});
        }
      };
    }
    if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
      audioCtx.resume().catch(() => {});
    }

    if (!keepAliveSource) {
      // 2 seconds of ultra-low sub-audible 40Hz carrier tone to keep Bluetooth A2DP DAC active
      const sampleRate = audioCtx.sampleRate || 44100;
      const buffer = audioCtx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.sin((2 * Math.PI * 40 * i) / sampleRate) * 0.0001;
      }
      const gainNode = audioCtx.createGain();
      gainNode.gain.value = 0.002;

      keepAliveSource = audioCtx.createBufferSource();
      keepAliveSource.buffer = buffer;
      keepAliveSource.loop = true;
      keepAliveSource.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      keepAliveSource.start(0);
    }
  } catch (e) {
    console.warn('[Earbuds] Keep-alive notice:', e);
  }

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'Live Khutbah Translation',
        artist: 'Mishkah AI',
        album: 'Live Mosque Translation'
      });
      navigator.mediaSession.playbackState = 'playing';
    } catch (_) {}
  }
}

function stopBluetoothKeepAlive() {
  if (keepAliveSource) {
    try { keepAliveSource.stop(); } catch (_) {}
    keepAliveSource = null;
  }
  if ('mediaSession' in navigator) {
    try { navigator.mediaSession.playbackState = 'none'; } catch (_) {}
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    // 1. Recover WebSocket if phone suspended it while screen was locked
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      console.log('[Mobile] Visibility recovered: reconnecting WebSocket...');
      connectWebSocket();
    }
    // 2. Fetch any missing transcripts that occurred while screen was locked
    fetchBackfillAttendee(currentLanguage);

    // 3. Resume audio if enabled
    if (isAudioEnabled) {
      if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
        audioCtx.resume().catch(() => {});
      }
      if ('speechSynthesis' in window && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      if (!isPlayingAudio && audioQueue.length > 0) {
        processAudioQueue();
      }
    }
  }
});

function enqueueSpeech(text, lang, key = null) {
  if (!isAudioEnabled) return;
  if (key && spokenKeys.has(key)) return;
  if (key) spokenKeys.add(key);

  const clean = (text || '').trim();
  if (!clean) return;

  audioQueue.push({ text: clean, lang: lang || currentLanguage });
  processAudioQueue();
}

function processAudioQueue() {
  if (isPlayingAudio || audioQueue.length === 0 || !isAudioEnabled) return;
  if (!('speechSynthesis' in window)) return;

  const item = audioQueue.shift();
  isPlayingAudio = true;

  if (!hasVoiceForLang(item.lang)) {
    if (playerSubtitle && isAudioEnabled) {
      playerSubtitle.textContent = `Audio unavailable for ${getLangName(item.lang)} on this device`;
    }
    isPlayingAudio = false;
    setTimeout(processAudioQueue, 50);
    return;
  }

  try {
    window.speechSynthesis.resume();
    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.lang = LANG_BCP47_MAP[item.lang] || item.lang || 'en-US';
    const voice = getBestVoice(item.lang);
    if (voice) utterance.voice = voice;
    utterance.rate = 1.0;
    utterance.pitch = 0.95;

    // Retain global reference so browser garbage collection doesn't kill it mid-playback on Bluetooth
    currentUtterance = utterance;
    window.__activeUtterance = utterance;

    // Dynamic watchdog timeout: proportional to text length + safety buffer
    const maxDuration = Math.max(6500, (item.text.length || 20) * 120);
    const watchdog = setTimeout(() => {
      console.warn('[Earbuds] Speech synthesis watchdog triggered (stalled playback). Advancing queue.');
      try { window.speechSynthesis.cancel(); } catch (_) {}
      onFinish();
    }, maxDuration);

    let finished = false;
    const onFinish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(watchdog);
      currentUtterance = null;
      window.__activeUtterance = null;
      isPlayingAudio = false;
      // Small 150ms buffer to let Bluetooth audio subsystem settle before next sentence
      setTimeout(processAudioQueue, 150);
    };

    utterance.onend = onFinish;
    utterance.onerror = (err) => {
      console.warn('[Earbuds] Utterance error:', err);
      onFinish();
    };

    window.speechSynthesis.speak(utterance);
  } catch (err) {
    currentUtterance = null;
    window.__activeUtterance = null;
    isPlayingAudio = false;
    setTimeout(processAudioQueue, 200);
  }
}

async function toggleAudio() {
  isAudioEnabled = !isAudioEnabled;

  if (isAudioEnabled) {
    if (playPauseIcon) playPauseIcon.textContent = '⏸';
    if (audioFreqBars) audioFreqBars.classList.remove('idle');
    if (playerTitle) playerTitle.textContent = 'Translating live';
    if (playerSubtitle) playerSubtitle.textContent = `Streaming in ${getLangName(currentLanguage)}`;

    // 1. Synchronously prime SpeechSynthesis inside the tap gesture
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.resume();
        const prime = new SpeechSynthesisUtterance(' ');
        prime.volume = 0.01;
        window.speechSynthesis.speak(prime);
      }
    } catch (_) {}

    // 2. Start Bluetooth keep-alive to keep earbuds awake
    startBluetoothKeepAlive();

    // 3. Play latest finalized sentence if available
    const sorted = Array.from(segments.values()).sort((a, b) => (a.order || 0) - (b.order || 0));
    if (sorted.length > 0) {
      const lastSeg = sorted[sorted.length - 1];
      const text = pickText(lastSeg, currentLanguage);
      if (text) enqueueSpeech(text, currentLanguage, lastSeg.key);
    }
  } else {
    if (playPauseIcon) playPauseIcon.textContent = '▶';
    if (audioFreqBars) audioFreqBars.classList.add('idle');
    if (playerTitle) playerTitle.textContent = 'Audio off';
    if (playerSubtitle) playerSubtitle.textContent = 'Tap play to stream audio to earbuds';
    audioQueue.length = 0;
    isPlayingAudio = false;
    currentUtterance = null;
    window.__activeUtterance = null;
    stopBluetoothKeepAlive();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }
}

if (btnToggleAudio) {
  btnToggleAudio.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleAudio();
  });
}
const compPlayerBar = document.querySelector('.comp-player-bar');
if (compPlayerBar) {
  compPlayerBar.addEventListener('click', (e) => {
    if (e.target.closest('#btn-toggle-audio')) return;
    toggleAudio();
  });
}

// ═════════════════════════════════════════════
// SENTENCE COMMIT & STREAMING INGEST
// ═════════════════════════════════════════════

/**
 * Commit a finalized sentence into the segments map.
 * The server sends attendees: { translatedFull, translatedChunk, isReplacement, isFinal, lang, seq, timestamp }
 * It does NOT send data.translations or data.translated — so we build the translations map from translatedFull.
 */
function commitSentence(data) {
  // Resolve finalized translation and original Arabic/source text
  const finalText = (data.translatedFull || '').trim()
    || (data.translated || '').trim()
    || liveText.trim();
  const finalOriginal = (data.arabic || '').trim()
    || (data.originalFull || '').trim()
    || liveOriginalText.trim();

  if (!finalText && !finalOriginal) {
    liveText = '';
    liveOriginalText = '';
    updateLiveStreamView();
    return;
  }

  const rawKey = segKey(data) || `gen_${Date.now()}_${++segmentOrder}`;
  const key = keyAlias.get(rawKey) || rawKey;
  registerAlias(key, data);

  const existing = segments.get(key);
  const translations = existing && existing.translations ? Object.assign({}, existing.translations) : {};
  if (data.translations && typeof data.translations === 'object') {
    Object.assign(translations, data.translations);
  }
  const langKey = data.lang || currentLanguage;
  if (finalText) {
    translations[langKey] = finalText;
  }

  const seg = {
    key,
    translations,
    arabic: finalOriginal || (existing ? existing.arabic : ''),
    ayah: data.ayah || (existing ? existing.ayah : null),
    ts: data.timestamp || (existing ? existing.ts : new Date().toISOString()),
    order: existing ? existing.order : ++segmentOrder
  };
  segments.set(key, seg);
  if (data.seq && data.seq > highestCommittedSeq) {
    highestCommittedSeq = data.seq;
    lastSonioxCommitAt = Date.now();
  } else if (data.seq) {
    lastSonioxCommitAt = Date.now();
  }

  // Only clear live preview when finalizing the current (or latest) live sequence so delayed async
  // translations for earlier sequences (e.g. Uzbek/Somali) never erase newer in-flight speech.
  if (!data.seq || !lastLiveSeq || data.seq >= lastLiveSeq) {
    liveText = '';
    liveOriginalText = '';
    lastLiveSeq = 0;
    updateLiveStreamView();
  }
  upsertCard(seg);

  if (isAudioEnabled && finalText) {
    enqueueSpeech(finalText, currentLanguage, key);
  }
}

/**
 * Handle sub-200ms word-by-word streaming tokens from the server.
 * Server payload for attendees: { type, lang, translatedChunk, originalChunk, originalFull, translatedFull, isReplacement, isFinal, seq, timestamp }
 */
function handleStreamingTokenMobile(data) {
  // Server only sends tokens for our language (filtered server-side), but guard anyway
  if (data.lang && data.lang !== currentLanguage) return;

  if (data.isFinal) {
    // On final, preserve accumulated live buffers if either field arrived empty
    if ((!data.translatedFull && liveText) || (!data.originalFull && !data.arabic && liveOriginalText)) {
      data = Object.assign({}, data, {
        translatedFull: data.translatedFull || liveText,
        originalFull: data.originalFull || data.arabic || liveOriginalText
      });
    }
    commitSentence(data);
    return;
  }

  if (data.seq && data.seq > lastLiveSeq) {
    lastLiveSeq = data.seq;
  }

  // Accumulate both translated and original Arabic streaming hypotheses
  if (data.isReplacement) {
    liveText = data.translatedFull || data.translatedChunk || '';
    liveOriginalText = data.originalFull || data.originalChunk || '';
  } else {
    liveText = liveText + (data.translatedChunk || '');
    liveOriginalText = liveOriginalText + (data.originalChunk || '');
  }
  updateLiveStreamView();
}

function clearSessionData() {
  segments.clear();
  keyAlias.clear();
  renderedCards.clear();
  liveText = '';
  liveOriginalText = '';
  lastLiveSeq = 0;
  highestCommittedSeq = 0;
  segmentOrder = 0;
  userScrolledUp = false;
  unseenNewCards = 0;
  lastKnownScrollTop = 0;
  cancelProgrammaticScroll();
  audioQueue.length = 0;
  spokenKeys.clear();
  isPlayingAudio = false;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  renderManuscript();
  updateLiveStreamView();
}

// ═════════════════════════════════════════════
// SESSION STATUS & BANNERS
// ═════════════════════════════════════════════
function updateMobileStatus(status, mosqueName) {
  if (mosqueName) currentMosqueName = mosqueName;

  if (status === 'active') {
    if (compLiveBadge) {
      compLiveBadge.innerHTML = '<div class="pulsing-dot"></div> LIVE';
      compLiveBadge.style.cssText = 'background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); color: #34d399;';
    }
    if (mobileSessionBanner) {
      mobileSessionBanner.style.display = 'block';
      mobileSessionBanner.style.background = 'rgba(16, 185, 129, 0.15)';
      mobileSessionBanner.style.color = '#34d399';
      mobileSessionBannerText.textContent = `${currentMosqueName} — LIVE`;
    }
    if (listeningEl) {
      listeningEl.style.display = 'flex';
      if (listeningStatusLabel) listeningStatusLabel.textContent = 'Listening…';
    }
  } else if (status === 'paused') {
    if (compLiveBadge) {
      compLiveBadge.innerHTML = '⏸ PAUSED';
      compLiveBadge.style.cssText = 'background: rgba(245, 158, 11, 0.2); border: 1px solid rgba(245, 158, 11, 0.4); color: #fbbf24;';
    }
    if (mobileSessionBanner) {
      mobileSessionBanner.style.display = 'block';
      mobileSessionBanner.style.background = 'rgba(245, 158, 11, 0.2)';
      mobileSessionBanner.style.color = '#fde68a';
      mobileSessionBannerText.textContent = `${currentMosqueName} — Live Translation Paused`;
    }
    if (listeningEl) listeningEl.style.display = 'none';
  } else if (status === 'ended') {
    if (compLiveBadge) {
      compLiveBadge.innerHTML = '⏹ ENDED';
      compLiveBadge.style.cssText = 'background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171;';
    }
    if (mobileSessionBanner) {
      mobileSessionBanner.style.display = 'block';
      mobileSessionBanner.style.background = 'rgba(239, 68, 68, 0.2)';
      mobileSessionBanner.style.color = '#fca5a5';
      mobileSessionBannerText.textContent = `${currentMosqueName} — Session Ended`;
    }
    if (listeningEl) listeningEl.style.display = 'none';
  }
}

// ═════════════════════════════════════════════
// WEBSOCKET & BACKGROUND SYNC (Zero-Wipe Guarantee)
// ═════════════════════════════════════════════
let heartbeatInterval = null;
let lastWsMessageAt = Date.now();
let serverClockOffsetMs = 0;
const deliveryLatencySamples = [];

function syncServerClockOffset(serverTimeMs) {
  if (typeof serverTimeMs === 'number' && isFinite(serverTimeMs) && serverTimeMs > 0) {
    serverClockOffsetMs = serverTimeMs - Date.now();
  }
}

function recordDeliveryLatency(serverTs) {
  if (typeof serverTs !== 'number' || !isFinite(serverTs) || serverTs <= 0) return;
  const estServerNow = Date.now() + serverClockOffsetMs;
  const latency = Math.max(0, estServerNow - serverTs);
  if (latency < 60000) {
    deliveryLatencySamples.push(latency);
    if (deliveryLatencySamples.length > 60) deliveryLatencySamples.shift();
  }
}

function getMobileLatencyP95() {
  if (deliveryLatencySamples.length === 0) return null;
  const sorted = deliveryLatencySamples.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

function startAttendeeHeartbeat() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  heartbeatInterval = setInterval(() => {
    // If socket is closed or dead, reconnect immediately
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      connectWebSocket();
      return;
    }
    // Detect half-open mobile TCP connection if no message for >35s
    if (Date.now() - lastWsMessageAt > 35000) {
      console.warn('[Mobile] Socket stale >35s. Reconnecting...');
      try { ws.close(); } catch (_) {}
      connectWebSocket();
      return;
    }
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'HEARTBEAT',
        sessionId,
        role: 'attendee',
        language: currentLanguage,
        clientId: myClientId,
        deviceType: myDeviceType,
        latencyP95Ms: getMobileLatencyP95()
      }));
    }
    if (sessionId) {
      fetch(`/api/session/${sessionId}/ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: myClientId,
          role: 'attendee',
          language: currentLanguage,
          deviceType: myDeviceType
        })
      }).catch(() => {});
    }
  }, 10000);
}

function connectWebSocket() {
  if (!sessionId) return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}/ws?session=${encodeURIComponent(sessionId)}&role=attendee&lang=${encodeURIComponent(currentLanguage)}`);

  ws.onopen = () => {
    lastWsMessageAt = Date.now();
    ws.send(JSON.stringify({
      type: 'JOIN_ROOM',
      sessionId,
      role: 'attendee',
      language: currentLanguage,
      clientId: myClientId,
      deviceType: myDeviceType
    }));
    startAttendeeHeartbeat();
  };

  ws.onmessage = (event) => {
    try {
      lastWsMessageAt = Date.now();
      const data = JSON.parse(event.data);
      if (data.type === 'JOINED_SUCCESS') {
        if (typeof data.serverTime === 'number') syncServerClockOffset(data.serverTime);
        if (data.sessionId) sessionId = data.sessionId;
        if (data.session && data.session.mosqueName) {
          updateMobileStatus(data.session.status, data.session.mosqueName);
        }
      }
      if (data.type === 'PONG' && typeof data.serverTime === 'number') {
        syncServerClockOffset(data.serverTime);
      }
      if (data.type === 'LANGUAGE_CHANGED') {
        if (data.sessionId) sessionId = data.sessionId;
      }
      if (data.type === 'SESSION_STATUS') {
        updateMobileStatus(data.status, data.mosqueName);
      }
      if (data.type === 'SESSION_CLEAR_TEXT') {
        clearSessionData();
      }
      if (data.type === 'SESSION_DELETED' || data.type === 'SESSION_NOT_FOUND') {
        clearSessionData();
        updateMobileStatus('ended', 'Session Concluded');
      }
      if (data.type === 'SESSION_HISTORY_BACKFILL') {
        if (data.lang && data.lang !== currentLanguage) return;
        if (data.transcripts) {
          applyBackfillToSegments(data.transcripts);
        }
      }
      if (data.type === 'STREAMING_TOKEN') {
        if (typeof data.t === 'number') recordDeliveryLatency(data.t);
        handleStreamingTokenMobile(data);
      }
      if (data.type === 'LIVE_SUBTITLE') {
        const rawKey = segKey(data);
        const key = (rawKey && keyAlias.get(rawKey)) || rawKey;
        if (!key || !segments.has(key)) {
          // Guard against un-sequenced fallback LIVE_SUBTITLE echoing a sentence Soniox just committed
          let isRecentFallbackEcho = false;
          if (!data.seq && (Date.now() - lastSonioxCommitAt < 7000)) {
            const normOrig = normForCompare(data.arabic || '');
            const normTr = normForCompare(pickText(data, currentLanguage) || '');
            const recentSegs = Array.from(segments.values()).slice(-4);
            isRecentFallbackEcho = recentSegs.some((s) => {
              const sOrig = normForCompare(s.arabic || '');
              const sTr = normForCompare(pickText(s, currentLanguage) || '');
              const matchOrig = normOrig && sOrig && (normOrig === sOrig || (normOrig.length >= 8 && (sOrig.includes(normOrig) || normOrig.includes(sOrig))));
              const matchTr = normTr && sTr && (normTr === sTr || (normTr.length >= 8 && (sTr.includes(normTr) || normTr.includes(sTr))));
              return Boolean(matchOrig || matchTr);
            });
          }
          if (!isRecentFallbackEcho) {
            commitSentence(data);
          }
        }
      }
    } catch (e) {}
  };

  ws.onclose = () => {
    setTimeout(connectWebSocket, 2500);
  };
}

// Poll fallback for offline recovery (Strictly NON-DESTRUCTIVE)
function startFeedSync() {
  setInterval(async () => {
    try {
      const base = sessionId ? `/api/session/${encodeURIComponent(sessionId)}/feed` : '/api/session/current/feed';
      const url = `${base}${lastSyncTime ? `?since=${encodeURIComponent(lastSyncTime)}` : ''}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      if (!sessionId && data.sessionId) {
        sessionId = data.sessionId;
        connectWebSocket();
      }
      if (data.status) {
        updateMobileStatus(data.status, data.mosqueName);
      }
      if (data.serverTime) lastSyncTime = data.serverTime;

      // DO NOT clear if transcripts length === 0! Empty delta is expected during speaking pauses.
      if (data.transcripts && data.transcripts.length > 0) {
        const wsDegraded = (!ws || ws.readyState !== WebSocket.OPEN || (Date.now() - lastWsMessageAt > 4500));
        data.transcripts.forEach((item, idx) => {
          const rawKey = segKey(item);
          const key = (rawKey && keyAlias.get(rawKey)) || rawKey;
          const existing = key ? segments.get(key) : null;

          if (existing) {
            // Merge any newly backfilled translations/original text cleanly without altering audio state
            let updated = false;
            if (item.translations && typeof item.translations === 'object') {
              if (!existing.translations) existing.translations = {};
              const incoming = pickText(item, currentLanguage);
              const current = pickText(existing, currentLanguage);
              if (incoming && (!current || existing.translations[currentLanguage] !== item.translations[currentLanguage])) {
                Object.assign(existing.translations, item.translations);
                updated = true;
              }
            }
            if (!existing.arabic && item.arabic) {
              existing.arabic = item.arabic;
              updated = true;
            }
            if (updated) upsertCard(existing);
          } else if (wsDegraded || (item.seq && item.seq < highestCommittedSeq)) {
            // Recover missed cards either when WS is degraded OR when an earlier seq was skipped
            commitSentence(item);
          }
        });
      }
    } catch (e) {}
  }, 2500);
}

// ═════════════════════════════════════════════
// STEP NAVIGATION & IN-STREAM LANGUAGE MODAL
// ═════════════════════════════════════════════
function showStep(num) {
  if (step1) {
    step1.classList.remove('active');
    step1.style.display = 'none';
  }
  if (step2) {
    step2.classList.remove('active');
    step2.style.display = 'none';
  }
  if (step3) {
    step3.classList.remove('active');
    step3.style.display = 'none';
  }

  const target = $('step' + num);
  if (target) {
    target.classList.add('active');
    target.style.display = 'flex';
  }
}

if (btnJoin) {
  btnJoin.addEventListener('click', () => {
    showStep(3);
    initLiveSession();
  });
}

let tempSelectedLang = currentLanguage;
document.querySelectorAll('#step2-lang-grid .lang-card-item').forEach(card => {
  card.addEventListener('click', () => {
    document.querySelectorAll('#step2-lang-grid .lang-card-item').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    tempSelectedLang = card.dataset.lang;
    btnConfirmLang.disabled = false;
  });
});

if (btnConfirmLang) {
  btnConfirmLang.addEventListener('click', () => {
    currentLanguage = tempSelectedLang;
    liveText = '';
    liveOriginalText = '';
    updateLangDisplay();
    showStep(3);
    initLiveSession();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'JOIN_ROOM',
        sessionId,
        role: 'attendee',
        language: currentLanguage,
        clientId: myClientId,
        deviceType: myDeviceType
      }));
      ws.send(JSON.stringify({
        type: 'CHANGE_LANGUAGE',
        sessionId,
        language: currentLanguage
      }));
    }
  });
}

if (btnBack) {
  btnBack.addEventListener('click', () => {
    openLangModal();
  });
}

function renderModalLangs() {
  if (!modalLangGrid) return;
  modalLangGrid.innerHTML = '';
  LANGUAGES.forEach(l => {
    const card = document.createElement('div');
    card.className = `lang-card-item ${l.code === currentLanguage ? 'selected' : ''}`;
    card.innerHTML = `
      <div class="lang-flag">${l.flag}</div>
      <div class="lang-title">${l.name}</div>
      <div class="lang-sub">${l.native}</div>
    `;
    card.addEventListener('click', () => {
      currentLanguage = l.code;
      liveText = '';
      liveOriginalText = '';
      updateLangDisplay();
      closeLangModal();

      // Instantly switch language in WebSocket gate
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'JOIN_ROOM',
          sessionId,
          role: 'attendee',
          language: currentLanguage,
          clientId: myClientId,
          deviceType: myDeviceType
        }));
        ws.send(JSON.stringify({
          type: 'CHANGE_LANGUAGE',
          sessionId,
          language: currentLanguage
        }));
      }

      // Re-render whole manuscript immediately in new language (or fallback to English)
      renderManuscript();
      updateLiveStreamView();

      // Fetch backfilled history for newly selected language
      fetchBackfillAttendee(currentLanguage);
    });
    modalLangGrid.appendChild(card);
  });
}

/**
 * Fetch retroactive translations from server when switching language mid-session
 */
async function fetchBackfillAttendee(lang) {
  try {
    const res = await fetch(`/api/session/${sessionId}/backfill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang })
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.transcripts && data.transcripts.length > 0) {
      applyBackfillToSegments(data.transcripts);
    }
  } catch (err) {
    console.warn('[Attendee] Backfill fetch error:', err);
  }
}

/**
 * Merge full historical transcripts into segments and re-render manuscript
 */
function applyBackfillToSegments(transcripts) {
  if (!transcripts) return;
  transcripts.forEach(t => {
    const key = segKey(t) || `seq_${t.seq}`;
    registerAlias(key, t);
    const existing = segments.get(key);
    if (existing) {
      if (!existing.translations) existing.translations = {};
      Object.assign(existing.translations, t.translations || {});
      if (!existing.arabic && t.arabic) existing.arabic = t.arabic;
    } else {
      segments.set(key, {
        key,
        translations: t.translations || {},
        arabic: t.arabic || '',
        ayah: t.ayah || null,
        ts: t.timestamp || new Date().toISOString(),
        order: ++segmentOrder
      });
    }
  });
  renderManuscript();
}

function openLangModal() {
  renderModalLangs();
  langModal.classList.add('open');
}

function closeLangModal() {
  langModal.classList.remove('open');
}

if (btnOpenLangModal) btnOpenLangModal.addEventListener('click', openLangModal);
if (btnCloseModal) btnCloseModal.addEventListener('click', closeLangModal);
if (langModal) {
  langModal.addEventListener('click', (e) => {
    if (e.target === langModal) closeLangModal();
  });
}

// ═════════════════════════════════════════════
// SESSION INITIALIZATION
// ═════════════════════════════════════════════
async function fetchMosqueDetails() {
  try {
    const endpoint = sessionId ? `/api/session/${encodeURIComponent(sessionId)}` : '/api/session/current';
    const res = await fetch(endpoint);
    if (res.ok) {
      const data = await res.json();
      if (!sessionId && (data.sessionId || data.id)) {
        sessionId = data.sessionId || data.id;
      }
      if (data.mosqueName) {
        currentMosqueName = data.mosqueName;
        if (s1MosqueName) {
          const parts = data.mosqueName.split(' ');
          s1MosqueName.innerHTML = `<span>${parts[0]}</span> ${parts.slice(1).join(' ')}`;
        }
      }
      if (data.status) updateMobileStatus(data.status, data.mosqueName);
      return data;
    }
  } catch (err) {}
  return null;
}

async function initLiveSession() {
  updateLangDisplay();
  const sessionData = await fetchMosqueDetails();

  // Restore existing history on join/refresh
  if (sessionData && sessionData.transcripts && sessionData.transcripts.length > 0) {
    sessionData.transcripts.forEach((item, idx) => {
      const key = segKey(item) || `hist_${idx}_${++segmentOrder}`;
      if (!segments.has(key)) {
        segments.set(key, {
          key,
          translations: item.translations || {},
          arabic: item.arabic || '',
          ayah: item.ayah || null,
          ts: item.timestamp || new Date().toISOString(),
          order: ++segmentOrder
        });
        registerAlias(key, item);
        if (item.seq && item.seq > highestCommittedSeq) {
          highestCommittedSeq = item.seq;
        }
      }
    });
    renderManuscript();
  }

  connectWebSocket();
  startFeedSync();
}

// Always directly launch into Live Manuscript Translation View (Step 3)
const requestedLang = getQueryParam('lang');
if (requestedLang && LANGUAGES.some(l => l.code === requestedLang)) {
  currentLanguage = requestedLang;
}
updateLangDisplay();
showStep(3);
initLiveSession();

if (typeof window !== 'undefined') {
  window.__mobileJoinTest = {
    handleStreamingTokenMobile,
    commitSentence,
    renderManuscript,
    updateMobileStatus,
    scrollFeedToBottom,
    updateJumpLatestButton,
    getScrollState: () => ({
      userScrolledUp,
      unseenNewCards,
      distanceFromBottom: getDistanceFromBottom()
    }),
    segments
  };
}
