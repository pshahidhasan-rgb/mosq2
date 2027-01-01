/**
 * Localized Scripture Naming & Formatting across all 11 NoorPath Languages:
 *   en, ar, ur, bn, tr, uz, fr, zh, zh-TW, id, so
 *
 * Provides localized Surah names (all 114), all 6 Kutub al-Sittah Hadith book names,
 * and scholarly authenticity grade labels for both Smart TV displays and Mobile cards.
 */

'use strict';

const SUPPORTED_LANGS = ['en', 'ar', 'ur', 'bn', 'tr', 'uz', 'fr', 'zh', 'zh-TW', 'id', 'so'];

// All 114 Surahs: [arabicName, englishTranslit, turkishName, zhSimplified, zhTraditional]
const SURAH_TABLE = [
  null, // 1-indexed
  ['الفاتحة', 'Al-Fatihah', 'Fatiha', '开端章', '開端章'],
  ['البقرة', 'Al-Baqarah', 'Bakara', '黄牛章', '黃牛章'],
  ['آل عمران', "Ali 'Imran", 'Âl-i İmrân', '仪姆兰的家属章', '儀姆蘭的家屬章'],
  ['النساء', 'An-Nisa', 'Nisa', '妇女章', '婦女章'],
  ['المائدة', "Al-Ma'idah", 'Mâide', '筵席章', '筵席章'],
  ['الأنعام', "Al-An'am", 'En‘âm', '牲畜章', '牲畜章'],
  ['الأعراف', "Al-A'raf", 'A‘râf', '高处章', '高處章'],
  ['الأنفال', 'Al-Anfal', 'Enfâl', '战利品章', '戰利品章'],
  ['التوبة', 'At-Tawbah', 'Tevbe', '忏悔章', '懺悔章'],
  ['يونس', 'Yunus', 'Yunus', '优努斯章', '優努斯章'],
  ['هود', 'Hud', 'Hûd', '呼德章', '呼德章'],
  ['يوسف', 'Yusuf', 'Yusuf', '优素福章', '優素福章'],
  ['الرعد', "Ar-Ra'd", 'Ra‘d', '雷霆章', '雷霆章'],
  ['إبراهيم', 'Ibrahim', 'İbrahim', '易卜拉欣章', '易卜拉欣章'],
  ['الحجر', 'Al-Hijr', 'Hicr', '石谷章', '石谷章'],
  ['النحل', 'An-Nahl', 'Nahl', '蜜蜂章', '蜜蜂章'],
  ['الإسراء', 'Al-Isra', 'İsrâ', '夜行章', '夜行章'],
  ['الكهف', 'Al-Kahf', 'Kehf', '山洞章', '山洞章'],
  ['مريم', 'Maryam', 'Meryem', '麦尔彦章', '麥爾彥章'],
  ['طه', 'Ta-Ha', 'Tâhâ', '塔哈章', '塔哈章'],
  ['الأنبياء', 'Al-Anbiya', 'Enbiyâ', '众先知章', '眾先知章'],
  ['الحج', 'Al-Hajj', 'Hac', '朝觐章', '朝覲章'],
  ['المؤمنون', "Al-Mu'minun", 'Mü’minûn', '信士章', '信士章'],
  ['النور', 'An-Nur', 'Nûr', '光明章', '光明章'],
  ['الفرقان', 'Al-Furqan', 'Furkân', '准则章', '準則章'],
  ['الشعراء', "Ash-Shu'ara", 'Şuarâ', '众诗人章', '眾詩人章'],
  ['النمل', 'An-Naml', 'Neml', '蚂蚁章', '螞蟻章'],
  ['القصص', 'Al-Qasas', 'Kasas', '故事章', '故事章'],
  ['العنكبوت', "Al-'Ankabut", 'Ankebût', '蜘蛛章', '蜘蛛章'],
  ['الروم', 'Ar-Rum', 'Rûm', '罗马人章', '羅馬人章'],
  ['لقمان', 'Luqman', 'Lokmân', '鲁格曼章', '魯格曼章'],
  ['السجدة', 'As-Sajdah', 'Secde', '叩头章', '叩頭章'],
  ['الأحزاب', 'Al-Ahzab', 'Ahzâb', '同盟军章', '同盟軍章'],
  ['سبأ', 'Saba', 'Sebe’', '赛伯邑章', '賽伯邑章'],
  ['فاطر', 'Fatir', 'Fâtır', '创造者章', '創造者章'],
  ['يس', 'Ya-Sin', 'Yâsîn', '雅辛章', '雅辛章'],
  ['الصافات', 'As-Saffat', 'Sâffât', '列班者章', '列班者章'],
  ['ص', 'Sad', 'Sâd', '萨德章', '薩德章'],
  ['الزمر', 'Az-Zumar', 'Zümer', '队伍章', '隊伍章'],
  ['غافر', 'Ghafir', 'Mü’min', '赦宥者章', '赦宥者章'],
  ['فصلت', 'Fussilat', 'Fussilet', '奉绥来特章', '奉綏來特章'],
  ['الشورى', 'Ash-Shura', 'Şûrâ', '协商章', '協商章'],
  ['الزخرف', 'Az-Zukhruf', 'Zuhruf', '金饰章', '金飾章'],
  ['الدخان', 'Ad-Dukhan', 'Duhân', '烟雾章', '煙霧章'],
  ['الجاثية', 'Al-Jathiyah', 'Câsiye', '屈膝章', '屈膝章'],
  ['الأحقاف', 'Al-Ahqaf', 'Ahkâf', '沙丘章', '沙丘章'],
  ['محمد', 'Muhammad', 'Muhammed', '穆罕默德章', '穆罕默德章'],
  ['الفتح', 'Al-Fath', 'Fetih', '胜利章', '勝利章'],
  ['الحجرات', 'Al-Hujurat', 'Hucurât', '寝室章', '寢室章'],
  ['ق', 'Qaf', 'Kâf', '嘎弗章', '嘎弗章'],
  ['الذاريات', 'Adh-Dhariyat', 'Zâriyât', '播种者章', '播種者章'],
  ['الطور', 'At-Tur', 'Tûr', '山岳章', '山岳章'],
  ['النجم', 'An-Najm', 'Necm', '星宿章', '星宿章'],
  ['القمر', 'Al-Qamar', 'Kamer', '月亮章', '月亮章'],
  ['الرحمن', 'Ar-Rahman', 'Rahmân', '至仁主章', '至仁主章'],
  ['الواقعة', "Al-Waqi'ah", 'Vâkıa', '大事章', '大事章'],
  ['الحديد', 'Al-Hadid', 'Hadîd', '铁章', '鐵章'],
  ['المجادلة', 'Al-Mujadila', 'Mücâdele', '辩诉者章', '辯訴者章'],
  ['الحشر', 'Al-Hashr', 'Haşr', '放逐章', '放逐章'],
  ['الممتحنة', 'Al-Mumtahanah', 'Mümtehine', '受考验的妇人章', '受考驗的婦人章'],
  ['الصف', 'As-Saff', 'Saf', '列阵章', '列陣章'],
  ['الجمعة', "Al-Jumu'ah", 'Cuma', '聚礼章', '聚禮章'],
  ['المنافقون', 'Al-Munafiqun', 'Münâfikûn', '伪信者章', '偽信者章'],
  ['التغابن', 'At-Taghabun', 'Tegâbün', '相欺章', '相欺章'],
  ['الطلاق', 'At-Talaq', 'Talâk', '离婚章', '離婚章'],
  ['التحريم', 'At-Tahrim', 'Tahrîm', '禁戒章', '禁戒章'],
  ['الملك', 'Al-Mulk', 'Mülk', '国权章', '國權章'],
  ['القلم', 'Al-Qalam', 'Kalem', '笔章', '筆章'],
  ['الحاقة', 'Al-Haqqah', 'Hâkka', '真灾章', '真災章'],
  ['المعارج', "Al-Ma'arij", 'Meâric', '天梯章', '天梯章'],
  ['نوح', 'Nuh', 'Nûh', '努哈章', '努哈章'],
  ['الجن', 'Al-Jinn', 'Cin', '精灵章', '精靈章'],
  ['المزمل', 'Al-Muzzammil', 'Müzzemmil', '披衣的人章', '披衣的人章'],
  ['المدثر', 'Al-Muddaththir', 'Müddessir', '盖被的人章', '蓋被的人章'],
  ['القيامة', 'Al-Qiyamah', 'Kıyâmet', '复活章', '復活章'],
  ['الإنسان', 'Al-Insan', 'İnsân', '人章', '人章'],
  ['المرسلات', 'Al-Mursalat', 'Mürselât', '天使章', '天使章'],
  ['النبأ', 'An-Naba', 'Nebe’', '消息章', '消息章'],
  ['النازعات', "An-Nazi'at", 'Nâziât', '急掣的章', '急掣的章'],
  ['عبس', 'Abasa', 'Abese', '皱眉章', '皺眉章'],
  ['التكوير', 'At-Takwir', 'Tekvîr', '黯黮章', '黯黮章'],
  ['الانفطار', 'Al-Infitar', 'İnfitâr', '破裂章', '破裂章'],
  ['المطففين', 'Al-Mutaffifin', 'Mutaffifîn', '称量不公章', '稱量不公章'],
  ['الانشقاق', 'Al-Inshiqaq', 'İnşikâk', '绽裂章', '綻裂章'],
  ['البروج', 'Al-Buruj', 'Burûc', '十二宫章', '十二宮章'],
  ['الطارق', 'At-Tariq', 'Târık', '启明星章', '啟明星章'],
  ['الأعلى', "Al-A'la", 'A‘lâ', '至尊章', '至尊章'],
  ['الغاشية', 'Al-Ghashiyah', 'Gâşiye', '大灾章', '大災章'],
  ['الفجر', 'Al-Fajr', 'Fecr', '黎明章', '黎明章'],
  ['البلد', 'Al-Balad', 'Beled', '地方章', '地方章'],
  ['الشمس', 'Ash-Shams', 'Şems', '太阳章', '太陽章'],
  ['الليل', 'Al-Layl', 'Leyl', '黑夜章', '黑夜章'],
  ['الضحى', 'Ad-Duhaa', 'Duhâ', '上午章', '上午章'],
  ['الشرح', 'Ash-Sharh', 'İnşirâh', '开拓章', '開拓章'],
  ['التين', 'At-Tin', 'Tîn', '无花果章', '無花果章'],
  ['العلق', "Al-'Alaq", 'Alak', '血块章', '血塊章'],
  ['القدر', 'Al-Qadr', 'Kadir', '高贵章', '高貴章'],
  ['البينة', 'Al-Bayyinah', 'Beyyine', '明证章', '明證章'],
  ['الزلزلة', 'Az-Zalzalah', 'Zilzâl', '地震章', '地震章'],
  ['العاديات', "Al-'Adiyat", 'Âdiyât', '奔驰的马队章', '奔馳的馬隊章'],
  ['القارعة', "Al-Qari'ah", 'Kâria', '大难章', '大難章'],
  ['التكاثر', 'At-Takathur', 'Tekâsür', '竞赛富庶章', '競賽富庶章'],
  ['العصر', "Al-'Asr", 'Asr', '时光章', '時光章'],
  ['الهمزة', 'Al-Humazah', 'Hümeze', '诽谤者章', '誹謗者章'],
  ['الفيل', 'Al-Fil', 'Fîl', '象章', '象章'],
  ['قريش', 'Quraysh', 'Kureyş', '古莱什章', '古萊什章'],
  ['الماعون', "Al-Ma'un", 'Mâûn', '什物章', '什物章'],
  ['الكوثر', 'Al-Kawthar', 'Kevser', '多福章', '多福章'],
  ['الكافرون', 'Al-Kafirun', 'Kâfirûn', '不信道的人们章', '不信道的人們章'],
  ['النصر', 'An-Nasr', 'Nasr', '援助章', '援助章'],
  ['المسد', 'Al-Masad', 'Tebbet', '火焰章', '火焰章'],
  ['الإخلاص', 'Al-Ikhlas', 'İhlâs', '忠诚章', '忠誠章'],
  ['الفلق', 'Al-Falaq', 'Felak', '曙光章', '曙光章'],
  ['الناس', 'An-Nas', 'Nâs', '世人章', '世人章']
];

