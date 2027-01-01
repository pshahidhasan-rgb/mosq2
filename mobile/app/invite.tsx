import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../src/context/AppContext';
import { useT } from '../src/i18n/I18nContext';
import { fetchInviteQr } from '../src/services/api';

const CARD_THEMES = [
  { id: 'obsidian', bg: ['#2c2a2c', '#181819'] as [string, string], fg: '#f4f4f5', swatch: '#2c2a2c' },
  { id: 'white', bg: ['#f7f7f5', '#e7e5e4'] as [string, string], fg: '#18181b', swatch: '#f7f7f5' },
  { id: 'emerald', bg: ['#0e4f38', '#06261b'] as [string, string], fg: '#ecfdf5', swatch: '#0e4f38' },
  { id: 'amber', bg: ['#6c350a', '#351904'] as [string, string], fg: '#fef3c7', swatch: '#6c350a' },
  { id: 'navy', bg: ['#12224a', '#091124'] as [string, string], fg: '#e0e7ff', swatch: '#12224a' },
  { id: 'crimson', bg: ['#5e1212', '#2c0707'] as [string, string], fg: '#fee2e2', swatch: '#5e1212' },
  { id: 'teal', bg: ['#0e485c', '#06212b'] as [string, string], fg: '#cffafe', swatch: '#0e485c' },
  { id: 'espresso', bg: ['#3b2a1a', '#1d140c'] as [string, string], fg: '#f5ebdf', swatch: '#3b2a1a' },
  { id: 'burgundy', bg: ['#591233', '#290717'] as [string, string], fg: '#fce7f3', swatch: '#591233' },
  { id: 'cream', bg: ['#efe5cc', '#d8cab0'] as [string, string], fg: '#2b241a', swatch: '#efe5cc' },
];

export default function InviteFriendScreen() {
  const router = useRouter();
  const { preferences } = useApp();
  const { t } = useT();

  const [themeIdx, setThemeIdx] = useState(0);
  const [name, setName] = useState('NoorPath Member');
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [qrLoading, setQrLoading] = useState(false);

  const inviteLink = 'https://mishkah-apk.187.52.124.4.sslip.io/';
  const theme = CARD_THEMES[themeIdx] || CARD_THEMES[0];
  const monthYear = new Date().toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

  useEffect(() => {
    if (showQr && !qrUrl) {
      setQrLoading(true);
      fetchInviteQr(preferences.serverUrl)
        .then((res) => setQrUrl(res.dataUrl))
        .catch(() => {})
        .finally(() => setQrLoading(false));
    }
  }, [preferences.serverUrl, qrUrl, showQr]);

  const handleCopy = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(inviteLink);
      } else {
        await Share.share({ message: `Try NoorPath — Live Khutbah translation, Qur’an, Hadith & AI guide: ${inviteLink}` });
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleShare = async () => {
    try {
      await Share.share({
        title: 'NoorPath',
        message: `${name} invited you to try NoorPath — Real-time Khutbah translation, Qur’an, Kutub al-Sittah & AI Islamic Guide: ${inviteLink}`,
      });
    } catch {}
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color="#f5f5f6" />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={styles.shareIconBtn} onPress={handleShare}>
          <Ionicons name="share-outline" size={20} color="#f5f5f6" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.panel}>
          <Text style={styles.title}>{t('invite.title')}</Text>
          <Text style={styles.sub}>{t('invite.subtitle')}</Text>

          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCopy}>
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color="#0c0c0d" />
              <Text style={styles.primaryBtnText}>
                {copied ? t('invite.copied') : t('invite.copyLink')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secBtn} onPress={() => setShowQr((v) => !v)}>
              <Ionicons name="qr-code-outline" size={16} color="#f5f5f6" />
              <Text style={styles.secBtnText}>{t('invite.qrCode')}</Text>
            </TouchableOpacity>
          </View>

          {/* Qaf Islamic Arch Preview Card */}
          <LinearGradient colors={theme.bg} style={styles.archCard}>
            <View style={[styles.archTopPattern, { borderBottomColor: `${theme.fg}1A` }]}>
              <View style={[styles.archCurve, { borderColor: `${theme.fg}22` }]} />
            </View>

            <View style={styles.archCenter}>
              {showQr ? (
                qrLoading ? (
                  <ActivityIndicator color={theme.fg} />
                ) : qrUrl ? (
                  <View style={styles.qrFrame}>
                    <Image source={{ uri: qrUrl }} style={styles.qrImg} />
                  </View>
                ) : (
                  <Text style={[styles.cardWordmark, { color: theme.fg }]}>NoorPath</Text>
                )
              ) : (
                <Text style={[styles.cardWordmark, { color: theme.fg }]}>NoorPath</Text>
              )}
            </View>

            <View style={styles.archFooter}>
              <Text style={[styles.archFootText, { color: `${theme.fg}B8` }]} numberOfLines={1}>
                {name}
              </Text>
              <Text style={[styles.archFootText, { color: `${theme.fg}98` }]}>{monthYear}</Text>
            </View>
          </LinearGradient>

          {/* 10 Color Swatches (matches Image 5) */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches}>
            {CARD_THEMES.map((th, idx) => {
              const selected = idx === themeIdx;
              return (
                <TouchableOpacity
                  key={th.id}
                  style={[
                    styles.swatch,
                    { backgroundColor: th.swatch },
                    selected && styles.swatchSelected,
                  ]}
                  onPress={() => setThemeIdx(idx)}
                >
                  {selected && (
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={th.id === 'white' || th.id === 'cream' ? '#18181b' : '#ffffff'}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TextInput
            style={styles.nameInput}
            placeholder={t('invite.cardNamePlaceholder')}
            placeholderTextColor="rgba(245,245,246,0.42)"
            value={name}
            onChangeText={setName}
            maxLength={32}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0c0c0d' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  closeBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  shareIconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, flexGrow: 1, justifyContent: 'center' },
  panel: {
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 26,
    padding: 20,
    gap: 14,
  },
  title: { fontSize: 28, fontWeight: '800', color: '#f5f5f6', letterSpacing: -0.4 },
  sub: { fontSize: 14, color: 'rgba(245,245,246,0.6)', marginTop: -8 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  primaryBtn: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#f5f5f6',
    borderRadius: 999,
    paddingVertical: 12,
  },
  primaryBtnText: { color: '#0c0c0d', fontSize: 13.5, fontWeight: '800' },
  secBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#242428',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 999,
    paddingVertical: 12,
  },
  secBtnText: { color: '#f5f5f6', fontSize: 13.5, fontWeight: '700' },
  archCard: {
    borderRadius: 24,
    height: 310,
    overflow: 'hidden',
    justifyContent: 'space-between',
    marginTop: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  archTopPattern: {
    height: 92,
    borderBottomWidth: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  archCurve: {
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 1.5,
    marginBottom: -145,
  },
  archCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cardWordmark: { fontSize: 32, fontWeight: '800', letterSpacing: -0.6 },
  qrFrame: { backgroundColor: '#ffffff', padding: 10, borderRadius: 16 },
  qrImg: { width: 150, height: 150 },
  archFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  archFootText: { fontSize: 12.5, fontWeight: '600' },
  swatches: { gap: 10, paddingVertical: 4 },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  swatchSelected: { borderWidth: 2.5, borderColor: '#ffffff' },
  nameInput: {
    backgroundColor: '#1e1e21',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    color: '#f5f5f6',
    fontSize: 13.5,
  },
});
