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
  getHadithBookName
} = require('./scriptureLocalization');

function getSurahName(surahNumber, lang = 'en') {
  const row = SURAH_TABLE[Number(surahNumber)];
  if (!row) return `Surah ${surahNumber}`;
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
    const hadithBooks = HADITH_COLLECTION_META.map((meta) => {
      if (meta.source === 'corpus') {
        const arr = this.hadithByBook.get(meta.id) || [];
        return {
          ...meta,
          title: getHadithBookName(meta.id, lang) || meta.title,
          count: arr.length || meta.count
        };
      }
      return meta;
    });

    return {
      learningTracks: LEARNING_TRACKS,
      shelves: [
        {
          id: 'quran',
          order: 1,
          title: 'The Holy Qur’an',
          subtitle: 'All 114 Surahs • Ad-free reading, Tafsir & Studio Audio',
          icon: 'book',
          items: [
            {
              id: 'quran_full',
              type: 'quran',
              title: 'Al-Qur’an al-Karim',
              subtitle: '114 Surahs • 6,236 Ayahs • 11 Languages',
              badge: 'Ad-Free Sacred Text'
            }
          ]
        },
        {
          id: 'hadith',
          order: 2,
          title: 'Prophetic Hadith (Ordered by Priority)',
          subtitle: 'Start with 40 Nawawi & Riyad as-Salihin → Sahihayn → Four Sunan',
          icon: 'document-text',
          items: hadithBooks.map((b) => ({
            id: b.id,
            type: 'hadith',
            tier: b.tier,
            tierLabel: b.tierLabel,
            title: b.title,
            arabicTitle: b.arabicTitle,
            subtitle: `${b.subtitle} • ${b.count.toLocaleString()} entries`,
            badge: b.tier === 1 ? 'Start Here' : b.tier === 2 ? 'Sahihayn' : 'Four Sunan'
          }))
        },
        {
          id: 'aqeedah',
          order: 3,
          title: 'Aqeedah — Creed & Knowing Allah',
          subtitle: 'Start with the 99 Names, then core pillars of faith',
          icon: 'sparkles',
          items: [CURATED_BOOKS.asma_ul_husna, CURATED_BOOKS.aqeedah_foundations].map((bk) => ({
            id: bk.id,
            type: 'book',
            title: bk.title,
            subtitle: bk.subtitle,
            badge: bk.badge,
            chapterCount: bk.chapters.length
          }))
        },
        {
          id: 'fiqh',
          order: 4,
          title: 'Fiqh of Everyday Worship',
          subtitle: 'Taharah → Salah → Zakat → Sawm → Hajj (Madhhab-Aware)',
          icon: 'scale-outline',
          items: [
            {
              id: CURATED_BOOKS.fiqh_worship.id,
              type: 'book',
              title: CURATED_BOOKS.fiqh_worship.title,
              subtitle: CURATED_BOOKS.fiqh_worship.subtitle,
              badge: CURATED_BOOKS.fiqh_worship.badge,
              chapterCount: CURATED_BOOKS.fiqh_worship.chapters.length
            }
          ]
        },
        {
          id: 'seerah',
          order: 5,
          title: 'Seerah & Islamic History',
          subtitle: 'Chronological life of the Prophet ﷺ & early Ummah',
          icon: 'compass-outline',
          items: [
            {
              id: CURATED_BOOKS.seerah_timeline.id,
              type: 'book',
              title: CURATED_BOOKS.seerah_timeline.title,
              subtitle: CURATED_BOOKS.seerah_timeline.subtitle,
              badge: CURATED_BOOKS.seerah_timeline.badge,
              chapterCount: CURATED_BOOKS.seerah_timeline.chapters.length
            }
          ]
        },
        {
          id: 'tazkiyah',
          order: 6,
          title: 'Tazkiyah & Mood Du’as',
          subtitle: 'Purification of the heart & prophetic remedies for daily stress',
          icon: 'heart-outline',
          items: [CURATED_BOOKS.tazkiyah_heart, CURATED_BOOKS.mood_duas].map((bk) => ({
            id: bk.id,
            type: 'book',
            title: bk.title,
            subtitle: bk.subtitle,
            badge: bk.badge,
            chapterCount: bk.chapters.length
          }))
        },
        {
          id: 'explore',
          order: 7,
          title: 'Explore Islam (For Seekers & Reverts)',
          subtitle: 'Warm, jargon-free answers & 30-day beginner roadmap',
          icon: 'globe-outline',
          items: [
            {
              id: CURATED_BOOKS.explore_islam_guides.id,
              type: 'book',
              title: CURATED_BOOKS.explore_islam_guides.title,
              subtitle: CURATED_BOOKS.explore_islam_guides.subtitle,
              badge: CURATED_BOOKS.explore_islam_guides.badge,
              chapterCount: CURATED_BOOKS.explore_islam_guides.chapters.length
            }
          ]
        }
      ]
    };
  }

  getSurahs(lang = 'en') {
    this.ensureLoaded();
    return this.surahMeta.map((s) => ({
      ...s,
      localizedName: getSurahName(s.number, lang) || s.nameEn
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

  getHadithBooks(lang = 'en') {
    this.ensureLoaded();
    return HADITH_COLLECTION_META.map((m) => ({
      ...m,
      title: m.source === 'corpus' ? (getHadithBookName(m.id, lang) || m.title) : m.title,
      count: m.source === 'corpus' ? ((this.hadithByBook.get(m.id) || []).length || m.count) : m.count
    }));
  }

  getHadithCollection(bookId, { page = 1, pageSize = 20, query = '', lang = 'en' } = {}) {
    this.ensureLoaded();
    const id = String(bookId || '').toLowerCase();
    const meta = HADITH_COLLECTION_META.find((m) => m.id === id);
    if (!meta) return null;

    let rawList = [];
    if (id === 'nawawi40') {
      rawList = NAWAWI_40.map((h) => ({ book: 'nawawi40', number: h.n, title: h.title, grade: h.grade, refLabel: h.ref, ar: h.ar, en: h.en }));
    } else if (id === 'riyad') {
      rawList = RIYAD_AS_SALIHIN.map((h) => ({ book: 'riyad', number: h.n, title: h.title, grade: h.grade, refLabel: h.ref, ar: h.ar, en: h.en }));
    } else if (id === 'hisn') {
      rawList = HISN_AL_MUSLIM.map((h) => ({ book: 'hisn', number: h.n, title: h.title, grade: h.grade, refLabel: h.ref, ar: h.ar, en: h.en }));
    } else {
      const bookName = getHadithBookName(id, lang) || meta.title;
      rawList = (this.hadithByBook.get(id) || []).map((h) => ({
        book: h.book,
        number: h.number,
        title: null,
        grade: h.grade === 'hasan' ? 'Hasan' : 'Sahih',
        refLabel: `${bookName} #${h.number}`,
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

    return {
      collection: {
        ...meta,
        title: meta.source === 'corpus' ? (getHadithBookName(id, lang) || meta.title) : meta.title
      },
      page: safePage,
      pageSize: safeSize,
      total: rawList.length,
      hasMore: start + safeSize < rawList.length,
      items: rawList.slice(start, start + safeSize)
    };
  }

  getCuratedBook(bookId) {
    return CURATED_BOOKS[String(bookId || '')] || null;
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
