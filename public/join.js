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
const btnClearSelection = $('btn-clear-selection');
const playPauseIcon = $('play-pause-icon');
const audioFreqBars = $('audio-freq-bars');
const playerTitle = $('player-title');
const playerSubtitle = $('player-subtitle');
const selectionExplainPill = $('selection-explain-pill');
const aiExplainModal = $('ai-explain-modal');
const btnCloseAiModal = $('btn-close-ai-modal');
const aiExplainTitle = $('ai-explain-title');
const aiExplainRefSub = $('ai-explain-ref-sub');
const aiExplainQuote = $('ai-explain-quote');
const aiExplainBody = $('ai-explain-body');

// Client-side commentary & open-drawer state
const commentaryClientCache = new Map();  // `${refId}:${lang}` -> API response
const simpleAiDrawerCache = new Map();    // `${segKey}:${lang}` -> API response
const openExplainDrawers = new Set();     // seg.key values whose commentary drawer is currently expanded
let activeSelectionPayload = null;        // { selectedText, segKey }

const OPEN_BOOK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg>';

function getLocalizedRefLabel(reference, lang = currentLanguage) {
  if (!reference) return '';
  if (reference.labels && reference.labels[lang]) return reference.labels[lang];
  if (reference.labels && reference.labels.en) return reference.labels.en;
  if (reference.reference) return reference.reference;
  return '';
}

function getBookButtonLabel(kind, lang = currentLanguage) {
  const map = {
    en: { quran: 'Tafsir', hadith: 'Sharh' },
    ar: { quran: 'تفسير', hadith: 'شرح' },
    ur: { quran: 'تفسیر', hadith: 'شرح' },
    bn: { quran: 'তাফসীর', hadith: 'ব্যাখ্যা' },
    tr: { quran: 'Tefsir', hadith: 'Şerh' },
    uz: { quran: 'Tafsir', hadith: 'Sharh' },
    fr: { quran: 'Tafsir', hadith: 'Explication' },
    zh: { quran: '注释', hadith: '讲解' },
    'zh-TW': { quran: '註釋', hadith: '講解' },
    id: { quran: 'Tafsir', hadith: 'Syarah' },
    so: { quran: 'Tafsiir', hadith: 'Sharaxaad' }
  };
  const entry = map[lang] || map.en;
  return kind === 'hadith' ? entry.hadith : entry.quran;
}

function setClassFlag(el, cls, active) {
  if (!el) return;
  if (el.classList && typeof el.classList.add === 'function' && typeof el.classList.remove === 'function') {
    if (active) el.classList.add(cls);
    else el.classList.remove(cls);
    return;
  }
  const parts = String(el.className || '').split(/\s+/).filter(Boolean);
  const idx = parts.indexOf(cls);
  if (active && idx === -1) parts.push(cls);
  else if (!active && idx !== -1) parts.splice(idx, 1);
  el.className = parts.join(' ');
}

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
  if (typeof updatePlayerBarUI === 'function') updatePlayerBarUI();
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

function populateCardReference(cardEl, seg) {
  if (!cardEl || !seg || typeof cardEl.querySelector !== 'function') return;
  const refRow = cardEl.querySelector('.card-ref-row');
  const refPill = cardEl.querySelector('.card-ref-pill');
  const explainBtn = cardEl.querySelector('.btn-card-explain');
  const drawer = cardEl.querySelector('.card-explain-drawer');
  if (!refRow || !refPill || !explainBtn) return;

  const ref = seg.reference;
  if (!ref) {
    refRow.style.display = 'none';
    if (drawer) setClassFlag(drawer, 'open', false);
    return;
  }

  const label = getLocalizedRefLabel(ref, currentLanguage);
  if (!label) {
    refRow.style.display = 'none';
    return;
  }

  const isQuran = ref.kind === 'quran';
  refRow.style.display = 'flex';
  refPill.className = `card-ref-pill ${isQuran ? 'ref-quran' : 'ref-hadith'}`;
  if (RTL_LANGS.has(currentLanguage)) {
    refPill.style.direction = 'rtl';
  } else {
    refPill.style.direction = 'ltr';
  }
  refPill.textContent = `${isQuran ? '📖 ' : '📜 '}${label}`;

  const isOpen = openExplainDrawers.has(seg.key);
  const btnLabel = getBookButtonLabel(ref.kind, currentLanguage);
  explainBtn.innerHTML = `${OPEN_BOOK_SVG}<span>${btnLabel}</span><span>${isOpen ? '▴' : '▾'}</span>`;
  setClassFlag(explainBtn, 'open', isOpen);
  if (typeof explainBtn.setAttribute === 'function') {
    explainBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }

  if (drawer) {
    setClassFlag(drawer, 'open', isOpen);
    if (isOpen && drawer.getAttribute && drawer.getAttribute('data-loaded-lang') !== currentLanguage) {
      loadCardCommentary(seg.key, cardEl);
    }
  }
}

