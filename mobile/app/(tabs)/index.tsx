import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { HalalNativeAdCard } from '../../src/components/HalalNativeAdCard';
import { LanguageModal } from '../../src/components/LanguageModal';
import { getLanguageOption } from '../../src/constants/languages';
import { COLORS } from '../../src/constants/theme';
import { useApp } from '../../src/context/AppContext';
import { fetchPublicSessions } from '../../src/services/api';
import type { PublicSession } from '../../src/types/session';
import { computePrayerDay, formatTimeShort, PRAYER_LABELS } from '../../src/utils/prayerTimes';
import { parseQrTarget } from '../../src/utils/qrParser';

export default function HomeScreen() {
  const router = useRouter();
  const { preferences, updatePreferences, prayerSettings, entitlement, recentMosques } = useApp();

  const [sessions, setSessions] = useState<PublicSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [manualError, setManualError] = useState('');
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [tick, setTick] = useState(0);

  const currentLang = getLanguageOption(preferences.language);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const prayerDay = useMemo(
    () => computePrayerDay(prayerSettings, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prayerSettings, tick]
  );

  const loadSessions = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setNetworkError('');
      try {
        const list = await fetchPublicSessions(preferences.serverUrl);
        setSessions(list);
      } catch {
        setNetworkError('Could not reach server. Pull to retry or check Settings.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [preferences.serverUrl]
  );

  useEffect(() => {
    loadSessions(false);
  }, [loadSessions]);

  useFocusEffect(
    useCallback(() => {
      loadSessions(true);
    }, [loadSessions])
  );

  const openSession = (sessionId: string, host?: string, lang?: string) => {
    router.push({
      pathname: '/session/[id]',
      params: {
        id: sessionId,
        lang: lang || preferences.language,
        host: host || preferences.serverUrl,
      },
    });
  };

  const handleManualJoin = () => {
    setManualError('');
    const parsed = parseQrTarget(manualInput, preferences.serverUrl);
    if (!parsed) {
      setManualError('Enter a valid Mosque ID or Mishkah QR link.');
      return;
    }
    setManualInput('');
    openSession(parsed.sessionId, parsed.serverBaseUrl, parsed.language || preferences.language);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadSessions(true)} tintColor={COLORS.emerald} />
        }
      >
        {/* Brand Header */}
        <View style={styles.brandBar}>
          <View style={styles.brandLeft}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} resizeMode="cover" />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.brandTitle} numberOfLines={1}>Mishkah AI</Text>
              <Text style={styles.brandSub} numberOfLines={1}>Live Mosque Companion</Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <TouchableOpacity
              style={[styles.proPill, entitlement.isPro && styles.proPillActive]}
              onPress={() => router.push('/paywall')}
            >
              <Ionicons
                name={entitlement.isPro ? 'checkmark-circle' : 'diamond-outline'}
                size={13}
                color={entitlement.isPro ? COLORS.emeraldLight : COLORS.goldLight}
              />
              <Text style={[styles.proPillText, entitlement.isPro && { color: COLORS.emeraldLight }]}>
                {entitlement.isPro ? 'PRO' : 'Go Pro'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.langPill} onPress={() => setLangModalVisible(true)}>
              <Text style={styles.langFlag}>{currentLang.flag}</Text>
              <Text style={styles.langCode}>{currentLang.code.toUpperCase()}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Next Prayer Countdown Banner */}
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.prayerBanner}
          onPress={() => router.push('/(tabs)/prayer')}
        >
          <View>
            <Text style={styles.prayerCity}>{prayerSettings.cityName} • {prayerDay.hijriDateText}</Text>
            <Text style={styles.prayerTitle}>
              Next: {PRAYER_LABELS[prayerDay.nextPrayer]} at {formatTimeShort(prayerDay.nextPrayerTime)}
            </Text>
          </View>
          <View style={styles.countdownBadge}>
            <Text style={styles.countdownText}>{prayerDay.countdownText}</Text>
          </View>
        </TouchableOpacity>

        {/* Dual Hero Action Row */}
        <View style={styles.heroRow}>
          <TouchableOpacity
            activeOpacity={0.88}
            style={{ flex: 1.15 }}
            onPress={() => router.push('/scan')}
          >
            <LinearGradient
              colors={['#10b981', '#059669']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroTile}
            >
              <Ionicons name="qr-code-outline" size={26} color={COLORS.bg} />
              <Text style={styles.heroTileTitle}>Scan Mosque QR</Text>
              <Text style={styles.heroTileSub}>Zero-browser live Khutbah</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            style={{ flex: 1 }}
            onPress={() => router.push('/tools/personal-translator')}
          >
            <View style={styles.heroTileSecondary}>
              <Ionicons name="mic-outline" size={25} color={COLORS.emeraldLight} />
              <Text style={styles.heroSecTitle}>Translate Mic</Text>
              <Text style={styles.heroSecSub}>Any sermon anywhere</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* 4-Tile Super-App Quick Hub */}
        <View style={styles.quickGrid}>
          <TouchableOpacity
            style={styles.quickTile}
            onPress={() => router.push({ pathname: '/(tabs)/ai', params: { tab: 'scholar' } })}
          >
            <View style={[styles.quickIcon, { backgroundColor: COLORS.emeraldMuted }]}>
              <Ionicons name="school-outline" size={20} color={COLORS.emeraldLight} />
            </View>
            <Text style={styles.quickLabel}>AI Scholar</Text>
            <Text style={styles.quickSub}>Cited Fiqh & Q&A</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickTile}
            onPress={() => router.push({ pathname: '/(tabs)/ai', params: { tab: 'debater' } })}
          >
            <View style={[styles.quickIcon, { backgroundColor: COLORS.goldMuted }]}>
              <Ionicons name="chatbubbles-outline" size={20} color={COLORS.goldLight} />
            </View>
            <Text style={styles.quickLabel}>Explore / Debate</Text>
            <Text style={styles.quickSub}>Non-Muslim & Dawah</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickTile} onPress={() => router.push('/tools/halal-scanner')}>
            <View style={[styles.quickIcon, { backgroundColor: COLORS.emeraldMuted }]}>
              <Ionicons name="scan-outline" size={20} color={COLORS.emeraldLight} />
            </View>
            <Text style={styles.quickLabel}>Halal Scanner</Text>
            <Text style={styles.quickSub}>Photo, Barcode & E#</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickTile} onPress={() => router.push('/tools/zakat')}>
            <View style={[styles.quickIcon, { backgroundColor: COLORS.goldMuted }]}>
              <Ionicons name="calculator-outline" size={20} color={COLORS.goldLight} />
            </View>
            <Text style={styles.quickLabel}>Zakat Calc</Text>
            <Text style={styles.quickSub}>Transparent formula</Text>
          </TouchableOpacity>
        </View>

        {/* Live Mosques Section */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.liveDot} />
            <Text style={styles.sectionTitle}>Live & Ready Mosques</Text>
          </View>
          <TouchableOpacity onPress={() => loadSessions(true)}>
            <Text style={styles.refreshLink}>Refresh</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.emerald} />
            <Text style={styles.stateText}>Looking for active mosques…</Text>
          </View>
        ) : networkError ? (
          <View style={styles.stateBox}>
            <Ionicons name="cloud-offline-outline" size={22} color={COLORS.danger} />
            <Text style={styles.stateText}>{networkError}</Text>
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons name="radio-outline" size={22} color={COLORS.textMuted} />
            <Text style={styles.stateText}>
              No active Khutbah broadcast right now. Scan a mosque QR code or enter a code below.
            </Text>
          </View>
        ) : (
          <View style={styles.sessionList}>
            {sessions.map((item) => {
              const live = item.status === 'active';
              const paused = item.status === 'paused';
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.sessionCard}
                  activeOpacity={0.82}
                  onPress={() => openSession(item.id)}
                >
                  <View style={styles.sessionLeft}>
                    <View style={styles.sessionStatusRow}>
                      <View
                        style={[
                          styles.statusBadge,
                          live ? styles.badgeLive : paused ? styles.badgePaused : styles.badgeEnded,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            live ? styles.badgeTextLive : paused ? styles.badgeTextPaused : styles.badgeTextEnded,
                          ]}
                        >
                          {live ? '● LIVE' : paused ? '⏸ PAUSED' : 'ENDED'}
                        </Text>
                      </View>
                      <Text style={styles.listenerCount}>{item.activeListeners} listening</Text>
                    </View>
                    <Text style={styles.mosqueName} numberOfLines={1}>
                      {item.mosqueName}
                    </Text>
                    <Text style={styles.sessionCode}>Code: {item.id}</Text>
                  </View>

                  <View style={styles.joinCircle}>
                    <Text style={styles.joinCircleText}>Join</Text>
                    <Ionicons name="arrow-forward" size={14} color={COLORS.bg} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Join by Code / Link */}
        <Text style={[styles.sectionTitle, { marginTop: 18, marginBottom: 8 }]}>
          Join by Mosque Code or Link
        </Text>
        <View style={styles.manualCard}>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="e.g. mnn-lvdwj1 or https://..."
              placeholderTextColor={COLORS.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
              value={manualInput}
              onChangeText={(txt) => {
                setManualInput(txt);
                if (manualError) setManualError('');
              }}
              onSubmitEditing={handleManualJoin}
              returnKeyType="go"
            />
            <TouchableOpacity style={styles.manualBtn} onPress={handleManualJoin}>
              <Text style={styles.manualBtnText}>Join</Text>
            </TouchableOpacity>
          </View>
          {!!manualError && <Text style={styles.errorText}>{manualError}</Text>}
        </View>

        {/* Recent Mosques */}
        {recentMosques.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: 18, marginBottom: 8 }]}>
              Recent Mosques
            </Text>
            <View style={styles.recentList}>
              {recentMosques.slice(0, 4).map((mosque) => (
                <TouchableOpacity
                  key={mosque.id}
                  style={styles.recentItem}
                  onPress={() => openSession(mosque.id, mosque.serverUrl)}
                >
                  <View style={styles.recentIcon}>
                    <Ionicons name="time-outline" size={17} color={COLORS.emeraldLight} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recentName} numberOfLines={1}>
                      {mosque.mosqueName}
                    </Text>
                    <Text style={styles.recentSub}>{mosque.id}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color={COLORS.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* Respectful Halal Native Ad Card (Free Tier Only) */}
        <HalalNativeAdCard placement="home" indexSeed={0} />
      </ScrollView>

      <LanguageModal
        visible={langModalVisible}
        selectedCode={preferences.language}
        onSelect={(code) => updatePreferences({ language: code })}
        onClose={() => setLangModalVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 15, paddingTop: 10, paddingBottom: 26 },
  brandBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 8 },
  brandLeft: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 },
  logo: { width: 38, height: 38, borderRadius: 11 },
  brandTitle: { fontSize: 17.5, fontWeight: '800', color: COLORS.text },
  brandSub: { fontSize: 11, color: COLORS.textMuted },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  proPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.goldMuted,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  proPillActive: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: COLORS.emerald,
  },
  proPillText: { fontSize: 11.5, fontWeight: '800', color: COLORS.goldLight },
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
  langFlag: { fontSize: 13.5 },
  langCode: { fontSize: 11.5, fontWeight: '800', color: COLORS.emeraldLight },
  prayerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
  },
  prayerCity: { fontSize: 11.5, color: COLORS.textMuted, fontWeight: '600' },
  prayerTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  countdownBadge: {
    backgroundColor: COLORS.emeraldMuted,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  countdownText: { color: COLORS.emeraldLight, fontWeight: '800', fontSize: 12.5 },
  heroRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  heroTile: { borderRadius: 18, padding: 15, gap: 4, minHeight: 112, justifyContent: 'space-between' },
  heroTileTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.bg, marginTop: 6 },
  heroTileSub: { fontSize: 11.5, fontWeight: '600', color: 'rgba(7,21,16,0.8)' },
  heroTileSecondary: {
    borderRadius: 18,
    padding: 15,
    gap: 4,
    minHeight: 112,
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  heroSecTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginTop: 6 },
  heroSecSub: { fontSize: 11.5, color: COLORS.textMuted },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginBottom: 18 },
  quickTile: {
    width: '48.5%',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12,
    gap: 3,
  },
  quickIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 3 },
  quickLabel: { fontSize: 13.5, fontWeight: '800', color: COLORS.text },
  quickSub: { fontSize: 11, color: COLORS.textMuted },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.emerald },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  refreshLink: { fontSize: 12.5, fontWeight: '700', color: COLORS.emeraldLight },
  stateBox: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 16,
    alignItems: 'center',
    gap: 7,
  },
  stateText: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  sessionList: { gap: 9 },
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 13,
    gap: 10,
  },
  sessionLeft: { flex: 1 },
  sessionStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  badgeLive: { backgroundColor: COLORS.emeraldMuted, borderColor: 'rgba(16,185,129,0.45)' },
  badgePaused: { backgroundColor: COLORS.goldMuted, borderColor: 'rgba(245,158,11,0.45)' },
  badgeEnded: { backgroundColor: COLORS.dangerMuted, borderColor: 'rgba(239,68,68,0.4)' },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  badgeTextLive: { color: COLORS.emeraldLight },
  badgeTextPaused: { color: COLORS.goldLight },
  badgeTextEnded: { color: COLORS.danger },
  listenerCount: { fontSize: 11.5, color: COLORS.textMuted, fontWeight: '600' },
  mosqueName: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
  sessionCode: { fontSize: 11.5, color: COLORS.textSubtle, marginTop: 2 },
  joinCircle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.emerald,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  joinCircleText: { color: COLORS.bg, fontSize: 13, fontWeight: '800' },
  manualCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, padding: 11 },
  manualRow: { flexDirection: 'row', gap: 8 },
  manualInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: COLORS.text,
    fontSize: 13.5,
  },
  manualBtn: { backgroundColor: COLORS.emerald, borderRadius: 11, paddingHorizontal: 16, justifyContent: 'center' },
  manualBtnText: { color: COLORS.bg, fontWeight: '800', fontSize: 13.5 },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 6 },
  recentList: { gap: 7, marginBottom: 8 },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    padding: 11,
  },
  recentIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: COLORS.emeraldMuted, alignItems: 'center', justifyContent: 'center' },
  recentName: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  recentSub: { fontSize: 11.5, color: COLORS.textMuted },
});