const HADITH_BOOK_NAMES = {
  bukhari: {
    en: 'Sahih al-Bukhari',
    ar: 'صحيح البخاري',
    ur: 'صحیح بخاری',
    bn: 'সহীহ বুখারী',
    tr: 'Sahih-i Buhârî',
    uz: 'Sahihi Buxoriy',
    fr: 'Sahih al-Boukhari',
    zh: '布哈里圣训实录',
    'zh-TW': '布哈里聖訓實錄',
    id: 'Shahih Al-Bukhari',
    so: 'Saxiixul Bukhaari'
  },
  muslim: {
    en: 'Sahih Muslim',
    ar: 'صحيح مسلم',
    ur: 'صحیح مسلم',
    bn: 'সহীহ মুসলিম',
    tr: 'Sahih-i Müslim',
    uz: 'Sahihi Muslim',
    fr: 'Sahih Mouslim',
    zh: '穆斯林圣训实录',
    'zh-TW': '穆斯林聖訓實錄',
    id: 'Shahih Muslim',
    so: 'Saxiix Muslim'
  },
  abudawud: {
    en: 'Sunan Abi Dawud',
    ar: 'سنن أبي داود',
    ur: 'سنن ابی داؤد',
    bn: 'সুনান আবু দাউদ',
    tr: 'Sünen-i Ebû Dâvûd',
    uz: 'Sunani Abu Dovud',
    fr: 'Sounan Abou Daoud',
    zh: '艾布·达伍德圣训集',
    'zh-TW': '艾布·達伍德聖訓集',
    id: 'Sunan Abu Dawud',
    so: 'Sunan Abuu Daa’uud'
  },
  tirmidhi: {
    en: "Jami' at-Tirmidhi",
    ar: 'جامع الترمذي',
    ur: 'جامع ترمذی',
    bn: 'জামি আত-তিরমিযী',
    tr: 'Sünen-i Tirmizî',
    uz: 'Sunani Termiziy',
    fr: 'Jami at-Tirmidhi',
    zh: '提尔密济圣训集',
    'zh-TW': '提爾密濟聖訓集',
    id: 'Jami At-Tirmidzi',
    so: 'Jaamic At-Tirmidi'
  },
  nasai: {
    en: "Sunan an-Nasa'i",
    ar: 'سنن النسائي',
    ur: 'سنن نسائی',
    bn: 'সুনান আন-নাসাঈ',
    tr: 'Sünen-i Nesâî',
    uz: 'Sunani Nasoiy',
    fr: "Sounan an-Nasa'i",
    zh: '奈萨仪圣训集',
    'zh-TW': '奈薩儀聖訓集',
    id: "Sunan An-Nasa'i",
    so: "Sunan An-Nasaa'i"
  },
  ibnmajah: {
    en: 'Sunan Ibn Majah',
    ar: 'سنن ابن ماجه',
    ur: 'سنن ابن ماجہ',
    bn: 'সুনান ইবনে মাজাহ',
    tr: 'Sünen-i İbn Mâce',
    uz: 'Sunani Ibn Moja',
    fr: 'Sounan Ibn Maja',
    zh: '伊本·马哲圣训集',
    'zh-TW': '伊本·馬哲聖訓集',
    id: 'Sunan Ibnu Majah',
    so: 'Sunan Ibnu Maajah'
  },
  ahmad: {
    en: 'Musnad Ahmad',
    ar: 'مسند أحمد',
    ur: 'مسند احمد',
    bn: 'মুসনাদ আহমাদ',
    tr: 'Müsned-i Ahmed',
    uz: 'Musnadi Ahmad',
    fr: 'Mousnad Ahmad',
    zh: '艾哈迈德圣训集',
    'zh-TW': '艾哈邁德聖訓集',
    id: 'Musnad Ahmad',
    so: 'Musnad Axmed'
  },
  malik: {
    en: 'Muwatta Malik',
    ar: 'موطأ مالك',
    ur: 'موطا امام مالک',
    bn: 'মুয়াত্তা মালিক',
    tr: 'Muvatta',
    uz: 'Muvatto Molik',
    fr: 'Mouwatta Malik',
    zh: '马立克圣训集',
    'zh-TW': '馬立克聖訓集',
    id: 'Muwatha Malik',
    so: 'Muwada Maalik'
  },
  darimi: {
    en: 'Sunan ad-Darimi',
    ar: 'سنن الدارمي',
    ur: 'سنن دارمی',
    bn: 'সুনান আদ-দারিমী',
    tr: 'Sünen-i Dârimî',
    uz: 'Sunani Dorimiy',
    fr: 'Sounan ad-Darimi',
    zh: '达里米圣训集',
    'zh-TW': '達里米聖訓集',
    id: 'Sunan Ad-Darimi',
    so: 'Sunan Ad-Daarimi'
  },
  ibnhibban: {
    en: 'Sahih Ibn Hibban',
    ar: 'صحيح ابن حبان',
    ur: 'صحیح ابن حبان',
    bn: 'সহীহ ইবনে হিব্বান',
    tr: 'Sahih-i İbn Hibbân',
    uz: 'Sahihi Ibn Hibbon',
    fr: 'Sahih Ibn Hibban',
    zh: '伊本·希班圣训集',
    'zh-TW': '伊本·希班聖訓集',
    id: 'Shahih Ibnu Hibban',
    so: 'Saxiix Ibnu Xibbaan'
  },
  hakim: {
    en: 'Al-Mustadrak (Al-Hakim)',
    ar: 'المستدرك للحاكم',
    ur: 'المستدرک للحاکم',
    bn: 'আল-মুস্তাদরাক (হাকিম)',
    tr: 'el-Müstedrek (Hâkim)',
    uz: 'Al-Mustadrak (Hokim)',
    fr: 'Al-Moustadrak (Al-Hakim)',
    zh: '哈基姆圣训补遗',
    'zh-TW': '哈基姆聖訓補遺',
    id: 'Al-Mustadrak (Al-Hakim)',
    so: 'Al-Mustadrak (Al-Xaakim)'
  }
};

