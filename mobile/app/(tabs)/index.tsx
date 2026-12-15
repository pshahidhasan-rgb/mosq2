import React, { useCallback, useEffect, useState } from 'react';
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
import { LanguageModal } from '../../src/components/LanguageModal';
import { getLanguageOption } from '../../src/constants/languages';
import { COLORS } from '../../src/constants/theme';
import { useApp } from '../../src/context/AppContext';
import { fetchPublicSessions } from '../../src/services/api';
import type { PublicSession } from '../../src/types/session';
import { parseQrTarget } from '../../src/utils/qrParser';

export default function HomeScreen() {
  const router = useRouter();
  const { preferences, updatePreferences, recentMosques } = useApp();

  const [sessions, setSessions] = useState<PublicSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [manualError, setManualError] = useState('');
  const [langModalVisible, setLangModalVisible] = useState(false);

  const currentLang = getLanguageOption(preferences.language);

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
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadSessions(true)}
            tintColor={COLORS.emerald}
          />
        }
      >
        {/* Top Brand Bar */}
        <View style={styles.brandBar}>
          <View style={styles.brandLeft}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logo}
              resizeMode="cover"
            />
            <View>
              <Text style={styles.brandTitle}>Mishkah AI</Text>
              <Text style={styles.brandSub}>Live Mosque Khutbah Translation</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.langPill}
            onPress={() => setLangModalVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.langFlag}>{currentLang.flag}</Text>
            <Text style={styles.langCode}>{currentLang.code.toUpperCase()}</Text>
            <Ionicons name="chevron-down" size={14} color={COLORS.emeraldLight} />
          </TouchableOpacity>
        </View>

        {/* Tarjam-Inspired Hero QR Scanner CTA */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => router.push('/(tabs)/scan')}
          style={styles.heroWrap}
        >
          <LinearGradient
            colors={['#10b981', '#059669', '#065f46']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroIconWrap}>
              <Ionicons name="qr-code-outline" size={32} color={COLORS.bg} />
            </View>
            <View style={styles.heroTextCol}>
              <Text style={styles.heroTitle}>Scan Mosque QR Code</Text>
              <Text style={styles.heroSubtitle}>
                Opens live Khutbah translation & studio audio directly in the app — no browser needed.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color="rgba(7,21,16,0.75)" />
          </LinearGradient>
        </TouchableOpacity>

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
            <Ionicons name="cloud-offline-outline" size={24} color={COLORS.danger} />
            <Text style={styles.stateText}>{networkError}</Text>
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons name="radio-outline" size={24} color={COLORS.textMuted} />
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
                          live
                            ? styles.badgeLive
                            : paused
                            ? styles.badgePaused
                            : styles.badgeEnded,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            live
                              ? styles.badgeTextLive
                              : paused
                              ? styles.badgeTextPaused
                              : styles.badgeTextEnded,
                          ]}
                        >
                          {live ? '● LIVE' : paused ? '⏸ PAUSED' : 'ENDED'}
                        </Text>
                      </View>
                      <Text style={styles.listenerCount}>
                        {item.activeListeners} listening
                      </Text>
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
        <Text style={[styles.sectionTitle, { marginTop: 22, marginBottom: 10 }]}>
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
            <Text style={[styles.sectionTitle, { marginTop: 22, marginBottom: 10 }]}>
              Recent Mosques
            </Text>
            <View style={styles.recentList}>
              {recentMosques.slice(0, 5).map((mosque) => (
                <TouchableOpacity
                  key={mosque.id}
                  style={styles.recentItem}
                  activeOpacity={0.8}
                  onPress={() => openSession(mosque.id, mosque.serverUrl)}
                >
                  <View style={styles.recentIcon}>
                    <Ionicons name="time-outline" size={18} color={COLORS.emeraldLight} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recentName} numberOfLines={1}>
                      {mosque.mosqueName}
                    </Text>
                    <Text style={styles.recentSub} numberOfLines={1}>
                      {mosque.id}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}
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
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 32,
  },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  logo: {
    width: 42,
    height: 42,
    borderRadius: 12,
  },
  brandTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.text,
    letterSpacing: -0.3,
  },
  brandSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  langFlag: {
    fontSize: 15,
  },
  langCode: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.emeraldLight,
  },
  heroWrap: {
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 22,
    shadowColor: COLORS.emerald,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 18,
  },
  heroIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextCol: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    color: COLORS.bg,
  },
  heroSubtitle: {
    fontSize: 12.5,
    color: 'rgba(7,21,16,0.82)',
    lineHeight: 17.5,
    marginTop: 3,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.emerald,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  refreshLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.emeraldLight,
  },
  stateBox: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  stateText: {
    color: COLORS.textMuted,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  sessionList: {
    gap: 10,
  },
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
    gap: 12,
  },
  sessionLeft: {
    flex: 1,
  },
  sessionStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeLive: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  badgePaused: {
    backgroundColor: COLORS.goldMuted,
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  badgeEnded: {
    backgroundColor: COLORS.dangerMuted,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  badgeTextLive: { color: COLORS.emeraldLight },
  badgeTextPaused: { color: COLORS.goldLight },
  badgeTextEnded: { color: COLORS.danger },
  listenerCount: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  mosqueName: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  sessionCode: {
    fontSize: 12,
    color: COLORS.textSubtle,
    marginTop: 2,
  },
  joinCircle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.emerald,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  joinCircleText: {
    color: COLORS.bg,
    fontSize: 13.5,
    fontWeight: '800',
  },
  manualCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 12,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  manualInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 14,
  },
  manualBtn: {
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualBtnText: {
    color: COLORS.bg,
    fontWeight: '800',
    fontSize: 14.5,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12.5,
    marginTop: 8,
  },
  recentList: {
    gap: 8,
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12,
  },
  recentIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.emeraldMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  recentSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
});