async function loadCardCommentary(segKeyVal, cardElOverride = null) {
  const seg = segments.get(segKeyVal);
  const cardEl = cardElOverride || renderedCards.get(segKeyVal);
  if (!seg || !seg.reference || !cardEl || typeof cardEl.querySelector !== 'function') return;

  const drawer = cardEl.querySelector('.card-explain-drawer');
  const badgeEl = cardEl.querySelector('.explain-source-badge');
  const bodyEl = cardEl.querySelector('.explain-body');
  const simpleBox = cardEl.querySelector('.explain-simple-box');
  const simpleBody = cardEl.querySelector('.explain-simple-body');
  const simpleBtn = cardEl.querySelector('.btn-explain-ai-simple');
  if (!drawer || !badgeEl || !bodyEl) return;

  const langAtRequest = currentLanguage;
  const ref = seg.reference;
  const cacheKey = `${ref.refId || `${ref.kind}:${ref.surah || ref.book}:${ref.ayah || ref.number}`}:${langAtRequest}`;

  if (simpleBox && drawer.getAttribute('data-loaded-lang') !== langAtRequest) {
    setClassFlag(simpleBox, 'open', false);
    if (simpleBody) simpleBody.textContent = '';
  }

  const applyPayload = (data) => {
    if (langAtRequest !== currentLanguage) return;
    drawer.setAttribute('data-loaded-lang', langAtRequest);
    const isAuthentic = data.sourceType === 'authentic_book';
    badgeEl.className = `explain-source-badge ${isAuthentic ? 'authentic' : 'ai-fallback'}`;
    badgeEl.textContent = `${isAuthentic ? '📚 ' : '🤖 '}${data.sourceBook || (isAuthentic ? 'Authentic Commentary' : 'AI-Assisted Explanation')}`;
    bodyEl.className = `explain-body ${RTL_LANGS.has(langAtRequest) ? 'rtl' : ''}`;
    bodyEl.textContent = data.explanation || 'Commentary is currently unavailable.';
    if (simpleBtn) simpleBtn.disabled = false;

    const cachedSimple = simpleAiDrawerCache.get(`${segKeyVal}:${langAtRequest}`);
    if (cachedSimple && simpleBox && simpleBody) {
      setClassFlag(simpleBox, 'open', true);
      simpleBody.className = `explain-body ${RTL_LANGS.has(langAtRequest) ? 'rtl' : ''}`;
      simpleBody.textContent = cachedSimple.explanation || '';
    }
  };

  if (commentaryClientCache.has(cacheKey)) {
    applyPayload(commentaryClientCache.get(cacheKey));
    return;
  }

  badgeEl.className = 'explain-source-badge authentic';
  badgeEl.textContent = '📚 Searching authentic sources…';
  bodyEl.className = 'explain-body';
  bodyEl.textContent = 'Loading commentary in your language…';
  if (simpleBtn) simpleBtn.disabled = true;

  try {
    const res = await fetch('/api/scripture/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: ref.kind,
        surah: ref.surah,
        ayah: ref.ayah,
        ayahEnd: ref.ayahEnd || null,
        book: ref.book,
        bookTitle: ref.bookTitle || null,
        number: ref.number,
        grade: ref.grade,
        canonicalArabic: ref.canonicalArabic || seg.arabic || '',
        canonicalEnglish: ref.canonicalEnglish || (seg.translations && seg.translations.en) || '',
        cardText: pickText(seg, langAtRequest),
        language: langAtRequest
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    commentaryClientCache.set(cacheKey, data);
    applyPayload(data);
  } catch (_) {
    if (langAtRequest !== currentLanguage) return;
    badgeEl.className = 'explain-source-badge ai-fallback';
    badgeEl.textContent = '⚠ Commentary Unavailable';
    bodyEl.textContent = 'Could not load commentary right now. Please tap again to retry.';
    if (simpleBtn) simpleBtn.disabled = false;
  }
}

function toggleCardCommentaryDrawer(segKeyVal) {
  const seg = segments.get(segKeyVal);
  const cardEl = renderedCards.get(segKeyVal);
  if (!seg || !seg.reference || !cardEl) return;

  if (openExplainDrawers.has(segKeyVal)) {
    openExplainDrawers.delete(segKeyVal);
    populateCardReference(cardEl, seg);
  } else {
    openExplainDrawers.add(segKeyVal);
    populateCardReference(cardEl, seg);
    loadCardCommentary(segKeyVal, cardEl);
  }
}

async function requestSimpleAiInsideDrawer(segKeyVal) {
  const seg = segments.get(segKeyVal);
  const cardEl = renderedCards.get(segKeyVal);
  if (!seg || !cardEl || typeof cardEl.querySelector !== 'function') return;

  const simpleBox = cardEl.querySelector('.explain-simple-box');
  const simpleBody = cardEl.querySelector('.explain-simple-body');
  const simpleBtn = cardEl.querySelector('.btn-explain-ai-simple');
  const commentaryEl = cardEl.querySelector('.explain-body');
  if (!simpleBox || !simpleBody) return;

  const langAtRequest = currentLanguage;
  const cacheKey = `${segKeyVal}:${langAtRequest}`;
  setClassFlag(simpleBox, 'open', true);

  if (simpleAiDrawerCache.has(cacheKey)) {
    const cached = simpleAiDrawerCache.get(cacheKey);
    simpleBody.className = `explain-body ${RTL_LANGS.has(langAtRequest) ? 'rtl' : ''}`;
    simpleBody.textContent = cached.explanation || '';
    return;
  }

  if (simpleBtn) simpleBtn.disabled = true;
  simpleBody.className = 'explain-body';
  simpleBody.textContent = 'Generating simple everyday explanation…';

  try {
    const res = await fetch('/api/scripture/ai-explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: pickText(seg, langAtRequest),
        contextArabic: (seg.reference && seg.reference.canonicalArabic) || seg.arabic || '',
        referenceLabel: seg.reference ? getLocalizedRefLabel(seg.reference, langAtRequest) : '',
        referenceKind: (seg.reference && seg.reference.kind) || '',
        existingCommentary: commentaryEl ? commentaryEl.textContent : '',
        language: langAtRequest
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.aiAvailable !== false) {
      simpleAiDrawerCache.set(cacheKey, data);
    }
    if (langAtRequest !== currentLanguage) return;
    simpleBody.className = `explain-body ${RTL_LANGS.has(langAtRequest) ? 'rtl' : ''}`;
    simpleBody.textContent = data.explanation || 'Unable to simplify right now.';
  } catch (_) {
    if (langAtRequest !== currentLanguage) return;
    simpleBody.textContent = 'Could not load AI simple explanation right now. Please try again.';
  } finally {
    if (simpleBtn) simpleBtn.disabled = false;
  }
}

function hideSelectionExplainPill() {
  activeSelectionPayload = null;
  if (selectionExplainPill) selectionExplainPill.style.display = 'none';
}

function closeAiExplainModal() {
  if (aiExplainModal) setClassFlag(aiExplainModal, 'open', false);
}

async function openAiExplainModal({ segKeyVal = null, selectedText = '' } = {}) {
  if (!aiExplainModal || !aiExplainBody) return;
  hideSelectionExplainPill();

  const seg = segKeyVal ? segments.get(segKeyVal) : null;
  const langAtRequest = currentLanguage;
  const fullCardText = seg ? pickText(seg, langAtRequest) : '';
  const refLabel = (seg && seg.reference) ? getLocalizedRefLabel(seg.reference, langAtRequest) : '';
  const quoteText = (selectedText || fullCardText || (seg && seg.arabic) || '').trim();

  if (aiExplainTitle) {
    aiExplainTitle.textContent = selectedText ? '✨ AI Explanation (Selected Text)' : '✨ Simple AI Explanation';
  }
  if (aiExplainRefSub) {
    if (refLabel) {
      aiExplainRefSub.style.display = 'block';
      aiExplainRefSub.textContent = refLabel;
    } else {
      aiExplainRefSub.style.display = 'none';
      aiExplainRefSub.textContent = '';
    }
  }
  if (aiExplainQuote) {
    if (quoteText) {
      aiExplainQuote.style.display = 'block';
      aiExplainQuote.textContent = quoteText.length > 180 ? `${quoteText.slice(0, 180)}…` : quoteText;
    } else {
      aiExplainQuote.style.display = 'none';
    }
  }

  aiExplainBody.className = 'ai-modal-body';
  aiExplainBody.textContent = 'Thinking in simple everyday terms…';
  setClassFlag(aiExplainModal, 'open', true);

  try {
    const res = await fetch('/api/scripture/ai-explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: fullCardText || quoteText,
        selectedText: selectedText || '',
        contextArabic: (seg && seg.arabic) || '',
        referenceLabel: refLabel,
        referenceKind: (seg && seg.reference && seg.reference.kind) || '',
        language: langAtRequest
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (langAtRequest !== currentLanguage) return;
    aiExplainBody.className = `ai-modal-body ${RTL_LANGS.has(langAtRequest) ? 'rtl' : ''}`;
    aiExplainBody.textContent = data.explanation || 'Explanation is temporarily unavailable.';
  } catch (_) {
    if (langAtRequest !== currentLanguage) return;
    aiExplainBody.textContent = 'Could not reach AI explanation right now. Please try again in a moment.';
  }
}

function handleReferenceDetectedMobile(payload) {
  if (!payload || !payload.reference) return;
  const rawKey = segKey(payload);
  const key = (rawKey && keyAlias.get(rawKey)) || rawKey;
  let seg = key ? segments.get(key) : null;
  if (!seg && payload.timestamp) {
    const tsKey = keyAlias.get(`ts_${payload.timestamp}`) || `ts_${payload.timestamp}`;
    seg = segments.get(tsKey) || null;
  }
  if (!seg) return;
  seg.reference = payload.reference;
  const cardEl = renderedCards.get(seg.key);
  if (cardEl) {
    populateCardReference(cardEl, seg);
  }
}

function buildCardElement(seg, cardNum = 0) {
  const card = document.createElement('article');
  card.className = 'trans-card';
  card.setAttribute('data-seg-key', seg.key);
  card.innerHTML =
    '<div class="trans-card-head">' +
      '<div class="trans-card-head-left">' +
        '<span class="trans-card-glyph"><img src="/logo-icon.png" alt="" /></span>' +
        '<span class="trans-card-num">' + (cardNum > 0 ? `#${cardNum}` : '') + '</span>' +
        '<span class="card-playing-pill">🔊 Playing</span>' +
      '</div>' +
      '<div class="trans-card-head-actions">' +
        '<button type="button" class="btn-card-ai" aria-label="Explain this card with AI">✨ AI Explain</button>' +
        '<button type="button" class="btn-card-play" aria-label="Play this card once">▶ Play card</button>' +
      '</div>' +
    '</div>' +
    '<div class="trans-card-translation"></div>' +
    '<div class="trans-card-divider" style="display:none;"></div>' +
    '<div class="trans-card-original" style="display:none;"></div>' +
    '<div class="card-ref-row" style="display:none;">' +
      '<span class="card-ref-pill"></span>' +
      '<button type="button" class="btn-card-explain" aria-expanded="false"></button>' +
    '</div>' +
    '<div class="card-explain-drawer">' +
      '<div class="explain-source-badge authentic"></div>' +
      '<div class="explain-body"></div>' +
      '<div class="explain-actions-bar">' +
        '<button type="button" class="btn-explain-ai-simple">✨ Explain Simply with AI</button>' +
      '</div>' +
      '<div class="explain-simple-box">' +
        '<div class="explain-simple-label">✨ Simple AI Explanation</div>' +
        '<div class="explain-simple-body explain-body"></div>' +
      '</div>' +
    '</div>';
  populateCardContents(card, pickText(seg, currentLanguage), seg.arabic || '');
  populateCardReference(card, seg);

  if (typeof card.addEventListener === 'function') {
    card.addEventListener('click', (e) => {
      if (e && e.target && typeof e.target.closest === 'function') {
        if (
          e.target.closest('.btn-card-play') ||
          e.target.closest('.btn-card-ai') ||
          e.target.closest('.btn-card-explain') ||
          e.target.closest('.card-explain-drawer')
        ) {
          return;
        }
      }
      try {
        const selText = window.getSelection ? String(window.getSelection().toString() || '').trim() : '';
        if (selText.length > 0) return;
      } catch (_) {}
      selectCard(seg.key);
    });
  }

  const cardPlayBtn = typeof card.querySelector === 'function' ? card.querySelector('.btn-card-play') : null;
  if (cardPlayBtn && typeof cardPlayBtn.addEventListener === 'function') {
    cardPlayBtn.addEventListener('click', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      playSingleCard(seg.key);
    });
  }

  const cardAiBtn = typeof card.querySelector === 'function' ? card.querySelector('.btn-card-ai') : null;
  if (cardAiBtn && typeof cardAiBtn.addEventListener === 'function') {
    cardAiBtn.addEventListener('click', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      openAiExplainModal({ segKeyVal: seg.key });
    });
  }

  const explainBtn = typeof card.querySelector === 'function' ? card.querySelector('.btn-card-explain') : null;
  if (explainBtn && typeof explainBtn.addEventListener === 'function') {
    explainBtn.addEventListener('click', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      toggleCardCommentaryDrawer(seg.key);
    });
  }

  const simpleAiBtn = typeof card.querySelector === 'function' ? card.querySelector('.btn-explain-ai-simple') : null;
  if (simpleAiBtn && typeof simpleAiBtn.addEventListener === 'function') {
    simpleAiBtn.addEventListener('click', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      requestSimpleAiInsideDrawer(seg.key);
    });
  }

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
    if (oldKey) {
      renderedCards.delete(oldKey);
      if (selectedCardKey === oldKey) selectedCardKey = null;
      if (pausedResumeKey === oldKey) pausedResumeKey = null;
    }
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
    populateCardReference(existingCard, seg);
  } else {
    isNewCard = true;
    const nextNum = (historyEl.children ? historyEl.children.length : 0) + 1;
    const card = buildCardElement(seg, nextNum);
    renderedCards.set(seg.key, card);
    historyEl.appendChild(card);
    pruneExcessDomCards();
  }
  syncCardAudioClasses();
  updatePlayerBarUI();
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
    updatePlayerBarUI();
    return;
  }

  const visibleSlice = sorted.length > MAX_DOM_CARDS ? sorted.slice(sorted.length - MAX_DOM_CARDS) : sorted;
  let cardIdx = 0;
  visibleSlice.forEach((seg) => {
    const transText = pickText(seg, currentLanguage).trim();
    const origText = (seg.arabic || '').trim();
    if (!transText && !origText) return;
    cardIdx++;
    const card = buildCardElement(seg, cardIdx);
    renderedCards.set(seg.key, card);
    historyEl.appendChild(card);
  });

  syncCardAudioClasses();
  updatePlayerBarUI();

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
// UNIVERSAL & PER-CARD AUDIO PLAYBACK ENGINE
// ═════════════════════════════════════════════
let isAudioEnabled = false;          // True while playbackMode !== 'idle'
let playbackMode = 'idle';           // 'idle' | 'continuous' | 'single'
let selectedCardKey = null;          // Card selected by tapping
let currentPlayingKey = null;        // Card currently being spoken
let pausedResumeKey = null;          // Card remembered when user pauses continuous playback
let lastCompletedContinuousKey = null;
let playbackRunId = 0;               // Monotonic guard to ignore stale cancelled utterance callbacks
let isSpeakingNow = false;
let activeWatchdogTimer = null;
let speechKeepAliveTimer = null;
let nextAdvanceTimer = null;

