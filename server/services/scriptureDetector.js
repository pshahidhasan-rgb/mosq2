/**
 * Post-Translation Strict 4-Lineup Quran & Hadith Detector
 *
 * Strict Detection Priority Lineup (0 ms delay to live captions — runs asynchronously post-translation):
 *  LINE 1 — Holy Quran (ALL 6,236 Ayahs + Multi-Ayah Contiguous Spans e.g. Surah Al-Fatihah, Ayah 2–4):
 *           Hard stop on match — a Hadith quoting a Quran verse can NEVER hijack a Quran recitation.
 *  LINE 2 — Sahih al-Bukhari & Sahih Muslim ONLY (Dedicated Sahihayn Index, 14,940 Hadiths):
 *           Hard stop on match — guarantees Bukhari/Muslim always win over other books.
 *  LINE 3 — Other 4 Canonical Books on VPS (Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah — Sahih/Hasan only):
 *           Includes automatic Sahihayn Arabic-Matn Promotion: if an English/paraphrased quote hits
 *           a Sunan book whose Arabic Matn also exists in Bukhari or Muslim, it is automatically
 *           promoted to Sahih al-Bukhari or Sahih Muslim!
 *  LINE 4 — Beyond-VPS External Lookup (Verified MixRoute LLM + External Authentic Books via HadeethEnc / Qaf.ai):
 *           Only runs when Lines 1–3 found no local VPS match and a scriptural cue is present
 *           (e.g., Musnad Ahmad, Muwatta Malik, Sahih Ibn Hibban), with strict overlap verification.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { QURAN_VERSES: FALLBACK_QURAN_VERSES } = require('../quranMatcher');
const { buildLocalizedReferenceLabels } = require('./scriptureLocalization');

const CORPUS_DIR = path.join(__dirname, '..', '..', 'data', 'scripture');
const QURAN_FILE = path.join(CORPUS_DIR, 'quran.json');
const HADITH_FILE = path.join(CORPUS_DIR, 'hadith_sittah.json');

const SAHIHAYN_BOOKS = new Set(['bukhari', 'muslim']);

const BOOK_PRIORITY = {
  bukhari: 1,
  muslim: 2,
  tirmidhi: 3,
  abudawud: 4,
  nasai: 5,
  ibnmajah: 6
};

// Phrases that appear routinely in Khutbah openings, invocations, and greetings
// and must NEVER be falsely tagged as reciting a Quran verse or Hadith.
const NEVER_TAG_PHRASES = [
  'اعوذ بالله من الشيطان الرجيم',
  'اعوذ بالله من الشيطان',
  'اعوذ بالله',
  'بسم الله الرحمن الرحيم',
  'بسم الله',
  'ان الحمد لله نحمده ونستعينه ونستغفره',
  'ونعوذ بالله من شرور انفسنا',
  'من يهده الله فلا مضل له',
  'ومن يضلل فلا هادي له',
  'واشهد ان لا اله الا الله',
  'واشهد ان محمدا عبده ورسوله',
  'اللهم صل علي محمد',
  'اللهم اغفر للمسلمين والمسلمات',
  'جزاكم الله خيرا',
  'السلام عليكم ورحمه الله وبركاته',
  'السلام عليكم ورحمه الله',
  'صدق الله العظيم',
  'اقول قولي هذا واستغفر الله'
];

// Phrases indicating Khutbah opening/closing rhetoric (suppresses false Al-Fatihah 1:2 matches on opening praise)
const KHUTBAH_OPENING_MARKERS = [
  'والصلاه والسلام علي',
  'الصلاه والسلام علي',
  'اما بعد',
  'نحمده ونستعينه',
  'ايها الاخوه',
  'عباد الله',
  'ايها المسلمون',
  'اخواني الكرام'
];

// Ultra-common Arabic isnad/invocation tokens excluded from Hadith distinctive-word scoring
const AR_BOILERPLATE = new Set([
  'الله', 'رسول', 'النبي', 'صلي', 'عليه', 'وسلم', 'قال', 'يقول', 'عن', 'ان', 'في', 'من',
  'الي', 'علي', 'ما', 'لا', 'يا', 'هذا', 'هذه', 'هو', 'هي', 'ثم', 'كان', 'حدثنا', 'اخبرنا',
  'سمعت', 'ابن', 'ابي', 'رضي', 'عنه', 'تعالي', 'عز', 'وجل', 'ايها', 'الذين', 'الناس',
  'بسم', 'الرحمن', 'الرحيم', 'اعوذ', 'الشيطان', 'الرجيم'
]);

const EN_BOILERPLATE = new Set([
  'the', 'and', 'for', 'that', 'with', 'from', 'this', 'have', 'not', 'are', 'was', 'were',
  'you', 'your', 'his', 'her', 'they', 'their', 'him', 'who', 'will', 'all', 'but', 'into',
  'allah', 'god', 'prophet', 'messenger', 'said', 'narrated', 'peace', 'upon', 'blessings',
  'lord', 'people', 'one', 'what', 'when', 'then', 'there', 'which', 'has', 'had', 'until',
  'name', 'most', 'merciful', 'gracious', 'refuge', 'satan', 'accursed', 'indeed', 'those',
  'among', 'only', 'even', 'about', 'also', 'every', 'person', 'man', 'some'
]);

// Canonical English synonym folding so different English Quran/Hadith translations match reliably
const EN_SYNONYM_MAP = {
  compassionate: 'merciful',
  gracious: 'merciful',
  entirely: 'most',
  especially: 'most',
  judgment: 'recompense',
  judgement: 'recompense',
  sovereign: 'master',
  owner: 'master',
  bestowed: 'blessed',
  favored: 'blessed',
  favor: 'blessed',
  favour: 'blessed',
  seek: 'ask',
  astray: 'lost',
  err: 'lost',
  grieve: 'anger',
  wrath: 'anger',
  wishes: 'loves',
  likes: 'loves',
  love: 'loves',
  like: 'loves',
  faith: 'believes',
  believe: 'believes',
  believed: 'believes',
  till: 'until',
  amongst: 'among',
  deeds: 'actions',
  works: 'actions',
  intentions: 'intention',
  intended: 'intention',
  intends: 'intention',
  mankind: 'humanity',
  charge: 'burden',
  burdens: 'burden',
  capacity: 'bear',
  ability: 'bear',
  god: 'allah',
  truly: '',
  muslim: ''
};

// Compact built-in fallback for famous Khutbah Hadiths (used only if data/scripture/hadith_sittah.json is absent)
const FALLBACK_HADITHS = [
  { b: 'bukhari', n: 1, g: 'sahih', ar: 'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى', en: 'Actions are judged by intentions, and every person will have only what they intended.' },
  { b: 'bukhari', n: 10, g: 'sahih', ar: 'المسلم من سلم المسلمون من لسانه ويده', en: 'A Muslim is the one from whose tongue and hand the Muslims are safe.' },
  { b: 'bukhari', n: 13, g: 'sahih', ar: 'لا يؤمن أحدكم حتى يحب لأخيه ما يحب لنفسه', en: 'None of you truly believes until he loves for his brother what he loves for himself.' },
  { b: 'bukhari', n: 5027, g: 'sahih', ar: 'خيركم من تعلم القرآن وعلمه', en: 'The best among you are those who learn the Quran and teach it.' },
  { b: 'bukhari', n: 6018, g: 'sahih', ar: 'من كان يؤمن بالله واليوم الآخر فليقل خيرا أو ليصمت', en: 'Whoever believes in Allah and the Last Day should speak good or remain silent.' },
  { b: 'muslim', n: 196, g: 'sahih', ar: 'الدين النصيحة قلنا لمن قال لله ولكتابه ولرسوله ولأئمة المسلمين وعامتهم', en: 'The religion is sincerity. We asked: To whom? He said: To Allah, His Book, His Messenger, the leaders of the Muslims, and their common folk.' },
  { b: 'muslim', n: 223, g: 'sahih', ar: 'الطهور شطر الإيمان والحمد لله تملأ الميزان', en: 'Purity is half of faith, and Alhamdulillah fills the scales.' },
  { b: 'muslim', n: 2699, g: 'sahih', ar: 'من سلك طريقا يلتمس فيه علما سهل الله له به طريقا إلى الجنة', en: 'Whoever follows a path in pursuit of knowledge, Allah will make easy for him a path to Paradise.' },
  { b: 'tirmidhi', n: 1987, g: 'hasan', ar: 'اتق الله حيثما كنت وأتبع السيئة الحسنة تمحها وخالق الناس بخلق حسن', en: 'Fear Allah wherever you are, follow a bad deed with a good deed to erase it, and treat people with good character.' }
];

function normalizeArabic(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    // Strip Arabic punctuation (comma ، semicolon ؛ question ؟ etc.) which fall inside U+0600..U+06FF
    .replace(/[\u060C\u061B\u061F\u066A-\u066D\u06D4]/g, ' ')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEnglish(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/\(ﷺ\)|ﷺ|\(pbuh\)|\(saw\)|\(s\.a\.w\.\)|\(may peace be upon him\)|\(peace be upon him\)|\[saw\]/gi, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeArabic(normAr) {
  return normAr ? normAr.split(' ').filter(w => w.length >= 2) : [];
}

function tokenizeEnglish(normEn) {
  if (!normEn) return [];
  const raw = normEn.split(' ');
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i];
    if (w.length < 2) continue;
    const mapped = Object.prototype.hasOwnProperty.call(EN_SYNONYM_MAP, w) ? EN_SYNONYM_MAP[w] : w;
    if (mapped && mapped.length >= 2) out.push(mapped);
  }
  return out;
}

function extractArabicMatnOnly(rawArabic) {
  const norm = normalizeArabic(rawArabic);
  if (!norm) return '';
  // Strip Isnad prefix up to "صلي الله عليه وسلم قال/يقول" or "قال رسول الله"
  const markers = [
    'صلي الله عليه وسلم يقول ',
    'صلي الله عليه وسلم قال ',
    'صلي الله عليه وسلم انه قال ',
    'صلي الله عليه وسلم ',
    'قال رسول الله ',
    'قال النبي '
  ];
  let bestCut = -1;
  for (const m of markers) {
    const idx = norm.lastIndexOf(m);
    if (idx !== -1 && idx + m.length > bestCut) {
      bestCut = idx + m.length;
    }
  }
  if (bestCut !== -1 && norm.length - bestCut >= 15) {
    return norm.slice(bestCut).trim();
  }
  return norm;
}

const NORM_NEVER_TAG = NEVER_TAG_PHRASES.map(normalizeArabic);
const NORM_KHUTBAH_MARKERS = KHUTBAH_OPENING_MARKERS.map(normalizeArabic);

function isStandaloneInvocation(normAr, normEn) {
  if (normAr) {
    if (NORM_NEVER_TAG.some(p => normAr === p || (normAr.length <= p.length + 6 && p.includes(normAr)))) {
      return true;
    }
  }
  if (normEn && !normAr) {
    if (/^(in the name of allah|i seek refuge in allah|peace be upon you|praise be to allah alone)\b/.test(normEn) && normEn.length < 75) {
      return true;
    }
  }
  return false;
}

function isKhutbahOpeningSentence(normAr, normEn) {
  if (normAr && NORM_KHUTBAH_MARKERS.some(m => normAr.includes(m))) {
    return true;
  }
  if (normEn && /\b(peace and blessings upon|dear brothers and sisters|now then)\b/.test(normEn)) {
    return true;
  }
  return false;
}

// Fast 32-bit FNV-1a string hash for compact numeric Map keys
function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function longestContiguousRun(queryTokens, targetTokens, maxGaps = 1) {
  if (!queryTokens.length || !targetTokens.length) return 0;
  const targetPos = new Map();
  for (let j = 0; j < targetTokens.length; j++) {
    const tok = targetTokens[j];
    let arr = targetPos.get(tok);
    if (!arr) {
      arr = [j];
      targetPos.set(tok, arr);
    } else if (arr.length < 12) {
      arr.push(j);
    }
  }
  let best = 0;
  for (let i = 0; i < queryTokens.length; i++) {
    const positions = targetPos.get(queryTokens[i]);
    if (!positions) continue;
    for (const startJ of positions) {
      let run = 1;
      let gaps = 0;
      let qi = i + 1;
      let tj = startJ + 1;
      while (qi < queryTokens.length && tj < targetTokens.length) {
        if (queryTokens[qi] === targetTokens[tj]) {
          run++;
          qi++;
          tj++;
        } else if (gaps < maxGaps && qi + 1 < queryTokens.length && queryTokens[qi + 1] === targetTokens[tj]) {
          gaps++;
          qi++;
        } else if (gaps < maxGaps && tj + 1 < targetTokens.length && queryTokens[qi] === targetTokens[tj + 1]) {
          gaps++;
          tj++;
        } else if (gaps + 2 <= maxGaps && qi + 2 < queryTokens.length && queryTokens[qi + 2] === targetTokens[tj]) {
          gaps += 2;
          qi += 2;
        } else if (gaps + 2 <= maxGaps && tj + 2 < targetTokens.length && queryTokens[qi] === targetTokens[tj + 2]) {
          gaps += 2;
          tj += 2;
        } else {
          break;
        }
      }
      if (run > best) best = run;
    }
  }
  return best;
}

function countDistinctiveOverlap(queryTokens, targetTokens, boilerplateSet) {
  const targetSet = new Set(targetTokens);
  const matchedDistinctive = new Set();
  const queryDistinctive = new Set();
  const targetDistinctive = new Set();
  for (const w of queryTokens) {
    if (w.length >= 3 && !boilerplateSet.has(w)) {
      queryDistinctive.add(w);
      if (targetSet.has(w)) matchedDistinctive.add(w);
    }
  }
  for (const w of targetTokens) {
    if (w.length >= 3 && !boilerplateSet.has(w)) targetDistinctive.add(w);
  }
  return {
    matched: matchedDistinctive.size,
    queryTotal: queryDistinctive.size,
    targetTotal: targetDistinctive.size
  };
}

function hasScripturalCue(arabicText, englishText) {
  const ar = normalizeArabic(arabicText);
  const en = normalizeEnglish(englishText);
  if (/(قال الله|يقول الله|قوله تعالي|كتاب الله|في القران|سوره |ايه |قال رسول الله|قال النبي|النبي صلي|رسول الله صلي|في الحديث|حديث )/.test(ar)) {
    return true;
  }
  if (/\b(allah says|god says|in the quran|in the qur'an|surah|ayah|verse|prophet said|messenger of allah|messenger said|hadith|narrated|bukhari|muslim|tirmidhi|abu dawud|nasai|ibn majah|musnad|ahmad|malik)\b/.test(en)) {
    return true;
  }
  return false;
}

function hasHadithCue(arabicText, englishText) {
  const ar = normalizeArabic(arabicText);
  const en = normalizeEnglish(englishText);
  if (/(قال رسول الله|قال النبي|النبي صلي|رسول الله صلي|في الحديث|حديث |رواه )/.test(ar)) return true;
  if (/\b(prophet said|messenger of allah|messenger said|hadith|narrated|reported that|musnad|ahmad|malik|ibn hibban|hakim|darimi)\b/.test(en)) return true;
  return false;
}

function mapExternalAttributionToBook(attrText) {
  const s = String(attrText || '').toLowerCase();
  if (s.includes('bukhari') || s.includes('بخاري') || s.includes('متفق عليه') || s.includes('agreed upon')) return { book: 'bukhari', title: null };
  if (s.includes('muslim') || s.includes('مسلم')) return { book: 'muslim', title: null };
  if (s.includes('tirmidhi') || s.includes('ترمذي')) return { book: 'tirmidhi', title: null };
  if (s.includes('dawud') || s.includes('daoud') || s.includes('أبي داود') || s.includes('ابي داود')) return { book: 'abudawud', title: null };
  if (s.includes('nasa') || s.includes('نسائي')) return { book: 'nasai', title: null };
  if (s.includes('majah') || s.includes('maja') || s.includes('ابن ماجه')) return { book: 'ibnmajah', title: null };
  if (s.includes('ahmad') || s.includes('أحمد') || s.includes('احمد')) return { book: 'ahmad', title: null };
  if (s.includes('malik') || s.includes('مالك') || s.includes('موطأ')) return { book: 'malik', title: null };
  if (s.includes('darimi') || s.includes('دارمي')) return { book: 'darimi', title: null };
  if (s.includes('hibban') || s.includes('حبان')) return { book: 'ibnhibban', title: null };
  if (s.includes('hakim') || s.includes('حاكم')) return { book: 'hakim', title: null };
  const cleanTitle = String(attrText || '').replace(/<[^>]+>/g, '').trim().slice(0, 48);
  return { book: 'external', title: cleanTitle || 'Authentic Hadith Collection' };
}

class ScriptureDetector {
  constructor(options = {}) {
    const cleanKey = (k) => {
      if (!k || typeof k !== 'string') return '';
      const trimmed = k.trim();
      if (!trimmed || trimmed.includes('your_') || trimmed.includes('placeholder')) return '';
      return trimmed;
    };
    this.mixrouteKey = cleanKey(process.env.MIXROUTE_API_KEY);
    this.mixrouteBaseUrl = (process.env.MIXROUTE_BASE_URL || 'https://api.mixroute.ai/v1').replace(/\/+$/, '');
    this.mixrouteModel = (process.env.MIXROUTE_MODEL || 'gemini-3.5-flash-lite').trim();
    this.openrouterKey = cleanKey(options.openrouterKey || process.env.OPENROUTER_API_KEY);
    this.openrouterModel = options.openrouterModel || process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct';
    this.groqKey = cleanKey(process.env.GROQ_API_KEY);
    this.groqModel = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    this.openaiKey = cleanKey(process.env.OPENAI_API_KEY);
    this.openaiModel = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    this.geminiKey = cleanKey(process.env.GEMINI_API_KEY);
    this.geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    this.qafApiKey = cleanKey(process.env.QAF_API_KEY);
    this.qafApiUrl = (process.env.QAF_API_URL || 'https://api.qaf.ai/v1/search').trim();

    this.enableLlmVerifier = options.enableLlmVerifier !== false;
    this.enableExternalLookup = options.enableExternalLookup !== false;

    // LINE 1: Quran indices (6,236 Ayahs + cross-boundary multi-Ayah shingles)
    this.quranVerses = [];
    this.quranByKey = new Map();       // "s:a" -> verse
    this.quranArShingles = new Map();  // hash32 -> idx | [idx...]
    this.quranEnShingles = new Map();  // hash32 -> idx | [idx...]

    // LINE 2: Dedicated Sahihayn indices (Sahih al-Bukhari + Sahih Muslim ONLY)
    this.sahihaynHadiths = [];
    this.sahihaynArShingles = new Map();
    this.sahihaynEnShingles = new Map();

    // LINE 3: Other 4 canonical books on VPS (Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah)
    this.sunanHadiths = [];
    this.sunanArShingles = new Map();
    this.sunanEnShingles = new Map();

    // Unified lookup by "book:number" for commentary hydration & verification
    this.hadithByKey = new Map();

    this.detectCache = new Map();      // normalized query -> result | null
    this.ready = false;
    this.loadPromise = null;
    this.stats = { quranCount: 0, sahihaynCount: 0, sunanCount: 0, hadithCount: 0, source: 'uninitialized' };

    if (options.autoLoad !== false) {
      this.ensureLoaded();
    }
  }

  getStats() {
    return { ...this.stats, ready: this.ready };
  }

  ensureLoaded() {
    if (this.ready) return Promise.resolve(this.stats);
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this._loadIndices().catch((err) => {
      console.warn('[ScriptureDetector] Corpus load warning, using built-in fallback:', err.message);
      this._loadFallbackCorpus();
      this.ready = true;
      return this.stats;
    });
    return this.loadPromise;
  }

  _addShingles(indexMap, tokens, docIdx, gramSize, { maxPostings = 32, boilerplateSet = null, stride = 1 } = {}) {
    if (tokens.length < gramSize) return;
    for (let i = 0; i <= tokens.length - gramSize; i += stride) {
      if (boilerplateSet) {
        let distinctive = 0;
        for (let k = 0; k < gramSize; k++) {
          const w = tokens[i + k];
          if (w.length >= 3 && !boilerplateSet.has(w)) distinctive++;
        }
        if (distinctive < 2) continue;
      }
      const keyStr = gramSize === 3
        ? `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`
        : `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]} ${tokens[i + 3]}`;
      const key = hash32(keyStr);
      const existing = indexMap.get(key);
      if (existing === undefined) {
        indexMap.set(key, docIdx);
      } else if (typeof existing === 'number') {
        if (existing !== docIdx) {
          indexMap.set(key, [existing, docIdx]);
        }
      } else if (existing.length < maxPostings && existing[existing.length - 1] !== docIdx) {
        existing.push(docIdx);
      }
    }
  }

  _collectHits(indexMap, tokens, gramSize, candidateHits) {
    if (tokens.length < gramSize) return;
    for (let i = 0; i <= tokens.length - gramSize; i++) {
      const keyStr = gramSize === 3
        ? `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`
        : `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]} ${tokens[i + 3]}`;
      const entry = indexMap.get(hash32(keyStr));
      if (entry === undefined) continue;
      if (typeof entry === 'number') {
        candidateHits.set(entry, (candidateHits.get(entry) || 0) + 1);
      } else {
        for (let k = 0; k < entry.length; k++) {
          const idx = entry[k];
          candidateHits.set(idx, (candidateHits.get(idx) || 0) + 1);
        }
      }
    }
  }

  _indexQuranList(list) {
    this.quranVerses = [];
    this.quranByKey.clear();
    this.quranArShingles.clear();
    this.quranEnShingles.clear();

    let prevDoc = null;
    let prevArTokens = [];
    let prevEnTokens = [];

    for (const v of list) {
      const arRaw = v.ar || v.arabicUthmani || '';
      const enRaw = v.en || (v.translations && v.translations.en) || '';
      const nAr = normalizeArabic(v.nAr || arRaw);
      const nEn = normalizeEnglish(v.nEn || enRaw);
      const arTokens = tokenizeArabic(nAr);
      const enTokens = tokenizeEnglish(nEn);
      const doc = {
        s: Number(v.s || v.surahNumber),
        a: Number(v.a || v.ayahNumber),
        ar: arRaw,
        en: enRaw,
        nAr
      };
      const idx = this.quranVerses.length;
      this.quranVerses.push(doc);
      this.quranByKey.set(`${doc.s}:${doc.a}`, doc);

      // Index single-Ayah shingles
      this._addShingles(this.quranArShingles, arTokens, idx, 3, { maxPostings: 40, stride: 1 });
      this._addShingles(this.quranEnShingles, enTokens, idx, 4, { maxPostings: 40, stride: 1 });

      // Index cross-Ayah boundary shingles with the previous verse in the same Surah
      // (guarantees multi-Ayah recitations of short verses like Al-Fatihah 2-4 / 6-7 & Al-Ikhlas 1-4 ALWAYS hit Line 1!)
      if (prevDoc && prevDoc.s === doc.s && prevDoc.a + 1 === doc.a) {
        const boundaryAr = prevArTokens.slice(-3).concat(arTokens.slice(0, 3));
        const boundaryEn = prevEnTokens.slice(-4).concat(enTokens.slice(0, 4));
        const prevIdx = idx - 1;
        this._addShingles(this.quranArShingles, boundaryAr, prevIdx, 3, { maxPostings: 40, stride: 1 });
        this._addShingles(this.quranEnShingles, boundaryEn, prevIdx, 4, { maxPostings: 40, stride: 1 });
      }

      prevDoc = doc;
      prevArTokens = arTokens;
      prevEnTokens = enTokens;
    }
    this.stats.quranCount = this.quranVerses.length;
  }

  _indexHadithList(list) {
    this.sahihaynHadiths = [];
    this.sahihaynArShingles.clear();
    this.sahihaynEnShingles.clear();

    this.sunanHadiths = [];
    this.sunanArShingles.clear();
    this.sunanEnShingles.clear();

    this.hadithByKey.clear();

    // Keep strictly verified Sahih & Hasan narrations, sorted by authoritative book priority
    const eligible = list
      .filter(h => h && (h.g === 'sahih' || h.g === 'hasan'))
      .sort((a, b) => {
        const diff = (BOOK_PRIORITY[a.b] || 99) - (BOOK_PRIORITY[b.b] || 99);
        if (diff !== 0) return diff;
        return Number(a.n || 0) - Number(b.n || 0);
      });

    for (const h of eligible) {
      const arRaw = (h.ar || '').slice(0, 700);
      const enRaw = (h.en || '').slice(0, 700);
      const mAr = normalizeArabic(h.mAr || arRaw);
      const mEn = normalizeEnglish(h.mEn || enRaw);
      const arTokens = tokenizeArabic(mAr);
      const enTokens = tokenizeEnglish(mEn);
      if (arTokens.length < 3 && enTokens.length < 4) continue;

      const doc = {
        b: h.b,
        n: h.n,
        g: h.g,
        ar: arRaw,
        en: enRaw
      };
      this.hadithByKey.set(`${doc.b}:${doc.n}`, doc);

      if (SAHIHAYN_BOOKS.has(doc.b)) {
        // LINE 2: Dedicated Sahih al-Bukhari & Sahih Muslim index (stride-1 Arabic on shorter Matn for maximum precision!)
        const idx = this.sahihaynHadiths.length;
        this.sahihaynHadiths.push(doc);
        const arStride = arTokens.length <= 28 ? 1 : 2;
        this._addShingles(this.sahihaynArShingles, arTokens, idx, 3, { maxPostings: 32, boilerplateSet: AR_BOILERPLATE, stride: arStride });
        this._addShingles(this.sahihaynEnShingles, enTokens, idx, 4, { maxPostings: 32, boilerplateSet: EN_BOILERPLATE, stride: 2 });
      } else {
        // LINE 3: Other 4 canonical books (Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah)
        const idx = this.sunanHadiths.length;
        this.sunanHadiths.push(doc);
        this._addShingles(this.sunanArShingles, arTokens, idx, 3, { maxPostings: 30, boilerplateSet: AR_BOILERPLATE, stride: 2 });
        this._addShingles(this.sunanEnShingles, enTokens, idx, 4, { maxPostings: 30, boilerplateSet: EN_BOILERPLATE, stride: 2 });
      }
    }

    this.stats.sahihaynCount = this.sahihaynHadiths.length;
    this.stats.sunanCount = this.sunanHadiths.length;
    this.stats.hadithCount = this.sahihaynHadiths.length + this.sunanHadiths.length;
  }

  _loadFallbackCorpus() {
    this._indexQuranList(FALLBACK_QURAN_VERSES);
    this._indexHadithList(FALLBACK_HADITHS);
    this.stats.source = 'built-in-fallback';
  }

  async _loadIndices() {
    const t0 = Date.now();
    let loadedFullQuran = false;
    let loadedFullHadith = false;

    if (fs.existsSync(QURAN_FILE)) {
      const rawQ = await fs.promises.readFile(QURAN_FILE, 'utf8');
      const parsedQ = JSON.parse(rawQ);
      if (parsedQ && Array.isArray(parsedQ.verses) && parsedQ.verses.length > 100) {
        this._indexQuranList(parsedQ.verses);
        loadedFullQuran = true;
      }
    }
    if (!loadedFullQuran) {
      this._indexQuranList(FALLBACK_QURAN_VERSES);
    }

    if (fs.existsSync(HADITH_FILE)) {
      const rawH = await fs.promises.readFile(HADITH_FILE, 'utf8');
      const parsedH = JSON.parse(rawH);
      if (parsedH && Array.isArray(parsedH.hadiths) && parsedH.hadiths.length > 100) {
        this._indexHadithList(parsedH.hadiths);
        loadedFullHadith = true;
      }
    }
    if (!loadedFullHadith) {
      this._indexHadithList(FALLBACK_HADITHS);
    }

    this.stats.source = (loadedFullQuran && loadedFullHadith) ? 'local-canonical-full' : 'hybrid-fallback';
    this.ready = true;
    console.log(
      `[ScriptureDetector] Lineup ready: ${this.stats.quranCount} Quran Ayahs | ${this.stats.sahihaynCount} Sahihayn (Bukhari+Muslim) | ${this.stats.sunanCount} Sunan (4 books) in ${Date.now() - t0}ms (${this.stats.source}).`
    );
    return this.stats;
  }

  _buildQuranRefPayload(surah, ayahStart, ayahEnd, confidence, method) {
    const s = Number(surah);
    const start = Number(ayahStart);
    const end = (ayahEnd && Number(ayahEnd) > start) ? Number(ayahEnd) : start;

    const arParts = [];
    const enParts = [];
    for (let a = start; a <= end; a++) {
      const v = this.quranByKey.get(`${s}:${a}`);
      if (v) {
        if (v.ar) arParts.push(v.ar);
        if (v.en) enParts.push(v.en);
      }
    }

    const ref = {
      kind: 'quran',
      refId: end > start ? `quran:${s}:${start}-${end}` : `quran:${s}:${start}`,
      surah: s,
      ayah: start,
      ...(end > start ? { ayahEnd: end } : {}),
      canonicalArabic: arParts.join(' '),
      canonicalEnglish: enParts.join(' '),
      confidence: Math.round(confidence),
      method
    };
    ref.labels = buildLocalizedReferenceLabels(ref);
    return ref;
  }

  _buildHadithRefPayload(doc, confidence, method) {
    const ref = {
      kind: 'hadith',
      refId: `hadith:${doc.b}:${doc.n || 'ext'}`,
      book: doc.b,
      bookTitle: doc.bookTitle || null,
      number: doc.n !== undefined ? doc.n : null,
      grade: doc.g || 'sahih',
      canonicalArabic: doc.ar || '',
      canonicalEnglish: doc.en || '',
      confidence: Math.round(confidence),
      method
    };
    ref.labels = buildLocalizedReferenceLabels(ref);
    return ref;
  }

  /**
   * Checks whether a specific Quran Ayah is genuinely present inside the spoken sentence
   * (used to cleanly expand a matched Ayah backward/forward into a multi-Ayah span like 2–4 or 6–7).
   */
  _isAyahPresentInQuery(ayahDoc, normAr, arTokens, enTokens) {
    if (!ayahDoc) return false;
    // Never include Bismillah (1:1) inside an Al-Fatihah span unless explicitly recited
    if (ayahDoc.s === 1 && ayahDoc.a === 1) {
      return Boolean(normAr && normAr.includes('بسم الله الرحمن الرحيم'));
    }

    const docArTokens = tokenizeArabic(ayahDoc.nAr);
    if (arTokens.length >= 2 && docArTokens.length >= 2) {
      if (normAr.includes(ayahDoc.nAr)) return true;
      const runAr = longestContiguousRun(arTokens, docArTokens, 1);
      const docSet = new Set(docArTokens);
      let shared = 0;
      for (const w of arTokens) {
        if (docSet.has(w)) shared++;
      }
      const cov = shared / docArTokens.length;
      if (docArTokens.length <= 3 && (runAr >= 2 && cov >= 0.66)) return true;
      if (docArTokens.length >= 4 && (runAr >= 3 || cov >= 0.6)) return true;
    }

    if (enTokens.length >= 3) {
      const docEnTokens = tokenizeEnglish(normalizeEnglish(ayahDoc.en));
      if (docEnTokens.length >= 2) {
        const qSet = new Set(enTokens);
        let sharedAll = 0;
        let sharedDistinct = 0;
        let docDistinct = 0;
        for (const w of docEnTokens) {
          if (qSet.has(w)) sharedAll++;
          if (w.length >= 3 && !EN_BOILERPLATE.has(w)) {
            docDistinct++;
            if (qSet.has(w)) sharedDistinct++;
          }
        }
        const runEn = longestContiguousRun(enTokens, docEnTokens, 1);
        if (docEnTokens.length <= 7 && (sharedAll >= 2 && sharedAll / docEnTokens.length >= 0.6)) return true;
        if (runEn >= 3 && sharedDistinct >= 2) return true;
        if (docDistinct >= 2 && sharedDistinct / docDistinct >= 0.6) return true;
      }
    }
    return false;
  }

  _expandQuranSpan(anchorDoc, normAr, arTokens, enTokens) {
    const s = anchorDoc.s;
    let startA = anchorDoc.a;
    let endA = anchorDoc.a;

    // Walk backward up to 6 consecutive Ayahs in the same Surah
    for (let step = 1; step <= 6; step++) {
      const prev = this.quranByKey.get(`${s}:${startA - 1}`);
      if (!prev) break;
      if (this._isAyahPresentInQuery(prev, normAr, arTokens, enTokens)) {
        startA = prev.a;
      } else {
        break;
      }
    }

    // Walk forward up to 6 consecutive Ayahs in the same Surah
    for (let step = 1; step <= 6; step++) {
      const next = this.quranByKey.get(`${s}:${endA + 1}`);
      if (!next) break;
      if (this._isAyahPresentInQuery(next, normAr, arTokens, enTokens)) {
        endA = next.a;
      } else {
        break;
      }
    }

    return { surah: s, ayahStart: startA, ayahEnd: endA };
  }

  /**
   * LINE 1 — Holy Quran Local Matcher (All 6,236 Ayahs + Multi-Ayah Contiguous Spans)
   */
  matchQuranLocal(arabicText, englishText) {
    const normAr = normalizeArabic(arabicText);
    const normEn = normalizeEnglish(englishText);
    if (isStandaloneInvocation(normAr, normEn)) return null;

    const isOpeningRhetoric = isKhutbahOpeningSentence(normAr, normEn);
    const arTokens = tokenizeArabic(normAr);
    const enTokens = tokenizeEnglish(normEn);
    const candidateHits = new Map();

    // 1. Arabic 3-word shingle lookup (includes cross-Ayah boundary shingles)
    this._collectHits(this.quranArShingles, arTokens, 3, candidateHits);

    // 2. Direct exact match for famous short 2–3 word Ayahs (e.g., "مالك يوم الدين")
    if (candidateHits.size === 0 && arTokens.length >= 2 && arTokens.length <= 4 && !isOpeningRhetoric) {
      for (let idx = 0; idx < this.quranVerses.length; idx++) {
        const v = this.quranVerses[idx];
        if (v.nAr === normAr && !isStandaloneInvocation(v.nAr, '')) {
          return this._buildQuranRefPayload(v.s, v.a, v.a, 99, 'line1-quran-exact');
        }
      }
    }

    // 3. Synonym-normalized English 4-word shingle lookup (includes cross-Ayah boundary shingles)
    this._collectHits(this.quranEnShingles, enTokens, 4, candidateHits);

    if (candidateHits.size === 0) return null;

    const topCandidates = Array.from(candidateHits.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 28);

    let bestDoc = null;
    let bestSpan = null;
    let bestScore = 0;
    let bestRun = 0;

    for (const [idx] of topCandidates) {
      const doc = this.quranVerses[idx];
      if (!doc || isStandaloneInvocation(doc.nAr, '')) continue;

      // Never tag "Alhamdulillahi rabbil 'alamin" inside a Khutbah opening salutation as Surah Al-Fatihah 1:2
      if (isOpeningRhetoric && doc.s === 1 && doc.a <= 2) continue;

      // Expand candidate into a contiguous multi-Ayah span within the same Surah (e.g., 1:2–4 or 1:6–7)
      const span = this._expandQuranSpan(doc, normAr, arTokens, enTokens);
      const spanArParts = [];
      const spanEnParts = [];
      for (let a = span.ayahStart; a <= span.ayahEnd; a++) {
        const v = this.quranByKey.get(`${span.surah}:${a}`);
        if (v) {
          if (v.nAr) spanArParts.push(v.nAr);
          if (v.en) spanEnParts.push(v.en);
        }
      }
      const spanNormAr = spanArParts.join(' ');
      const spanArTokens = tokenizeArabic(spanNormAr);
      const spanEnTokens = tokenizeEnglish(normalizeEnglish(spanEnParts.join(' ')));

      let score = 0;
      let matchedRun = 0;

      if (arTokens.length >= 3 && spanArTokens.length >= 3) {
        const run = longestContiguousRun(arTokens, spanArTokens, 1);
        matchedRun = Math.max(matchedRun, run);
        const verseSet = new Set(spanArTokens);
        let shared = 0;
        for (const w of arTokens) {
          if (verseSet.has(w)) shared++;
        }
        const queryCov = shared / arTokens.length;
        const verseCov = shared / spanArTokens.length;

        if (spanNormAr === normAr) {
          score = Math.max(score, 99.5);
        } else if (run >= 5 || (run >= 4 && (queryCov >= 0.55 || verseCov >= 0.55))) {
          score = Math.max(score, Math.min(99, 78 + run * 1.75 + Math.max(queryCov, verseCov) * 6));
        } else if (normAr.includes(spanNormAr) && spanArTokens.length >= 3) {
          score = Math.max(score, Math.min(96.5, 86 + Math.min(10, spanArTokens.length) * 0.95));
        } else if (run === 3 && spanArTokens.length <= 5 && verseCov >= 0.8) {
          score = Math.max(score, 88);
        }
      }

      if (enTokens.length >= 5 && spanEnTokens.length >= 4) {
        const runEn = longestContiguousRun(enTokens, spanEnTokens, 2);
        const ovEn = countDistinctiveOverlap(enTokens, spanEnTokens, EN_BOILERPLATE);
        // When Arabic original speech is present, require >= 2 shared Arabic words so generic English idioms
        // inside a Hadith (e.g. "of the heavens and the earth") NEVER falsely trigger Line 1!
        const arGateOk = arTokens.length < 4 || countDistinctiveOverlap(arTokens, spanArTokens, AR_BOILERPLATE).matched >= 2;
        if (arGateOk && ((runEn >= 6 && ovEn.matched >= 4) || (runEn >= 5 && ovEn.matched >= 3 && (ovEn.matched / Math.max(1, ovEn.queryTotal) >= 0.55 || ovEn.matched / Math.max(1, ovEn.targetTotal) >= 0.55)))) {
          matchedRun = Math.max(matchedRun, runEn);
          score = Math.max(score, Math.min(96, 77 + runEn * 1.8));
        }
      }

      if (score > bestScore + 0.05 || (Math.abs(score - bestScore) <= 0.05 && matchedRun > bestRun)) {
        bestScore = score;
        bestRun = matchedRun;
        bestDoc = doc;
        bestSpan = span;
      }
    }

    if (bestDoc && bestSpan && bestScore >= 85) {
      return this._buildQuranRefPayload(bestSpan.surah, bestSpan.ayahStart, bestSpan.ayahEnd, Math.min(99, bestScore), 'line1-quran-local');
    }
    return null;
  }

  /**
   * Internal scorer shared by LINE 2 (Sahihayn ONLY) and LINE 3 (Other 4 Sunan books)
   */
  _matchHadithSubset(docs, arShingles, enShingles, arabicText, englishText, methodName, { preferBukhari = false } = {}) {
    const normAr = normalizeArabic(arabicText);
    const normEn = normalizeEnglish(englishText);
    if (isStandaloneInvocation(normAr, normEn)) return null;

    const arTokens = tokenizeArabic(normAr);
    const enTokens = tokenizeEnglish(normEn);
    const candidateHits = new Map();

    this._collectHits(arShingles, arTokens, 3, candidateHits);
    this._collectHits(enShingles, enTokens, 4, candidateHits);

    if (candidateHits.size === 0) return null;

    const topCandidates = Array.from(candidateHits.entries())
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return a[0] - b[0];
      })
      .slice(0, 35);

    let bestDoc = null;
    let bestScore = 0;

    for (const [idx] of topCandidates) {
      const doc = docs[idx];
      if (!doc) continue;

      const docArTokens = tokenizeArabic(normalizeArabic(doc.ar));
      const docEnTokens = tokenizeEnglish(normalizeEnglish(doc.en));

      let rawScore = 0;

      if (arTokens.length >= 4 && docArTokens.length >= 3) {
        const runAr = longestContiguousRun(arTokens, docArTokens, 2);
        const ovAr = countDistinctiveOverlap(arTokens, docArTokens, AR_BOILERPLATE);
        if (runAr >= 5 && ovAr.matched >= 3) {
          rawScore = Math.max(rawScore, Math.min(97, 80 + runAr * 1.6 + ovAr.matched * 1.2));
        } else if (runAr >= 4 && ovAr.matched >= 3 && (ovAr.matched / Math.max(1, ovAr.queryTotal) >= 0.6 || ovAr.matched / Math.max(1, ovAr.targetTotal) >= 0.5)) {
          rawScore = Math.max(rawScore, 87);
        }
      }

      if (enTokens.length >= 5 && docEnTokens.length >= 4) {
        const runEn = longestContiguousRun(enTokens, docEnTokens, 2);
        const ovEn = countDistinctiveOverlap(enTokens, docEnTokens, EN_BOILERPLATE);
        // When Arabic original speech is present, require Arabic corroboration so accidental English overlap doesn't misfire
        const arGateOk = arTokens.length < 4 || countDistinctiveOverlap(arTokens, docArTokens, AR_BOILERPLATE).matched >= 2;
        if (arGateOk) {
          if (runEn >= 6 && ovEn.matched >= 4) {
            rawScore = Math.max(rawScore, Math.min(95, 78 + runEn * 1.5 + ovEn.matched));
          } else if (runEn >= 5 && ovEn.matched >= 3 && (ovEn.matched / Math.max(1, ovEn.queryTotal) >= 0.6)) {
            rawScore = Math.max(rawScore, 87);
          }
        }
      }

      if (rawScore >= 86) {
        const bonus = (preferBukhari && doc.b === 'bukhari') ? 1.5 : 0;
        const finalScore = rawScore + bonus;
        const isBetter = finalScore > bestScore + 0.05
          || (Math.abs(finalScore - bestScore) <= 0.05 && bestDoc && doc.b === bestDoc.b && Number(doc.n || 999999) < Number(bestDoc.n || 999999));
        if (isBetter) {
          bestScore = finalScore;
          bestDoc = doc;
        }
      }
    }

    if (bestDoc && bestScore >= 86) {
      return this._buildHadithRefPayload(bestDoc, Math.min(99, bestScore), methodName);
    }
    return null;
  }

  /**
   * LINE 2 — Sahih al-Bukhari & Sahih Muslim ONLY
   */
  matchSahihaynLocal(arabicText, englishText) {
    return this._matchHadithSubset(
      this.sahihaynHadiths,
      this.sahihaynArShingles,
      this.sahihaynEnShingles,
      arabicText,
      englishText,
      'line2-sahihayn-local',
      { preferBukhari: true }
    );
  }

  /**
   * LINE 3 — Other 4 Canonical Books on VPS (Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah)
   * WITH AUTOMATIC SAHIHAYN PROMOTION: if the matched Hadith's canonical Arabic Matn also exists
   * in Sahih al-Bukhari or Sahih Muslim, promote immediately to Line 2 (Sahihayn)!
   */
  matchSunanLocal(arabicText, englishText) {
    const sunanHit = this._matchHadithSubset(
      this.sunanHadiths,
      this.sunanArShingles,
      this.sunanEnShingles,
      arabicText,
      englishText,
      'line3-sunan-local',
      { preferBukhari: false }
    );
    if (!sunanHit) return null;

    // Cross-check canonical Arabic Matn against Line 2 (Sahih al-Bukhari & Sahih Muslim)
    const matnOnly = extractArabicMatnOnly(sunanHit.canonicalArabic);
    if (matnOnly && matnOnly.length >= 14) {
      const promoted = this.matchSahihaynLocal(matnOnly, '');
      if (promoted) {
        promoted.method = 'line2-sahihayn-promoted';
        return promoted;
      }
    }
    return sunanHit;
  }

  // Backward-compatible combined helper (strictly obeys Line 2 -> Line 3 priority)
  matchHadithLocal(arabicText, englishText) {
    return this.matchSahihaynLocal(arabicText, englishText) || this.matchSunanLocal(arabicText, englishText);
  }

  async _callStage2Llm(prompt, signal) {
    if (this.geminiKey) {
      const geminiModels = Array.from(new Set([
        this.geminiModel,
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-flash-lite-latest'
      ]));
      for (const model of geminiModels) {
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0, maxOutputTokens: 150 }
            }),
            signal
          });
          if (res.ok) {
            const data = await res.json();
            const raw = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
            if (raw) return raw;
          }
        } catch (_) {}
      }
    }
    if (this.mixrouteKey) {
      try {
        const res = await fetch(`${this.mixrouteBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.mixrouteKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: this.mixrouteModel,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0,
            max_tokens: 150
          }),
          signal
        });
        if (res.ok) {
          const data = await res.json();
          const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
          if (raw) return raw;
        }
      } catch (_) {}
    }
    if (this.groqKey) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${this.groqKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: this.groqModel, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 150 }),
          signal
        });
        if (res.ok) {
          const data = await res.json();
          const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
          if (raw) return raw;
        }
      } catch (_) {}
    }
    if (this.openaiKey) {
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${this.openaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: this.openaiModel, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 150 }),
          signal
        });
        if (res.ok) {
          const data = await res.json();
          const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
          if (raw) return raw;
        }
      } catch (_) {}
    }
    if (this.openrouterKey) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.openrouterKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://noorpath.ai',
            'X-Title': 'NoorPath Scripture Verifier'
          },
          body: JSON.stringify({ model: this.openrouterModel, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 150 }),
          signal
        });
        if (res.ok) {
          const data = await res.json();
          const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
          if (raw) return raw;
        }
      } catch (_) {}
    }
    return null;
  }

  /**
   * LINE 4A — Verified LLM Cue Resolver (handles paraphrased or ASR-corrupted quotes;
   * strictly verified against local Quran -> Sahihayn -> Other 4 books).
   */
  async _detectViaVerifiedLlm(arabicText, englishText) {
    if (!this.enableLlmVerifier) return null;
    if (!this.mixrouteKey && !this.geminiKey && !this.groqKey && !this.openaiKey && !this.openrouterKey) return null;
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_LLM_IN_TEST !== '1') return null;

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const prompt = `You are a strict Islamic scripture verifier. Follow this EXACT priority order:
1) First check if it quotes a Quran verse (or consecutive verses).
2) Otherwise check if it quotes a Hadith in Sahih al-Bukhari or Sahih Muslim (ALWAYS prefer bukhari or muslim over other books if it exists there!).
3) Otherwise check Abu Dawud, Tirmidhi, Nasa'i, or Ibn Majah.
If ordinary sermon talk, generic greeting, Bismillah, or <90% sure, return {"kind":"none"}.
Return ONLY valid JSON:
- Quran: {"kind":"quran","surah":<1-114>,"ayah":<start>,"ayahEnd":<end or same>}
- Hadith: {"kind":"hadith","book":"bukhari|muslim|abudawud|tirmidhi|nasai|ibnmajah","number":<number>,"matnArabic":"<core Arabic phrase>"}
- None: {"kind":"none"}

