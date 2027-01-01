import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';
import { searchIslamicLibrary } from '../../src/services/api';
import type { LibrarySearchResult } from '../../src/types/superapp';

interface CategoryCard {
  id: string;
  route: string;
  titleKey: any;
  subKey: any;
  icon: string;
  accent: string;
  tint: string;
}

export default function LibraryScreen() {
  const { colors: COLORS, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { preferences } = useApp();
  const { t } = useT();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchGenre, setSearchGenre] = useState('all');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<LibrarySearchResult[] | null>(null);

  const genres = [
    { id: 'all', label: t('library.catAll') },
    { id: 'quran', label: t('library.catQuran') },
    { id: 'hadith', label: t('library.catHadith') },
    { id: 'tafsir', label: t('library.catTafsir') },
    { id: 'fiqh', label: t('library.catFiqh') },
    { id: 'aqeedah', label: t('library.catAqeedah') },
  ];

  const categories: CategoryCard[] = [
    {
      id: 'quran',
      route: '/library/quran',
      titleKey: 'library.catQuran',
      subKey: 'library.catQuranSub',
      icon: 'book',
      accent: '#10b981',
      tint: isDark ? 'rgba(16, 185, 129, 0.16)' : 'rgba(16, 185, 129, 0.11)',
    },
    {
      id: 'hadith',
      route: '/library/category/hadith',
      titleKey: 'library.catHadith',
      subKey: 'library.catHadithSub',
      icon: 'document-text',
      accent: '#f59e0b',
      tint: isDark ? 'rgba(245, 158, 11, 0.16)' : 'rgba(245, 158, 11, 0.12)',
    },
    {
      id: 'tafsir',
      route: '/library/tafsir',
      titleKey: 'library.catTafsir',
      subKey: 'library.catTafsirSub',
      icon: 'library',
      accent: '#14b8a6',
      tint: isDark ? 'rgba(20, 184, 166, 0.16)' : 'rgba(20, 184, 166, 0.11)',
    },
    {
      id: 'aqeedah',
      route: '/library/category/aqeedah',
      titleKey: 'library.catAqeedah',
      subKey: 'library.catAqeedahSub',
      icon: 'sparkles',
      accent: '#8b5cf6',
      tint: isDark ? 'rgba(139, 92, 246, 0.18)' : 'rgba(139, 92, 246, 0.11)',
    },
    {
      id: 'fiqh',
      route: '/library/category/fiqh',
      titleKey: 'library.catFiqh',
      subKey: 'library.catFiqhSub',
      icon: 'scale',
      accent: '#3b82f6',
      tint: isDark ? 'rgba(59, 130, 246, 0.18)' : 'rgba(59, 130, 246, 0.11)',
    },
    {
      id: 'seerah',
      route: '/library/category/seerah',
      titleKey: 'library.catSeerah',
      subKey: 'library.catSeerahSub',
      icon: 'compass',
      accent: '#f97316',
      tint: isDark ? 'rgba(249, 115, 22, 0.17)' : 'rgba(249, 115, 22, 0.11)',
    },
    {
      id: 'tazkiyah',
      route: '/library/category/tazkiyah',
      titleKey: 'library.catTazkiyah',
      subKey: 'library.catTazkiyahSub',
      icon: 'heart',
      accent: '#ec4899',
      tint: isDark ? 'rgba(236, 72, 153, 0.16)' : 'rgba(236, 72, 153, 0.1)',
    },
    {
      id: 'explore',
      route: '/library/category/explore',
      titleKey: 'library.catExplore',
      subKey: 'library.catExploreSub',
      icon: 'globe',
      accent: '#06b6d4',
      tint: isDark ? 'rgba(6, 182, 212, 0.16)' : 'rgba(6, 182, 212, 0.1)',
    },
  ];

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const res = await searchIslamicLibrary(preferences.serverUrl, q, searchGenre, 18);
      setSearchResults(res);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('library.title')}</Text>
        <Text style={styles.subtitle}>{t('library.subtitle')}</Text>

        {/* Search Bar at Top */}
        <View style={styles.searchCard}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={18} color={COLORS.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder={t('library.searchPlaceholder')}
              placeholderTextColor={COLORS.textSubtle}
              value={searchQuery}
              onChangeText={(txt) => {
                setSearchQuery(txt);
                if (!txt.trim()) setSearchResults(null);
              }}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
            />
            {!!searchQuery && (
              <TouchableOpacity
                onPress={() => {
                  setSearchQuery('');
                  setSearchResults(null);
                }}
              >
                <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.searchBtn} onPress={handleSearch}>
              <Text style={styles.searchBtnText}>{t('library.searchGo')}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.genreRow}>
            {genres.map((g) => (
              <TouchableOpacity
                key={g.id}
                style={[styles.genreChip, searchGenre === g.id && styles.genreChipActive]}
                onPress={() => setSearchGenre(g.id)}
              >
                <Text style={[styles.genreChipText, searchGenre === g.id && styles.genreChipTextActive]}>
                  {g.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Search Results */}
        {searching ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.emerald} />
            <Text style={styles.stateText}>{t('common.loading')}</Text>
          </View>
        ) : searchResults !== null ? (
          <View style={styles.resultsWrap}>
            {searchResults.length === 0 ? (
              <View style={styles.stateBox}>
                <Text style={styles.stateText}>{t('location.noResults')}</Text>
              </View>
            ) : (
              searchResults.map((res, idx) => (
                <TouchableOpacity
                  key={`${res.refLabel}_${idx}`}
                  style={styles.resultCard}
                  activeOpacity={0.82}
                  onPress={() => {
                    if (res.type === 'quran' && res.surah) {
                      router.push({ pathname: '/library/surah/[num]', params: { num: String(res.surah) } });
                    } else if (res.type === 'hadith' && res.book) {
                      router.push({ pathname: '/library/hadith/[book]', params: { book: res.book } });
                    }
                  }}
                >
                  <View style={styles.resultTop}>
                    <Text style={styles.resultRef}>{res.refLabel}</Text>
                    <Text style={styles.resultType}>{res.type.toUpperCase()}</Text>
                  </View>
                  {!!res.ar && (
                    <Text style={styles.resultAr} numberOfLines={2}>
                      {res.ar}
                    </Text>
                  )}
                  <Text style={styles.resultBody} numberOfLines={3}>
                    {res.en}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        ) : (
          /* Clean 2-Column Colorful Category Cards Grid */
          <View style={styles.grid}>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat.id}
                style={[styles.catCard, { backgroundColor: cat.tint, borderColor: `${cat.accent}55` }]}
                activeOpacity={0.84}
                onPress={() => router.push(cat.route as any)}
              >
                <View style={[styles.catIconWrap, { backgroundColor: `${cat.accent}26` }]}>
                  <Ionicons name={cat.icon as any} size={24} color={cat.accent} />
                </View>
                <Text style={styles.catTitle} numberOfLines={1}>
                  {t(cat.titleKey)}
                </Text>
                <Text style={styles.catSub} numberOfLines={2}>
                  {t(cat.subKey)}
                </Text>
                <View style={styles.catArrowRow}>
                  <Ionicons name="arrow-forward-circle" size={18} color={cat.accent} />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 15, paddingBottom: 32 },
    title: { fontSize: 22, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 3, marginBottom: 14, lineHeight: 18 },
    searchCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 10,
      gap: 9,
      marginBottom: 16,
    },
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    searchInput: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 6 },
    searchBtn: {
      backgroundColor: COLORS.emerald,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    searchBtnText: { color: COLORS.onAccent, fontWeight: '800', fontSize: 12.5 },
    genreRow: { gap: 6 },
    genreChip: {
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: COLORS.surfaceElevated,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    genreChipActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
    genreChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.textMuted },
    genreChipTextActive: { color: COLORS.emeraldLight },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 12,
    },
    catCard: {
      width: '48.2%',
      borderRadius: 20,
      borderWidth: 1.5,
      padding: 15,
      minHeight: 146,
      justifyContent: 'space-between',
    },
    catIconWrap: {
      width: 46,
      height: 46,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    catTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
    catSub: { fontSize: 11.8, color: COLORS.textSecondary, marginTop: 3, lineHeight: 16 },
    catArrowRow: { alignItems: 'flex-end', marginTop: 8 },
    stateBox: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center',
      gap: 8,
    },
    stateText: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center' },
    resultsWrap: { gap: 10 },
    resultCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 13,
      gap: 6,
    },
    resultTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    resultRef: { fontSize: 12.5, fontWeight: '800', color: COLORS.goldLight, flex: 1 },
    resultType: { fontSize: 10, fontWeight: '800', color: COLORS.emeraldLight },
    resultAr: { fontSize: 16, color: COLORS.text, textAlign: 'right', writingDirection: 'rtl' },
    resultBody: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 },
  });