let audioCtx = null;
let keepAliveSource = null;
let currentUtterance = null;
let sharedAudioEl = null;
let sharedAudioUnlocked = false;
let activeAudioObjectUrl = null;
let activeTtsAbortController = null;
let activeBackfillPromise = null;
let activeBackfillLang = null;
window.__activeUtterance = null;
let cachedVoices = [];

// 60-item client-side studio MP3 cache + in-flight dedup for instant gapless card transitions
const clientTtsBlobCache = new Map(); // `${lang}:${text}` -> Blob
const clientTtsInFlight = new Map();  // `${lang}:${text}` -> Promise<Blob|null>
const MAX_CLIENT_TTS_CACHE = 60;
const SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function stopSharedAudioEl() {
  if (activeTtsAbortController) {
    try { activeTtsAbortController.abort(); } catch (_) {}
    activeTtsAbortController = null;
  }
  if (sharedAudioEl) {
    try {
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.onplaying = null;
      sharedAudioEl.onstalled = null;
      sharedAudioEl.pause();
      sharedAudioEl.currentTime = 0;
    } catch (_) {}
  }
  if (activeAudioObjectUrl) {
    try { URL.revokeObjectURL(activeAudioObjectUrl); } catch (_) {}
    activeAudioObjectUrl = null;
  }
}