const GRADE_LABELS = {
  sahih: {
    en: 'Sahih',
    ar: 'صحيح',
    ur: 'صحیح',
    bn: 'সহীহ',
    tr: 'Sahih',
    uz: 'Sahih',
    fr: 'Authentique',
    zh: '健全',
    'zh-TW': '健全',
    id: 'Shahih',
    so: 'Saxiix'
  },
  hasan: {
    en: 'Hasan',
    ar: 'حسن',
    ur: 'حسن',
    bn: 'হাসান',
    tr: 'Hasen',
    uz: 'Hasan',
    fr: 'Bon',
    zh: '优良',
    'zh-TW': '優良',
    id: 'Hasan',
    so: 'Xasan'
  }
};

function formatQuranReference(surahNumber, ayahStart, lang = 'en', ayahEnd = null) {
  const s = Number(surahNumber);
  const start = Number(ayahStart);
  const end = (ayahEnd !== null && ayahEnd !== undefined && Number(ayahEnd) > start) ? Number(ayahEnd) : null;
  const verseRange = end ? `${start}–${end}` : `${start}`;
  const isRange = Boolean(end);

  const row = SURAH_TABLE[s];
  if (!row) {
    return `Quran, Ayah ${verseRange}`;
  }
  const [arName, enName, trName, zhName, zhTwName] = row;
  switch (lang) {
    case 'ar':
      return `سورة ${arName}، آية ${verseRange}`;
    case 'ur':
      return `سورۃ ${arName}، آیت ${verseRange}`;
    case 'bn':
      return `সূরা ${enName}, আয়াত ${verseRange}`;
    case 'tr':
      return `${trName} Suresi, Ayet ${verseRange}`;
    case 'uz':
      return `${trName} surasi, ${verseRange}-oyat`;
    case 'fr':
      return `Sourate ${enName}, ${isRange ? 'versets' : 'verset'} ${verseRange}`;
    case 'zh':
      return `古兰经 ${zhName} 第${verseRange}节`;
    case 'zh-TW':
      return `古蘭經 ${zhTwName} 第${verseRange}節`;
    case 'id':
      return `Surah ${enName}, Ayat ${verseRange}`;
    case 'so':
      return `Suuradda ${enName}, ${isRange ? 'Aayadaha' : 'Aayadda'} ${verseRange}`;
    case 'en':
    default:
      return `Surah ${enName}, Ayah ${verseRange}`;
  }
}

