#!/usr/bin/env node
/**
 * Builds the local canonical scripture corpus for Mishkah AI:
 *  1. data/scripture/quran.json       — All 6,236 Quran Ayahs (Uthmani Arabic + normalized Arabic + Sahih International English)
 *  2. data/scripture/hadith_sittah.json — All 6 canonical Hadith books (Kutub al-Sittah: Bukhari, Muslim, Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah)
 *                                         with Arabic, English, extracted Matn, and scholarly authenticity grade.
 *
 * Run once during setup or VPS deployment:
 *   node scripts/build_scripture_corpus.js
 */

'use strict';

const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'data', 'scripture');
const QURAN_OUT = path.join(OUT_DIR, 'quran.json');
const HADITH_OUT = path.join(OUT_DIR, 'hadith_sittah.json');

const HADITH_BOOKS = [
  { key: 'bukhari', defaultGrade: 'sahih' },
  { key: 'muslim', defaultGrade: 'sahih' },
  { key: 'abudawud', defaultGrade: null },
  { key: 'tirmidhi', defaultGrade: null },
  { key: 'nasai', defaultGrade: null },
  { key: 'ibnmajah', defaultGrade: null }
];

function normalizeArabic(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FF0-9\s]/g, ' ')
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

function extractArabicMatn(rawArabic) {
  const norm = normalizeArabic(rawArabic);
  if (!norm) return '';
  // Look for the prophetic attribution marker and take the spoken matn right after it
  const patterns = [
    /(?:رسول الله|النبي)\s+(?:صلي الله عليه وسلم\s+)?(?:يقول|قال)\s+(.{12,})$/,
    /صلي الله عليه وسلم\s+(?:يقول|قال|انه قال)\s+(.{12,})$/,
    /صلي الله عليه وسلم\s+(.{15,})$/
  ];
  for (const rx of patterns) {
    const m = norm.match(rx);
    if (m && m[1] && m[1].trim().length >= 12) {
      return m[1].trim();
    }
  }
  return norm;
}

function extractEnglishMatn(rawEnglish) {
  if (!rawEnglish) return '';
  let text = String(rawEnglish).trim();
  // Remove leading "Narrated X:" or "It was narrated that X said:" narrator wrappers
  const quoted = text.match(/["“]([^"”]{18,})["”]/);
  if (quoted && quoted[1]) {
    return normalizeEnglish(quoted[1]);
  }
  text = text.replace(/^(?:narrated|it was narrated (?:from|that)|on the authority of)[^:]{3,160}:\s*/i, '');
  text = text.replace(/^.*?(?:messenger of allah|prophet)\s*(?:\([^)]*\)|ﷺ)?\s*(?:said|used to say|declared)\s*[:,]?\s*/i, '');
  return normalizeEnglish(text);
}

