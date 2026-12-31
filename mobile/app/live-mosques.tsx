import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import type { Palette } from '../src/constants/palettes';
import { useApp } from '../src/context/AppContext';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import { useT } from '../src/i18n/I18nContext';
import { fetchPublicSessions } from '../src/services/api';
import type { PublicSession } from '../src/types/session';
import { parseQrTarget } from '../src/utils/qrParser';

export default function LiveMosquesScreen() {
  const router = useRouter();
  const { preferences, recentMosques } = useApp();
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [sessions, setSessions] = useState<PublicSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [manualError, setManualError] = useState('');

  const loadSessions = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setNetworkError('');
      try {
        const list = await fetchPublicSessions(preferences.serverUrl);
        setSessions(list);
      } catch {
        setNetworkError(t('mosques.networkError'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [preferences.serverUrl, t]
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
      setManualError(t('mosques.invalidCode'));
      return;
    }
    setManualInput('');
    openSession(parsed.sessionId, parsed.serverBaseUrl, parsed.language || preferences.language);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('mosques.title')}</Text>
          <Text style={styles.sub}>{t('mosques.subtitle')}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadSessions(true)} tintColor={COLORS.emerald} />
        }
      >
        <TouchableOpacity activeOpacity={0.88} onPress={() => router.push('/scan')}>
          <LinearGradient
            colors={['#10b981', '#059669']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.qrCard}
          >
            <Ionicons name="qr-code-outline" size={30} color="#071510" />
            <View style={{ flex: 1 }}>
              <Text style={styles.qrTitle}>{t('mosques.scanQr')}</Text>
              <Text style={styles.qrSub}>{t('mosques.scanQrSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color="#071510" />
          </LinearGradient>
        </TouchableOpacity>

        <View style={styles.sectionHeader}>
          <View style={styles.liveRow}>
            <View style={styles.liveDot} />
            <Text style={styles.sectionTitle}>{t('mosques.liveNow')}</Text>
          </View>
          <TouchableOpacity onPress={() => loadSessions(true)}>
            <Text style={styles.refreshLink}>{t('common.refresh')}</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.emerald} />
          </View>
        ) : networkError ? (
          <View style={styles.stateBox}>
            <Ionicons name="cloud-offline-outline" size={22} color={COLORS.danger} />
            <Text style={styles.stateText}>{networkError}</Text>
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons name="radio-outline" size={22} color={COLORS.textMuted} />
            <Text style={styles.stateText}>{t('mosques.noLive')}</Text>
          </View>
        ) : (
          <View style={{ gap: 9 }}>
            {sessions.map((item) => {
              const live = item.status === 'active';
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.sessionCard}
                  onPress={() => openSession(item.id)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.mosqueName} numberOfLines={1}>{item.mosqueName}</Text>
                    <Text style={styles.sessionMeta}>
                      {live ? '● LIVE' : item.status.toUpperCase()} • {t('mosques.listening', { count: item.activeListeners })} • {item.id}
                    </Text>
                  </View>
                  <View style={styles.joinPill}>
                    <Text style={styles.joinPillText}>{t('mosques.join')}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>{t('mosques.joinByCode')}</Text>
        <View style={styles.manualCard}>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder={t('mosques.codePlaceholder')}
              placeholderTextColor={COLORS.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
              value={manualInput}
              onChangeText={(txt) => {
                setManualInput(txt);
                if (manualError) setManualError('');
              }}
              onSubmitEditing={handleManualJoin}
            />
            <TouchableOpacity style={styles.manualBtn} onPress={handleManualJoin}>
              <Text style={styles.manualBtnText}>{t('mosques.join')}</Text>
            </TouchableOpacity>
          </View>
          {!!manualError && <Text style={styles.errText}>{manualError}</Text>}
        </View>

        {recentMosques.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: 18 }]}>{t('mosques.recent')}</Text>
            <View style={{ gap: 8 }}>
              {recentMosques.slice(0, 5).map((m) => (
                <TouchableOpacity
                  key={m.id}
                  style={styles.recentRow}
                  onPress={() => openSession(m.id, m.serverUrl)}
                >
                  <Ionicons name="time-outline" size={17} color={COLORS.textMuted} />
                  <Text style={styles.recentName} numberOfLines={1}>{m.mosqueName}</Text>
                  <Text style={styles.recentCode}>{m.id}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}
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
    title: { fontSize: 17, fontWeight: '800', color: COLORS.text },
    sub: { fontSize: 11.5, color: COLORS.textMuted },
    content: { padding: 14, gap: 10, paddingBottom: 32 },
    qrCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 16 },
    qrTitle: { fontSize: 16, fontWeight: '800', color: '#071510' },
    qrSub: { fontSize: 12, color: 'rgba(7,21,16,0.78)', marginTop: 1 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
    liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.emerald },
    sectionTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
    refreshLink: { fontSize: 12.5, fontWeight: '700', color: COLORS.emeraldLight },
    stateBox: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 20,
      alignItems: 'center',
      gap: 8,
    },
    stateText: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center' },
    sessionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 13,
    },
    mosqueName: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    sessionMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
    joinPill: { backgroundColor: COLORS.emerald, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
    joinPillText: { color: COLORS.onAccent, fontSize: 12.5, fontWeight: '800' },
    manualCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 12,
      gap: 8,
    },
    manualRow: { flexDirection: 'row', gap: 8 },
    manualInput: {
      flex: 1,
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: COLORS.text,
      fontSize: 13.5,
    },
    manualBtn: { backgroundColor: COLORS.emerald, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
    manualBtnText: { color: COLORS.onAccent, fontWeight: '800', fontSize: 13.5 },
    errText: { fontSize: 12, color: COLORS.danger },
    recentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      padding: 12,
    },
    recentName: { flex: 1, fontSize: 13.5, fontWeight: '700', color: COLORS.text },
    recentCode: { fontSize: 11.5, color: COLORS.textMuted, fontFamily: 'monospace' },
  });