function formatHadithReference(bookKey, number, grade, lang = 'en', bookTitle = null) {
  const bookMap = HADITH_BOOK_NAMES[bookKey];
  const bookLabel = bookMap
    ? (bookMap[lang] || bookMap.en)
    : (bookTitle || bookKey || 'Hadith');
  const numPart = number !== undefined && number !== null && String(number).trim() !== ''
    ? ` #${number}`
    : '';
  const gradeKey = (grade === 'sahih' || grade === 'hasan') ? grade : null;
  const gradeLabel = gradeKey && GRADE_LABELS[gradeKey]
    ? (GRADE_LABELS[gradeKey][lang] || GRADE_LABELS[gradeKey].en)
    : '';
  return gradeLabel ? `${bookLabel}${numPart} • ${gradeLabel}` : `${bookLabel}${numPart}`;
}

function buildLocalizedReferenceLabels(ref) {
  const labels = {};
  if (!ref) return labels;
  for (const lang of SUPPORTED_LANGS) {
    if (ref.kind === 'quran') {
      labels[lang] = formatQuranReference(ref.surah, ref.ayah, lang, ref.ayahEnd || null);
    } else if (ref.kind === 'hadith') {
      labels[lang] = formatHadithReference(ref.book, ref.number, ref.grade, lang, ref.bookTitle || null);
    }
  }
  return labels;
}