function resolveHadithGrade(bookKey, defaultGrade, gradesArr) {
  if (defaultGrade) return defaultGrade;
  if (!Array.isArray(gradesArr) || gradesArr.length === 0) return 'unknown';

  // Prefer Al-Albani -> Zubair Ali Zai -> Shuaib Al Arnaut -> first available
  const priority = ['al-albani', 'zubair ali zai', 'shuaib al arnaut'];
  const sorted = gradesArr.slice().sort((a, b) => {
    const an = String((a && a.name) || '').toLowerCase();
    const bn = String((b && b.name) || '').toLowerCase();
    const ai = priority.findIndex(p => an.includes(p));
    const bi = priority.findIndex(p => bn.includes(p));
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  for (const entry of sorted) {
    const g = String((entry && entry.grade) || '').toLowerCase();
    if (!g) continue;
    if (g.includes('mawdu') || g.includes('fabricated')) return 'daif';
    if (g.includes('daif') || g.includes("da'if") || g.includes('weak') || g.includes('munkar')) return 'daif';
    if (g.includes('sahih')) return 'sahih';
    if (g.includes('hasan')) return 'hasan';
  }
  return 'unknown';
}

async function fetchJsonWithRetry(url, attempts = 3) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await new Promise(r => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

async function buildQuranCorpus() {
  console.log('[Corpus] Downloading complete 6,236-Ayah Quran (Uthmani + Simple + Sahih International)...');
  const [uthmaniRes, simpleRes, enRes] = await Promise.all([
    fetchJsonWithRetry('https://api.alquran.cloud/v1/quran/quran-uthmani'),
    fetchJsonWithRetry('https://api.alquran.cloud/v1/quran/quran-simple-clean'),
    fetchJsonWithRetry('https://api.alquran.cloud/v1/quran/en.sahih')
  ]);

  const uthSurahs = (uthmaniRes && uthmaniRes.data && uthmaniRes.data.surahs) || [];
  const smpSurahs = (simpleRes && simpleRes.data && simpleRes.data.surahs) || [];
  const enSurahs = (enRes && enRes.data && enRes.data.surahs) || [];

  if (uthSurahs.length !== 114 || smpSurahs.length !== 114 || enSurahs.length !== 114) {
    throw new Error(`Expected 114 surahs, got ${uthSurahs.length}/${smpSurahs.length}/${enSurahs.length}`);
  }

  const verses = [];
  for (let sIdx = 0; sIdx < 114; sIdx++) {
    const uSurah = uthSurahs[sIdx];
    const sSurah = smpSurahs[sIdx];
    const eSurah = enSurahs[sIdx];
    const surahNumber = uSurah.number;

    for (let aIdx = 0; aIdx < uSurah.ayahs.length; aIdx++) {
      const uAyah = uSurah.ayahs[aIdx];
      const sAyah = sSurah.ayahs[aIdx];
      const eAyah = eSurah.ayahs[aIdx];
      let simpleText = (sAyah && sAyah.text) || uAyah.text || '';
      // Strip prepended Bismillah on Ayah 1 of surahs other than Al-Fatihah (1) and At-Tawbah (9)
      if (surahNumber !== 1 && surahNumber !== 9 && uAyah.numberInSurah === 1) {
        simpleText = simpleText.replace(/^بسم الله الرحمن الرحيم\s+/, '');
      }
      verses.push({
        s: surahNumber,
        a: uAyah.numberInSurah,
        ar: uAyah.text,
        nAr: normalizeArabic(simpleText),
        en: (eAyah && eAyah.text) || '',
        nEn: normalizeEnglish((eAyah && eAyah.text) || '')
      });
    }
  }

  fs.writeFileSync(QURAN_OUT, JSON.stringify({ version: 1, count: verses.length, verses }), 'utf8');
  const mb = (fs.statSync(QURAN_OUT).size / (1024 * 1024)).toFixed(2);
  console.log(`[Corpus] Saved ${verses.length} Quran Ayahs -> ${QURAN_OUT} (${mb} MB)`);
}

async function buildHadithCorpus() {
  console.log('[Corpus] Downloading all 6 canonical Hadith books (Kutub al-Sittah)...');
  const hadiths = [];

  for (const book of HADITH_BOOKS) {
    const arUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${book.key}1.min.json`;
    const enUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-${book.key}.min.json`;
    const [arJson, enJson] = await Promise.all([
      fetchJsonWithRetry(arUrl),
      fetchJsonWithRetry(enUrl)
    ]);

    const arList = (arJson && arJson.hadiths) || [];
    const enList = (enJson && enJson.hadiths) || [];
    const enByNum = new Map();
    for (const h of enList) {
      if (h && h.hadithnumber !== undefined) {
        enByNum.set(String(h.hadithnumber), h);
      }
    }

    let bookCount = 0;
    let sahihHasanCount = 0;
    for (const arItem of arList) {
      if (!arItem || arItem.hadithnumber === undefined) continue;
      const numKey = String(arItem.hadithnumber);
      const enItem = enByNum.get(numKey) || null;
      const arText = (arItem.text || '').trim();
      const enText = (enItem && enItem.text ? enItem.text : '').trim();
      if (!arText && !enText) continue;

      const grade = resolveHadithGrade(
        book.key,
        book.defaultGrade,
        (enItem && enItem.grades && enItem.grades.length ? enItem.grades : arItem.grades)
      );

      const mAr = extractArabicMatn(arText);
      const mEn = extractEnglishMatn(enText);
      if (mAr.length < 10 && mEn.length < 14) continue;

      hadiths.push({
        b: book.key,
        n: arItem.hadithnumber,
        g: grade,
        ar: arText.slice(0, 700),
        en: enText.slice(0, 700),
        mAr: mAr.slice(0, 480),
        mEn: mEn.slice(0, 480)
      });
      bookCount++;
      if (grade === 'sahih' || grade === 'hasan') sahihHasanCount++;
    }
    console.log(`  - ${book.key}: ${bookCount} indexed (${sahihHasanCount} Sahih/Hasan)`);
  }

  fs.writeFileSync(HADITH_OUT, JSON.stringify({ version: 1, count: hadiths.length, hadiths }), 'utf8');
  const mb = (fs.statSync(HADITH_OUT).size / (1024 * 1024)).toFixed(2);
  console.log(`[Corpus] Saved ${hadiths.length} Hadiths (Kutub al-Sittah) -> ${HADITH_OUT} (${mb} MB)`);
}

async function main() {
  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }
  await buildQuranCorpus();
  await buildHadithCorpus();
  console.log('[Corpus] Build complete!');
}

main().catch((err) => {
  console.error('[Corpus] Build failed:', err);
  process.exit(1);
});
