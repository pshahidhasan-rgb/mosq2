import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AiExplainModal, type AiExplainRequestTarget } from '../../../src/components/AiExplainModal';
import { LanguageModal } from '../../../src/components/LanguageModal';
import { QuranAudioPlayer } from '../../../src/components/QuranAudioPlayer';
import { getLanguageOption, isRtlLanguage } from '../../../src/constants/languages';
import { useTheme, useThemedStyles } from '../../../src/context/ThemeContext';
import type { Palette } from '../../../src/constants/palettes';
import { getTextMetrics } from '../../../src/utils/textMetrics';
import { useApp } from '../../../src/context/AppContext';
import { useT } from '../../../src/i18n/I18nContext';
import { fetchScriptureCommentary, fetchSurahDetail } from '../../../src/services/api';
import type { QuranAyahItem, SurahSummary } from '../../../src/types/superapp';

export default function SurahReaderScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { num, mode } = useLocalSearchParams<{ num: string; mode?: string }>();
  const surahNum = Number(num) || 1;
  const isTafsirMode = mode === 'tafsir';
  const { preferences, updatePreferences, recordRecentRead, toggleFavorite, isFavorite } = useApp();
  const { t } = useT();

  const [surah, setSurah] = useState<SurahSummary | null>(null);
  const [ayahs, setAyahs] = useState<QuranAyahItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [aiTarget, setAiTarget] = useState<AiExplainRequestTarget | null>(null);
  const [activeAudioAyah, setActiveAudioAyah] = useState<number | null>(null);
  const [openTafsir, setOpenTafsir] = useState<Record<number, { loading: boolean; source?: string; text?: string }>>({});

  const langOpt = getLanguageOption(preferences.language);
  const rtl = isRtlLanguage(preferences.language);
  const scale = getTextMetrics(preferences.fontSizePx);
  const favKey = `quran:${surahNum}`;
  const fav = isFavorite(favKey);

  const loadPage = async (pageNum: number, reset = false) => {
    setLoading(true);
    try {
      const res = await fetchSurahDetail(preferences.serverUrl, surahNum, preferences.language, pageNum, 40);
      setSurah(res.surah);
      if (reset && res.surah) {
        recordRecentRead({
          key: `quran:${res.surah.number}`,
          type: 'quran',
          id: String(res.surah.number),
          title: `${res.surah.number}. ${res.surah.localizedName || res.surah.nameEn || 'Surah'}`,
          subtitle: res.surah.nameAr || undefined,
        });
      }
      setHasMore(res.hasMore);
      setPage(pageNum);
      setAyahs((prev) => (reset ? res.ayahs : [...prev, ...res.ayahs]));
      if (reset && isTafsirMode && res.ayahs.length > 0) {
        res.ayahs.slice(0, 3).forEach((ay) => {
          toggleTafsir(ay);
        });
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setOpenTafsir({});
    loadPage(1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surahNum, preferences.language, preferences.serverUrl]);

  const toggleTafsir = async (item: QuranAyahItem) => {
    if (openTafsir[item.ayah]) {
      setOpenTafsir((prev) => {
        const next = { ...prev };
        delete next[item.ayah];
        return next;
      });
      return;
    }
    setOpenTafsir((prev) => ({ ...prev, [item.ayah]: { loading: true } }));
    try {
      const data = await fetchScriptureCommentary(preferences.serverUrl, {
        kind: 'quran',
        surah: item.surah,
        ayah: item.ayah,
        canonicalArabic: item.ar,
        canonicalEnglish: item.en,
        cardText: item.translation,
        language: preferences.language,
      });
      setOpenTafsir((prev) => ({
        ...prev,
        [item.ayah]: {
          loading: false,
          source: data.sourceBook || 'Authentic Tafsir',
          text: data.explanation || 'Commentary unavailable.',
        },
      }));
    } catch {
      setOpenTafsir((prev) => ({
        ...prev,
        [item.ayah]: { loading: false, source: 'Unavailable', text: 'Could not load Tafsir right now.' },
      }));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Ad-Free Sacred Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {surah ? `${surah.number}. ${surah.localizedName || surah.nameEn}` : `Surah ${surahNum}`}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {surah ? `${surah.ayahCount} Ayahs • Ad-Free Sacred Text` : 'Sacred Text • Ad-Free'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() =>
            surah &&
            toggleFavorite({
              key: favKey,
              type: 'quran',
              id: String(surah.number),
              title: `${surah.number}. ${surah.localizedName || surah.nameEn}`,
              subtitle: `${surah.localizedRevelation || surah.revelation} • ${surah.ayahCount} ${t('library.ayahs')}`,
              arabicTitle: surah.nameAr,
            })
          }
        >
          <Ionicons name={fav ? 'heart' : 'heart-outline'} size={19} color={fav ? '#f43f5e' : COLORS.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => router.push({ pathname: '/tools/hifz-coach', params: { surah: String(surahNum) } })}
        >
          <Ionicons name="mic-outline" size={18} color={COLORS.goldLight} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.langPill} onPress={() => setLangModalVisible(true)}>
          <Text>{langOpt.flag}</Text>
          <Text style={styles.langCode}>{langOpt.code.toUpperCase()}</Text>
        </TouchableOpacity>
      </View>

      {loading && ayahs.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.emerald} />
        </View>
      ) : (
        <FlatList
          data={ayahs}
          keyExtractor={(item) => `${item.surah}:${item.ayah}`}
          contentContainerStyle={styles.listContent}
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity style={styles.loadMoreBtn} onPress={() => loadPage(page + 1)}>
                {loading ? (
                  <ActivityIndicator size="small" color={COLORS.bg} />
                ) : (
                  <Text style={styles.loadMoreText}>Load Next Ayahs</Text>
                )}
              </TouchableOpacity>
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          renderItem={({ item }) => {
            const tafsir = openTafsir[item.ayah];
            const speaking = activeAudioAyah === item.ayah;
            return (
              <View style={[styles.ayahCard, speaking && styles.ayahCardSpeaking]}>
                <View style={styles.ayahTop}>
                  <View style={styles.ayahNum}>
                    <Text style={styles.ayahNumText}>
                      {item.surah}:{item.ayah}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => toggleTafsir(item)}>
                      <Text style={styles.actionText}>{t('library.catTafsir')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() =>
                        setAiTarget({
                          text: item.translation,
                          contextArabic: item.ar,
                          referenceLabel: `${surah?.nameEn || `Surah ${item.surah}`}, Ayah ${item.ayah}`,
                          referenceKind: 'quran',
                        })
                      }
                    >
                      <Ionicons name="sparkles-outline" size={13} color={COLORS.emeraldLight} />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={[styles.arText, { fontSize: scale.arabic + 4, lineHeight: scale.arabicLineHeight + 8 }]}>
                  {item.ar}
                </Text>

                {preferences.language !== 'ar' && (
                  <Text style={[styles.trText, { fontSize: scale.body, lineHeight: scale.lineHeight }, rtl && styles.rtlText]}>
                    {item.translation}
                  </Text>
                )}

                {tafsir && (
                  <View style={styles.tafsirBox}>
                    {tafsir.loading ? (
                      <ActivityIndicator size="small" color={COLORS.emerald} />
                    ) : (
                      <>
                        <Text style={styles.tafsirSource}>📚 {tafsir.source}</Text>
                        <Text style={[styles.tafsirBody, rtl && styles.rtlText]}>{tafsir.text}</Text>
                      </>
                    )}
                  </View>
                )}
              </View>
            );
          }}
        />
      )}

      {surah && (
        <QuranAudioPlayer
          surahNumber={surah.number}
          surahTitle={surah.localizedName || surah.nameEn}
          totalAyahs={surah.ayahCount}
          ayahs={ayahs}
          language={preferences.language}
          serverUrl={preferences.serverUrl}
          onActiveAyahChange={setActiveAudioAyah}
          onChangeSurah={(next) =>
            router.replace({
              pathname: '/library/surah/[num]',
              params: isTafsirMode ? { num: String(next), mode: 'tafsir' } : { num: String(next) },
            })
          }
        />
      )}

      <LanguageModal
        visible={langModalVisible}
        selectedCode={preferences.language}
        onSelect={(code) => updatePreferences({ language: code })}
        onClose={() => setLangModalVisible(false)}
      />

      <AiExplainModal
        visible={Boolean(aiTarget)}
        target={aiTarget}
        serverUrl={preferences.serverUrl}
        language={preferences.language}
        onClose={() => setAiTarget(null)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.fillSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
  sub: { fontSize: 11.5, color: COLORS.textMuted },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  langCode: { fontSize: 11, fontWeight: '800', color: COLORS.emeraldLight },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, gap: 11 },
  ayahCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
    gap: 10,
  },
  ayahCardSpeaking: { borderColor: COLORS.gold, borderWidth: 1.5 },
  ayahTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ayahNum: { backgroundColor: COLORS.goldMuted, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  ayahNumText: { fontSize: 11.5, fontWeight: '800', color: COLORS.goldLight },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionBtn: {
    backgroundColor: COLORS.fillSubtle,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actionText: { fontSize: 11.5, fontWeight: '700', color: COLORS.emeraldLight },
  arText: { color: COLORS.text, textAlign: 'right', writingDirection: 'rtl' },
  trText: { color: COLORS.textSecondary },
  rtlText: { textAlign: 'right', writingDirection: 'rtl' },
  tafsirBox: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  tafsirSource: { fontSize: 12, fontWeight: '800', color: COLORS.emeraldLight },
  tafsirBody: { fontSize: 13.5, color: COLORS.textSecondary, lineHeight: 21 },
  loadMoreBtn: {
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  loadMoreText: { color: COLORS.bg, fontWeight: '800', fontSize: 14 },
});