/**
 * Synchronously unlocks HTMLAudioElement inside the user's tap gesture.
 * Critical on iOS Safari: once unlocked by playing a tiny silent WAV inside a user tap,
 * subsequent async fetch('/api/tts') -> sharedAudioEl.play() calls ALWAYS succeed across all cards & languages.
 */
function unlockSharedAudioElement() {
  if (typeof Audio !== 'function') return;
  try {
    if (!sharedAudioEl) {
      sharedAudioEl = new Audio();
      sharedAudioEl.preload = 'auto';
      sharedAudioEl.setAttribute('playsinline', '');
      sharedAudioEl.setAttribute('webkit-playsinline', '');
    }
    if (!sharedAudioUnlocked && !activeAudioObjectUrl) {
      sharedAudioEl.src = SILENT_WAV_DATA_URI;
      sharedAudioEl.muted = false;
      const p = sharedAudioEl.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          sharedAudioUnlocked = true;
          if (!activeAudioObjectUrl && sharedAudioEl) {
            try { sharedAudioEl.pause(); } catch (_) {}
          }
        }).catch(() => {});
      } else {
        sharedAudioUnlocked = true;
      }
    }
  } catch (_) {}
}

function hasNativeTranslationForLang(seg, lang = currentLanguage) {
  if (!seg) return false;
  if (lang === 'ar') {
    return Boolean((seg.translations && seg.translations.ar) || seg.arabic);
  }
  if (seg.translations && typeof seg.translations[lang] === 'string') {
    const val = seg.translations[lang].trim();
    if (val && !val.startsWith(`[${lang.toUpperCase()}]`)) {
      if (lang !== 'ur' && hasArabicScript(val)) return false;
      return true;
    }
  }
  return false;
}

/**
 * Prevents feeding mismatched script (e.g., temporary English fallback text before Urdu backfill finishes)
 * to a voice that expects another script.
 */
function resolveAudioLanguageForText(text, preferredLang) {
  const clean = (text || '').trim();
  if (!clean) return preferredLang || 'en';
  const isPreferredArabicScript = preferredLang === 'ar' || preferredLang === 'ur';
  const textHasArabic = hasArabicScript(clean);
  if (textHasArabic && !isPreferredArabicScript) {
    return 'ar';
  }
  if (!textHasArabic && isPreferredArabicScript) {
    return 'en';
  }
  if ((preferredLang === 'bn' && !/[\u0980-\u09FF]/.test(clean)) ||
      ((preferredLang === 'zh' || preferredLang === 'zh-TW') && !/[\u4E00-\u9FFF]/.test(clean))) {
    // Non-native Latin fallback text temporarily present before backfill completes
    if (/^[A-Za-z0-9\s.,!?'"():;—–\-]+$/.test(clean)) return 'en';
  }
  return preferredLang || 'en';
}

function fetchStudioTtsBlob(text, lang, signal = null) {
  const clean = (text || '').trim().slice(0, 600);
  if (!clean || typeof fetch !== 'function') return Promise.resolve(null);
  const voiceLang = resolveAudioLanguageForText(clean, lang);
  const cacheKey = `${voiceLang}:${clean}`;

  if (clientTtsBlobCache.has(cacheKey)) {
    const blob = clientTtsBlobCache.get(cacheKey);
    clientTtsBlobCache.delete(cacheKey);
    clientTtsBlobCache.set(cacheKey, blob);
    return Promise.resolve(blob);
  }

  let pending = clientTtsInFlight.get(cacheKey);
  if (!pending) {
    pending = fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, language: voiceLang }),
      signal: signal || undefined
    })
      .then(async (res) => {
        if (!res || !res.ok) return null;
        const blob = await res.blob();
        if (!blob || blob.size < 128) return null;
        clientTtsBlobCache.set(cacheKey, blob);
        while (clientTtsBlobCache.size > MAX_CLIENT_TTS_CACHE) {
          const oldest = clientTtsBlobCache.keys().next().value;
          clientTtsBlobCache.delete(oldest);
        }
        return blob;
      })
      .catch(() => null)
      .finally(() => clientTtsInFlight.delete(cacheKey));
    clientTtsInFlight.set(cacheKey, pending);
  }
  return pending;
}

function prefetchNextCardAudio(currentKey, lang = currentLanguage) {
  if (playbackMode !== 'continuous' || !currentKey) return;
  const ordered = getOrderedSpeakableSegments();
  const idx = ordered.findIndex(s => s.key === currentKey);
  if (idx === -1 || idx + 1 >= ordered.length) return;
  const nextSeg = ordered[idx + 1];
  const nextText = getSpeakableText(nextSeg);
  if (!nextText) return;
  // Background warm-up — does not abort or block current card
  fetchStudioTtsBlob(nextText, lang, null).catch(() => {});
}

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

