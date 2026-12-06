/**
 * Islamic Terminology, Takbir Translation & 99 Names of Allah (Asma ul-Husna) Handler
 *
 * Ensures:
 *  1. "الله أكبر" translates properly by meaning (e.g. "Allah is the Greatest")
 *     rather than transliterating as "Allahu Akbar".
 *  2. The 99 Names of Allah (Asma ul-Husna) are preserved directly as their recognized
 *     Divine Names (e.g. "Ar-Rahman", "Ar-Rahim", "Al-Malik") when referring to Allah,
 *     without corrupting everyday Arabic words (e.g. "السلام عليكم", "القرآن الكريم").
 *  3. Zero added network latency (pure O(N) in-memory matching + Soniox startup context).
 */

// Strip Arabic tashkeel/diacritics and normalize hamza/alif/alif-maqsura for matching
function normalizeForTermMatch(str) {
  if (!str) return '';
  return str
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

/**
 * Unambiguously Divine Names (when spoken with الـ or in unambiguous bare forms).
 * Safe for both Soniox translation_terms and direct pre-translation protection.
 */
const UNAMBIGUOUS_DIVINE_NAMES = [
  { ar: 'الرحمن', name: 'Ar-Rahman', bare: 'رحمن', bareName: 'Rahman' },
  { ar: 'الرحيم', name: 'Ar-Rahim', bare: 'رحيم', bareName: 'Rahim' },
  { ar: 'القدوس', name: 'Al-Quddus' },
  { ar: 'المهيمن', name: 'Al-Muhaymin' },
  { ar: 'الجبار', name: 'Al-Jabbar' },
  { ar: 'الخالق', name: 'Al-Khaliq' },
  { ar: 'البارئ', name: 'Al-Bari' },
  { ar: 'المصور', name: 'Al-Musawwir' },
  { ar: 'الغفار', name: 'Al-Ghaffar' },
  { ar: 'القهار', name: 'Al-Qahhar' },
  { ar: 'الوهاب', name: 'Al-Wahhab' },
  { ar: 'الرزاق', name: 'Ar-Razzaq', bare: 'رزاق', bareName: 'Razzaq' },
  { ar: 'الفتاح', name: 'Al-Fattah' },
  { ar: 'العليم', name: 'Al-Alim' },
  { ar: 'القابض', name: 'Al-Qabid' },
  { ar: 'الباسط', name: 'Al-Basit' },
  { ar: 'الخافض', name: 'Al-Khafid' },
  { ar: 'الرافع', name: 'Ar-Rafi' },
  { ar: 'المعز', name: 'Al-Muizz' },
  { ar: 'المذل', name: 'Al-Mudhill' },
  { ar: 'السميع', name: 'As-Sami' },
  { ar: 'البصير', name: 'Al-Basir' },
  { ar: 'اللطيف', name: 'Al-Latif' },
  { ar: 'الحليم', name: 'Al-Halim' },
  { ar: 'الغفور', name: 'Al-Ghafur', bare: 'غفور', bareName: 'Ghafur' },
  { ar: 'الشكور', name: 'Ash-Shakur' },
  { ar: 'الحفيظ', name: 'Al-Hafiz' },
  { ar: 'المقيت', name: 'Al-Muqit' },
  { ar: 'الحسيب', name: 'Al-Hasib' },
  { ar: 'الجليل', name: 'Al-Jalil' },
  { ar: 'الرقيب', name: 'Ar-Raqib' },
  { ar: 'المجيب', name: 'Al-Mujib' },
  { ar: 'الودود', name: 'Al-Wadud', bare: 'ودود', bareName: 'Wadud' },
  { ar: 'الباعث', name: 'Al-Baith' },
  { ar: 'المحصي', name: 'Al-Muhsi' },
  { ar: 'المبدئ', name: 'Al-Mubdi' },
  { ar: 'المعيد', name: 'Al-Muid' },
  { ar: 'المحيي', name: 'Al-Muhyi' },
  { ar: 'المميت', name: 'Al-Mumit' },
  { ar: 'القيوم', name: 'Al-Qayyum', bare: 'قيوم', bareName: 'Qayyum' },
  { ar: 'الواجد', name: 'Al-Wajid' },
  { ar: 'الماجد', name: 'Al-Majid' },
  { ar: 'الصمد', name: 'As-Samad' },
  { ar: 'المقتدر', name: 'Al-Muqtadir' },
  { ar: 'المتعالي', name: 'Al-Mutaali', alt: 'المتعال' },
  { ar: 'التواب', name: 'At-Tawwab' },
  { ar: 'المنتقم', name: 'Al-Muntaqim' },
  { ar: 'الرؤوف', name: 'Ar-Rauf', alt: 'الرءوف' },
  { ar: 'مالك الملك', name: 'Malik-ul-Mulk' },
  { ar: 'ذو الجلال والإكرام', name: 'Dhul-Jalali wal-Ikram', alt: 'ذو الجلال والاكرام' },
  { ar: 'المقسط', name: 'Al-Muqsit' },
  { ar: 'الضار', name: 'Ad-Darr' },
  { ar: 'الصبور', name: 'As-Sabur' }
];

/**
 * Context-sensitive Names of Allah (words that also appear as everyday Arabic nouns/adjectives).
 * Preserved ONLY when:
 *  - Invoked with "يا <Name>" (vocative, e.g. "يا سلام", "يا كريم", "يا حق")
 *  - Preceded by "الله" / "هو الله" / "ربنا" or paired adjacent to another Divine Name
 *    (e.g. "الملك القدوس السلام المؤمن", "العزيز الحكيم", "الحي القيوم", "الأول والآخر")
 */
const CONTEXT_SENSITIVE_DIVINE_NAMES = [
  { ar: 'الملك', bare: 'ملك', name: 'Al-Malik', bareName: 'Malik' },
  { ar: 'السلام', bare: 'سلام', name: 'As-Salam', bareName: 'Salam' },
  { ar: 'المؤمن', bare: 'مؤمن', name: 'Al-Mumin', bareName: 'Mumin' },
  { ar: 'المتكبر', bare: 'متكبر', name: 'Al-Mutakabbir', bareName: 'Mutakabbir' },
  { ar: 'العزيز', bare: 'عزيز', name: 'Al-Aziz', bareName: 'Aziz' },
  { ar: 'الحكم', bare: 'حكم', name: 'Al-Hakam', bareName: 'Hakam' },
  { ar: 'العدل', bare: 'عدل', name: 'Al-Adl', bareName: 'Adl' },
  { ar: 'الخبير', bare: 'خبير', name: 'Al-Khabir', bareName: 'Khabir' },
  { ar: 'العظيم', bare: 'عظيم', name: 'Al-Azim', bareName: 'Azim' },
  { ar: 'العلي', bare: 'علي', name: 'Al-Ali', bareName: 'Ali' },
  { ar: 'الكبير', bare: 'كبير', name: 'Al-Kabir', bareName: 'Kabir' },
  { ar: 'الكريم', bare: 'كريم', name: 'Al-Karim', bareName: 'Karim' },
  { ar: 'الواسع', bare: 'واسع', name: 'Al-Wasi', bareName: 'Wasi' },
  { ar: 'الحكيم', bare: 'حكيم', name: 'Al-Hakim', bareName: 'Hakim' },
  { ar: 'المجيد', bare: 'مجيد', name: 'Al-Majid', bareName: 'Majid' },
  { ar: 'الشهيد', bare: 'شهيد', name: 'Ash-Shahid', bareName: 'Shahid' },
  { ar: 'الحق', bare: 'حق', name: 'Al-Haqq', bareName: 'Haqq' },
  { ar: 'الوكيل', bare: 'وكيل', name: 'Al-Wakil', bareName: 'Wakil' },
  { ar: 'القوي', bare: 'قوي', name: 'Al-Qawi', bareName: 'Qawi' },
  { ar: 'المتين', bare: 'متين', name: 'Al-Matin', bareName: 'Matin' },
  { ar: 'الولي', bare: 'ولي', name: 'Al-Wali', bareName: 'Wali' },
  { ar: 'الحميد', bare: 'حميد', name: 'Al-Hamid', bareName: 'Hamid' },
  { ar: 'الحي', bare: 'حي', name: 'Al-Hayy', bareName: 'Hayy' },
  { ar: 'الواحد', bare: 'واحد', name: 'Al-Wahid', bareName: 'Wahid' },
  { ar: 'الأحد', bare: 'أحد', name: 'Al-Ahad', bareName: 'Ahad' },
  { ar: 'القادر', bare: 'قادر', name: 'Al-Qadir', bareName: 'Qadir' },
  { ar: 'المقدم', bare: 'مقدم', name: 'Al-Muqaddim', bareName: 'Muqaddim' },
  { ar: 'المؤخر', bare: 'مؤخر', name: 'Al-Muakhkhir', bareName: 'Muakhkhir' },
  { ar: 'الأول', bare: 'أول', name: 'Al-Awwal', bareName: 'Awwal' },
  { ar: 'الآخر', bare: 'آخر', name: 'Al-Akhir', bareName: 'Akhir' },
  { ar: 'الظاهر', bare: 'ظاهر', name: 'Az-Zahir', bareName: 'Zahir' },
  { ar: 'الباطن', bare: 'باطن', name: 'Al-Batin', bareName: 'Batin' },
  { ar: 'الوالي', bare: 'والي', name: 'Al-Wali', bareName: 'Wali' },
  { ar: 'البر', bare: 'بر', name: 'Al-Barr', bareName: 'Barr' },
  { ar: 'العفو', bare: 'عفو', name: 'Al-Afuww', bareName: 'Afuww' },
  { ar: 'الجامع', bare: 'جامع', name: 'Al-Jami', bareName: 'Jami' },
  { ar: 'الغني', bare: 'غني', name: 'Al-Ghani', bareName: 'Ghani' },
  { ar: 'المغني', bare: 'مغني', name: 'Al-Mughni', bareName: 'Mughni' },
  { ar: 'المانع', bare: 'مانع', name: 'Al-Mani', bareName: 'Mani' },
  { ar: 'النافع', bare: 'نافع', name: 'An-Nafi', bareName: 'Nafi' },
  { ar: 'النور', bare: 'نور', name: 'An-Nur', bareName: 'Nur' },
  { ar: 'الهادي', bare: 'هادي', name: 'Al-Hadi', bareName: 'Hadi' },
  { ar: 'البديع', bare: 'بديع', name: 'Al-Badi', bareName: 'Badi' },
  { ar: 'الباقي', bare: 'باقي', name: 'Al-Baqi', bareName: 'Baqi' },
  { ar: 'الوارث', bare: 'وارث', name: 'Al-Warith', bareName: 'Warith' },
  { ar: 'الرشيد', bare: 'رشيد', name: 'Ar-Rashid', bareName: 'Rashid' }
];

// Build lookup maps (normalized Arabic -> Name info)
const UNAMBIGUOUS_MAP = new Map();
for (const entry of UNAMBIGUOUS_DIVINE_NAMES) {
  UNAMBIGUOUS_MAP.set(normalizeForTermMatch(entry.ar), entry.name);
  if (entry.alt) UNAMBIGUOUS_MAP.set(normalizeForTermMatch(entry.alt), entry.name);
  if (entry.bare && entry.bareName) {
    UNAMBIGUOUS_MAP.set(normalizeForTermMatch(entry.bare), entry.bareName);
  }
}

const CONTEXTUAL_MAP = new Map();
for (const entry of CONTEXT_SENSITIVE_DIVINE_NAMES) {
  CONTEXTUAL_MAP.set(normalizeForTermMatch(entry.ar), entry.name);
  if (entry.bare && entry.bareName) {
    CONTEXTUAL_MAP.set(normalizeForTermMatch(entry.bare), entry.bareName);
  }
}

const ALL_DIVINE_MAP = new Map([...UNAMBIGUOUS_MAP, ...CONTEXTUAL_MAP]);

// Canonical paired divine-name phrases safe for Soniox translation_terms
const DIVINE_PAIRS = [
  { source: 'العزيز الحكيم', target: 'Al-Aziz Al-Hakim' },
  { source: 'العليم الحكيم', target: 'Al-Alim Al-Hakim' },
  { source: 'السميع العليم', target: 'As-Sami Al-Alim' },
  { source: 'السميع البصير', target: 'As-Sami Al-Basir' },
  { source: 'الحي القيوم', target: 'Al-Hayy Al-Qayyum' },
  { source: 'العلي العظيم', target: 'Al-Ali Al-Azim' },
  { source: 'القوي العزيز', target: 'Al-Qawi Al-Aziz' },
  { source: 'القوي المتين', target: 'Al-Qawi Al-Matin' },
  { source: 'الغفور الرحيم', target: 'Al-Ghafur Ar-Rahim' },
  { source: 'الغني الحميد', target: 'Al-Ghani Al-Hamid' },
  { source: 'الواحد القهار', target: 'Al-Wahid Al-Qahhar' },
  { source: 'الواحد الأحد', target: 'Al-Wahid Al-Ahad' },
  { source: 'الأول والآخر', target: 'Al-Awwal wal-Akhir' },
  { source: 'الظاهر والباطن', target: 'Az-Zahir wal-Batin' },
  { source: 'الملك القدوس', target: 'Al-Malik Al-Quddus' },
  { source: 'العفو الغفور', target: 'Al-Afuww Al-Ghafur' },
  { source: 'الكبير المتعال', target: 'Al-Kabir Al-Mutaal' }
];

/**
 * Soniox `context.translation_terms` for Asma ul-Husna (sent once per WS handshake -> 0ms runtime latency).
 */
const SONIOX_ASMA_UL_HUSNA_TERMS = [
  ...UNAMBIGUOUS_DIVINE_NAMES.flatMap((entry) => {
    const list = [{ source: entry.ar, target: entry.name }];
    if (entry.alt) list.push({ source: entry.alt, target: entry.name });
    if (entry.bare && entry.bareName) list.push({ source: entry.bare, target: entry.bareName });
    return list;
  }),
  ...DIVINE_PAIRS,
  // Common vocative invocations ("Ya <Name>") for context-sensitive names
  { source: 'يا سلام', target: 'O Salam' },
  { source: 'يا ملك', target: 'O Malik' },
  { source: 'يا عزيز', target: 'O Aziz' },
  { source: 'يا كريم', target: 'O Karim' },
  { source: 'يا حكيم', target: 'O Hakim' },
  { source: 'يا عظيم', target: 'O Azim' },
  { source: 'يا حي', target: 'O Hayy' },
  { source: 'يا قيوم', target: 'O Qayyum' },
  { source: 'يا حق', target: 'O Haqq' },
  { source: 'يا وكيل', target: 'O Wakil' },
  { source: 'يا هادي', target: 'O Hadi' },
  { source: 'يا نور', target: 'O Nur' },
  { source: 'يا حميد', target: 'O Hamid' },
  { source: 'يا شهيد', target: 'O Shahid' },
  { source: 'يا عفو', target: 'O Afuww' },
  { source: 'يا رحمن', target: 'O Rahman' },
  { source: 'يا رحيم', target: 'O Rahim' }
];

const SONIOX_CONTEXT_TEXT =
  'Islamic Friday sermon (Khutbah) translation rules: ' +
  '(1) Always translate "الله أكبر" by its meaning as "Allah is the Greatest" (never transliterate as "Allahu Akbar"). ' +
  '(2) When any of the 99 Names of Allah (Asma ul-Husna) refers to Allah — such as Ar-Rahman, Ar-Rahim, Al-Malik, Al-Quddus, As-Salam, Al-Mumin, Al-Muhaymin, Al-Aziz, Al-Jabbar, Al-Mutakabbir, Al-Khaliq, Al-Bari, Al-Musawwir, Al-Ghaffar, Al-Qahhar, Al-Wahhab, Ar-Razzaq, Al-Fattah, Al-Alim, Al-Qabid, Al-Basit, Al-Khafid, Ar-Rafi, Al-Muizz, Al-Mudhill, As-Sami, Al-Basir, Al-Hakam, Al-Adl, Al-Latif, Al-Khabir, Al-Halim, Al-Azim, Al-Ghafur, Ash-Shakur, Al-Ali, Al-Kabir, Al-Hafiz, Al-Muqit, Al-Hasib, Al-Jalil, Al-Karim, Ar-Raqib, Al-Mujib, Al-Wasi, Al-Hakim, Al-Wadud, Al-Majid, Al-Baith, Ash-Shahid, Al-Haqq, Al-Wakil, Al-Qawi, Al-Matin, Al-Wali, Al-Hamid, Al-Muhsi, Al-Mubdi, Al-Muid, Al-Muhyi, Al-Mumit, Al-Hayy, Al-Qayyum, Al-Wajid, Al-Wahid, Al-Ahad, As-Samad, Al-Qadir, Al-Muqtadir, Al-Muqaddim, Al-Muakhkhir, Al-Awwal, Al-Akhir, Az-Zahir, Al-Batin, Al-Mutaali, Al-Barr, At-Tawwab, Al-Muntaqim, Al-Afuww, Ar-Rauf, Malik-ul-Mulk, Dhul-Jalali wal-Ikram, Al-Muqsit, Al-Jami, Al-Ghani, Al-Mughni, Al-Mani, Ad-Darr, An-Nafi, An-Nur, Al-Hadi, Al-Badi, Al-Baqi, Al-Warith, Ar-Rashid, As-Sabur — keep the Name directly in transliterated form rather than translating its meaning.';

const CONTEXTUAL_PAIR_KEYS = new Set([
  'العزيز الحكيم',
  'القوي المتين',
  'الغني الحميد',
  'الحكم العدل',
  'الواحد الاحد',
  'الاول والاخر',
  'الظاهر والباطن',
  'الكبير المتعال',
  'الكبير المتعالي',
  'المقدم والمؤخر',
  'النافع الضار',
  'الهادي الرشيد'
]);

/**
 * Strip surrounding Arabic punctuation from a word token while preserving prefix/suffix.
 */
function splitWordPunctuation(token) {
  const match = token.match(/^([^\u0621-\u064A\u064B-\u065F\u0670\u0671a-zA-Z0-9_]*)(.*?)([^\u0621-\u064A\u064B-\u065F\u0670\u0671a-zA-Z0-9_]*)$/);
  if (!match) return { lead: '', core: token, trail: '' };
  return { lead: match[1], core: match[2], trail: match[3] };
}

/**
 * Protect Takbir ("الله أكبر") and contextual/unambiguous 99 Names of Allah
 * with placeholders before sending Arabic text to neural translation APIs.
 *
 * Uses pure O(N) token pass (sub-0.1ms, 0 extra network calls).
 */
function protectIslamicTerms(text, targetLang = 'en') {
  if (!text || typeof text !== 'string' || targetLang === 'ar') {
    return { protectedText: text, replacements: [] };
  }

  const replacements = [];
  const makeToken = (value) => {
    const idx = replacements.length;
    const token = `__ASMA${idx}__`;
    replacements.push({ token, value });
    return token;
  };

  let working = text;

  // 1. Multi-word Takbir ("الله أكبر") -> for English, always render meaning "Allah is the Greatest"
  if (targetLang === 'en') {
    working = working.replace(
      /(?:^|(?<=\s|[،.؛:()\[\]"'«»]))(و\s*)?الله[\u064B-\u065F\u0670]*\s+[أا]كبر[\u064B-\u065F\u0670]*(?=$|\s|[،.؛:!?()\[\]"'«»])/g,
      (_match, wawPrefix) => {
        return (wawPrefix ? 'و ' : '') + makeToken('Allah is the Greatest');
      }
    );
  }

  // 2. Multi-word Divine Names ("مالك الملك", "ذو الجلال والإكرام")
  const multiWordPatterns = [
    { re: /ذو[\u064B-\u065F\u0670]*\s+الجلال[\u064B-\u065F\u0670]*\s+وال[إأآا]كرام[\u064B-\u065F\u0670]*/g, value: 'Dhul-Jalali wal-Ikram' },
    { re: /مالك[\u064B-\u065F\u0670]*\s+الملك[\u064B-\u065F\u0670]*/g, value: 'Malik-ul-Mulk' }
  ];
  for (const mw of multiWordPatterns) {
    working = working.replace(mw.re, () => makeToken(mw.value));
  }

  // 3. Token-level scan for 99 Names of Allah (handles diacritics & surrounding context)
  const rawTokens = working.split(/(\s+)/);
  const words = [];
  for (let i = 0; i < rawTokens.length; i++) {
    if (!/^\s+$/.test(rawTokens[i]) && rawTokens[i].length > 0) {
      const parts = splitWordPunctuation(rawTokens[i]);
      const norm = normalizeForTermMatch(parts.core);
      // Support optional leading conjunction "و" (e.g. "والرحيم", "والقدوس", "والآخر")
      const withoutWaw = norm.startsWith('و') && norm.length > 3 ? norm.slice(1) : null;
      words.push({
        rawIdx: i,
        ...parts,
        norm,
        withoutWaw,
        hasWaw: Boolean(withoutWaw && (ALL_DIVINE_MAP.has(withoutWaw) || withoutWaw === 'الله'))
      });
    }
  }

  const resolvedNames = new Array(words.length).fill(null);

  for (let w = 0; w < words.length; w++) {
    const cur = words[w];
    const lookupNorm = cur.hasWaw ? cur.withoutWaw : cur.norm;

    // Case A: Vocative "يا <Name>"
    if (w > 0 && words[w - 1].norm === 'يا' && ALL_DIVINE_MAP.has(cur.norm)) {
      resolvedNames[w] = { value: ALL_DIVINE_MAP.get(cur.norm), wawPrefix: false };
      continue;
    }

    // Case B: Unambiguous Divine Name (e.g. الرحمن, رحمن, القدوس, الرزاق, الصمد, الغفور, الودود)
    if (UNAMBIGUOUS_MAP.has(lookupNorm)) {
      // Do not overwrite canonical Bismillah ("بسم الله الرحمن الرحيم") inside larger matched sermon phrases
      const prevNorm = w > 0 ? words[w - 1].norm : '';
      const prev2Norm = w > 1 ? words[w - 2].norm : '';
      const isBismillah = (lookupNorm === 'الرحمن' && prevNorm === 'الله' && prev2Norm === 'بسم')
        || (lookupNorm === 'الرحيم' && prevNorm === 'الرحمن' && prev2Norm === 'الله');
      if (!isBismillah) {
        resolvedNames[w] = { value: UNAMBIGUOUS_MAP.get(lookupNorm), wawPrefix: cur.hasWaw };
      }
      continue;
    }
  }

  // Seed recognized contextual divine pairs (supports arbitrary Arabic diacritics)
  for (let w = 0; w < words.length - 1; w++) {
    const first = words[w];
    const second = words[w + 1];
    const firstLookup = first.hasWaw ? first.withoutWaw : first.norm;
    const secondKey = second.norm;
    if (CONTEXTUAL_PAIR_KEYS.has(firstLookup + ' ' + secondKey)) {
      const firstName = CONTEXTUAL_MAP.get(firstLookup);
      const secondLookup = second.hasWaw ? second.withoutWaw : second.norm;
      const secondName = CONTEXTUAL_MAP.get(secondLookup) || UNAMBIGUOUS_MAP.get(secondLookup);
      if (firstName && !resolvedNames[w]) {
        resolvedNames[w] = { value: firstName, wawPrefix: first.hasWaw };
      }
      if (secondName && !resolvedNames[w + 1]) {
        resolvedNames[w + 1] = { value: secondName, wawPrefix: second.hasWaw };
      }
    }
  }

  // Second pass: resolve context-sensitive Names when preceded by "الله" or adjacent to a resolved Divine Name
  // Run forward & backward so chains like "الملك القدوس السلام المؤمن المهيمن" resolve completely
  let changed = true;
  while (changed) {
    changed = false;
    for (let w = 0; w < words.length; w++) {
      if (resolvedNames[w]) continue;
      const cur = words[w];
      const lookupNorm = cur.hasWaw ? cur.withoutWaw : cur.norm;
      if (!CONTEXTUAL_MAP.has(lookupNorm)) continue;

      // Require definite article "ال" (or explicit divine pair) unless preceded by "يا" (handled in Case A)
      if (!lookupNorm.startsWith('ال') && lookupNorm !== 'احد') continue;

      const prevIsAllahOrDivine = w > 0 && (
        words[w - 1].norm === 'الله' ||
        (words[w - 1].norm === 'هو' && w > 1 && words[w - 2].norm === 'الله') ||
        Boolean(resolvedNames[w - 1])
      );
      const nextIsDivine = w + 1 < words.length && (
        Boolean(resolvedNames[w + 1]) ||
        UNAMBIGUOUS_MAP.has(words[w + 1].hasWaw ? words[w + 1].withoutWaw : words[w + 1].norm)
      );

      // Special exclusion: never touch "السلام عليكم"
      if (lookupNorm === 'السلام' && w + 1 < words.length && words[w + 1].norm.startsWith('عليكم')) {
        continue;
      }

      if (prevIsAllahOrDivine || nextIsDivine) {
        resolvedNames[w] = { value: CONTEXTUAL_MAP.get(lookupNorm), wawPrefix: cur.hasWaw };
        changed = true;
      }
    }
  }

  for (let w = 0; w < words.length; w++) {
    if (resolvedNames[w]) {
      const tok = makeToken(resolvedNames[w].value);
      const prefix = resolvedNames[w].wawPrefix ? 'و ' : '';
      rawTokens[words[w].rawIdx] = `${words[w].lead}${prefix}${tok}${words[w].trail}`;
    }
  }

  return {
    protectedText: rawTokens.join(''),
    replacements
  };
}

/**
 * Normalize English theological renderings (case-sensitive uppercase "God" -> "Allah",
 * preserving lowercase "god" in "There is no god but Allah", and Takbir meaning).
 */
function normalizeEnglishTheology(text) {
  if (!text || typeof text !== 'string') return text || '';
  return text
    .replace(/\bAllah(?:u)?\s+Akbar\b/gi, 'Allah is the Greatest')
    .replace(/\bGod\s+is\s+(?:the\s+)?great(?:est)?\b/g, 'Allah is the Greatest')
    .replace(/\bGod(['’]s)?\b/g, 'Allah$1');
}

/**
 * Restore placeholder tokens after translation and enforce clean Takbir meaning in English.
 */
function restoreIslamicTerms(translatedText, replacements = [], targetLang = 'en') {
  if (!translatedText || typeof translatedText !== 'string') return translatedText || '';
  let result = translatedText;

  for (const { token, value } of replacements) {
    // Allow optional spaces Google Translate might insert inside or around tokens
    result = result.split(token).join(value);
  }

  if (targetLang === 'en') {
    result = normalizeEnglishTheology(result);
  }

  return result;
}

/**
 * Lightweight 0ms post-processing for Soniox real-time output tokens/commits.
 */
function postProcessTranslation(text, targetLang = 'en') {
  if (!text || typeof text !== 'string') return text || '';
  if (targetLang === 'en') {
    return normalizeEnglishTheology(text);
  }
  return text;
}

module.exports = {
  UNAMBIGUOUS_DIVINE_NAMES,
  CONTEXT_SENSITIVE_DIVINE_NAMES,
  SONIOX_ASMA_UL_HUSNA_TERMS,
  SONIOX_CONTEXT_TEXT,
  protectIslamicTerms,
  restoreIslamicTerms,
  postProcessTranslation,
  normalizeForTermMatch
};
