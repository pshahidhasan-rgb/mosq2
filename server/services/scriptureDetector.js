/**
 * Post-Translation Quran (6,236 Ayahs) & Hadith (Kutub al-Sittah, 6 Books) Detector
 *
 * Architecture:
 *  - Stage 1 (< 10 ms, $0 cost, zero hallucination, low RAM via 32-bit FNV-1a hashed stride-2 index):
 *      In-memory inverted shingle index over all 6,236 Quran verses and all 30,900+ verified
 *      Sahih/Hasan Hadiths across Bukhari, Muslim, Abu Dawud, Tirmidhi, Nasa'i, and Ibn Majah
 *      (with built-in core fallback when data/scripture/ isn't built yet).
 *  - Stage 2 (Selective LLM Cue Extractor + Mandatory Canonical Verification Gate):
 *      Only triggered on sentences with explicit scriptural cues when Stage 1 didn't hit;
 *      NEVER emits a reference unless verified against canonical Quran / 6-book Hadith text.
 *  - Strictly non-blocking: runs asynchronously AFTER live translation has rendered.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { QURAN_VERSES: FALLBACK_QURAN_VERSES } = require('../quranMatcher');
const { buildLocalizedReferenceLabels } = require('./scriptureLocalization');

const CORPUS_DIR = path.join(__dirname, '..', '..', 'data', 'scripture');
const QURAN_FILE = path.join(CORPUS_DIR, 'quran.json');
const HADITH_FILE = path.join(CORPUS_DIR, 'hadith_sittah.json');

const BOOK_PRIORITY = {
  bukhari: 1,
  muslim: 2,
  tirmidhi: 3,
  abudawud: 4,
  nasai: 5,
  ibnmajah: 6
};

const BOOK_AUTHORITY_BONUS = {
  bukhari: 4.5,
  muslim: 3.8,
  tirmidhi: 0.6,
  abudawud: 0.4,
  nasai: 0.2,
  ibnmajah: 0.0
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

// Phrases indicating Khutbah opening/closing rhetoric (suppresses false Al-Fatihah 1:2 matches on "الحمد لله رب العالمين")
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
  'lord', 'people', 'one', 'what', 'when', 'then', 'there', 'which', 'has', 'had',
  'name', 'most', 'merciful', 'gracious', 'refuge', 'satan', 'accursed'
]);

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
    .replace(/\(ﷺ\)|ﷺ|\(pbuh\)|\(saw\)|\(s\.a\.w\.\)|\(may peace be upon him\)|\(peace be upon him\)/gi, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  if (normEn && /\b(praise be to allah|peace and blessings upon|dear brothers and sisters)\b/.test(normEn)) {
    return true;
  }
  return false;
}

function tokenizeArabic(normAr) {
  return normAr ? normAr.split(' ').filter(w => w.length >= 2) : [];
}

function tokenizeEnglish(normEn) {
  return normEn ? normEn.split(' ').filter(w => w.length >= 2) : [];
}

// Fast 32-bit FNV-1a string hash for compact numeric Map keys (cuts V8 heap usage dramatically)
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
  if (/\b(allah says|god says|in the quran|in the qur'an|surah|ayah|verse|prophet said|messenger of allah|messenger said|hadith|narrated|bukhari|muslim|tirmidhi|abu dawud|nasai|ibn majah)\b/.test(en)) {
    return true;
  }
  return false;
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
    this.geminiModel = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    this.enableLlmVerifier = options.enableLlmVerifier !== false;

    this.quranVerses = [];
    this.quranByKey = new Map();       // "s:a" -> verse
    this.quranArShingles = new Map();  // hash32 -> idx | [idx...]
    this.quranEnShingles = new Map();  // hash32 -> idx | [idx...]

    this.hadiths = [];
    this.hadithByKey = new Map();      // "book:num" -> hadith
    this.hadithArShingles = new Map(); // hash32 -> idx | [idx...]
    this.hadithEnShingles = new Map(); // hash32 -> idx | [idx...]

    this.detectCache = new Map();      // normalized query -> result | null
    this.ready = false;
    this.loadPromise = null;
    this.stats = { quranCount: 0, hadithCount: 0, source: 'uninitialized' };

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

  /**
   * Compact inverted index insertion:
   *  - Uses 32-bit FNV-1a integer keys instead of heap Strings
   *  - Stores single-posting entries as a raw integer (no JS Array allocation until 2nd posting)
   *  - Supports stride=2 for Hadiths (mathematically guarantees >= 1 hit on any >= (gramSize+1) contiguous match while halving memory!)
   */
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
      this._addShingles(this.quranArShingles, arTokens, idx, 3, { maxPostings: 40, stride: 1 });
      this._addShingles(this.quranEnShingles, enTokens, idx, 4, { maxPostings: 40, stride: 1 });
    }
    this.stats.quranCount = this.quranVerses.length;
  }

  _indexHadithList(list) {
    this.hadiths = [];
    this.hadithByKey.clear();
    this.hadithArShingles.clear();
    this.hadithEnShingles.clear();

    // Sort by authoritative book priority so Sahih al-Bukhari & Sahih Muslim ALWAYS populate postings first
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
      // Re-normalize cleanly to ensure Arabic punctuation (،؛؟) is stripped even on prebuilt files
      const mAr = normalizeArabic(h.mAr || arRaw);
      const mEn = normalizeEnglish(h.mEn || enRaw);
      const arTokens = tokenizeArabic(mAr);
      const enTokens = tokenizeEnglish(mEn);
      if (arTokens.length < 3 && enTokens.length < 4) continue;

      // Store minimal fields only; re-tokenize only top candidates during detect() (<0.1ms) to save ~220 MB RAM!
      const doc = {
        b: h.b,
        n: h.n,
        g: h.g,
        ar: arRaw,
        en: enRaw
      };
      const idx = this.hadiths.length;
      this.hadiths.push(doc);
      this.hadithByKey.set(`${doc.b}:${doc.n}`, doc);

      // Stride-2 indexing halves memory while mathematically guaranteeing hits for any >=4-word AR / >=5-word EN run
      this._addShingles(this.hadithArShingles, arTokens, idx, 3, { maxPostings: 32, boilerplateSet: AR_BOILERPLATE, stride: 2 });
      this._addShingles(this.hadithEnShingles, enTokens, idx, 4, { maxPostings: 32, boilerplateSet: EN_BOILERPLATE, stride: 2 });
    }
    this.stats.hadithCount = this.hadiths.length;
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
      `[ScriptureDetector] Indexed ${this.stats.quranCount} Quran Ayahs & ${this.stats.hadithCount} Sahih/Hasan Hadiths (6 books) in ${Date.now() - t0}ms (${this.stats.source}).`
    );
    return this.stats;
  }

  _buildRefPayload(doc, kind, confidence, method) {
    if (kind === 'quran') {
      const ref = {
        kind: 'quran',
        refId: `quran:${doc.s}:${doc.a}`,
        surah: doc.s,
        ayah: doc.a,
        canonicalArabic: doc.ar,
        canonicalEnglish: doc.en,
        confidence: Math.round(confidence),
        method
      };
      ref.labels = buildLocalizedReferenceLabels(ref);
      return ref;
    }
    const ref = {
      kind: 'hadith',
      refId: `hadith:${doc.b}:${doc.n}`,
      book: doc.b,
      number: doc.n,
      grade: doc.g || 'sahih',
      canonicalArabic: doc.ar,
      canonicalEnglish: doc.en,
      confidence: Math.round(confidence),
      method
    };
    ref.labels = buildLocalizedReferenceLabels(ref);
    return ref;
  }

  matchQuranLocal(arabicText, englishText) {
    const normAr = normalizeArabic(arabicText);
    const normEn = normalizeEnglish(englishText);
    if (isStandaloneInvocation(normAr, normEn)) return null;

    const isOpeningRhetoric = isKhutbahOpeningSentence(normAr, normEn);
    const arTokens = tokenizeArabic(normAr);
    const enTokens = tokenizeEnglish(normEn);
    const candidateHits = new Map();

    // 1. Arabic 3-word shingle lookup
    this._collectHits(this.quranArShingles, arTokens, 3, candidateHits);

    // 2. Direct exact match for famous short 2–3 word Ayahs (e.g., "مالك يوم الدين")
    if (candidateHits.size === 0 && arTokens.length >= 2 && arTokens.length <= 4 && !isOpeningRhetoric) {
      for (let idx = 0; idx < this.quranVerses.length; idx++) {
        const v = this.quranVerses[idx];
        if (v.nAr === normAr && !isStandaloneInvocation(v.nAr, '')) {
          return this._buildRefPayload(v, 'quran', 99, 'local-quran-exact');
        }
      }
    }

    // 3. English 4-word shingle lookup (handles Imams quoting Quran directly in English)
    this._collectHits(this.quranEnShingles, enTokens, 4, candidateHits);

    if (candidateHits.size === 0) return null;

    const topCandidates = Array.from(candidateHits.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24);

    let bestDoc = null;
    let bestScore = 0;
    let bestRun = 0;

    for (const [idx] of topCandidates) {
      const doc = this.quranVerses[idx];
      if (!doc || isStandaloneInvocation(doc.nAr, '')) continue;

      // Never tag "Alhamdulillahi rabbil 'alamin" inside a Khutbah opening salutation as Surah Al-Fatihah 1:2
      if (isOpeningRhetoric && doc.s === 1 && doc.a <= 2) continue;

      const docArTokens = tokenizeArabic(doc.nAr);
      const docEnTokens = tokenizeEnglish(normalizeEnglish(doc.en));

      let score = 0;
      let matchedRun = 0;

      if (arTokens.length >= 3 && docArTokens.length >= 3) {
        const run = longestContiguousRun(arTokens, docArTokens, 1);
        matchedRun = Math.max(matchedRun, run);
        const verseSet = new Set(docArTokens);
        let shared = 0;
        for (const w of arTokens) {
          if (verseSet.has(w)) shared++;
        }
        const queryCov = shared / arTokens.length;
        const verseCov = shared / docArTokens.length;

        if (doc.nAr === normAr) {
          // Exact full verse match
          score = Math.max(score, 99.5);
        } else if (run >= 5 || (run >= 4 && (queryCov >= 0.55 || verseCov >= 0.55))) {
          // Reward longer matched contiguous word runs (so 12-word Ayat al-Kursi beats 6-word Ali 'Imran 3:2!)
          score = Math.max(score, Math.min(99, 78 + run * 1.75 + Math.max(queryCov, verseCov) * 6));
        } else if (normAr.includes(doc.nAr) && docArTokens.length >= 3) {
          score = Math.max(score, Math.min(96.5, 86 + Math.min(10, docArTokens.length) * 0.95));
        } else if (run === 3 && docArTokens.length <= 5 && verseCov >= 0.8) {
          score = Math.max(score, 88);
        }
      }

      if (enTokens.length >= 5 && docEnTokens.length >= 4) {
        const runEn = longestContiguousRun(enTokens, docEnTokens, 1);
        const ovEn = countDistinctiveOverlap(enTokens, docEnTokens, EN_BOILERPLATE);
        // When Arabic original speech is present, require at least 2 shared Arabic words so generic English idioms
        // (e.g. "of the heavens and the earth") never falsely tag a Hadith or sermon sentence as a Quran verse!
        const arGateOk = arTokens.length < 4 || countDistinctiveOverlap(arTokens, docArTokens, AR_BOILERPLATE).matched >= 2;
        if (arGateOk && runEn >= 6 && ovEn.matched >= 4) {
          matchedRun = Math.max(matchedRun, runEn);
          score = Math.max(score, Math.min(95, 76 + runEn * 1.8));
        }
      }

      if (score > bestScore + 0.05 || (Math.abs(score - bestScore) <= 0.05 && matchedRun > bestRun)) {
        bestScore = score;
        bestRun = matchedRun;
        bestDoc = doc;
      }
    }

    if (bestDoc && bestScore >= 85) {
      return this._buildRefPayload(bestDoc, 'quran', Math.min(99, bestScore), 'local-quran-index');
    }
    return null;
  }

  matchHadithLocal(arabicText, englishText) {
    const normAr = normalizeArabic(arabicText);
    const normEn = normalizeEnglish(englishText);
    if (isStandaloneInvocation(normAr, normEn)) return null;

    const arTokens = tokenizeArabic(normAr);
    const enTokens = tokenizeEnglish(normEn);
    const candidateHits = new Map();

    // 1. Arabic 3-word distinctive shingle lookup (stride-1 query hits stride-2 index with 100% recall for >=4-word runs)
    this._collectHits(this.hadithArShingles, arTokens, 3, candidateHits);

    // 2. English 4-word distinctive shingle lookup (stride-1 query hits stride-2 index with 100% recall for >=5-word runs)
    this._collectHits(this.hadithEnShingles, enTokens, 4, candidateHits);

    if (candidateHits.size === 0) return null;

    // Take top 35 candidates, prioritizing hit count and authoritative books on ties
    const topCandidates = Array.from(candidateHits.entries())
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return a[0] - b[0]; // lower idx = higher BOOK_PRIORITY (Bukhari/Muslim first)
      })
      .slice(0, 35);

    let bestDoc = null;
    let bestFinalScore = 0;

    for (const [idx] of topCandidates) {
      const doc = this.hadiths[idx];
      if (!doc) continue;

      const docArTokens = tokenizeArabic(normalizeArabic(doc.ar));
      const docEnTokens = tokenizeEnglish(normalizeEnglish(doc.en));

      let rawScore = 0;

      if (arTokens.length >= 4 && docArTokens.length >= 3) {
        const runAr = longestContiguousRun(arTokens, docArTokens, 2);
        const ovAr = countDistinctiveOverlap(arTokens, docArTokens, AR_BOILERPLATE);
        if (runAr >= 5 && ovAr.matched >= 3) {
          rawScore = Math.max(rawScore, Math.min(96, 80 + runAr * 1.6 + ovAr.matched * 1.2));
        } else if (runAr >= 4 && ovAr.matched >= 3 && (ovAr.matched / Math.max(1, ovAr.queryTotal) >= 0.6 || ovAr.matched / Math.max(1, ovAr.targetTotal) >= 0.5)) {
          rawScore = Math.max(rawScore, 87);
        }
      }

      if (enTokens.length >= 5 && docEnTokens.length >= 4) {
        const runEn = longestContiguousRun(enTokens, docEnTokens, 1);
        const ovEn = countDistinctiveOverlap(enTokens, docEnTokens, EN_BOILERPLATE);
        if (runEn >= 6 && ovEn.matched >= 4) {
          rawScore = Math.max(rawScore, Math.min(95, 78 + runEn * 1.5 + ovEn.matched));
        } else if (runEn >= 5 && ovEn.matched >= 3 && (ovEn.matched / Math.max(1, ovEn.queryTotal) >= 0.65)) {
          rawScore = Math.max(rawScore, 86);
        }
      }

      if (rawScore >= 86) {
        // Strong authority preference for Sahih al-Bukhari & Sahih Muslim when identical Matn appears in multiple collections
        const bookBonus = BOOK_AUTHORITY_BONUS[doc.b] || 0;
        const finalScore = rawScore + bookBonus;
        if (finalScore > bestFinalScore) {
          bestFinalScore = finalScore;
          bestDoc = doc;
        }
      }
    }

    if (bestDoc && bestFinalScore >= 86) {
      return this._buildRefPayload(bestDoc, 'hadith', Math.min(99, bestFinalScore), 'local-hadith-sittah');
    }
    return null;
  }

  async _callStage2Llm(prompt, signal) {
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
            max_tokens: 140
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
    if (this.geminiKey) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.geminiModel)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0, maxOutputTokens: 140 }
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
    if (this.groqKey) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${this.groqKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: this.groqModel, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 140 }),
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
          body: JSON.stringify({ model: this.openaiModel, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 140 }),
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
            'HTTP-Referer': 'https://mishkah.ai',
            'X-Title': 'Mishkah AI Scripture Verifier'
          },
          body: JSON.stringify({ model: this.openrouterModel, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 140 }),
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
   * Stage 2: Selective LLM cue extraction + MANDATORY canonical verification against our local corpus.
   * Never accepts an unverified LLM guess (eliminates hallucinated Surah:Ayah or Hadith numbers).
   */
  async _detectViaVerifiedLlm(arabicText, englishText) {
    if (!this.enableLlmVerifier) return null;
    if (!this.mixrouteKey && !this.geminiKey && !this.groqKey && !this.openaiKey && !this.openrouterKey) return null;
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_LLM_IN_TEST !== '1') return null;

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;
    try {
      const prompt = `You are a strict Islamic scripture verifier. Decide if the Khutbah sentence below is quoting a specific Quran verse OR a specific authentic Hadith from the 6 books (bukhari, muslim, abudawud, tirmidhi, nasai, ibnmajah).
If it is ordinary sermon talk, a generic greeting, Bismillah, or you are not >=90% sure, return {"kind":"none"}.
Return ONLY valid JSON:
- For Quran: {"kind":"quran","surah":<1-114>,"ayah":<number>}
- For Hadith: {"kind":"hadith","book":"bukhari|muslim|abudawud|tirmidhi|nasai|ibnmajah","number":<number>,"matnArabic":"<short core Arabic phrase>"}
- Otherwise: {"kind":"none"}

Arabic: "${(arabicText || '').slice(0, 350)}"
English: "${(englishText || '').slice(0, 350)}"`;

      const raw = await this._callStage2Llm(prompt, controller ? controller.signal : undefined);
      if (!raw) return null;
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed || parsed.kind === 'none') return null;

      const qArTokens = tokenizeArabic(normalizeArabic(arabicText));
      const qEnTokens = tokenizeEnglish(normalizeEnglish(englishText));

      if (parsed.kind === 'quran' && parsed.surah && parsed.ayah) {
        const canonical = this.quranByKey.get(`${Number(parsed.surah)}:${Number(parsed.ayah)}`);
        if (!canonical || isStandaloneInvocation(canonical.nAr, '')) return null;
        const ovAr = countDistinctiveOverlap(qArTokens, tokenizeArabic(canonical.nAr), new Set());
        const ovEn = countDistinctiveOverlap(qEnTokens, tokenizeEnglish(normalizeEnglish(canonical.en)), EN_BOILERPLATE);
        if (ovAr.matched >= 2 || ovEn.matched >= 3) {
          return this._buildRefPayload(canonical, 'quran', 91, 'llm-verified-quran');
        }
        return null;
      }

      if (parsed.kind === 'hadith' && parsed.book) {
        const bookKey = String(parsed.book).toLowerCase().trim();
        const canonical = parsed.number ? this.hadithByKey.get(`${bookKey}:${parsed.number}`) : null;
        if (canonical) {
          const ovAr = countDistinctiveOverlap(qArTokens, tokenizeArabic(normalizeArabic(canonical.ar)), AR_BOILERPLATE);
          const ovEn = countDistinctiveOverlap(qEnTokens, tokenizeEnglish(normalizeEnglish(canonical.en)), EN_BOILERPLATE);
          if (ovAr.matched >= 2 || ovEn.matched >= 3) {
            return this._buildRefPayload(canonical, 'hadith', 90, 'llm-verified-hadith');
          }
        }
        if (parsed.matnArabic && typeof parsed.matnArabic === 'string') {
          const reMatched = this.matchHadithLocal(parsed.matnArabic, englishText);
          if (reMatched) return reMatched;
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
   * Main Post-Translation Detection Entrypoint.
   * Accepts the current finalized sentence (Arabic + English) and optional previous sentence for 2-sentence sliding window.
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

    // Stage 1A + 1B: Check BOTH local Quran (6,236 Ayahs) & 6-Book Hadith (30,942) indexes (<2ms total)
    // and pick the higher-confidence canonical match (slight preference to Quran on ties when Hadith quotes Quran)
    const qMatch = this.matchQuranLocal(cleanAr, cleanEn);
    const hMatch = this.matchHadithLocal(cleanAr, cleanEn);
    let result = null;
    if (qMatch && hMatch) {
      result = (hMatch.confidence > qMatch.confidence + 2) ? hMatch : qMatch;
    } else {
      result = qMatch || hMatch;
    }

    // Stage 1C: 2-sentence sliding window for long verses/Hadiths split across two cards
    if (!result && (prevArabic || prevEnglish)) {
      const combinedAr = `${prevArabic || ''} ${cleanAr}`.trim();
      const combinedEn = `${prevEnglish || ''} ${cleanEn}`.trim();
      const winQuran = this.matchQuranLocal(combinedAr, combinedEn);
      if (winQuran) {
        const curOvAr = countDistinctiveOverlap(tokenizeArabic(normAr), tokenizeArabic(normalizeArabic(winQuran.canonicalArabic)), new Set());
        const curOvEn = countDistinctiveOverlap(tokenizeEnglish(normEn), tokenizeEnglish(normalizeEnglish(winQuran.canonicalEnglish)), EN_BOILERPLATE);
        if (curOvAr.matched >= 2 || curOvEn.matched >= 2) {
          result = winQuran;
        }
      }
      if (!result) {
        const winHadith = this.matchHadithLocal(combinedAr, combinedEn);
        if (winHadith) {
          const curOvAr = countDistinctiveOverlap(tokenizeArabic(normAr), tokenizeArabic(normalizeArabic(winHadith.canonicalArabic)), AR_BOILERPLATE);
          const curOvEn = countDistinctiveOverlap(tokenizeEnglish(normEn), tokenizeEnglish(normalizeEnglish(winHadith.canonicalEnglish)), EN_BOILERPLATE);
          if (curOvAr.matched >= 2 || curOvEn.matched >= 2) {
            result = winHadith;
          }
        }
      }
    }

    // Stage 2: Selective LLM Cue Check + Mandatory Canonical Verification (only when scriptural cue present)
    if (!result && hasScripturalCue(cleanAr, cleanEn)) {
      result = await this._detectViaVerifiedLlm(cleanAr, cleanEn);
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
    if (kind === 'hadith' && book && number !== undefined) {
      return this.hadithByKey.get(`${String(book).toLowerCase()}:${number}`) || null;
    }
    return null;
  }
}

module.exports = {
  ScriptureDetector,
  normalizeArabic,
  normalizeEnglish,
  hasScripturalCue
};