function getBestVoice(langCode) {
  if (!cachedVoices.length) loadVoices();
  const targetPrefix = (langCode || 'en').toLowerCase().split('-')[0];
  const exactFull = (LANG_BCP47_MAP[langCode] || langCode || 'en-US').toLowerCase();
  const matching = cachedVoices.filter(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(targetPrefix));
  if (matching.length > 0) {
    // Prefer exact regional locale match if available (e.g., zh-TW vs zh-CN)
    const exactRegion = matching.filter(v => (v.lang || '').toLowerCase().replace('_', '-') === exactFull);
    const pool = exactRegion.length > 0 ? exactRegion : matching;
    for (const voice of pool) {
      const nameLower = (voice.name || '').toLowerCase();
      const isMale = MALE_VOICE_KEYWORDS.some(kw => nameLower.includes(kw));
      const isFemale = FEMALE_VOICE_KEYWORDS.some(kw => nameLower.includes(kw));
      if (isMale && !isFemale) return voice;
    }
    return pool[0];
  }
  return null;
}

function getSpeakableText(seg) {
  if (!seg) return '';
  const trans = pickText(seg, currentLanguage).trim();
  if (trans) return trans;
  if (currentLanguage === 'ar' || !trans) {
    return (seg.arabic || '').trim();
  }
  return '';
}

function getOrderedSpeakableSegments() {
  return Array.from(segments.values())
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .filter(seg => getSpeakableText(seg).length > 0);
}

function getCardDisplayIndex(key, orderedList) {
  if (!key) return -1;
  const list = orderedList || getOrderedSpeakableSegments();
  return list.findIndex(s => s.key === key);
}

