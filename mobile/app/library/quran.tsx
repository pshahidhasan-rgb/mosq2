import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { QuranAudioPlayer } from '../../src/components/QuranAudioPlayer';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';
import { fetchQuranSurahs } from '../../src/services/api';
import type { SurahSummary } from '../../src/types/superapp';

export default function QuranSurahsScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { preferences, favorites, toggleFavorite, isFavorite } = useApp();
  const { t } = useT();

  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'favorites'>('all');
  const [playingSurah, setPlayingSurah] = useState<SurahSummary | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);

  useEffect(() => {
    setLoading(true);
    fetchQuranSurahs(preferences.serverUrl, preferences.language)
      .then(setSurahs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [preferences.language, preferences.serverUrl]);

  const favCount = favorites.filter((f) => f.type === 'quran').length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return surahs.filter((s) => {
      if (tab === 'favorites' && !isFavorite(`quran:${s.number}`)) return false;
      if (!q) return true;
      return (
        String(s.number) === q ||
        s.nameEn.toLowerCase().includes(q) ||
        s.localizedName.toLowerCase().includes(q) ||
        s.nameAr.includes(q)
      );
    });
  }, [isFavorite, query, surahs, tab]);

  const handlePlaySurah = (surah: SurahSummary) => {
    setPlayingSurah(surah);
    setAutoPlaySignal((n) => n + 1);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('library.catQuran')}</Text>
          <Text style={styles.sub}>{t('library.catQuranSub')}</Text>
        </View>
        <TouchableOpacity style={styles.hifzPill} onPress={() => router.push('/tools/hifz-coach')}>
          <Ionicons name="mic-outline" size={14} color={COLORS.goldLight} />
          <Text style={styles.hifzText}>Hifz</Text>
        </TouchableOpacity>
      </View>

      {/* All | Favorites Tabs */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'all' && styles.tabBtnActive]}
          onPress={() => setTab('all')}
        >
          <Text style={[styles.tabText, tab === 'all' && styles.tabTextActive]}>
            {t('library.tabAll')} (114)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'favorites' && styles.tabBtnActive]}
          onPress={() => setTab('favorites')}
        >
          <Ionicons
            name={tab === 'favorites' ? 'heart' : 'heart-outline'}
            size={14}
            color={tab === 'favorites' ? COLORS.emeraldLight : COLORS.textMuted}
          />
          <Text style={[styles.tabText, tab === 'favorites' && styles.tabTextActive]}>
            {t('library.tabFavorites')} ({favCount})
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={17} color={COLORS.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('library.searchPlaceholder')}
          placeholderTextColor={COLORS.textSubtle}
          value={query}
          onChangeText={setQuery}
        />
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.emerald} />
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.loadingWrap}>
          <Ionicons name="heart-outline" size={30} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>
            {tab === 'favorites' ? t('library.noFavorites') : t('location.noResults')}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.number)}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const favKey = `quran:${item.number}`;
            const fav = isFavorite(favKey);
            const revLabel = item.localizedRevelation || (item.revelation === 'Medinan' ? t('library.medinan') : t('library.meccan'));
            return (
              <TouchableOpacity
                style={styles.rowCard}
                activeOpacity={0.8}
                onPress={() =>
                  router.push({ pathname: '/library/surah/[num]', params: { num: String(item.number) } })
                }
              >
                <View style={styles.numBadge}>
                  <Text style={styles.numText}>{item.number}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.surahEn}>{item.localizedName || item.nameEn}</Text>
                  <Text style={styles.surahMeta}>
                    {revLabel} • {item.ayahCount} {t('library.ayahs')}
                  </Text>
                </View>
                <Text style={styles.surahAr}>{item.nameAr}</Text>
                <TouchableOpacity
                  style={styles.rowIconBtn}
                  onPress={() => handlePlaySurah(item)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="play-circle-outline" size={22} color={COLORS.emeraldLight} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.rowIconBtn}
                  onPress={() =>
                    toggleFavorite({
                      key: favKey,
                      type: 'quran',
                      id: String(item.number),
                      title: `${item.number}. ${item.localizedName || item.nameEn}`,
                      subtitle: `${revLabel} • ${item.ayahCount} ${t('library.ayahs')}`,
                      arabicTitle: item.nameAr,
                    })
                  }
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name={fav ? 'heart' : 'heart-outline'} size={20} color={fav ? '#f43f5e' : COLORS.textMuted} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {playingSurah && (
        <QuranAudioPlayer
          surahNumber={playingSurah.number}
          surahTitle={playingSurah.localizedName || playingSurah.nameEn}
          totalAyahs={playingSurah.ayahCount}
          language={preferences.language}
          serverUrl={preferences.serverUrl}
          autoPlaySignal={autoPlaySignal}
          onChangeSurah={(nextNum) => {
            const target = surahs.find((s) => s.number === nextNum);
            if (target) handlePlaySurah(target);
          }}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: COLORS.surface,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    backBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontSize: 16.5, fontWeight: '800', color: COLORS.text },
    sub: { fontSize: 11.5, color: COLORS.textMuted },
    hifzPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.goldMuted,
      borderColor: COLORS.gold,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    hifzText: { color: COLORS.goldLight, fontSize: 12, fontWeight: '800' },
    tabsRow: {
      flexDirection: 'row',
      paddingHorizontal: 14,
      paddingTop: 10,
      gap: 8,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 8,
      borderRadius: 11,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    tabBtnActive: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.emerald,
    },
    tabText: { fontSize: 12.5, fontWeight: '700', color: COLORS.textMuted },
    tabTextActive: { color: COLORS.emeraldLight },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 14,
      marginTop: 10,
      marginBottom: 8,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 12,
    },
    searchInput: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 9 },
    loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
    emptyText: { color: COLORS.textMuted, fontSize: 13.5, textAlign: 'center' },
    listContent: { padding: 14, paddingTop: 4, gap: 8, paddingBottom: 24 },
    rowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 12,
    },
    numBadge: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: COLORS.emeraldMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    numText: { color: COLORS.emeraldLight, fontWeight: '800', fontSize: 12.5 },
    surahEn: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
    surahMeta: { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
    surahAr: { fontSize: 17, color: COLORS.goldLight, fontWeight: '700', marginRight: 2 },
    rowIconBtn: { padding: 2 },
  });
