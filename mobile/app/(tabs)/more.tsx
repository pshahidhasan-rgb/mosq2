import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../src/constants/theme';
import { useApp } from '../../src/context/AppContext';

const TOOL_ITEMS = [
  { route: '/tools/personal-translator', icon: 'mic-outline', title: 'Tarjam Anywhere (Live Mic)', sub: 'Translate any Khutbah, bayan or lecture with your phone mic', gold: false },
  { route: '/tools/halal-scanner', icon: 'scan-outline', title: 'AI Halal Label Scanner', sub: 'Photo OCR, Barcode lookup & offline E-Number checker', gold: false },
  { route: '/tools/hifz-coach', icon: 'school-outline', title: 'AI Hifz Memorization Coach', sub: 'Hide-Ayah mode, peek words & recitation accuracy tracking', gold: true },
  { route: '/tools/zakat', icon: 'calculator-outline', title: 'Transparent Zakat Calculator', sub: 'Multi-Madhhab Nisab & step-by-step exact formula', gold: true },
  { route: '/scan', icon: 'qr-code-outline', title: 'Scan Mosque QR Code', sub: 'Join live mosque broadcasts directly in the app', gold: false },
  { route: '/saved', icon: 'bookmarks-outline', title: 'Saved Offline Khutbahs', sub: 'Read past sermons, references & AI digests offline', gold: false },
  { route: '/settings', icon: 'settings-outline', title: 'App Settings & Server', sub: 'Language, font size, Arabic toggle & endpoint test', gold: false },
];

export default function MoreScreen() {
  const router = useRouter();
  const { entitlement, savedKhutbahs } = useApp();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>More Tools & Account</Text>
        <Text style={styles.subtitle}>Every daily Muslim utility in one privacy-first app</Text>

        {/* Membership Status Card */}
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
              {entitlement.isPro ? 'NoorPath Pro Active' : 'Upgrade to NoorPath Pro'}
            </Text>
            <Text style={styles.proSub}>
              {entitlement.isPro
                ? `Ad-Free • ${entitlement.remaining.personalMinutesMonth} mic mins left this month`
                : 'Remove ads • Unlimited AI Scholar, Debate & Halal Scans'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={COLORS.textMuted} />
        </TouchableOpacity>

        {/* Tools List */}
        <View style={styles.list}>
          {TOOL_ITEMS.map((item) => (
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

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 15, paddingBottom: 32 },
  title: { fontSize: 21, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2, marginBottom: 14 },
  proCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.45)',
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
    backgroundColor: 'rgba(7,21,16,0.55)',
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