// All 114 Surah names in Bengali (Bangla) for clean native UI localization
const SURAH_BN_NAMES = [
  null,
  'আল-ফাতিহা', 'আল-বাকারা', 'আলে ইমরান', 'আন-নিসা', 'আল-মায়িদাহ', 'আল-আনআম', 'আল-আরাফ', 'আল-আনফাল', 'আত-তাওবাহ', 'ইউনুস',
  'হুদ', 'ইউসুফ', 'আর-রাদ', 'ইবরাহিম', 'আল-হিজর', 'আন-নাহল', 'আল-ইসরা', 'আল-কাহফ', 'মারিয়াম', 'ত্বা-হা',
  'আল-আম্বিয়া', 'আল-হাজ্জ', 'আল-মুমিনুন', 'আন-নূর', 'আল-ফুরকান', 'আশ-শুআরা', 'আন-নামল', 'আল-কাসাস', 'আল-আনকাবুত', 'আর-রূম',
  'লুকমান', 'আস-সাজদাহ', 'আল-আহযাব', 'সাবা', 'ফাতির', 'ইয়াসিন', 'আস-সাফফাত', 'সোয়াদ', 'আয-যুমার', 'গাফির',
  'ফুসসিলাত', 'আশ-শূরা', 'আয-যুখরুফ', 'আদ-দুখান', 'আল-জাসিয়াহ', 'আল-আহকাফ', 'মুহাম্মাদ', 'আল-ফাতহ', 'আল-হুজুরাত', 'ক্বাফ',
  'আয-যারিয়াত', 'আত-তূর', 'আন-নাজম', 'আল-ক্বামার', 'আর-রাহমান', 'আল-ওয়াকিয়াহ', 'আল-হাদিদ', 'আল-মুজাদিলাহ', 'আল-হাশর', 'আল-মুমতাহিনাহ',
  'আস-সাফ', 'আল-জুমুআহ', 'আল-মুনাফিকুন', 'আত-তাগাবুন', 'আত-তালাক', 'আত-তাহরিম', 'আল-মুলক', 'আল-ক্বালাম', 'আল-হাক্কাহ', 'আল-মাআরিজ',
  'নূহ', 'আল-জিন', 'আল-মুযযাম্মিল', 'আল-মুদ্দাসসির', 'আল-ক্বিয়ামাহ', 'আল-ইনসান', 'আল-মুরসালাত', 'আন-নাবা', 'আন-নাযিয়াত', 'আবাসা',
  'আত-তাকভির', 'আল-ইনফিতার', 'আল-মুতাফফিফিন', 'আল-ইনশিকাক', 'আল-বুরূজ', 'আত-তারিক', 'আল-আলা', 'আল-গাশিয়াহ', 'আল-ফাজর', 'আল-বালাদ',
  'আশ-শামস', 'আল-লাইল', 'আদ-দুহা', 'আশ-শারহ', 'আত-তিন', 'আল-আলাক', 'আল-ক্বদর', 'আল-বাইয়্যিনাহ', 'আয-যালযালাহ', 'আল-আদিয়াত',
  'আল-ক্বারিআহ', 'আত-তাকাসুর', 'আল-আসর', 'আল-হুমাযাহ', 'আল-ফিল', 'কুরাইশ', 'আল-মাউন', 'আল-কাওসার', 'আল-কাফিরুন', 'আন-নাসর',
  'আল-মাসাদ', 'আল-ইখলাস', 'আল-ফালাক', 'আন-নাস'
];

