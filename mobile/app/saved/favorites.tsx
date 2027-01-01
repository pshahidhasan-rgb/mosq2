import React from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';

export default function SavedFavoritesScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { favorites, toggleFavorite } = useApp();
  const { t } = useT();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('saved.favoritesCard')}</Text>
          <Text style={styles.subtitle}>{t('saved.favoritesCardSub')}</Text>
        </View>
      </View>

      {favorites.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="heart-outline" size={38} color={COLORS.textMuted} />
          <Text style={styles.emptyBody}>{t('saved.emptyFavorites')}</Text>
        </View>
      ) : (
        <FlatList
          data={favorites}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() => {
                if (item.type === 'quran') router.push({ pathname: '/library/surah/[num]', params: { num: item.id } });
                else if (item.type === 'hadith') router.push({ pathname: '/library/hadith/[book]', params: { book: item.id } });
                else router.push({ pathname: '/library/book/[id]', params: { id: item.id } });
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                {!!item.subtitle && <Text style={styles.itemSub}>{item.subtitle}</Text>}
              </View>
              {!!item.arabicTitle && <Text style={styles.itemAr}>{item.arabicTitle}</Text>}
              <TouchableOpacity onPress={() => toggleFavorite(item)}>
                <Ionicons name="heart" size={20} color="#f43f5e" />
              </TouchableOpacity>
            </TouchableOpacity>
          )}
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
    title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 12, color: COLORS.textMuted },
    emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
    emptyBody: { fontSize: 13.5, color: COLORS.textMuted, textAlign: 'center', lineHeight: 20 },
    list: { padding: 16, gap: 10 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 14,
    },
    itemTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    itemSub: { fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
    itemAr: { fontSize: 16, color: COLORS.goldLight, fontWeight: '700' },
  });
