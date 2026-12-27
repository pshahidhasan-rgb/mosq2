/**
 * Authentic Commentary (Tafsir & Hadith Sharh) + Simple AI Explanation Service
 *
 * Tier 1 (Authentic Scholarly Sources):
 *  - Quran Tafsir:  Quran.com API v4 (Ibn Kathir / Al-Muyassar) -> Spa5k CDN backup -> translated to attendee's language via TranslationService
 *  - Hadith Sharh:  HadeethEnc Official API (native 30+ languages) -> optional Qaf.ai adapter (if QAF_API_KEY configured)
 *
 * Tier 2 (Fallback when no book commentary exists):
 *  - Clearly labeled AI-Assisted explanation grounded strictly in the verified verse/Hadith text
 *
 * On-Demand Simple AI Explanation:
 *  - Rewrites any Tafsir/Sharh, Khutbah card, or highlighted phrase into clear, everyday words in the attendee's selected language.
 *
 * All results are LRU-cached on the server so 100 mosque attendees tapping the same card trigger only 1 lookup.
 */

'use strict';

const {
  formatQuranReference,
  formatHadithReference,
  getHadithBookName
} = require('./scriptureLocalization');

const QURAN_COM_TAFSIR_BY_LANG = {
  en: { id: 169, name: 'Tafsir Ibn Kathir (Abridged)' },
  ar: { id: 14, name: 'تفسير ابن كثير' },
  ur: { id: 160, name: 'تفسیر ابن کثیر' },
  bn: { id: 164, name: 'তাফসীর ইবনে কাসীর' }
};

const HADEETH_ENC_LANG_MAP = {
  en: 'en',
  ar: 'ar',
  ur: 'ur',
  bn: 'bn',
  tr: 'tr',
  uz: 'uz',
  fr: 'fr',
  zh: 'zh',
  'zh-TW': 'zh',
  id: 'id',
  so: 'so'
};

const LANG_FULL_NAMES = {
  en: 'English',
  ar: 'Arabic',
  ur: 'Urdu',
  bn: 'Bengali',
  tr: 'Turkish',
  uz: 'Uzbek',
  fr: 'French',
  zh: 'Simplified Chinese (Mandarin)',
  'zh-TW': 'Traditional Chinese',
  id: 'Indonesian',
  so: 'Somali'
};

