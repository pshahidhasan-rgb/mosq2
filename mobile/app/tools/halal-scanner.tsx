import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { UpgradeBannerModal } from '../../src/components/UpgradeBannerModal';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';
import { type ApiQuotaError, postHalalScan } from '../../src/services/api';
import type { HalalScanResult } from '../../src/types/superapp';
import { filterOfflineAdditives } from '../../src/utils/halalLocalDb';

export default function UniversalScannerScreen() {
  const { colors: COLORS, metrics } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { t } = useT();
  const { deviceId, preferences, madhhab, entitlement, setEntitlementLocal } = useApp();

  const [mode, setMode] = useState<'ask' | 'ingredients' | 'barcode' | 'enumbers'>('ask');
  const [userQuery, setUserQuery] = useState('');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [ingredientsText, setIngredientsText] = useState('');
  const [barcode, setBarcode] = useState('');
  const [enumQuery, setEnumQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<HalalScanResult | null>(null);
  const [upgradeMsg, setUpgradeMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const filteredAdditives = useMemo(() => filterOfflineAdditives(enumQuery), [enumQuery]);

  const handleAnalyze = async (payload: {
    imageBase64?: string;
    mimeType?: string;
    ingredientsText?: string;
    barcode?: string;
    userQuery?: string;
  }) => {
    setLoading(true);
    setErrorMsg('');
    setResult(null);
    try {
      const res = await postHalalScan(preferences.serverUrl, {
        deviceId,
        madhhab,
        language: preferences.language,
        enableWebSearch: true,
        ...payload,
      });
      if (res.entitlement) setEntitlementLocal(res.entitlement);
      setResult(res);
    } catch (err) {
      const qErr = err as ApiQuotaError;
      if (qErr.entitlement) setEntitlementLocal(qErr.entitlement);
      if (qErr.quotaExceeded) {
        setUpgradeMsg(qErr.message);
      } else {
        setErrorMsg(qErr.message || 'Could not analyze right now.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePickPhoto = async (useCamera: boolean) => {
    if (Platform.OS === 'web') {
      setErrorMsg('Camera capture works natively on Android & iPhone. Use Ask / Paste Text below on web.');
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const ImagePicker = require('expo-image-picker');
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Camera/Gallery permission is needed to scan photos.');
        return;
      }
      const picked = useCamera
        ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.65 })
        : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.65 });
      if (picked.canceled || !picked.assets?.[0]?.base64) return;
      const asset = picked.assets[0];
      setPreviewUri(asset.uri || null);
      await handleAnalyze({
        imageBase64: asset.base64,
        mimeType: asset.mimeType || 'image/jpeg',
        userQuery: userQuery.trim() || undefined,
      });
    } catch {
      setErrorMsg('Could not open camera on this device.');
    }
  };

  const verdictStyle =
    result?.status === 'HALAL'
      ? { bg: COLORS.emeraldMuted, border: COLORS.emerald, color: COLORS.emeraldLight, icon: 'checkmark-circle', label: 'HALAL' }
      : result?.status === 'HARAM'
      ? { bg: COLORS.dangerMuted, border: COLORS.danger, color: COLORS.danger, icon: 'close-circle', label: 'HARAM' }
      : result?.status === 'NEUTRAL'
      ? { bg: 'rgba(56, 189, 248, 0.14)', border: '#38bdf8', color: '#7dd3fc', icon: 'information-circle', label: t('scanner.neutral') }
      : { bg: COLORS.goldMuted, border: COLORS.gold, color: COLORS.goldLight, icon: 'warning', label: result?.status || 'DOUBTFUL' };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('ai.scannerTitle')}</Text>
          <Text style={styles.sub}>
            {entitlement.isPro ? 'Pro Unlimited' : `${entitlement.remaining.halalScanToday}/${entitlement.limits.halalScanPerDay} free AI scans today`}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Universal Camera + Upload Photo Hero Buttons */}
        <View style={styles.photoRow}>
          <TouchableOpacity style={styles.photoBtn} onPress={() => handlePickPhoto(true)}>
            <Ionicons name="camera" size={20} color={COLORS.onAccent} />
            <Text style={styles.photoBtnText}>{t('scanner.camera')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.photoBtnSec} onPress={() => handlePickPhoto(false)}>
            <Ionicons name="image-outline" size={20} color={COLORS.emeraldLight} />
            <Text style={styles.photoBtnSecText}>{t('scanner.gallery')}</Text>
          </TouchableOpacity>
        </View>

        {previewUri && (
          <View style={styles.previewWrap}>
            <Image source={{ uri: previewUri }} style={styles.previewImg} resizeMode="cover" />
            <TouchableOpacity style={styles.previewClose} onPress={() => setPreviewUri(null)}>
              <Ionicons name="close" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        {/* Mode Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.segment}>
          {[
            { id: 'ask', label: t('scanner.askTab') },
            { id: 'ingredients', label: t('scanner.pasteTab') },
            { id: 'barcode', label: t('scanner.barcodeTab') },
            { id: 'enumbers', label: t('scanner.enumbersTab') },
          ].map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[styles.segBtn, mode === m.id && styles.segBtnActive]}
              onPress={() => setMode(m.id as any)}
            >
              <Text style={[styles.segText, mode === m.id && styles.segTextActive]}>{m.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {mode === 'ask' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>{t('scanner.askTab')}</Text>
            <TextInput
              style={styles.textArea}
              multiline
              numberOfLines={3}
              placeholder={t('scanner.askPlaceholder')}
              placeholderTextColor={COLORS.textSubtle}
              value={userQuery}
              onChangeText={setUserQuery}
            />
            <TouchableOpacity
              style={[styles.submitBtn, (!userQuery.trim() || loading) && { opacity: 0.5 }]}
              disabled={!userQuery.trim() || loading}
              onPress={() => handleAnalyze({ userQuery: userQuery.trim() })}
            >
              <Ionicons name="sparkles" size={16} color={COLORS.onAccent} />
              <Text style={styles.submitText}>{t('scanner.analyzeBtn')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {mode === 'ingredients' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>{t('scanner.pasteTab')}</Text>
            <TextInput
              style={styles.textArea}
              multiline
              numberOfLines={4}
              placeholder="e.g. Sugar, wheat flour, gelatin (E441), E120 carmine, soy lecithin…"
              placeholderTextColor={COLORS.textSubtle}
              value={ingredientsText}
              onChangeText={setIngredientsText}
            />
            <View style={styles.sampleRow}>
              <TouchableOpacity
                style={styles.sampleChip}
                onPress={() => setIngredientsText('Sugar, glucose syrup, gelatin (E441), E120 carmine, citric acid')}
              >
                <Text style={styles.sampleText}>Haram Sample</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.sampleChip}
                onPress={() => setIngredientsText('Oats, honey, sunflower oil, soy lecithin (E322), pectin (E440)')}
              >
                <Text style={styles.sampleText}>Halal Sample</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={[styles.submitBtn, (!ingredientsText.trim() || loading) && { opacity: 0.5 }]}
              disabled={!ingredientsText.trim() || loading}
              onPress={() => handleAnalyze({ ingredientsText })}
            >
              <Text style={styles.submitText}>{t('scanner.analyzeBtn')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {mode === 'barcode' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>EAN / UPC Barcode</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 5449000000996"
              placeholderTextColor={COLORS.textSubtle}
              keyboardType="numeric"
              value={barcode}
              onChangeText={setBarcode}
            />
            <TouchableOpacity
              style={[styles.submitBtn, (!barcode.trim() || loading) && { opacity: 0.5 }]}
              disabled={!barcode.trim() || loading}
              onPress={() => handleAnalyze({ barcode: barcode.trim() })}
            >
              <Text style={styles.submitText}>Lookup Barcode</Text>
            </TouchableOpacity>
          </View>
        )}

        {mode === 'enumbers' && (
          <View style={{ gap: 8 }}>
            <TextInput
              style={styles.input}
              placeholder="Filter E-number offline (e.g. E120, E441, gelatin)…"
              placeholderTextColor={COLORS.textSubtle}
              value={enumQuery}
              onChangeText={setEnumQuery}
            />
            {filteredAdditives.map((item) => (
              <View key={item.code} style={styles.enumCard}>
                <View style={styles.enumHead}>
                  <Text style={styles.enumCode}>
                    {item.code} • {item.name}
                  </Text>
                  <Text
                    style={[
                      styles.enumStatus,
                      item.status === 'HALAL'
                        ? { color: COLORS.emeraldLight }
                        : item.status === 'HARAM'
                        ? { color: COLORS.danger }
                        : { color: COLORS.goldLight },
                    ]}
                  >
                    {item.status}
                  </Text>
                </View>
                <Text style={styles.enumReason}>{item.reason}</Text>
              </View>
            ))}
          </View>
        )}

        {loading && (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={COLORS.emerald} />
            <Text style={styles.loadingText}>{t('common.loading')}</Text>
          </View>
        )}

        {!!errorMsg && (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        )}

        {result && (
          <View style={[styles.verdictCard, { backgroundColor: verdictStyle.bg, borderColor: verdictStyle.border }]}>
            <View style={styles.verdictHead}>
              <Ionicons name={verdictStyle.icon as any} size={26} color={verdictStyle.color} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.verdictStatus, { color: verdictStyle.color }]}>{verdictStyle.label}</Text>
                <Text style={styles.verdictProduct}>{result.productName}</Text>
              </View>
            </View>
            <Text allowFontScaling={false} style={[styles.verdictSummary, { fontSize: metrics.body, lineHeight: metrics.lineHeight }]}>
              {result.summary}
            </Text>

            {result.flaggedIngredients.length > 0 && (
              <View style={{ gap: 6, marginTop: 6 }}>
                {result.flaggedIngredients.map((f, idx) => (
                  <View key={idx} style={styles.flagRow}>
                    <Text style={styles.flagName}>
                      {f.status === 'HARAM' ? '🚫' : '⚠️'} {f.name} ({f.status})
                    </Text>
                    <Text style={styles.flagReason}>{f.reason}</Text>
                  </View>
                ))}
              </View>
            )}

            {result.sources && result.sources.length > 0 && (
              <View style={styles.sourcesWrap}>
                <Text style={styles.sourcesTitle}>{t('scanner.sourcesTitle')}</Text>
                {result.sources.map((src, i) => (
                  <View key={i} style={styles.sourceItem}>
                    <Text style={styles.sourceLabel}>
                      {src.type === 'classical' ? '📚 ' : '🌐 '}
                      {src.label}
                    </Text>
                    <Text style={styles.sourceSnip} numberOfLines={2}>{src.snippet}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <UpgradeBannerModal visible={Boolean(upgradeMsg)} message={upgradeMsg} onClose={() => setUpgradeMsg('')} />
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
    content: { padding: 14, gap: 12, paddingBottom: 32 },
    photoRow: { flexDirection: 'row', gap: 9 },
    photoBtn: {
      flex: 1.2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: COLORS.emerald,
      borderRadius: 14,
      paddingVertical: 13,
    },
    photoBtnText: { color: COLORS.onAccent, fontWeight: '800', fontSize: 13.5 },
    photoBtnSec: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      borderRadius: 14,
      paddingVertical: 13,
    },
    photoBtnSecText: { color: COLORS.emeraldLight, fontWeight: '800', fontSize: 13 },
    previewWrap: { borderRadius: 14, overflow: 'hidden', position: 'relative' },
    previewImg: { width: '100%', height: 170, borderRadius: 14 },
    previewClose: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: 'rgba(0,0,0,0.65)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    segment: { gap: 6, paddingVertical: 2 },
    segBtn: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    segBtnActive: { backgroundColor: COLORS.emerald, borderColor: COLORS.emerald },
    segText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
    segTextActive: { color: COLORS.onAccent },
    card: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 14,
      gap: 10,
    },
    cardLabel: { fontSize: 13.5, fontWeight: '700', color: COLORS.text },
    input: {
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: COLORS.text,
      fontSize: 14,
    },
    textArea: {
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 11,
      padding: 11,
      color: COLORS.text,
      fontSize: 14,
      minHeight: 84,
      textAlignVertical: 'top',
    },
    sampleRow: { flexDirection: 'row', gap: 8 },
    sampleChip: { backgroundColor: COLORS.fillSubtle, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    sampleText: { color: COLORS.emeraldLight, fontSize: 11.5, fontWeight: '700' },
    submitBtn: {
      flexDirection: 'row',
      gap: 6,
      backgroundColor: COLORS.emerald,
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    submitText: { color: COLORS.onAccent, fontWeight: '800', fontSize: 14 },
    enumCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 13,
      padding: 12,
      gap: 4,
    },
    enumHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    enumCode: { fontSize: 13.5, fontWeight: '800', color: COLORS.text, flex: 1 },
    enumStatus: { fontSize: 11.5, fontWeight: '800' },
    enumReason: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
    loadingCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 14 },
    loadingText: { color: COLORS.textMuted, fontSize: 13 },
    errBox: { backgroundColor: COLORS.dangerMuted, borderRadius: 12, padding: 12 },
    errText: { color: COLORS.danger, fontSize: 13 },
    verdictCard: { borderWidth: 1.5, borderRadius: 16, padding: 15, gap: 9 },
    verdictHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    verdictStatus: { fontSize: 17, fontWeight: '900' },
    verdictProduct: { fontSize: 13.5, fontWeight: '700', color: COLORS.text },
    verdictSummary: { color: COLORS.textSecondary },
    flagRow: { backgroundColor: COLORS.fillSubtle, borderRadius: 10, padding: 9, gap: 2 },
    flagName: { fontSize: 12.5, fontWeight: '800', color: COLORS.text },
    flagReason: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
    sourcesWrap: { borderTopWidth: 1, borderTopColor: COLORS.fillStrong, paddingTop: 9, gap: 6 },
    sourcesTitle: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted, textTransform: 'uppercase' },
    sourceItem: { backgroundColor: COLORS.fillSubtle, borderRadius: 9, padding: 8, gap: 2 },
    sourceLabel: { fontSize: 12, fontWeight: '800', color: COLORS.text },
    sourceSnip: { fontSize: 11.5, color: COLORS.textMuted, lineHeight: 16 },
  });
