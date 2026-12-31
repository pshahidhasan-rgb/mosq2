import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';

export default function MoreScreen() {
  const router = useRouter();
  const { entitlement, savedKhutbahs } = useApp();
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const toolItems = [
    { route: '/live-mosques', icon: 'radio-outline', title: t('more.liveMosquesTitle'), sub: t('more.liveMosquesSub'), gold: false },
    { route: '/tools/halal-scanner', icon: 'scan-outline', title: t('more.halalTitle'), sub: t('more.halalSub'), gold: false },
    { route: '/tools/hifz-coach', icon: 'school-outline', title: t('more.hifzTitle'), sub: t('more.hifzSub'), gold: true },
    { route: '/tools/zakat', icon: 'calculator-outline', title: t('more.zakatTitle'), sub: t('more.zakatSub'), gold: true },
    { route: '/scan', icon: 'qr-code-outline', title: t('more.scanTitle'), sub: t('more.scanSub'), gold: false },
    { route: '/saved', icon: 'bookmarks-outline', title: t('more.savedTitle'), sub: t('more.savedSub'), gold: false },
    { route: '/settings', icon: 'settings-outline', title: t('more.settingsTitle'), sub: t('more.settingsSub'), gold: false },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('more.title')}</Text>
        <Text style={styles.subtitle}>{t('more.subtitle')}</Text>

        <TouchableOpacity
          style={[styles.proCard, entitlement.isPro && styles.proCardActive]}
          activeOpacity={0.85}
          onPress={() => router.push('/paywall')}
        >
          <View style={styles.proIcon}>
            <Ionicons
              name={entitlement.isPro ? 'checkmark-circle' : 'diamond'}
              size={26}
              color={entitlement.isPro ? COLORS.emeraldLight : COLORS.goldLight}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.proTitle}>
              {entitlement.isPro ? t('more.proActive') : t('more.proUpgrade')}
            </Text>
            <Text style={styles.proSub}>
              {entitlement.isPro ? t('more.proActiveSub') : t('more.proUpgradeSub')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={COLORS.textMuted} />
        </TouchableOpacity>

        <View style={styles.list}>
          {toolItems.map((item) => (
            <TouchableOpacity
              key={item.route}
              style={styles.row}
              activeOpacity={0.8}
              onPress={() => router.push(item.route as any)}
            >
              <View style={[styles.rowIcon, item.gold && { backgroundColor: COLORS.goldMuted }]}>
                <Ionicons
                  name={item.icon as any}
                  size={20}
                  color={item.gold ? COLORS.goldLight : COLORS.emeraldLight}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {item.title}
                  {item.route === '/saved' && savedKhutbahs.length > 0 ? ` (${savedKhutbahs.length})` : ''}
                </Text>
                <Text style={styles.rowSub}>{item.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    content: { padding: 15, paddingBottom: 32 },
    title: { fontSize: 21, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2, marginBottom: 14 },
    proCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: COLORS.goldMuted,
      borderWidth: 1.5,
      borderColor: COLORS.gold,
      borderRadius: 18,
      padding: 15,
      marginBottom: 16,
    },
    proCardActive: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.emerald,
    },
    proIcon: {
      width: 46,
      height: 46,
      borderRadius: 14,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    proTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
    proSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, lineHeight: 17 },
    list: { gap: 9 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 15,
      padding: 13,
    },
    rowIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: COLORS.emeraldMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
    rowSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, lineHeight: 16.5 },
  });
