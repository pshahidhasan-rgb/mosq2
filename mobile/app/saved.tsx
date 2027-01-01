import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../src/constants/palettes';
import { useApp } from '../src/context/AppContext';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import { useT } from '../src/i18n/I18nContext';

export default function SavedHubScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { savedKhutbahs, favorites } = useApp();
  const { t } = useT();

  const cards = [
    {
      route: '/saved/translations',
      icon: 'mic-outline',
      title: t('saved.translationsCard'),
      sub: t('saved.translationsCardSub'),
      count: savedKhutbahs.length,
      accent: COLORS.emerald,
      bg: COLORS.emeraldMuted,
    },
    {
      route: '/saved/favorites',
      icon: 'heart-outline',
      title: t('saved.favoritesCard'),
      sub: t('saved.favoritesCardSub'),
      count: favorites.length,
      accent: '#f43f5e',
      bg: 'rgba(244, 63, 94, 0.14)',
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('saved.hubTitle')}</Text>
          <Text style={styles.sub}>{t('saved.hubSub')}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {cards.map((c) => (
          <TouchableOpacity
            key={c.route}
            style={styles.card}
            activeOpacity={0.84}
            onPress={() => router.push(c.route as any)}
          >
            <View style={[styles.iconBox, { backgroundColor: c.bg }]}>
              <Ionicons name={c.icon as any} size={24} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{c.title}</Text>
              <Text style={styles.cardSub}>{c.sub}</Text>
            </View>
            <View style={styles.countPill}>
              <Text style={styles.countText}>{c.count}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        ))}
      </ScrollView>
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
    sub: { fontSize: 12, color: COLORS.textMuted },
    content: { padding: 16, gap: 12 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 18,
      padding: 16,
    },
    iconBox: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
    cardSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, lineHeight: 17 },
    countPill: {
      minWidth: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    countText: { fontSize: 12.5, fontWeight: '800', color: COLORS.text },
  });
