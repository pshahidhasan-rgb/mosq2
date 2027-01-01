/**
 * Ordered Islamic Library Service
 * Serves all 7 authentic scholarly shelves:
 *  1. Holy Qur'an (114 Surahs, 6,236 Ayahs + on-demand 11-lang translation)
 *  2. Tafsir (paired via ScriptureCommentaryService)
 *  3. Prophetic Hadith (Tier 1 Essentials -> Tier 2 Sahihayn -> Tier 3 Four Sunan)
 *  4. Aqeedah (99 Names of Allah + Creed Foundations)
 *  5. Fiqh of Everyday Worship (ordered Taharah -> Salah -> Zakat -> Sawm -> Hajj, Madhhab-aware)
 *  6. Seerah & Early Islamic History (chronological timeline)
 *  7. Tazkiyah, Mood Du'as & Explore Islam Guides
 *
 * Also provides unified search across local Quran + Hadith corpus + Qaf.ai classical library
 * with all external website branding stripped.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const {
  SURAH_TABLE,
  getSurahEnglishName,
  getSurahArabicName,
  getSurahBengaliName,
  getHadithBookName
} = require('./scriptureLocalization');

const CATALOG_LOCALE = {
  bn: {
    shelves: {
      quran: { title: 'পবিত্র কুরআন', subtitle: 'সকল ১১৪টি সূরা • বিজ্ঞাপনমুক্ত পাঠ, তাফসির ও অডিও' },
      hadith: { title: 'হাদিস সংকলন', subtitle: 'ছয়টি প্রধান কুতুব আল-সিত্তাহ ও প্রয়োজনীয় সংকলন' },
      aqeedah: { title: 'আকিদা ও বিশ্বাস', subtitle: 'আল্লাহর ৯৯টি নাম ও ঈমানের মূল ভিত্তি' },
      fiqh: { title: 'দৈনন্দিন ফিকহ', subtitle: 'পবিত্রতা, নামাজ, যাকাত, রোজা ও হজ্জ (মাযহাবভিত্তিক)' },
      seerah: { title: 'সিরাত ও ইতিহাস', subtitle: 'নবী (সা.)-এর জীবনচরিত ও প্রারম্ভিক ইতিহাস' },
      tazkiyah: { title: 'তাযকিয়া ও দোয়া', subtitle: 'অন্তরের প্রশান্তি ও দৈনন্দিন মাসনুন দোয়া' },
      explore: { title: 'ইসলাম অন্বেষণ', subtitle: 'নতুন শিক্ষার্থী ও অমুসলিমদের জন্য সহজ গাইড' }
    },
    books: {
      quran_full: { title: 'আল-কুরআনুল কারিম', subtitle: '১১৪ সূরা • ৬,২৩৬ আয়াত • ১১ ভাষা', badge: 'বিজ্ঞাপনমুক্ত' },
      asma_ul_husna: { title: 'আল্লাহর ৯৯টি নাম (আসমাউল হুসনা)', subtitle: 'অর্থ ও সংক্ষিপ্ত ব্যাখ্যাসহ', badge: 'আকিদা' },
      aqeedah_foundations: { title: 'আকিদা ও ঈমানের ভিত্তি', subtitle: 'তাওহিদ ও ঈমানের ছয়টি স্তম্ভ', badge: 'আকিদা' },
      fiqh_worship: { title: 'ইবাদতের ফিকহ (মাযহাবভিত্তিক)', subtitle: 'তাহারাত → সালাত → যাকাত → সাওম → হজ্জ', badge: 'ফিকহ' },
      seerah_timeline: { title: 'সিরাত ও ইসলামের প্রারম্ভিক ইতিহাস', subtitle: 'কালানুক্রমিকভাবে নবী (সা.)-এর জীবনচরিত', badge: 'সিরাত' },
      tazkiyah_heart: { title: 'তাযকিয়া — অন্তরের পরিশুদ্ধি', subtitle: 'উদ্বেগ, হিংসা ও অস্থিরতা থেকে মুক্তির উপায়', badge: 'তাযকিয়া' },
      mood_duas: { title: 'পরিস্থিতিভিত্তিক দোয়া', subtitle: 'মনের অবস্থা অনুযায়ী সহীহ দোয়া', badge: 'দোয়া' },
      explore_islam_guides: { title: 'ইসলাম অন্বেষণ — সহজ উত্তর', subtitle: 'অমুসলিম ও নওমুসলিমদের জন্য গাইড', badge: 'সহজ গাইড' }
    },
    badgeSix: 'ছয়টি প্রধান গ্রন্থ',
    badgeEssential: 'গুরুত্বপূর্ণ সংকলন',
    entries: 'টি হাদিস',
    revelation: { Meccan: 'মাক্কী', Medinan: 'মাদানী' }
  },
  ar: {
    shelves: {
      quran: { title: 'القرآن الكريم', subtitle: 'جميع السور ١١٤ • قراءة وتفسير وتلاوة بدون إعلانات' },
      hadith: { title: 'الحديث النبوي', subtitle: 'الكتب الستة الصحيحة والمختارات الأساسية' },
      aqeedah: { title: 'العقيدة ومعرفة الله', subtitle: 'أسماء الله الحسنى وأصول الإيمان' },
      fiqh: { title: 'فقه العبادات اليومية', subtitle: 'الطهارة، الصلاة، الزكاة، الصوم، الحج' },
      seerah: { title: 'السيرة والتاريخ الإسلامي', subtitle: 'سيرة النبي ﷺ بالتسلسل الزمني' },
      tazkiyah: { title: 'التزكية والأدعية', subtitle: 'طمأنينة القلب وأدعية لكل حال' },
      explore: { title: 'تعرّف على الإسلام', subtitle: 'أدلة واضحة للباحثين والمهتدين الجدد' }
    },
    revelation: { Meccan: 'مكية', Medinan: 'مدنية' }
  },
  ur: {
    shelves: {
      quran: { title: 'قرآن مجید', subtitle: 'تمام ۱۱۴ سورتیں • اشتہارات کے بغیر تلاوت و تفسیر' },
      hadith: { title: 'احادیث نبویہ', subtitle: 'صحاح ستہ اور بنیادی مجموعے' },
      aqeedah: { title: 'عقیدہ و ایمان', subtitle: 'اسماء الحسنیٰ اور ارکانِ ایمان' },
      fiqh: { title: 'فقہ عبادات', subtitle: 'طہارت، نماز، زکوٰۃ، روزہ اور حج' },
      seerah: { title: 'سیرت و تاریخ', subtitle: 'نبی کریم ﷺ کی سیرت مبارکہ' },
      tazkiyah: { title: 'تزکیہ و دعائیں', subtitle: 'دل کا سکون اور روزمرہ کی مسنون دعائیں' },
      explore: { title: 'اسلام کا تعارف', subtitle: 'نئے مسلمانوں اور متلاشیوں کے لیے رہنمائی' }
    },
    revelation: { Meccan: 'مکی', Medinan: 'مدنی' }
  }
};

function getSurahName(surahNumber, lang = 'en') {
  const row = SURAH_TABLE[Number(surahNumber)];
  if (!row) return `Surah ${surahNumber}`;
  if (lang === 'bn') return getSurahBengaliName(surahNumber);
  if (lang === 'ar' || lang === 'ur') return getSurahArabicName(surahNumber) || row[1];
  if (lang === 'tr' || lang === 'uz') return row[2] || row[1];
  if (lang === 'zh') return row[3] || row[1];
  if (lang === 'zh-TW') return row[4] || row[1];
  return getSurahEnglishName(surahNumber);
}
const {
  NAWAWI_40,
  RIYAD_AS_SALIHIN,
  HISN_AL_MUSLIM,
  CURATED_BOOKS,
  LEARNING_TRACKS,
  HADITH_COLLECTION_META
} = require('./curatedIslamicBooks');

const CORPUS_DIR = path.join(__dirname, '..', '..', 'data', 'scripture');
const QURAN_FILE = path.join(CORPUS_DIR, 'quran.json');
const HADITH_FILE = path.join(CORPUS_DIR, 'hadith_sittah.json');

// Standard Madinan revelation flags for Meccan/Medinan labels (28 Medinan Surahs)
const MEDINAN_SURAHS = new Set([
  2, 3, 4, 5, 8, 9, 13, 22, 24, 33, 47, 48, 49, 55, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 76, 98, 99, 110
]);

function stripBranding(str) {
  return String(str || '')
    .replace(/\b(?:https?:\/\/)?(?:www\.)?(?:quran\.com|hadeethenc\.com|qaf\.ai|sunnah\.com|turath\.io|islamqa\.info|dorar\.net)\b/gi, '')
    .replace(/\b(?:quran\.com|hadeethenc|qaf\.ai)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeQuery(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[إأآٱ]/g, 'a')
    .trim();
}

class IslamicLibraryService {
  constructor({ translationService = null } = {}) {
    this.translationService = translationService;
    this.qafApiKey = (process.env.QAF_API_KEY || '').trim();
    this.qafApiUrl = (process.env.QAF_API_URL || 'https://api.qaf.ai/v1/search').trim();

    this.loaded = false;
    this.quranBySurah = new Map();
    this.surahMeta = [];
    this.hadithByBook = new Map();
    this.surahTranslationCache = new Map();
    this.hadithTranslationCache = new Map();
    this.bookTranslationCache = new Map();
  }

  ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;

    // 1. Load Quran (6,236 Ayahs)
    try {
      if (fs.existsSync(QURAN_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(QURAN_FILE, 'utf8'));
        const verses = Array.isArray(parsed.verses) ? parsed.verses : [];
        for (const v of verses) {
          const s = Number(v.s);
          if (!this.quranBySurah.has(s)) this.quranBySurah.set(s, []);
          this.quranBySurah.get(s).push({
            surah: s,
            ayah: Number(v.a),
            ar: String(v.ar || '').replace(/^\uFEFF/, '').trim(),
            en: String(v.en || '').trim()
          });
        }
      }
    } catch (_) {}

    this.surahMeta = [];
    for (let s = 1; s <= 114; s++) {
      const row = SURAH_TABLE[s];
      const verses = this.quranBySurah.get(s) || [];
      this.surahMeta.push({
        number: s,
        nameAr: row ? row[0] : '',
        nameEn: row ? row[1] : `Surah ${s}`,
        revelation: MEDINAN_SURAHS.has(s) ? 'Medinan' : 'Meccan',
        ayahCount: verses.length
      });
    }

    // 2. Load Kutub al-Sittah Hadiths (34,157 Hadiths)
    try {
      if (fs.existsSync(HADITH_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(HADITH_FILE, 'utf8'));
        const hadiths = Array.isArray(parsed.hadiths) ? parsed.hadiths : [];
        for (const h of hadiths) {
          const b = String(h.b || '').toLowerCase();
          if (!this.hadithByBook.has(b)) this.hadithByBook.set(b, []);
          this.hadithByBook.get(b).push({
            book: b,
            number: Number(h.n) || 0,
            grade: String(h.g || 'sahih').trim(),
            ar: String(h.ar || '').trim(),
            en: String(h.en || '').trim()
          });
        }
      }
    } catch (_) {}
  }

  getCatalog(lang = 'en') {
    this.ensureLoaded();
    const loc = CATALOG_LOCALE[lang] || null;
    const shelfMeta = (id, title, subtitle) => ({
      title: (loc && loc.shelves && loc.shelves[id] && loc.shelves[id].title) || title,
      subtitle: (loc && loc.shelves && loc.shelves[id] && loc.shelves[id].subtitle) || subtitle
    });
    const bookMeta = (bk) => {
      const ov = loc && loc.books && loc.books[bk.id];
      return {
        id: bk.id,
        type: 'book',
        title: (ov && ov.title) || bk.title,
        subtitle: (ov && ov.subtitle) || bk.subtitle,
        badge: (ov && ov.badge) || bk.badge,
        chapterCount: bk.chapters ? bk.chapters.length : undefined
      };
    };

    const hadithBooks = HADITH_COLLECTION_META.map((meta) => {
      const arr = meta.source === 'corpus' ? (this.hadithByBook.get(meta.id) || []) : null;
      return {
        ...meta,
        title: getHadithBookName(meta.id, lang) || meta.title,
        count: arr ? (arr.length || meta.count) : meta.count
      };
    });

    const quranOv = loc && loc.books && loc.books.quran_full;
    const badgeSix = (loc && loc.badgeSix) || 'Kutub al-Sittah';
    const badgeEssential = (loc && loc.badgeEssential) || 'Essential';
    const entriesLabel = (loc && loc.entries) || ' entries';

    return {
      learningTracks: LEARNING_TRACKS,
      shelves: [
        {
          id: 'quran',
          order: 1,
          ...shelfMeta('quran', 'The Holy Qur’an', 'All 114 Surahs • Ad-free reading, Tafsir & Studio Audio'),
          icon: 'book',
          items: [
            {
              id: 'quran_full',
              type: 'quran',
              title: (quranOv && quranOv.title) || 'Al-Qur’an al-Karim',
              subtitle: (quranOv && quranOv.subtitle) || '114 Surahs • 6,236 Ayahs • 11 Languages',
              badge: (quranOv && quranOv.badge) || 'Ad-Free Sacred Text'
            }
          ]
        },
        {
          id: 'hadith',
          order: 2,
          ...shelfMeta('hadith', 'Prophetic Hadith (Six Great Books First)', 'Kutub al-Sittah first, followed by essential compilations'),
          icon: 'document-text',
          items: hadithBooks.map((b) => ({
            id: b.id,
            type: 'hadith',
            tier: b.tier,
            tierLabel: b.tierLabel,
            title: b.title,
            arabicTitle: b.arabicTitle,
            subtitle: lang === 'bn'
              ? `${b.count.toLocaleString()}${entriesLabel}`
              : `${b.subtitle} • ${b.count.toLocaleString()}${entriesLabel}`,
            badge: b.tier === 1 ? badgeSix : badgeEssential
          }))
        },
        {
          id: 'aqeedah',
          order: 3,
          ...shelfMeta('aqeedah', 'Aqeedah — Creed & Knowing Allah', 'Start with the 99 Names, then core pillars of faith'),
          icon: 'sparkles',
          items: [CURATED_BOOKS.asma_ul_husna, CURATED_BOOKS.aqeedah_foundations].map(bookMeta)
        },
        {
          id: 'fiqh',
          order: 4,
          ...shelfMeta('fiqh', 'Fiqh of Everyday Worship', 'Taharah → Salah → Zakat → Sawm → Hajj (Madhhab-Aware)'),
          icon: 'scale-outline',
          items: [bookMeta(CURATED_BOOKS.fiqh_worship)]
        },
        {
          id: 'seerah',
          order: 5,
          ...shelfMeta('seerah', 'Seerah & Islamic History', 'Chronological life of the Prophet ﷺ & early Ummah'),
          icon: 'compass-outline',
          items: [bookMeta(CURATED_BOOKS.seerah_timeline)]
        },
        {
          id: 'tazkiyah',
          order: 6,
          ...shelfMeta('tazkiyah', 'Tazkiyah & Mood Du’as', 'Purification of the heart & prophetic remedies for daily stress'),
          icon: 'heart-outline',
          items: [CURATED_BOOKS.tazkiyah_heart, CURATED_BOOKS.mood_duas].map(bookMeta)
        },
        {
          id: 'explore',
          order: 7,
          ...shelfMeta('explore', 'Explore Islam (For Seekers & Reverts)', 'Warm, jargon-free answers & 30-day beginner roadmap'),
          icon: 'globe-outline',
          items: [bookMeta(CURATED_BOOKS.explore_islam_guides)]
        }
      ]
    };
  }

  getSurahs(lang = 'en') {
    this.ensureLoaded();
    const revMap = (CATALOG_LOCALE[lang] && CATALOG_LOCALE[lang].revelation) || null;
    return this.surahMeta.map((s) => ({
      ...s,
      localizedName: getSurahName(s.number, lang) || s.nameEn,
      localizedRevelation: (revMap && revMap[s.revelation]) || s.revelation
    }));
  }

  async getSurahDetail(surahNum, { lang = 'en', page = 1, pageSize = 40 } = {}) {
    this.ensureLoaded();
    const s = Number(surahNum);
    if (!Number.isInteger(s) || s < 1 || s > 114) return null;
    const allVerses = this.quranBySurah.get(s) || [];
    const safePage = Math.max(1, Number(page) || 1);
    const safeSize = Math.min(80, Math.max(10, Number(pageSize) || 40));
    const start = (safePage - 1) * safeSize;
    const slice = allVerses.slice(start, start + safeSize);

    const needsTranslation = lang && lang !== 'en' && lang !== 'ar' && this.translationService;
    const localizedAyahs = await Promise.all(
      slice.map(async (v) => {
        let translated = lang === 'ar' ? v.ar : v.en;
        if (needsTranslation) {
          const cacheKey = `${s}:${v.ayah}:${lang}`;
          if (this.surahTranslationCache.has(cacheKey)) {
            translated = this.surahTranslationCache.get(cacheKey);
          } else {
            try {
              const out = await this.translationService.translate(v.en, lang);
              if (out && !out.startsWith(`[${lang.toUpperCase()}]`)) {
                translated = out.trim();
                this.surahTranslationCache.set(cacheKey, translated);
                if (this.surahTranslationCache.size > 4000) {
                  const first = this.surahTranslationCache.keys().next().value;
                  this.surahTranslationCache.delete(first);
                }
              }
            } catch (_) {}
          }
        }
        return {
          surah: v.surah,
          ayah: v.ayah,
          ar: v.ar,
          en: v.en,
          translation: translated
        };
      })
    );

    const meta = this.surahMeta[s - 1];
    return {
      surah: {
        ...meta,
        localizedName: getSurahName(s, lang) || meta.nameEn
      },
      page: safePage,
      pageSize: safeSize,
      totalAyahs: allVerses.length,
      hasMore: start + safeSize < allVerses.length,
      ayahs: localizedAyahs
    };
  }

  async _translateCached(cacheMap, maxSize, cacheKey, text, lang) {
    if (!text || !lang || lang === 'en' || lang === 'ar' || !this.translationService) return text;
    if (cacheMap.has(cacheKey)) return cacheMap.get(cacheKey);
    try {
      const out = await this.translationService.translate(String(text), lang);
      if (out && !out.startsWith(`[${lang.toUpperCase()}]`)) {
        const clean = out.trim();
        cacheMap.set(cacheKey, clean);
        while (cacheMap.size > maxSize) {
          const oldest = cacheMap.keys().next().value;
          cacheMap.delete(oldest);
        }
        return clean;
      }
    } catch (_) {}
    return text;
  }

  getHadithBooks(lang = 'en') {
    this.ensureLoaded();
    return HADITH_COLLECTION_META.map((m) => ({
      ...m,
      title: getHadithBookName(m.id, lang) || m.title,
      count: m.source === 'corpus' ? ((this.hadithByBook.get(m.id) || []).length || m.count) : m.count
    }));
  }

  async getHadithCollection(bookId, { page = 1, pageSize = 20, query = '', lang = 'en' } = {}) {
    this.ensureLoaded();
    const id = String(bookId || '').toLowerCase();
    const meta = HADITH_COLLECTION_META.find((m) => m.id === id);
    if (!meta) return null;

    let rawList = [];
    const localizedBookName = getHadithBookName(id, lang) || meta.title;
    if (id === 'nawawi40') {
      rawList = NAWAWI_40.map((h) => ({ book: 'nawawi40', number: h.n, title: h.title, grade: h.grade, refLabel: `${localizedBookName} #${h.n}`, ar: h.ar, en: h.en }));
    } else if (id === 'riyad') {
      rawList = RIYAD_AS_SALIHIN.map((h) => ({ book: 'riyad', number: h.n, title: h.title, grade: h.grade, refLabel: `${localizedBookName} #${h.n}`, ar: h.ar, en: h.en }));
    } else if (id === 'hisn') {
      rawList = HISN_AL_MUSLIM.map((h) => ({ book: 'hisn', number: h.n, title: h.title, grade: h.grade, refLabel: `${localizedBookName} #${h.n}`, ar: h.ar, en: h.en }));
    } else {
      rawList = (this.hadithByBook.get(id) || []).map((h) => ({
        book: h.book,
        number: h.number,
        title: null,
        grade: h.grade === 'hasan' ? 'Hasan' : 'Sahih',
        refLabel: `${localizedBookName} #${h.number}`,
        ar: h.ar,
        en: h.en
      }));
    }

    const cleanQ = normalizeQuery(query);
    if (cleanQ) {
      rawList = rawList.filter((item) => {
        if (String(item.number) === cleanQ) return true;
        if (item.title && normalizeQuery(item.title).includes(cleanQ)) return true;
        if (normalizeQuery(item.en).includes(cleanQ)) return true;
        if (normalizeQuery(item.ar).includes(cleanQ)) return true;
        return false;
      });
    }

    const safePage = Math.max(1, Number(page) || 1);
    const safeSize = Math.min(50, Math.max(10, Number(pageSize) || 20));
    const start = (safePage - 1) * safeSize;
    const slice = rawList.slice(start, start + safeSize);

    const needsTranslation = lang && lang !== 'en' && lang !== 'ar' && this.translationService;
    const items = needsTranslation
      ? await Promise.all(
          slice.map(async (item) => {
            const [translated, translatedTitle] = await Promise.all([
              this._translateCached(this.hadithTranslationCache, 3000, `hd:${id}:${item.number}:${lang}`, item.en, lang),
              item.title
                ? this._translateCached(this.hadithTranslationCache, 3000, `hdt:${id}:${item.number}:${lang}`, item.title, lang)
                : Promise.resolve(item.title)
            ]);
            return { ...item, title: translatedTitle, translated };
          })
        )
      : slice.map((item) => ({ ...item, translated: lang === 'ar' && item.ar ? item.ar : item.en }));

    return {
      collection: {
        ...meta,
        title: localizedBookName
      },
      page: safePage,
      pageSize: safeSize,
      total: rawList.length,
      hasMore: start + safeSize < rawList.length,
      items
    };
  }

  async getCuratedBook(bookId, lang = 'en') {
    const base = CURATED_BOOKS[String(bookId || '')] || null;
    if (!base) return null;
    if (!lang || lang === 'en' || lang === 'ar' || !this.translationService) {
      return base;
    }
    const locBook = (CATALOG_LOCALE[lang] && CATALOG_LOCALE[lang].books && CATALOG_LOCALE[lang].books[base.id]) || null;
    const [title, subtitle] = await Promise.all([
      locBook?.title || this._translateCached(this.bookTranslationCache, 1500, `bk:${base.id}:t:${lang}`, base.title, lang),
      locBook?.subtitle || this._translateCached(this.bookTranslationCache, 1500, `bk:${base.id}:s:${lang}`, base.subtitle, lang)
    ]);
    // Translate first 30 chapters on demand (covers all curated books cleanly; 99 Names keeps Arabic + translated meaning)
    const chapters = await Promise.all(
      base.chapters.map(async (ch, idx) => {
        if (idx >= 30 && base.chapters.length > 40) {
          return ch;
        }
        const [cTitle, cBody, cCat] = await Promise.all([
          this._translateCached(this.bookTranslationCache, 1500, `ch:${base.id}:${ch.id}:t:${lang}`, ch.title, lang),
          this._translateCached(this.bookTranslationCache, 1500, `ch:${base.id}:${ch.id}:b:${lang}`, ch.body, lang),
          ch.category
            ? this._translateCached(this.bookTranslationCache, 1500, `ch:${base.id}:${ch.id}:c:${lang}`, ch.category, lang)
            : Promise.resolve(ch.category)
        ]);
        return { ...ch, title: cTitle, body: cBody, category: cCat };
      })
    );
    return { ...base, title, subtitle, badge: locBook?.badge || base.badge, chapters };
  }

  async searchLibrary({ query = '', genre = 'all', limit = 15 } = {}) {
    this.ensureLoaded();
    const rawQ = String(query || '').trim();
    if (!rawQ || rawQ.length < 2) {
      return { query: rawQ, results: [] };
    }
    const q = normalizeQuery(rawQ);
    const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
    const results = [];

    // 1. Search Quran (local 6,236 Ayahs)
    if (genre === 'all' || genre === 'quran') {
      for (const [surahNum, verses] of this.quranBySurah.entries()) {
        for (const v of verses) {
          const hay = normalizeQuery(`${v.en} ${v.ar}`);
          if (hay.includes(q) || (tokens.length >= 2 && tokens.every((t) => hay.includes(t)))) {
            results.push({
              type: 'quran',
              refLabel: `Surah ${getSurahName(surahNum, 'en')}, Ayah ${v.ayah}`,
              surah: surahNum,
              ayah: v.ayah,
              ar: v.ar,
              en: v.en,
              source: 'Holy Qur’an'
            });
            if (results.length >= Math.min(limit, 8)) break;
          }
        }
        if (results.length >= Math.min(limit, 8)) break;
      }
    }

    // 2. Search Curated Essentials (40 Nawawi / Riyad / Hisn / Fiqh / Seerah)
    if (genre === 'all' || genre === 'hadith' || genre === 'essentials') {
      for (const h of NAWAWI_40) {
        const hay = normalizeQuery(`${h.title} ${h.en} ${h.ar}`);
        if (hay.includes(q)) {
          results.push({
            type: 'hadith',
            book: 'nawawi40',
            number: h.n,
            refLabel: `40 Nawawi #${h.n} • ${h.title}`,
            ar: h.ar,
            en: h.en,
            source: 'Al-Arba’in an-Nawawiyyah'
          });
        }
      }
    }

    // 3. Search Sahihayn first, then Sunan (local 34,157 Hadiths)
    if (genre === 'all' || genre === 'hadith') {
      const order = ['bukhari', 'muslim', 'tirmidhi', 'abudawud', 'nasai', 'ibnmajah'];
      let hadithHits = 0;
      for (const bId of order) {
        const list = this.hadithByBook.get(bId) || [];
        for (const h of list) {
          const hay = normalizeQuery(`${h.en} ${h.ar}`);
          if (hay.includes(q) || (tokens.length >= 2 && tokens.every((t) => hay.includes(t)))) {
            results.push({
              type: 'hadith',
              book: bId,
              number: h.number,
              refLabel: `${getHadithBookName(bId, 'en')} #${h.number}`,
              ar: h.ar,
              en: h.en.slice(0, 320),
              grade: h.grade,
              source: getHadithBookName(bId, 'en')
            });
            hadithHits += 1;
            if (hadithHits >= 8) break;
          }
        }
        if (hadithHits >= 8) break;
      }
    }

    // 4. Optional Qaf.ai Classical Library Search (Fiqh, Aqeedah, Tafsir, History)
    if (this.qafApiKey && (genre === 'all' || genre === 'classical' || genre === 'fiqh' || genre === 'aqeedah' || genre === 'tafsir')) {
      try {
        const body = { query: rawQ.slice(0, 200), limit: 4, locale: 'en' };
        if (genre === 'fiqh') body.filters = { genres: ['fiqh'] };
        else if (genre === 'aqeedah') body.filters = { genres: ['creed', 'aqeedah'] };
        else if (genre === 'tafsir') body.filters = { genres: ['quran-commentary'] };

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        const resp = await fetch(this.qafApiUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.qafApiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body),
          signal: controller.signal
        }).finally(() => clearTimeout(timer));

        if (resp && resp.ok) {
          const data = await resp.json();
          const items = Array.isArray(data.results) ? data.results : [];
          for (const item of items.slice(0, 4)) {
            if (!item || !item.text) continue;
            const title = (item.book && (item.book.title || item.book.titleArabic)) || 'Classical Text';
            const author = (item.author && (item.author.name || item.author.nameArabic)) || '';
            results.push({
              type: 'classical',
              refLabel: stripBranding(author ? `${title} • ${author}` : title),
              en: stripBranding(String(item.text).replace(/<[^>]+>/g, ' ')).slice(0, 340),
              source: stripBranding(title)
            });
          }
        }
      } catch (_) {
        // Non-blocking external classical search
      }
    }

    return {
      query: rawQ,
      results: results.slice(0, limit)
    };
  }
}

module.exports = { IslamicLibraryService };