function stripHtmlClean(html) {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<h[1-6][^>]*>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, ':\n')
    .replace(/<\/p>|<br\s*\/?>|<\/div>|<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

function sanitizeSourceBook(label, fallback = 'Authentic Commentary') {
  const cleaned = String(label || '')
    // Strip any website/domain names or source portal branding
    .replace(/\b(?:https?:\/\/)?(?:www\.)?(?:quran\.com|hadeethenc\.com|qaf\.ai|sunnah\.com|turath\.io|islamqa\.info|dorar\.net)\b/gi, '')
    .replace(/\b(?:quran\.com|hadeethenc|qaf\.ai)\b/gi, '')
    .replace(/\s*[•·|—–-]\s*$/g, '')
    .replace(/^\s*[•·|—–-]\s*/g, '')
    .replace(/\s*[•·]\s*[•·]\s*/g, ' • ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function truncateCleanly(text, maxChars = 1100) {
  const clean = (text || '').trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastStop = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('.\n'), slice.lastIndexOf('۔'), slice.lastIndexOf('。'), slice.lastIndexOf('، '));
  if (lastStop > maxChars * 0.55) {
    return slice.slice(0, lastStop + 1).trim();
  }
  return slice.trim() + '…';
}

async function fetchJsonTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

class ScriptureCommentaryService {
  constructor({ translationService = null, scriptureDetector = null, openrouterKey = '', openrouterModel = '' } = {}) {
    const cleanKey = (k) => {
      if (!k || typeof k !== 'string') return '';
      const trimmed = k.trim();
      if (!trimmed || trimmed.includes('your_') || trimmed.includes('placeholder')) return '';
      return trimmed;
    };
    // Primary AI Gateway: MixRoute (zero-markup, fast gemini-3.5-flash-lite primary + automatic Flash fallbacks)
    this.mixrouteKey = cleanKey(process.env.MIXROUTE_API_KEY);
    this.mixrouteBaseUrl = (process.env.MIXROUTE_BASE_URL || 'https://api.mixroute.ai/v1').replace(/\/+$/, '');
    this.mixrouteModel = (process.env.MIXROUTE_MODEL || 'gemini-3.5-flash-lite').trim();
    this.mixrouteFallbackModels = Array.from(new Set([
      this.mixrouteModel,
      'qwen3.6-flash',
      'deepseek-v4-flash'
    ]));

    this.geminiKey = cleanKey(process.env.GEMINI_API_KEY);
    this.geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    this.groqKey = cleanKey(process.env.GROQ_API_KEY);
    this.groqModel = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    this.openaiKey = cleanKey(process.env.OPENAI_API_KEY);
    this.openaiModel = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    this.openrouterKey = cleanKey(openrouterKey || process.env.OPENROUTER_API_KEY);
    this.openrouterModel = openrouterModel || process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct';

    // Classical Islamic Library API: Qaf.ai (official OpenAPI v1: https://api.qaf.ai/v1/search)
    this.qafApiKey = cleanKey(process.env.QAF_API_KEY);
    this.qafApiUrl = (process.env.QAF_API_URL || 'https://api.qaf.ai/v1/search').trim();

    this.translationService = translationService;
    this.scriptureDetector = scriptureDetector;
    this.commentaryCache = new Map();
    this.simpleAiCache = new Map();
    this.maxCacheEntries = 300;
  }

  _cacheSet(map, key, val) {
    map.set(key, val);
    while (map.size > this.maxCacheEntries) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
  }

  async _translateIfNeeded(text, sourceLang, targetLang) {
    if (!text || !targetLang || sourceLang === targetLang) return text;
    if (this.translationService && typeof this.translationService.translate === 'function') {
      try {
        const translated = await this.translationService.translate(text, targetLang);
        if (translated && translated.trim() && !translated.startsWith(`[${targetLang.toUpperCase()}]`)) {
          return translated.trim();
        }
      } catch (_) {}
    }
    return text;
  }

  async _fetchQuranTafsir(surah, ayah, language) {
    const s = Number(surah);
    const a = Number(ayah);
    const nativeSpec = QURAN_COM_TAFSIR_BY_LANG[language] || QURAN_COM_TAFSIR_BY_LANG.en;
    const nativeLang = QURAN_COM_TAFSIR_BY_LANG[language] ? language : 'en';

    // 1. Quran.com API v4
    const url = `https://api.quran.com/api/v4/tafsirs/${nativeSpec.id}/by_ayah/${s}:${a}`;
    const data = await fetchJsonTimeout(url, {}, 4500);
    let rawText = data && data.tafsir && data.tafsir.text ? stripHtmlClean(data.tafsir.text) : '';
    let sourceBook = (data && data.tafsir && data.tafsir.resource_name) || nativeSpec.name;

    // 2. Fallback to English Ibn Kathir if native tafsir returned empty
    let actualLang = nativeLang;
    if (!rawText && nativeSpec.id !== 169) {
      const enData = await fetchJsonTimeout(`https://api.quran.com/api/v4/tafsirs/169/by_ayah/${s}:${a}`, {}, 4500);
      rawText = enData && enData.tafsir && enData.tafsir.text ? stripHtmlClean(enData.tafsir.text) : '';
      sourceBook = 'Tafsir Ibn Kathir (Abridged)';
      actualLang = 'en';
    }

    // 3. Static CDN fallback (spa5k/tafsir_api)
    if (!rawText) {
      const cdnData = await fetchJsonTimeout(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/en-tafisr-ibn-kathir/${s}/${a}.json`, {}, 3500);
      rawText = cdnData && cdnData.text ? stripHtmlClean(cdnData.text) : '';
      sourceBook = 'Tafsir Ibn Kathir';
      actualLang = 'en';
    }

    if (!rawText) return null;

    let concise = truncateCleanly(rawText, 950);
    if (actualLang !== language) {
      concise = await this._translateIfNeeded(concise, actualLang, language);
    }

    let cleanBook = sanitizeSourceBook(sourceBook, nativeSpec.name);
    if (/^ibn kathir/i.test(cleanBook)) {
      cleanBook = `Tafsir ${cleanBook}`;
    }

    return {
      sourceType: 'authentic_book',
      sourceBook: cleanBook,
      explanation: concise
    };
  }

  async _fetchHadeethEncSharh(canonicalArabic, canonicalEnglish, language, book = '') {
    const heLang = HADEETH_ENC_LANG_MAP[language] || 'en';

    // Build concise distinctive search phrase (prefer Arabic core words or English core words)
    const arClean = (canonicalArabic || '')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/^.*?(?:قال رسول الله|قال النبي|صلى الله عليه وسلم)\s*(?:قال|يقول)?\s*/, '')
      .replace(/[^\u0600-\u06FF\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const arWords = arClean.split(' ').filter(w => w.length >= 2);
    const arPhrase = arWords.slice(0, 6).join(' ');

    const enClean = (canonicalEnglish || '')
      .replace(/^(?:narrated|it was narrated)[^:]{3,140}:\s*/i, '')
      .replace(/^.*?(?:prophet|messenger of allah)\s*(?:\([^)]*\)|ﷺ)?\s*said[:,]?\s*/i, '')
      .replace(/[^a-zA-Z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const enWords = enClean.split(' ').filter(w => w.length >= 3);
    const enPhrase = enWords.slice(0, 6).join(' ');

    const searchAttempts = [];
    if (arPhrase.length >= 10) {
      searchAttempts.push({ phrase: arPhrase, searchLang: 'ar' });
    }
    if (enPhrase.length >= 12) {
      searchAttempts.push({ phrase: enPhrase, searchLang: 'en' });
    }

    for (const attempt of searchAttempts) {
      const searchUrl = `https://hadeethenc.com/api/v1/hadeeths/search/?phrase=${encodeURIComponent(attempt.phrase)}&language=${attempt.searchLang}`;
      const results = await fetchJsonTimeout(searchUrl, {}, 4000);
      if (!Array.isArray(results) || results.length === 0) continue;

      // Pick the first candidate whose title/text shares meaningful overlap with our query phrase
      const queryToks = new Set(attempt.phrase.toLowerCase().split(/\s+/).filter(w => w.length >= 3));
      let bestId = null;
      for (const cand of results.slice(0, 5)) {
        if (!cand || !cand.id) continue;
        const candTitle = String(cand.title || '').toLowerCase();
        let hits = 0;
        for (const t of queryToks) {
          if (candTitle.includes(t)) hits++;
        }
        if (hits >= Math.min(2, queryToks.size)) {
          bestId = cand.id;
          break;
        }
      }
      if (!bestId) continue;

      // Fetch full Hadith + Explanation directly in the attendee's chosen language!
      let detail = await fetchJsonTimeout(`https://hadeethenc.com/api/v1/hadeeths/one/?id=${encodeURIComponent(bestId)}&language=${encodeURIComponent(heLang)}`, {}, 4000);
      let detailLang = heLang;
      if (!detail || !detail.explanation) {
        detail = await fetchJsonTimeout(`https://hadeethenc.com/api/v1/hadeeths/one/?id=${encodeURIComponent(bestId)}&language=en`, {}, 4000);
        detailLang = 'en';
      }
      if (!detail || !detail.explanation) continue;

      let expText = truncateCleanly(stripHtmlClean(detail.explanation), 950);
      if (detailLang !== language) {
        expText = await this._translateIfNeeded(expText, detailLang, language);
      }

      const rawAttr = detail.attribution ? stripHtmlClean(detail.attribution) : '';
      const shortAttr = (rawAttr && rawAttr.length <= 36)
        ? rawAttr
        : (book ? getHadithBookName(book, language) : '');
      const cleanBook = sanitizeSourceBook(
        shortAttr || (book ? getHadithBookName(book, language) : ''),
        'Scholarly Hadith Commentary'
      );
      return {
        sourceType: 'authentic_book',
        sourceBook: cleanBook,
        explanation: expText,
        grade: detail.grade || null
      };
    }

    return null;
  }

  /**
   * Qaf.ai Classical Islamic Library adapter (Official OpenAPI v1: POST https://api.qaf.ai/v1/search).
   * Strict schema compliance: only sends valid fields (query, filters.genres, limit, locale) to avoid 422.
   * Uses genre filtering ("hadith-commentary" / "quran-commentary"), verifies Arabic text relevance,
   * translates classical Arabic commentary into the attendee's chosen language, and preserves exact book/page citations.
   */
  async _fetchQafCommentary({ kind = 'hadith', canonicalArabic = '', canonicalEnglish = '', referenceLabel = '', language = 'en' } = {}) {
    if (!this.qafApiKey) return null;

    // Clean Arabic core phrase for high-precision hybrid retrieval on Qaf.ai
    const arCore = (canonicalArabic || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/^.*?(?:قال رسول الله|قال النبي|صلى الله عليه وسلم)\s*(?:قال|يقول)?\s*[:«"']?\s*/, '')
      .replace(/[^\u0600-\u06FF\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);

    const queryText = arCore.length >= 10
      ? arCore
      : (canonicalEnglish || referenceLabel || '').trim().slice(0, 260);
    if (!queryText) return null;

    const genre = kind === 'quran' ? 'quran-commentary' : 'hadith-commentary';
    const qafLocale = language === 'ar' ? 'ar' : 'en';

    try {
      const fetchQafOnce = () => fetchJsonTimeout(this.qafApiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.qafApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          query: queryText,
          filters: { genres: [genre] },
          limit: 3,
          locale: qafLocale
        })
      }, 8500);

      let data = await fetchQafOnce();
      if (!data) {
        data = await fetchQafOnce();
      }

      const results = data && Array.isArray(data.results) ? data.results : [];
      if (results.length === 0) return null;

      // Pick the strongest classical passage that genuinely overlaps the core Arabic words
      const normBasic = (s) => String(s || '')
        .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
        .replace(/[إأآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/[^\u0621-\u064A\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const queryWords = normBasic(arCore).split(' ').filter(w => w.length >= 3);
      let chosen = null;
      let bestHits = -1;

      for (const item of results) {
        if (!item || !item.text || item.text.trim().length < 40) continue;
        if (queryWords.length >= 3) {
          const itemNorm = normBasic(item.text);
          let hits = 0;
          for (const w of queryWords) {
            if (itemNorm.includes(w)) hits++;
          }
          if (hits > bestHits) {
            bestHits = hits;
            chosen = item;
          }
        } else if (!chosen) {
          chosen = item;
        }
      }

      if (!chosen) return null;
      // Require at least 2 core Arabic word hits when Arabic text was searched (prevents off-topic citations)
      if (queryWords.length >= 3 && bestHits < 2) return null;

      const cleanArCommentary = truncateCleanly(stripHtmlClean(chosen.text), 950);
      if (!cleanArCommentary) return null;

      let finalText = cleanArCommentary;
      if (language !== 'ar') {
        finalText = await this._translateIfNeeded(cleanArCommentary, 'ar', language);
      }

      const bookTitle = language === 'ar'
        ? ((chosen.book && (chosen.book.titleArabic || chosen.book.title)) || 'المكتبة التراثية')
        : ((chosen.book && (chosen.book.title || chosen.book.titleArabic)) || 'Classical Library');
      const authorName = language === 'ar'
        ? (chosen.author && (chosen.author.nameArabic || chosen.author.name))
        : (chosen.author && (chosen.author.name || chosen.author.nameArabic));
      const firstPage = Array.isArray(chosen.pages) && chosen.pages[0] ? chosen.pages[0] : null;
      const pageTag = firstPage && firstPage.page
        ? (firstPage.vol ? ` (${firstPage.vol}/${firstPage.page})` : ` (p. ${firstPage.page})`)
        : '';

      const shortBook = bookTitle.length > 42 ? bookTitle.slice(0, 40).trim() + '…' : bookTitle;
      const citationParts = [shortBook + pageTag];
      if (authorName && authorName.length <= 28) citationParts.push(authorName);

      return {
        sourceType: 'authentic_book',
        sourceBook: sanitizeSourceBook(citationParts.join(' • '), 'Classical Scholarly Commentary'),
        explanation: finalText
      };
    } catch (_) {
      return null;
    }
  }

  async _callLlm(systemPrompt, userPrompt, maxTokens = 360) {
    // Provider priority: Gemini Direct (primary when GEMINI_API_KEY is configured)
    // -> MixRoute (fallback — zero-markup, gemini-3.5-flash-lite + Flash fallbacks)
    // -> Groq -> OpenAI -> OpenRouter
    if (this.geminiKey) {
      const geminiModels = Array.from(new Set([
        this.geminiModel,
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-3.8-flash'
      ]));
      for (const model of geminiModels) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.geminiKey)}`;
        const data = await fetchJsonTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.25, maxOutputTokens: maxTokens }
          })
        }, 10000);
        const content = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
        if (content && content.trim()) return content.trim();
      }
    }

    if (this.mixrouteKey) {
      for (let i = 0; i < this.mixrouteFallbackModels.length; i++) {
        const model = this.mixrouteFallbackModels[i];
        // Reasoning-capable fallback models (qwen3.6-flash / deepseek-v4-flash) need extra token headroom
        const effectiveMaxTokens = i === 0 ? maxTokens : Math.max(maxTokens, 520);
        const data = await fetchJsonTimeout(`${this.mixrouteBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.mixrouteKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ],
            temperature: 0.25,
            max_tokens: effectiveMaxTokens
          })
        }, 9000);
        const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (content && content.trim()) return content.trim();
      }
    }

    if (this.groqKey) {
      const data = await fetchJsonTimeout('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.groqKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.groqModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.25,
          max_tokens: maxTokens
        })
      }, 9000);
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (content && content.trim()) return content.trim();
    }

    if (this.openaiKey) {
      const data = await fetchJsonTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.openaiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.openaiModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.25,
          max_tokens: maxTokens
        })
      }, 9000);
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (content && content.trim()) return content.trim();
    }

    if (this.openrouterKey) {
      const data = await fetchJsonTimeout('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.openrouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://noorpath.ai',
          'X-Title': 'NoorPath Mosque Companion'
        },
        body: JSON.stringify({
          model: this.openrouterModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.25,
          max_tokens: maxTokens
        })
      }, 9000);
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (content && content.trim()) return content.trim();
    }

    return null;
  }

  async getAuthenticCommentary({ kind, surah, ayah, ayahEnd = null, book, bookTitle = null, number, grade, canonicalArabic, canonicalEnglish, cardText, language = 'en' } = {}) {
    const lang = LANG_FULL_NAMES[language] ? language : 'en';
    const endPart = (ayahEnd && Number(ayahEnd) > Number(ayah)) ? `-${Number(ayahEnd)}` : '';
    const refId = kind === 'quran'
      ? `quran:${surah}:${ayah}${endPart}`
      : `hadith:${book || 'unknown'}:${number || ''}`;
    const cacheKey = `${refId}:${lang}`;

    if (this.commentaryCache.has(cacheKey)) {
      return this.commentaryCache.get(cacheKey);
    }

    // Hydrate canonical text from local corpus if not passed by client
    let canonAr = canonicalArabic || '';
    let canonEn = canonicalEnglish || '';
    if ((!canonAr || !canonEn) && this.scriptureDetector) {
      await this.scriptureDetector.ensureLoaded();
      const doc = this.scriptureDetector.getCanonicalByRef(kind, { surah, ayah, book, number });
      if (doc) {
        if (!canonAr) canonAr = doc.ar || '';
        if (!canonEn) canonEn = doc.en || '';
      }
    }

    const referenceLabel = kind === 'quran'
      ? formatQuranReference(surah, ayah, lang, ayahEnd)
      : formatHadithReference(book, number, grade, lang, bookTitle);

    let result = null;

    if (kind === 'quran' && surah && ayah) {
      result = await this._fetchQuranTafsir(surah, ayah, lang);
      if (!result && this.qafApiKey) {
        result = await this._fetchQafCommentary({
          kind: 'quran',
          canonicalArabic: canonAr,
          canonicalEnglish: canonEn || cardText,
          referenceLabel,
          language: lang
        });
      }
    } else if (kind === 'hadith') {
      result = await this._fetchHadeethEncSharh(canonAr, canonEn || cardText, lang, book);
      if (!result && this.qafApiKey) {
        result = await this._fetchQafCommentary({
          kind: 'hadith',
          canonicalArabic: canonAr,
          canonicalEnglish: canonEn || cardText,
          referenceLabel,
          language: lang
        });
      }
    }

    // Tier-2 Fallback: Clearly labeled AI-Assisted explanation grounded in the verified canonical text
    if (!result) {
      const targetLangName = LANG_FULL_NAMES[lang] || 'English';
      const aiText = await this._callLlm(
        `You are a respectful, knowledgeable Islamic educational assistant. Explain the provided verified ${kind === 'quran' ? 'Quran verse' : 'Hadith'} accurately and concisely in ${targetLangName} in 3 to 5 clear sentences. Base your explanation strictly on mainstream scholarly understanding. Do not issue personal fatwas or invent other Hadith numbers. Output ONLY the explanation text in ${targetLangName}.`,
        `Reference: ${referenceLabel}\nArabic: ${canonAr || '(not provided)'}\nText: ${canonEn || cardText || ''}`
      );
      result = {
        sourceType: 'ai_fallback',
        sourceBook: kind === 'hadith'
          ? `AI-Assisted Explanation • ${getHadithBookName(book, lang)}`
          : 'AI-Assisted Explanation',
        explanation: aiText || (canonEn || cardText || 'Explanation is temporarily unavailable. Please consult a qualified scholar.')
      };
    }

    const payload = {
      kind,
      refId,
      referenceLabel,
      canonicalArabic: canonAr,
      language: lang,
      sourceType: result.sourceType,
      sourceBook: sanitizeSourceBook(result.sourceBook, 'Authentic Commentary'),
      explanation: result.explanation
    };

    this._cacheSet(this.commentaryCache, cacheKey, payload);
    return payload;
  }

  async getSimpleAiExplanation({ text = '', selectedText = '', contextArabic = '', referenceLabel = '', referenceKind = '', existingCommentary = '', language = 'en' } = {}) {
    const lang = LANG_FULL_NAMES[language] ? language : 'en';
    const focus = (selectedText || text || contextArabic || '').trim().slice(0, 600);
    if (!focus) {
      return {
        language: lang,
        explanation: 'Please select a sentence or phrase to explain.',
        sourceType: 'ai_simple'
      };
    }

    const cacheKey = `${lang}:${referenceKind}:${referenceLabel}:${focus.toLowerCase()}`;
    if (this.simpleAiCache.has(cacheKey)) {
      return this.simpleAiCache.get(cacheKey);
    }

    const targetLangName = LANG_FULL_NAMES[lang] || 'English';
    const kindHint = referenceKind === 'hadith'
      ? 'This passage is a Prophetic Hadith (NOT a Quran verse — refer to it as a Hadith or saying of the Prophet ﷺ, never call it a "verse").'
      : (referenceKind === 'quran'
        ? 'This passage is a verse (or verses) of the Holy Quran.'
        : 'This passage is from a Friday Khutbah.');
    const systemPrompt = `You are a warm, clear Islamic educator helping mosque worshippers understand a live Friday Khutbah. ${kindHint} Explain the passage in very simple, everyday ${targetLangName} so anyone can understand it immediately (3–4 short, clear sentences, no heavy jargon). Never issue formal legal rulings (fatwas) and never invent unverified citations. Respond ONLY in ${targetLangName}.`;

    const parts = [];
    if (referenceLabel) parts.push(`Reference: ${referenceLabel}`);
    if (selectedText && text && selectedText !== text) {
      parts.push(`Highlighted phrase to explain: "${selectedText}"`);
      parts.push(`Full sentence context: "${text}"`);
    } else {
      parts.push(`Passage to explain: "${focus}"`);
    }
    if (contextArabic) parts.push(`Original Arabic: "${contextArabic.slice(0, 350)}"`);
    if (existingCommentary) parts.push(`Scholarly commentary to simplify: "${existingCommentary.slice(0, 700)}"`);

    const aiText = await this._callLlm(systemPrompt, parts.join('\n'), 320);

    let finalExplanation = aiText;
    let aiAvailable = true;
    if (!finalExplanation) {
      aiAvailable = false;
      // Graceful non-broken summary fallback when LLM key needs refresh
      const summarySource = (existingCommentary || focus || '').trim();
      const firstSentences = truncateCleanly(summarySource, 280);
      const fallbackEn = referenceLabel
        ? `Key takeaway (${referenceLabel}): ${firstSentences}`
        : `Passage highlight: ${firstSentences}`;
      finalExplanation = await this._translateIfNeeded(fallbackEn, 'en', lang);
    }

    const payload = {
      language: lang,
      referenceLabel: referenceLabel || null,
      selectedText: selectedText || null,
      sourceType: aiAvailable ? 'ai_simple' : 'summary_fallback',
      aiAvailable,
      explanation: finalExplanation
    };

    if (aiAvailable) {
      this._cacheSet(this.simpleAiCache, cacheKey, payload);
    }
    return payload;
  }
}

module.exports = {
  ScriptureCommentaryService,
  stripHtmlClean,
  truncateCleanly
};