function clearPlaybackTimers() {
  if (activeWatchdogTimer) {
    clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  if (speechKeepAliveTimer) {
    clearInterval(speechKeepAliveTimer);
    speechKeepAliveTimer = null;
  }
  if (nextAdvanceTimer) {
    clearTimeout(nextAdvanceTimer);
    nextAdvanceTimer = null;
  }
}

function syncCardAudioClasses() {
  const ordered = getOrderedSpeakableSegments();
  const numMap = new Map();
  ordered.forEach((s, idx) => numMap.set(s.key, idx + 1));

  renderedCards.forEach((cardEl, key) => {
    if (!cardEl) return;
    const isSelected = key === selectedCardKey;
    const isPlayingThis = key === currentPlayingKey && playbackMode !== 'idle';
    const isSinglePlayingThis = isPlayingThis && playbackMode === 'single';

    setClassFlag(cardEl, 'selected', isSelected);
    setClassFlag(cardEl, 'audio-playing', isPlayingThis);
    setClassFlag(cardEl, 'single-playing', isSinglePlayingThis);

    if (typeof cardEl.querySelector === 'function') {
      const numEl = cardEl.querySelector('.trans-card-num');
      if (numEl) {
        const cardNum = numMap.get(key);
        numEl.textContent = cardNum ? `#${cardNum}` : '';
      }
      const playBtn = cardEl.querySelector('.btn-card-play');
      if (playBtn) {
        setClassFlag(playBtn, 'playing', isSinglePlayingThis);
        playBtn.textContent = isSinglePlayingThis ? '⏹ Stop' : '▶ Play card';
        playBtn.setAttribute('aria-label', isSinglePlayingThis ? 'Stop playing this card' : 'Play this card once');
      }
    }
  });
}

function updatePlayerBarUI() {
  const ordered = getOrderedSpeakableSegments();
  const total = ordered.length;
  const langLabel = getLangName(currentLanguage);
  const isPlaying = playbackMode !== 'idle';

  if (playPauseIcon) {
    playPauseIcon.textContent = isPlaying ? '⏸' : '▶';
  }
  if (btnToggleAudio) {
    setClassFlag(btnToggleAudio, 'active', isPlaying);
    btnToggleAudio.setAttribute('aria-label', isPlaying ? 'Pause audio playback' : 'Play sermon audio');
  }
  if (audioFreqBars) {
    setClassFlag(audioFreqBars, 'idle', !isSpeakingNow);
  }

  const selIdx = getCardDisplayIndex(selectedCardKey, ordered);
  const playIdx = getCardDisplayIndex(currentPlayingKey, ordered);
  const pauseIdx = getCardDisplayIndex(pausedResumeKey, ordered);

  if (btnClearSelection) {
    const showReset = !isPlaying && (selIdx > 0 || (selIdx === -1 && pauseIdx > 0));
    btnClearSelection.style.display = showReset ? 'inline-flex' : 'none';
  }

  if (playbackMode === 'single' && playIdx !== -1) {
    const snippet = getSpeakableText(ordered[playIdx]);
    if (playerTitle) playerTitle.textContent = `Playing Card #${playIdx + 1} (Once)`;
    if (playerSubtitle) playerSubtitle.textContent = snippet ? `${langLabel} • ${snippet}` : `Playing single card in ${langLabel}`;
    return;
  }

  if (playbackMode === 'continuous') {
    if (playIdx !== -1) {
      const snippet = getSpeakableText(ordered[playIdx]);
      if (playerTitle) playerTitle.textContent = `Playing Card #${playIdx + 1} of ${total}`;
      if (playerSubtitle) playerSubtitle.textContent = snippet ? `${langLabel} • ${snippet}` : `Continuous playback in ${langLabel}`;
    } else {
      if (playerTitle) playerTitle.textContent = total > 0 ? 'Listening Live (Caught Up)' : 'Listening Live';
      if (playerSubtitle) playerSubtitle.textContent = `Waiting for next sentence • ${langLabel}`;
    }
    return;
  }

  // Idle / Paused state
  if (total === 0) {
    if (playerTitle) playerTitle.textContent = 'Listen from Start';
    if (playerSubtitle) playerSubtitle.textContent = `Tap ▶ to listen live in ${langLabel}`;
  } else if (selIdx !== -1) {
    if (playerTitle) playerTitle.textContent = `Play from Card #${selIdx + 1}`;
    if (playerSubtitle) playerSubtitle.textContent = `Tap ▶ to continue from #${selIdx + 1} • ${langLabel}`;
  } else if (pauseIdx !== -1) {
    if (playerTitle) playerTitle.textContent = `Paused at Card #${pauseIdx + 1}`;
    if (playerSubtitle) playerSubtitle.textContent = `Tap ▶ to resume from #${pauseIdx + 1} • ${langLabel}`;
  } else {
    if (playerTitle) playerTitle.textContent = `Listen from Start (${total} ${total === 1 ? 'card' : 'cards'})`;
    if (playerSubtitle) playerSubtitle.textContent = `Tap ▶ to play all from Card #1 • ${langLabel}`;
  }
}

function selectCard(key) {
  if (!key || !segments.has(key)) return;
  if (selectedCardKey === key) {
    selectedCardKey = null;
  } else {
    selectedCardKey = key;
    pausedResumeKey = null;
  }
  syncCardAudioClasses();
  updatePlayerBarUI();
}

function clearCardSelection() {
  selectedCardKey = null;
  pausedResumeKey = null;
  syncCardAudioClasses();
  updatePlayerBarUI();
}

function startBluetoothKeepAlive() {
  try {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtx.onstatechange = () => {
        if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
          audioCtx.resume().catch(() => {});
        }
      };
    }
    if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
      audioCtx.resume().catch(() => {});
    }

    if (audioCtx && !keepAliveSource) {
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

function stopPlayback({ preservePause = false } = {}) {
  playbackRunId++;
  clearPlaybackTimers();
  if (preservePause && playbackMode === 'continuous' && currentPlayingKey) {
    pausedResumeKey = currentPlayingKey;
  } else if (!preservePause) {
    pausedResumeKey = null;
  }
  playbackMode = 'idle';
  isAudioEnabled = false;
  isSpeakingNow = false;
  currentPlayingKey = null;
  currentUtterance = null;
  window.__activeUtterance = null;
  stopSharedAudioEl();
  stopBluetoothKeepAlive();
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch (_) {}
  syncCardAudioClasses();
  updatePlayerBarUI();
}

function scrollPlayingCardIntoView(key) {
  if (userScrolledUp || !key) return;
  const cardEl = renderedCards.get(key);
  if (cardEl && typeof cardEl.scrollIntoView === 'function') {
    try {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (_) {}
  }
}

function speakSegmentNow(seg, mode, runId, delaySpeakMs = 0) {
  if (runId !== playbackRunId) return;
  if (!seg) return;

  const text = getSpeakableText(seg);
  if (!text) {
    if (mode === 'continuous') {
      advanceContinuousAfterKey(seg.key, runId);
    } else {
      stopPlayback({ preservePause: false });
    }
    return;
  }

  const canUseServerMp3 = typeof fetch === 'function'
    && typeof Audio === 'function'
    && typeof URL !== 'undefined'
    && typeof URL.createObjectURL === 'function';
  const hasBrowserSpeech = ('speechSynthesis' in window) && typeof SpeechSynthesisUtterance === 'function';

  if (!hasBrowserSpeech && !canUseServerMp3) {
    if (playerSubtitle) {
      playerSubtitle.textContent = 'Speech playback is not supported in this browser';
    }
    stopPlayback({ preservePause: false });
    return;
  }

  clearPlaybackTimers();
  stopSharedAudioEl();
  currentPlayingKey = seg.key;
  isSpeakingNow = true;
  if (mode === 'continuous') {
    scrollPlayingCardIntoView(seg.key);
  }
  syncCardAudioClasses();
  updatePlayerBarUI();

  let settled = false;
  let fallbackAttempted = false;

  const handleComplete = () => {
    if (settled || runId !== playbackRunId) return;
    settled = true;
    clearPlaybackTimers();
    stopSharedAudioEl();
    currentUtterance = null;
    window.__activeUtterance = null;
    isSpeakingNow = false;

    if (mode === 'single') {
      // Single-card mode ALWAYS plays once and stops cleanly
      playbackMode = 'idle';
      isAudioEnabled = false;
      currentPlayingKey = null;
      stopBluetoothKeepAlive();
      syncCardAudioClasses();
      updatePlayerBarUI();
      return;
    }

    // Continuous mode: advance to the next card or wait for incoming live speech
    lastCompletedContinuousKey = seg.key;
    nextAdvanceTimer = setTimeout(() => {
      nextAdvanceTimer = null;
      if (runId !== playbackRunId || playbackMode !== 'continuous') return;
      advanceContinuousAfterKey(seg.key, runId);
    }, 160);
  };

  const tryServerNeuralMp3 = async () => {
    if (fallbackAttempted || settled || runId !== playbackRunId) return false;
    fallbackAttempted = true;
    if (!canUseServerMp3) return false;
    try {
      unlockSharedAudioElement();
      if (!sharedAudioEl) return false;
      activeTtsAbortController = typeof AbortController === 'function' ? new AbortController() : null;

      // Safety watchdog covering network fetch + MP3 playback duration so mobile never stalls
      const fetchAndPlayMaxMs = Math.max(12000, Math.min(60000, text.length * 160 + 10000));
      activeWatchdogTimer = setTimeout(() => {
        if (settled || runId !== playbackRunId) return;
        console.warn('[Audio] Neural MP3 watchdog triggered — advancing.');
        handleComplete();
      }, fetchAndPlayMaxMs);

      const blob = await fetchStudioTtsBlob(text, currentLanguage, activeTtsAbortController ? activeTtsAbortController.signal : null);
      if (!blob || settled || runId !== playbackRunId) {
        clearPlaybackTimers();
        return false;
      }

      const objUrl = URL.createObjectURL(blob);
      activeAudioObjectUrl = objUrl;
      sharedAudioEl.src = objUrl;
      sharedAudioEl.onplaying = () => {
        if (runId !== playbackRunId) return;
        sharedAudioUnlocked = true;
        // Prefetch next card while this card plays for gapless continuous listening
        if (mode === 'continuous') {
          prefetchNextCardAudio(seg.key, currentLanguage);
        }
      };
      sharedAudioEl.onended = handleComplete;
      sharedAudioEl.onerror = () => {
        if (settled || runId !== playbackRunId) return;
        console.warn('[Audio] MP3 element playback error — trying browser fallback');
        stopSharedAudioEl();
        clearPlaybackTimers();
        if (hasBrowserSpeech) {
          speakViaBrowserSynthesis();
        } else {
          handleComplete();
        }
      };

      const playPromise = sharedAudioEl.play();
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise;
      }
      return true;
    } catch (playErr) {
      console.warn('[Audio] Neural MP3 playback notice:', playErr && playErr.message);
      stopSharedAudioEl();
      clearPlaybackTimers();
      return false;
    }
  };

  const speakViaBrowserSynthesis = () => {
    if (settled || runId !== playbackRunId) return;
    if (!hasBrowserSpeech) {
      handleComplete();
      return;
    }
    try {
      try { window.speechSynthesis.resume(); } catch (_) {}
      const effectiveLang = resolveAudioLanguageForText(text, currentLanguage);
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANG_BCP47_MAP[effectiveLang] || effectiveLang || 'en-US';
      const voice = getBestVoice(effectiveLang);
      if (voice) utterance.voice = voice;
      utterance.rate = 1.0;
      utterance.pitch = 0.96;

      currentUtterance = utterance;
      window.__activeUtterance = utterance;

      const maxDurationMs = Math.max(7000, Math.min(45000, text.length * 135 + 3500));
      activeWatchdogTimer = setTimeout(() => {
        if (settled || runId !== playbackRunId) return;
        console.warn('[Audio] Speech watchdog triggered — advancing.');
        try { window.speechSynthesis.cancel(); } catch (_) {}
        handleComplete();
      }, maxDurationMs);

      speechKeepAliveTimer = setInterval(() => {
        if (settled || runId !== playbackRunId) {
          clearInterval(speechKeepAliveTimer);
          speechKeepAliveTimer = null;
          return;
        }
        try {
          if ('speechSynthesis' in window && window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch (_) {}
      }, 5000);

      utterance.onend = () => handleComplete();
      utterance.onerror = (err) => {
        const errCode = err && err.error ? String(err.error) : '';
        if ((errCode === 'interrupted' || errCode === 'canceled') && runId !== playbackRunId) return;
        console.warn('[Audio] Browser speech fallback notice:', errCode || err);
        handleComplete();
      };

      const triggerSpeak = () => {
        if (settled || runId !== playbackRunId) return;
        try {
          window.speechSynthesis.speak(utterance);
        } catch (_) {
          handleComplete();
        }
      };

      if (delaySpeakMs > 0) {
        nextAdvanceTimer = setTimeout(() => {
          nextAdvanceTimer = null;
          triggerSpeak();
        }, delaySpeakMs);
      } else {
        triggerSpeak();
      }
    } catch (_) {
      handleComplete();
    }
  };

  // CLOUD-FIRST STUDIO NEURAL VOICE: Always prefer server-cached studio neural MP3 on real browsers
  // (guarantees natural human voices & 100% support for Urdu, Bengali, Uzbek, Somali on iOS/Android).
  if (canUseServerMp3) {
    tryServerNeuralMp3().then((started) => {
      if (!started && !settled && runId === playbackRunId) {
        speakViaBrowserSynthesis();
      }
    });
    return;
  }

  // Fallback for environments without HTMLAudio/fetch (e.g. unit test VMs)
  speakViaBrowserSynthesis();
}

function advanceContinuousAfterKey(completedKey, runId) {
  if (runId !== playbackRunId || playbackMode !== 'continuous') return;
  const ordered = getOrderedSpeakableSegments();
  const idx = ordered.findIndex(s => s.key === completedKey);
  const nextSeg = (idx !== -1 && idx + 1 < ordered.length) ? ordered[idx + 1] : null;
  if (nextSeg) {
    speakSegmentNow(nextSeg, 'continuous', runId);
  } else {
    // Caught up to latest finalized sentence — stay armed for incoming live sentences
    currentPlayingKey = null;
    isSpeakingNow = false;
    syncCardAudioClasses();
    updatePlayerBarUI();
  }
}

function waitForPendingBackfillThenSpeak(targetKey, mode, runId, delayMs = 0) {
  const seg = targetKey ? segments.get(targetKey) : null;
  if (!seg) return;
  const waitingOnLang = activeBackfillPromise
    && activeBackfillLang === currentLanguage
    && !hasNativeTranslationForLang(seg, currentLanguage);

  if (!waitingOnLang) {
    speakSegmentNow(seg, mode, runId, delayMs);
    return;
  }

  currentPlayingKey = seg.key;
  isSpeakingNow = false;
  syncCardAudioClasses();
  updatePlayerBarUI();
  if (playerSubtitle) {
    playerSubtitle.textContent = `Preparing ${getLangName(currentLanguage)} voice…`;
  }

  const timeoutPromise = new Promise(resolve => setTimeout(resolve, 3500));
  Promise.race([activeBackfillPromise, timeoutPromise]).then(() => {
    if (runId !== playbackRunId) return;
    const freshSeg = segments.get(targetKey);
    if (!freshSeg) {
      stopPlayback({ preservePause: false });
      return;
    }
    speakSegmentNow(freshSeg, mode, runId, 0);
  });
}

function toggleUniversalAudio() {
  if (playbackMode !== 'idle') {
    stopPlayback({ preservePause: playbackMode === 'continuous' });
    return;
  }

  const ordered = getOrderedSpeakableSegments();
  let startIdx = 0;
  if (selectedCardKey) {
    const idx = ordered.findIndex(s => s.key === selectedCardKey);
    if (idx !== -1) startIdx = idx;
  } else if (pausedResumeKey) {
    const idx = ordered.findIndex(s => s.key === pausedResumeKey);
    if (idx !== -1) startIdx = idx;
  }

  let needsCancelYield = false;
  try {
    if ('speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      window.speechSynthesis.cancel();
      needsCancelYield = true;
    }
  } catch (_) {}

  const runId = ++playbackRunId;
  playbackMode = 'continuous';
  isAudioEnabled = true;
  pausedResumeKey = null;
  lastCompletedContinuousKey = null;
  // Synchronously unlock iOS Safari audio element inside tap gesture!
  unlockSharedAudioElement();
  startBluetoothKeepAlive();

  if (ordered.length > 0 && ordered[startIdx]) {
    waitForPendingBackfillThenSpeak(ordered[startIdx].key, 'continuous', runId, needsCancelYield ? 45 : 0);
  } else {
    currentPlayingKey = null;
    isSpeakingNow = false;
    syncCardAudioClasses();
    updatePlayerBarUI();
  }
}

function playSingleCard(key) {
  if (!key || !segments.has(key)) return;
  // Clicking Stop on the currently playing single card stops it immediately
  if (playbackMode === 'single' && currentPlayingKey === key) {
    stopPlayback({ preservePause: false });
    return;
  }

  const seg = segments.get(key);
  if (!seg || !getSpeakableText(seg)) return;

  let needsCancelYield = false;
  try {
    if ('speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      window.speechSynthesis.cancel();
      needsCancelYield = true;
    }
  } catch (_) {}

  const runId = ++playbackRunId;
  selectedCardKey = key;
  pausedResumeKey = null;
  playbackMode = 'single';
  isAudioEnabled = true;
  // Synchronously unlock iOS Safari audio element inside tap gesture!
  unlockSharedAudioElement();
  startBluetoothKeepAlive();
  waitForPendingBackfillThenSpeak(seg.key, 'single', runId, needsCancelYield ? 45 : 0);
}

// Legacy alias kept for compatibility
const toggleAudio = toggleUniversalAudio;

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
    if (playbackMode !== 'idle') {
      if (audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
        audioCtx.resume().catch(() => {});
      }
      if ('speechSynthesis' in window && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      if (playbackMode === 'continuous' && !isSpeakingNow && lastCompletedContinuousKey) {
        advanceContinuousAfterKey(lastCompletedContinuousKey, playbackRunId);
      }
    }
  }
});

if (btnToggleAudio) {
  btnToggleAudio.addEventListener('click', (e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    toggleUniversalAudio();
  });
}
if (btnClearSelection) {
  btnClearSelection.addEventListener('click', (e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    clearCardSelection();
  });
}
const compPlayerBar = document.querySelector('.comp-player-bar');
if (compPlayerBar) {
  compPlayerBar.addEventListener('click', (e) => {
    if (e && e.target && typeof e.target.closest === 'function') {
      if (e.target.closest('#btn-toggle-audio') || e.target.closest('#btn-clear-selection')) return;
    }
    toggleUniversalAudio();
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
    reference: data.reference || (existing ? existing.reference : null),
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

  if (playbackMode === 'continuous' && !isSpeakingNow && getSpeakableText(seg)) {
    const ordered = getOrderedSpeakableSegments();
    const lastIdx = lastCompletedContinuousKey ? ordered.findIndex(s => s.key === lastCompletedContinuousKey) : -1;
    const thisIdx = ordered.findIndex(s => s.key === seg.key);
    if (thisIdx !== -1 && (lastIdx === -1 || thisIdx > lastIdx)) {
      speakSegmentNow(seg, 'continuous', playbackRunId);
    }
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
  selectedCardKey = null;
  pausedResumeKey = null;
  lastCompletedContinuousKey = null;
  openExplainDrawers.clear();
  hideSelectionExplainPill();
  closeAiExplainModal();
  stopPlayback({ preservePause: false });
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
        } else if (data.reference) {
          handleReferenceDetectedMobile(data);
        }
      }
      if (data.type === 'REFERENCE_DETECTED') {
        handleReferenceDetectedMobile(data);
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
            if (item.reference && (!existing.reference || existing.reference.refId !== item.reference.refId)) {
              existing.reference = item.reference;
              updated = true;
            }
            if (updated) upsertCard(existing);
          } else if (wsDegraded || (item.seq && item.seq < highestCommittedSeq)) {
            // Recover missed cards either when WS is degraded OR when an earlier seq was skipped
            commitSentence(item);
          }
        });
      }
      if (Array.isArray(data.recentReferences) && data.recentReferences.length > 0) {
        data.recentReferences.forEach((refItem) => handleReferenceDetectedMobile(refItem));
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
      stopPlayback({ preservePause: false });
      lastCompletedContinuousKey = null;
      pausedResumeKey = null;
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

      // Re-render whole manuscript immediately in new language
      renderManuscript();
      updateLiveStreamView();

      // Fetch backfilled history for newly selected language (tracked so Play waits cleanly if tapped right away)
      fetchBackfillAttendee(currentLanguage);
    });
    modalLangGrid.appendChild(card);
  });
}