Arabic: "${(arabicText || '').slice(0, 350)}"
English: "${(englishText || '').slice(0, 350)}"`;

      const raw = await this._callStage2Llm(prompt, controller ? controller.signal : undefined);
      if (!raw) return null;
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed || parsed.kind === 'none') return null;

      const normAr = normalizeArabic(arabicText);
      const qArTokens = tokenizeArabic(normAr);
      const qEnTokens = tokenizeEnglish(normalizeEnglish(englishText));

      if (parsed.kind === 'quran' && parsed.surah && parsed.ayah) {
        const canonical = this.quranByKey.get(`${Number(parsed.surah)}:${Number(parsed.ayah)}`);
        if (!canonical || isStandaloneInvocation(canonical.nAr, '')) return null;
        const ovAr = countDistinctiveOverlap(qArTokens, tokenizeArabic(canonical.nAr), new Set());
        const ovEn = countDistinctiveOverlap(qEnTokens, tokenizeEnglish(normalizeEnglish(canonical.en)), EN_BOILERPLATE);
        if (ovAr.matched >= 2 || ovEn.matched >= 3) {
          const span = this._expandQuranSpan(canonical, normAr, qArTokens, qEnTokens);
          const endA = Math.max(span.ayahEnd, Number(parsed.ayahEnd || span.ayahStart));
          return this._buildQuranRefPayload(span.surah, span.ayahStart, Math.min(span.ayahStart + 6, endA), 91, 'line4-llm-verified-quran');
        }
        return null;
      }

      if (parsed.kind === 'hadith' && parsed.book) {
        // First re-match matnArabic against Line 2 (Sahihayn) so Bukhari/Muslim ALWAYS win!
        if (parsed.matnArabic && typeof parsed.matnArabic === 'string') {
          const sahihaynMatch = this.matchSahihaynLocal(parsed.matnArabic, englishText);
          if (sahihaynMatch) return sahihaynMatch;
          const sunanMatch = this.matchSunanLocal(parsed.matnArabic, englishText);
          if (sunanMatch) return sunanMatch;
        }
        const bookKey = String(parsed.book).toLowerCase().trim();
        const canonical = parsed.number ? this.hadithByKey.get(`${bookKey}:${parsed.number}`) : null;
        if (canonical) {
          const ovAr = countDistinctiveOverlap(qArTokens, tokenizeArabic(normalizeArabic(canonical.ar)), AR_BOILERPLATE);
          const ovEn = countDistinctiveOverlap(qEnTokens, tokenizeEnglish(normalizeEnglish(canonical.en)), EN_BOILERPLATE);
          if (ovAr.matched >= 2 || ovEn.matched >= 3) {
            if (!SAHIHAYN_BOOKS.has(canonical.b)) {
              const promoted = this.matchSahihaynLocal(extractArabicMatnOnly(canonical.ar), '');
              if (promoted) return promoted;
            }
            return this._buildHadithRefPayload(canonical, 90, 'line4-llm-verified-hadith');
          }
        }
      }
      return null;
    } catch (_) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * LINE 4B — External Hadith Collections Beyond the 6 VPS Books (e.g., Musnad Ahmad, Muwatta Malik, Ibn Hibban)
   * Only runs asynchronously AFTER local Quran + Sahihayn + 4 Sunan books all returned null.
   * Strictly verifies text overlap + authentic grade (Sahih/Hasan) before returning anything.
   */
  async _detectExternalHadith(arabicText, englishText) {
    if (!this.enableExternalLookup) return null;
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_EXTERNAL_DETECT_IN_TEST !== '1') return null;

    const normAr = normalizeArabic(arabicText);
    const normEn = normalizeEnglish(englishText);
    const qArTokens = tokenizeArabic(normAr);
    const qEnTokens = tokenizeEnglish(normEn);

    // 1. Try HadeethEnc official search (covers Musnad Ahmad, Muwatta Malik, Sahih Ibn Hibban, etc. with verified grades!)
    try {
      const phrase = qArTokens.length >= 4
        ? qArTokens.filter(w => !AR_BOILERPLATE.has(w)).slice(0, 6).join(' ')
        : qEnTokens.filter(w => !EN_BOILERPLATE.has(w)).slice(0, 6).join(' ');
      const searchLang = qArTokens.length >= 4 ? 'ar' : 'en';

      if (phrase && phrase.length >= 12) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
        try {
          const sRes = await fetch(
            `https://hadeethenc.com/api/v1/hadeeths/search/?phrase=${encodeURIComponent(phrase)}&language=${searchLang}`,
            { signal: controller ? controller.signal : undefined }
          );
          if (sRes.ok) {
            const list = await sRes.json();
            if (Array.isArray(list) && list.length > 0 && list[0] && list[0].id) {
              const dRes = await fetch(
                `https://hadeethenc.com/api/v1/hadeeths/one/?id=${encodeURIComponent(list[0].id)}&language=en`,
                { signal: controller ? controller.signal : undefined }
              );
              if (dRes.ok) {
                const detail = await dRes.json();
                const gradeStr = String(detail && detail.grade || '').toLowerCase();
                const isAuthenticGrade = gradeStr.includes('sahih') || gradeStr.includes('authentic') || gradeStr.includes('hasan') || gradeStr.includes('good') || gradeStr.includes('صحيح') || gradeStr.includes('حسن');
                if (detail && isAuthenticGrade) {
                  const candAr = detail.hadeeth_ar || '';
                  const candEn = detail.hadeeth || detail.title || '';
                  const ovAr = countDistinctiveOverlap(qArTokens, tokenizeArabic(normalizeArabic(candAr)), AR_BOILERPLATE);
                  const ovEn = countDistinctiveOverlap(qEnTokens, tokenizeEnglish(normalizeEnglish(candEn)), EN_BOILERPLATE);
                  if (ovAr.matched >= 4 || ovEn.matched >= 4) {
                    // Double-check against local Line 2 (Sahihayn) first in case HadeethEnc found a Bukhari/Muslim Hadith!
                    if (candAr) {
                      const localSahihayn = this.matchSahihaynLocal(extractArabicMatnOnly(candAr), '');
                      if (localSahihayn) return localSahihayn;
                    }
                    const mapped = mapExternalAttributionToBook(detail.attribution);
                    const gradeKey = (gradeStr.includes('hasan') || gradeStr.includes('good') || gradeStr.includes('حسن')) ? 'hasan' : 'sahih';
                    return this._buildHadithRefPayload({
                      b: mapped.book,
                      bookTitle: mapped.title,
                      n: null,
                      g: gradeKey,
                      ar: candAr,
                      en: candEn
                    }, 88, 'line4-external-hadeethenc');
                  }
                }
              }
            }
          }
        } finally {
          if (timer) clearTimeout(timer);
        }
      }
    } catch (_) {}

    return null;
  }

  /**
   * Main Post-Translation Detection Entrypoint — Strict 4-Lineup Priority:
   *   LINE 1: Holy Quran (all 6,236 Ayahs + multi-Ayah spans) — HARD STOP
   *   LINE 2: Sahih al-Bukhari & Sahih Muslim ONLY — HARD STOP
   *   LINE 3: Other 4 canonical books (Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah) + Sahihayn promotion — HARD STOP
   *   LINE 4: External lookup (Verified LLM + external authentic Hadith books beyond the 6)
   */
  async detect({ arabicText = '', englishText = '', prevArabic = '', prevEnglish = '' } = {}) {
    await this.ensureLoaded();

    const cleanAr = (arabicText || '').trim();
    const cleanEn = (englishText || '').trim();
    if (cleanAr.length < 8 && cleanEn.length < 16) return null;

    const normAr = normalizeArabic(cleanAr);
    const normEn = normalizeEnglish(cleanEn);
    if (isStandaloneInvocation(normAr, normEn)) return null;

    const cacheKey = `${normAr}|${normEn}`;
    if (this.detectCache.has(cacheKey)) {
      return this.detectCache.get(cacheKey);
    }

    const curArTokens = tokenizeArabic(normAr);
    const curEnTokens = tokenizeEnglish(normEn);
    const hasPrev = Boolean(prevArabic || prevEnglish);
    const combinedAr = hasPrev ? `${prevArabic || ''} ${cleanAr}`.trim() : '';
    const combinedEn = hasPrev ? `${prevEnglish || ''} ${cleanEn}`.trim() : '';

    let result = null;

    // ─── LINE 1: HOLY QURAN FIRST (HARD STOP — NEVER HIJACKED BY HADITHS!) ───
    result = this.matchQuranLocal(cleanAr, cleanEn);
    if (!result && hasPrev) {
      const winQuran = this.matchQuranLocal(combinedAr, combinedEn);
      if (winQuran) {
        const curOvAr = countDistinctiveOverlap(curArTokens, tokenizeArabic(normalizeArabic(winQuran.canonicalArabic)), new Set());
        const curOvEn = countDistinctiveOverlap(curEnTokens, tokenizeEnglish(normalizeEnglish(winQuran.canonicalEnglish)), EN_BOILERPLATE);
        if (curOvAr.matched >= 2 || curOvEn.matched >= 2) {
          result = winQuran;
        }
      }
    }

    // ─── LINE 2: SAHIH AL-BUKHARI & SAHIH MUSLIM ONLY (HARD STOP!) ───
    if (!result) {
      result = this.matchSahihaynLocal(cleanAr, cleanEn);
      if (!result && hasPrev) {
        const winSahihayn = this.matchSahihaynLocal(combinedAr, combinedEn);
        if (winSahihayn) {
          const curOvAr = countDistinctiveOverlap(curArTokens, tokenizeArabic(normalizeArabic(winSahihayn.canonicalArabic)), AR_BOILERPLATE);
          const curOvEn = countDistinctiveOverlap(curEnTokens, tokenizeEnglish(normalizeEnglish(winSahihayn.canonicalEnglish)), EN_BOILERPLATE);
          if (curOvAr.matched >= 2 || curOvEn.matched >= 2) {
            result = winSahihayn;
          }
        }
      }
    }

    // ─── LINE 3: OTHER 4 CANONICAL BOOKS ON VPS (WITH AUTOMATIC SAHIHAYN PROMOTION!) ───
    if (!result) {
      result = this.matchSunanLocal(cleanAr, cleanEn);
      if (!result && hasPrev) {
        const winSunan = this.matchSunanLocal(combinedAr, combinedEn);
        if (winSunan) {
          const curOvAr = countDistinctiveOverlap(curArTokens, tokenizeArabic(normalizeArabic(winSunan.canonicalArabic)), AR_BOILERPLATE);
          const curOvEn = countDistinctiveOverlap(curEnTokens, tokenizeEnglish(normalizeEnglish(winSunan.canonicalEnglish)), EN_BOILERPLATE);
          if (curOvAr.matched >= 2 || curOvEn.matched >= 2) {
            result = winSunan;
          }
        }
      }
    }

    // ─── LINE 4: BEYOND-VPS EXTERNAL FALLBACK (ONLY WHEN LINES 1–3 MISSED) ───
    if (!result && hasScripturalCue(cleanAr, cleanEn)) {
      result = await this._detectViaVerifiedLlm(cleanAr, cleanEn);
    }
    if (!result && hasHadithCue(cleanAr, cleanEn)) {
      result = await this._detectExternalHadith(cleanAr, cleanEn);
    }

    // Store in bounded LRU cache (max 500 sentences)
    this.detectCache.set(cacheKey, result || null);
    if (this.detectCache.size > 500) {
      const oldest = this.detectCache.keys().next().value;
      this.detectCache.delete(oldest);
    }
    return result || null;
  }

  getCanonicalByRef(kind, { surah, ayah, book, number } = {}) {
    if (kind === 'quran' && surah && ayah) {
      return this.quranByKey.get(`${Number(surah)}:${Number(ayah)}`) || null;
    }
    if (kind === 'hadith' && book && number !== undefined && number !== null) {
      return this.hadithByKey.get(`${String(book).toLowerCase()}:${number}`) || null;
    }
    return null;
  }
}

module.exports = {
  ScriptureDetector,
  normalizeArabic,
  normalizeEnglish,
  hasScripturalCue,
  extractArabicMatnOnly
};