const EXTRA_HADITH_BOOK_NAMES = {
  nawawi40: {
    en: '40 Hadith an-Nawawi', ar: 'الأربعون النووية', ur: 'اربعین نووی', bn: 'চল্লিশ হাদিস (নববী)',
    tr: 'Nevevî’nin Kırk Hadisi', uz: 'Imom Navaviy 40 hadisi', fr: 'Les 40 Hadiths de Nawawi',
    zh: '脑威四十段圣训', 'zh-TW': '腦威四十段聖訓', id: 'Arba’in Nawawi', so: 'Afartanka Xadiis ee Nawawi'
  },
  riyad: {
    en: 'Riyad as-Salihin', ar: 'رياض الصالحين', ur: 'ریاض الصالحین', bn: 'রিয়াদুস সালেহীন',
    tr: 'Riyâzü’s-Sâlihîn', uz: 'Riyozus solihin', fr: 'Les Jardins des Vertueux',
    zh: '清廉者的花园', 'zh-TW': '清廉者的花園', id: 'Riyadhus Shalihin', so: 'Riyaadus Saalixiin'
  },
  hisn: {
    en: 'Hisn al-Muslim', ar: 'حصن المسلم', ur: 'حصن المسلم', bn: 'হিসনুল মুসলিম (দোয়া)',
    tr: 'Hısnü’l-Müslim', uz: 'Hisnul Muslim', fr: 'La Citadelle du Musulman',
    zh: '穆斯林的堡垒', 'zh-TW': '穆斯林的堡壘', id: 'Hisnul Muslim', so: 'Xisnul Muslim'
  }
};

function getSurahBengaliName(surahNumber) {
  return SURAH_BN_NAMES[Number(surahNumber)] || getSurahEnglishName(surahNumber);
}

function getSurahEnglishName(surahNumber) {
  const row = SURAH_TABLE[Number(surahNumber)];
  return row ? row[1] : `Surah ${surahNumber}`;
}

function getSurahArabicName(surahNumber) {
  const row = SURAH_TABLE[Number(surahNumber)];
  return row ? row[0] : '';
}

function getHadithBookName(bookKey, lang = 'en') {
  const bookMap = HADITH_BOOK_NAMES[bookKey] || EXTRA_HADITH_BOOK_NAMES[bookKey];
  if (!bookMap) return bookKey || 'Hadith';
  return bookMap[lang] || bookMap.en;
}

module.exports = {
  SUPPORTED_LANGS,
  SURAH_TABLE,
  SURAH_BN_NAMES,
  HADITH_BOOK_NAMES,
  EXTRA_HADITH_BOOK_NAMES,
  GRADE_LABELS,
  formatQuranReference,
  formatHadithReference,
  buildLocalizedReferenceLabels,
  getSurahEnglishName,
  getSurahArabicName,
  getSurahBengaliName,
  getHadithBookName
};