/**
 * Fetch retroactive translations from server when switching language mid-session.
 * Tracked via activeBackfillPromise so tapping Play right after a language switch waits
 * cleanly for the new language instead of speaking stale text.
 */
function fetchBackfillAttendee(lang) {
  if (!sessionId || !lang) return Promise.resolve();
  activeBackfillLang = lang;
  const p = (async () => {
    try {
      const res = await fetch(`/api/session/${encodeURIComponent(sessionId)}/backfill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang })
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.transcripts && data.transcripts.length > 0) {
        applyBackfillToSegments(data.transcripts, lang);
      }
    } catch (err) {
      console.warn('[Attendee] Backfill fetch error:', err);
    } finally {
      if (activeBackfillPromise === p) {
        activeBackfillPromise = null;
        activeBackfillLang = null;
      }
    }
  })();
  activeBackfillPromise = p;
  return p;
}

/**
 * Merge full historical transcripts into segments and re-render manuscript
 */
function applyBackfillToSegments(transcripts, forLang = null) {
  if (!transcripts) return;
  transcripts.forEach(t => {
    const key = segKey(t) || `seq_${t.seq}`;
    registerAlias(key, t);
    const existing = segments.get(key);
    if (existing) {
      if (!existing.translations) existing.translations = {};
      Object.assign(existing.translations, t.translations || {});
      if (!existing.arabic && t.arabic) existing.arabic = t.arabic;
      if (t.reference) existing.reference = t.reference;
    } else {
      segments.set(key, {
        key,
        translations: t.translations || {},
        arabic: t.arabic || '',
        ayah: t.ayah || null,
        reference: t.reference || null,
        ts: t.timestamp || new Date().toISOString(),
        order: ++segmentOrder
      });
    }
  });
  if (!forLang || forLang === currentLanguage) {
    renderManuscript();
  }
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

if (btnCloseAiModal) {
  btnCloseAiModal.addEventListener('click', closeAiExplainModal);
}
if (aiExplainModal) {
  aiExplainModal.addEventListener('click', (e) => {
    if (e.target === aiExplainModal) closeAiExplainModal();
  });
}

// Native Highlight-to-Explain selection tracker inside Khutbah cards
function refreshTextSelectionExplainPill() {
  if (!selectionExplainPill || !historyEl || typeof window.getSelection !== 'function') return;
  try {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      hideSelectionExplainPill();
      return;
    }
    const text = String(sel.toString() || '').trim();
    if (text.length < 3 || text.length > 420) {
      hideSelectionExplainPill();
      return;
    }
    const anchorNode = sel.anchorNode;
    const anchorEl = anchorNode && anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;
    if (!anchorEl || typeof anchorEl.closest !== 'function') {
      hideSelectionExplainPill();
      return;
    }
    const cardEl = anchorEl.closest('.trans-card');
    if (!cardEl || !historyEl.contains(cardEl)) {
      hideSelectionExplainPill();
      return;
    }
    const key = cardEl.getAttribute('data-seg-key');
    activeSelectionPayload = { selectedText: text, segKeyVal: key };
    selectionExplainPill.style.display = 'inline-flex';
  } catch (_) {
    hideSelectionExplainPill();
  }
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  let selTimer = null;
  const scheduleSelectionCheck = () => {
    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(refreshTextSelectionExplainPill, 110);
  };
  document.addEventListener('selectionchange', scheduleSelectionCheck);
  document.addEventListener('mouseup', scheduleSelectionCheck);
  document.addEventListener('touchend', scheduleSelectionCheck);
}

if (selectionExplainPill && typeof selectionExplainPill.addEventListener === 'function') {
  const triggerSelectionExplain = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const snap = activeSelectionPayload ? Object.assign({}, activeSelectionPayload) : null;
    if (snap && snap.selectedText) {
      try {
        if (window.getSelection) window.getSelection().removeAllRanges();
      } catch (_) {}
      openAiExplainModal(snap);
    }
  };
  selectionExplainPill.addEventListener('mousedown', triggerSelectionExplain);
  selectionExplainPill.addEventListener('click', triggerSelectionExplain);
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
          reference: item.reference || null,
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
    selectCard,
    clearCardSelection,
    toggleUniversalAudio,
    playSingleCard,
    stopPlayback,
    handleReferenceDetectedMobile,
    toggleCardCommentaryDrawer,
    openAiExplainModal,
    getAudioState: () => ({
      playbackMode,
      isAudioEnabled,
      isSpeakingNow,
      selectedCardKey,
      currentPlayingKey,
      pausedResumeKey,
      lastCompletedContinuousKey,
      orderedKeys: getOrderedSpeakableSegments().map(s => s.key)
    }),
    getScrollState: () => ({
      userScrolledUp,
      unseenNewCards,
      distanceFromBottom: getDistanceFromBottom()
    }),
    segments
  };
}
