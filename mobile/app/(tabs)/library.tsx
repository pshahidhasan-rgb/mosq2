import React, { useCallback, useEffect, useState } from 'react';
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
import { HalalNativeAdCard } from '../../src/components/HalalNativeAdCard';
import { useT } from '../../src/i18n/I18nContext';
import { buildSuggestions, reorderShelvesByInterests } from '../../src/utils/recommendations';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { fetchLibraryCatalog, searchIslamicLibrary } from '../../src/services/api';
import type {
  LearningTrack,
  LibrarySearchResult,
  LibraryShelf,
  LibraryShelfItem,
} from '../../src/types/superapp';

const SEARCH_GENRES = [
  { id: 'all', label: 'All' },
  { id: 'quran', label: 'Qur’an' },
  { id: 'hadith', label: 'Hadith' },
  { id: 'fiqh', label: 'Fiqh' },
  { id: 'aqeedah', label: 'Aqeedah' },
  { id: 'tafsir', label: 'Tafsir' },
];

export default function LibraryScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { preferences, madhhab, recentReads } = useApp();
  const { t } = useT();

  const [shelves, setShelves] = useState<LibraryShelf[]>([]);
  const [tracks, setTracks] = useState<LearningTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchGenre, setSearchGenre] = useState('all');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<LibrarySearchResult[] | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchLibraryCatalog(preferences.serverUrl, preferences.language);
      setShelves(data.shelves || []);
      setTracks(data.learningTracks || []);
    } catch {
      setError('Could not load library catalog. Check server connection in Settings.');
    } finally {
      setLoading(false);
    }
  }, [preferences.language, preferences.serverUrl]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const res = await searchIslamicLibrary(preferences.serverUrl, q, searchGenre, 16);
      setSearchResults(res);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const openShelfItem = (item: LibraryShelfItem) => {
    if (item.type === 'quran') {
      router.push('/library/quran');
    } else if (item.type === 'hadith') {
      router.push({ pathname: '/library/hadith/[book]', params: { book: item.id } });
    } else {
      router.push({ pathname: '/library/book/[id]', params: { id: item.id } });
    }
  };

  const openTrack = (track: LearningTrack) => {
    if (track.targetType === 'hadith') {
      router.push({ pathname: '/library/hadith/[book]', params: { book: track.targetId } });
    } else if (track.targetType === 'quran') {
      router.push('/library/quran');
    } else {
      router.push({ pathname: '/library/book/[id]', params: { id: track.targetId } });
    }
  };

  const orderedShelves = reorderShelvesByInterests(shelves, preferences.readingInterests);
  const suggestedItems = buildSuggestions(shelves, preferences.readingInterests, madhhab, 6);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('library.title')}</Text>
        <Text style={styles.subtitle}>{t('library.subtitle')}</Text>

        {suggestedItems.length > 0 && (
          <View style={{ marginBottom: 14 }}>
            <Text style={styles.sectionHeader}>✨ {t('library.suggestedTitle')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
              {suggestedItems.map((it) => (
                <TouchableOpacity
                  key={`sug_${it.type}_${it.id}`}
                  style={styles.trackCard}
                  activeOpacity={0.85}
                  onPress={() => openShelfItem(it as LibraryShelfItem)}
                >
                  <Text style={styles.trackSteps}>{it.badge}</Text>
                  <Text style={styles.trackTitle} numberOfLines={1}>{it.title}</Text>
                  <Text style={styles.trackSub} numberOfLines={2}>{it.subtitle}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {recentReads.length > 0 && (
          <View style={{ marginBottom: 14 }}>
            <Text style={styles.sectionHeader}>{t('library.continueTitle')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
              {recentReads.slice(0, 5).map((rr) => (
                <TouchableOpacity
                  key={rr.key}
                  style={styles.trackCard}
                  onPress={() => {
                    if (rr.type === 'quran') router.push({ pathname: '/library/surah/[num]', params: { num: rr.id } });
                    else if (rr.type === 'hadith') router.push({ pathname: '/library/hadith/[book]', params: { book: rr.id } });
                    else router.push({ pathname: '/library/book/[id]', params: { id: rr.id } });
                  }}
                >
                  <Text style={styles.trackSteps}>{rr.type.toUpperCase()}</Text>
                  <Text style={styles.trackTitle} numberOfLines={1}>{rr.title}</Text>
                  {!!rr.subtitle && <Text style={styles.trackSub} numberOfLines={1}>{rr.subtitle}</Text>}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Unified Search Bar */}
        <View style={styles.searchCard}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={18} color={COLORS.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search Qur’an, Hadith, Fiqh or topic…"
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
              <Text style={styles.searchBtnText}>Go</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.genreRow}>
            {SEARCH_GENRES.map((g) => (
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

        {/* Search Results Panel */}
        {searching ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.emerald} />
            <Text style={styles.stateText}>Searching Qur’an, Kutub al-Sittah & classical books…</Text>
          </View>
        ) : searchResults !== null ? (
          <View style={{ marginBottom: 16 }}>
            <Text style={styles.shelfTitle}>Search Results ({searchResults.length})</Text>
            {searchResults.length === 0 ? (
              <View style={styles.stateBox}>
                <Text style={styles.stateText}>No matches found. Try another keyword.</Text>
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
        ) : null}

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.emerald} />
            <Text style={styles.stateText}>Organizing authentic shelves…</Text>
          </View>
        ) : error ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={loadCatalog}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Guided Anti-Overwhelm Learning Tracks */}
            <Text style={styles.sectionHeader}>Guided Learning Tracks</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
              {tracks.map((track) => (
                <TouchableOpacity
                  key={track.id}
                  style={styles.trackCard}
                  activeOpacity={0.85}
                  onPress={() => openTrack(track)}
                >
                  <Text style={styles.trackSteps}>{track.steps} steps</Text>
                  <Text style={styles.trackTitle}>{track.title}</Text>
                  <Text style={styles.trackSub} numberOfLines={2}>
                    {track.subtitle}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* All 7 Ordered Scholarly Shelves */}
            {orderedShelves.map((shelf, sIdx) => (
              <View key={shelf.id} style={styles.shelfSection}>
                <View style={styles.shelfHead}>
                  <Text style={styles.shelfOrder}>#{shelf.order}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.shelfTitle}>{shelf.title}</Text>
                    <Text style={styles.shelfSub}>{shelf.subtitle}</Text>
                  </View>
                </View>

                <View style={styles.shelfItems}>
                  {shelf.items.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={styles.itemCard}
                      activeOpacity={0.82}
                      onPress={() => openShelfItem(item)}
                    >
                      <View style={{ flex: 1 }}>
                        <View style={styles.badgeRow}>
                          <View
                            style={[
                              styles.itemBadge,
                              item.badge.includes('Start') || item.badge.includes('Ad-Free')
                                ? styles.badgeGold
                                : styles.badgeEmerald,
                            ]}
                          >
                            <Text
                              style={[
                                styles.itemBadgeText,
                                item.badge.includes('Start') || item.badge.includes('Ad-Free')
                                  ? { color: COLORS.goldLight }
                                  : { color: COLORS.emeraldLight },
                              ]}
                            >
                              {item.badge}
                            </Text>
                          </View>
                          {!!item.arabicTitle && <Text style={styles.arTitle}>{item.arabicTitle}</Text>}
                        </View>
                        <Text style={styles.itemTitle}>{item.title}</Text>
                        <Text style={styles.itemSub}>{item.subtitle}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Respectful Inline Halal Ad between shelves (NOT inside pure Quran reader!) */}
                {(sIdx === 1 || sIdx === 3) && (
                  <HalalNativeAdCard placement="library" indexSeed={sIdx} />
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 15, paddingBottom: 32 },
  title: { fontSize: 21, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2, marginBottom: 14, lineHeight: 18 },
  searchCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 10,
    marginBottom: 16,
    gap: 9,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 6 },
  searchBtn: { backgroundColor: COLORS.emerald, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 7 },
  searchBtnText: { color: COLORS.bg, fontWeight: '800', fontSize: 13 },
  genreRow: { gap: 6 },
  genreChip: {
    paddingHorizontal: 11,
    paddingVertical: 4.5,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  genreChipActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
  genreChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.textMuted },
  genreChipTextActive: { color: COLORS.emeraldLight },
  stateBox: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  stateText: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center' },
  retryBtn: { backgroundColor: COLORS.emerald, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 7 },
  retryText: { color: COLORS.bg, fontWeight: '800', fontSize: 13 },
  resultCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    padding: 12,
    marginTop: 8,
    gap: 4,
  },
  resultTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resultRef: { fontSize: 12.5, fontWeight: '800', color: COLORS.emeraldLight, flex: 1 },
  resultType: { fontSize: 10, fontWeight: '800', color: COLORS.goldLight, marginLeft: 8 },
  resultAr: { fontSize: 15, color: COLORS.textMuted, writingDirection: 'rtl', textAlign: 'right' },
  resultBody: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 },
  sectionHeader: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginBottom: 9 },
  trackRow: { gap: 10, paddingBottom: 6, marginBottom: 16 },
  trackCard: {
    width: 215,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 15,
    padding: 13,
    gap: 4,
  },
  trackSteps: { fontSize: 10.5, fontWeight: '800', color: COLORS.goldLight, textTransform: 'uppercase' },
  trackTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
  trackSub: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
  shelfSection: { marginBottom: 16 },
  shelfHead: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 8 },
  shelfOrder: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: COLORS.emeraldMuted,
    color: COLORS.emeraldLight,
    textAlign: 'center',
    lineHeight: 28,
    fontWeight: '800',
    fontSize: 12,
  },
  shelfTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  shelfSub: { fontSize: 11.5, color: COLORS.textMuted },
  shelfItems: { gap: 8 },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 13,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  itemBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeEmerald: { backgroundColor: COLORS.emeraldMuted },
  badgeGold: { backgroundColor: COLORS.goldMuted },
  itemBadgeText: { fontSize: 10.5, fontWeight: '800' },
  arTitle: { fontSize: 14, color: COLORS.textMuted },
  itemTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  itemSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, lineHeight: 17 },
});
