import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { Palette } from '../../src/constants/palettes';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';

interface AiToolCard {
  id: string;
  route: string;
  titleKey: any;
  subKey: any;
  icon: string;
  badge: string;
  gradient: [string, string];
  accent: string;
  border: string;
}

export default function AiGuideHubScreen() {
  const { colors: COLORS, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { t } = useT();

  const tools: AiToolCard[] = [
    {
      id: 'mufti',
      route: '/ai/mufti',
      titleKey: 'ai.muftiTitle',
      subKey: 'ai.muftiSub',
      icon: 'book-outline',
      badge: 'Fiqh & Q&A',
      gradient: isDark ? ['#141416', '#0a0a0c'] : ['#1f2421', '#111613'],
      accent: '#f4f4f5',
      border: 'rgba(255,255,255,0.16)',
    },
    {
      id: 'debater',
      route: '/ai/debater',
      titleKey: 'ai.debaterTitle',
      subKey: 'ai.debaterSub',
      icon: 'chatbubbles-outline',
      badge: 'Dialogue & Dawah',
      gradient: isDark ? ['#142815', '#09120c'] : ['#16341c', '#0b1e10'],
      accent: '#86efac',
      border: 'rgba(134, 239, 172, 0.32)',
    },
    {
      id: 'scanner',
      route: '/tools/halal-scanner',
      titleKey: 'ai.scannerTitle',
      subKey: 'ai.scannerSub',
      icon: 'scan-outline',
      badge: 'Camera + Web',
      gradient: isDark ? ['#0f2d24', '#081914'] : ['#0b3b2c', '#06261c'],
      accent: '#fbbf24',
      border: 'rgba(245, 158, 11, 0.38)',
    },
    {
      id: 'research',
      route: '/ai/research',
      titleKey: 'ai.researchTitle',
      subKey: 'ai.researchSub',
      icon: 'sparkles-outline',
      badge: 'Study & Web',
      gradient: isDark ? ['#24201b', '#0d0c0b'] : ['#2d2720', '#16130f'],
      accent: '#fde68a',
      border: 'rgba(253, 230, 138, 0.28)',
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('tabs.ai')}</Text>
        <Text style={styles.subtitle}>{t('ai.hubSubtitle')}</Text>

        <View style={styles.list}>
          {tools.map((tool) => (
            <TouchableOpacity
              key={tool.id}
              activeOpacity={0.86}
              onPress={() => router.push(tool.route as any)}
              style={styles.cardOuter}
            >
              <LinearGradient
                colors={tool.gradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.card, { borderColor: tool.border }]}
              >
                <View style={styles.cardTop}>
                  <View style={[styles.iconBox, { backgroundColor: `${tool.accent}20`, borderColor: `${tool.accent}44` }]}>
                    <Ionicons name={tool.icon as any} size={24} color={tool.accent} />
                  </View>
                  <View style={[styles.badgePill, { borderColor: `${tool.accent}40` }]}>
                    <Text style={[styles.badgeText, { color: tool.accent }]}>{tool.badge}</Text>
                  </View>
                </View>

                <Text style={styles.cardTitle}>{t(tool.titleKey)}</Text>
                <Text style={styles.cardSub}>{t(tool.subKey)}</Text>

                <View style={styles.cardFoot}>
                  <View style={[styles.openDot, { backgroundColor: tool.accent }]} />
                  <Ionicons name="arrow-forward" size={18} color={tool.accent} />
                </View>
              </LinearGradient>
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
    content: { padding: 16, paddingBottom: 32 },
    title: { fontSize: 23, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 3, marginBottom: 16, lineHeight: 19 },
    list: { gap: 13 },
    cardOuter: { borderRadius: 22, overflow: 'hidden' },
    card: {
      borderRadius: 22,
      borderWidth: 1.3,
      padding: 18,
      minHeight: 138,
      justifyContent: 'space-between',
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    iconBox: {
      width: 48,
      height: 48,
      borderRadius: 15,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgePill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      backgroundColor: 'rgba(255,255,255,0.06)',
    },
    badgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 },
    cardTitle: { fontSize: 18.5, fontWeight: '800', color: '#f8fafc' },
    cardSub: { fontSize: 12.8, color: 'rgba(241, 245, 249, 0.72)', marginTop: 4, lineHeight: 18 },
    cardFoot: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
    },
    openDot: { width: 8, height: 8, borderRadius: 4, opacity: 0.85 },
  });
