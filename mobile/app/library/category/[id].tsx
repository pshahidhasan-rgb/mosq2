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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../../../src/constants/palettes';
import { useApp } from '../../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../../src/context/ThemeContext';
import { useT } from '../../../src/i18n/I18nContext';
import { fetchLibraryCatalog } from '../../../src/services/api';
import type { LibraryShelf, LibraryShelfItem } from '../../../src/types/superapp';

export default function LibraryCategoryScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const categoryId = String(id || 'hadith');
  const { preferences, toggleFavorite, isFavorite } = useApp();
  const { t } = useT();

  const [shelf, setShelf] = useState<LibraryShelf | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'favorites'>('all');

  useEffect(() => {
    setLoading(true);
    fetchLibraryCatalog(preferences.serverUrl, preferences.language)
      .then((res) => {
        const found = (res.shelves || []).find((s) => s.id === categoryId) || null;
        setShelf(found);
      })
      .catch(() => setShelf(null))
      .finally(() => setLoading(false));
  }, [categoryId, preferences.language, preferences.serverUrl]);

  const items = shelf?.items || [];
  const favCount = items.filter((it) => isFavorite(`${it.type}:${it.id}`)).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (tab === 'favorites' && !isFavorite(`${it.type}:${it.id}`)) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.subtitle.toLowerCase().includes(q) ||
        (it.arabicTitle || '').includes(q)
      );
    });
  }, [isFavorite, items, query, tab]);

  const openItem = (item: LibraryShelfItem) => {
    if (item.type === 'quran') {
      router.push('/library/quran');
    } else if (item.type === 'hadith') {
      router.push({ pathname: '/library/hadith/[book]', params: { book: item.id } });
    } else {
      router.push({ pathname: '/library/book/[id]', params: { id: item.id } });
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {shelf?.title || categoryId.toUpperCase()}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {shelf?.subtitle || ''}
          </Text>
        </View>
      </View>

      <View style={styles.tabsRow}>
        <TouchableOpacity style={[styles.tabBtn, tab === 'all' && styles.tabBtnActive]} onPress={() => setTab('all')}>
          <Text style={[styles.tabText, tab === 'all' && styles.tabTextActive]}>
            {t('library.tabAll')} ({items.length})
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
          keyExtractor={(item) => `${item.type}_${item.id}`}
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => {
            const favKey = `${item.type}:${item.id}`;
            const fav = isFavorite(favKey);
            const prevTier = index > 0 ? filtered[index - 1].tier : undefined;
            const showHadithSectionHeader =
              categoryId === 'hadith' && tab === 'all' && !query.trim() && item.tier !== prevTier;

            return (
              <View>
                {showHadithSectionHeader && (
                  <Text style={[styles.tierHeading, index > 0 && { marginTop: 12 }]}>
                    {item.tier === 1 ? t('library.sixGreatBooks') : t('library.otherCollections')}
                  </Text>
                )}
                <TouchableOpacity
                  style={styles.rowCard}
                  activeOpacity={0.8}
                  onPress={() => openItem(item)}
                >
                  <View style={[styles.numBadge, item.tier === 1 && styles.numBadgeGold]}>
                    <Text style={[styles.numText, item.tier === 1 && { color: COLORS.goldLight }]}>
                      {index + 1}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemSub} numberOfLines={2}>
                      {item.subtitle}
                    </Text>
                  </View>
                  {!!item.arabicTitle && <Text style={styles.itemAr}>{item.arabicTitle}</Text>}
                  <TouchableOpacity
                    onPress={() =>
                      toggleFavorite({
                        key: favKey,
                        type: item.type,
                        id: item.id,
                        title: item.title,
                        subtitle: item.subtitle,
                        arabicTitle: item.arabicTitle,
                      })
                    }
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons
                      name={fav ? 'heart' : 'heart-outline'}
                      size={20}
                      color={fav ? '#f43f5e' : COLORS.textMuted}
                    />
                  </TouchableOpacity>
                </TouchableOpacity>
              </View>
            );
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
    tabsRow: { flexDirection: 'row', paddingHorizontal: 14, paddingTop: 10, gap: 8 },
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
    tabBtnActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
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
    tierHeading: {
      fontSize: 12,
      fontWeight: '800',
      color: COLORS.goldLight,
      letterSpacing: 0.4,
      marginBottom: 6,
      marginLeft: 2,
    },
    rowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 13,
      marginBottom: 8,
    },
    numBadge: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: COLORS.emeraldMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    numBadgeGold: { backgroundColor: COLORS.goldMuted },
    numText: { color: COLORS.emeraldLight, fontWeight: '800', fontSize: 13 },
    itemTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
    itemSub: { fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
    itemAr: { fontSize: 15, color: COLORS.goldLight, fontWeight: '700' },
  });
