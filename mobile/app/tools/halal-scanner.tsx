import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { type ApiQuotaError, postHalalScan } from '../../src/services/api';
import type { HalalScanResult } from '../../src/types/superapp';
import { filterOfflineAdditives } from '../../src/utils/halalLocalDb';

export default function HalalScannerScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { deviceId, preferences, madhhab, entitlement, setEntitlementLocal } = useApp();

  const [mode, setMode] = useState<'ingredients' | 'barcode' | 'enumbers'>('ingredients');
  const [ingredientsText, setIngredientsText] = useState('');
  const [barcode, setBarcode] = useState('');
  const [enumQuery, setEnumQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<HalalScanResult | null>(null);
  const [upgradeMsg, setUpgradeMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const filteredAdditives = useMemo(() => filterOfflineAdditives(enumQuery), [enumQuery]);

  const handleAnalyze = async (payload: { imageBase64?: string; mimeType?: string; ingredientsText?: string; barcode?: string }) => {
    setLoading(true);
    setErrorMsg('');
    setResult(null);
    try {
      const res = await postHalalScan(preferences.serverUrl, {
        deviceId,
        madhhab,
        language: preferences.language,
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
      setErrorMsg('Camera label capture works natively on iPhone/Android. Paste ingredients below to test on web!');
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const ImagePicker = require('expo-image-picker');
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Camera/Gallery permission is needed to scan product labels.');
        return;
      }
      const picked = useCamera
        ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.6 });
      if (picked.canceled || !picked.assets?.[0]?.base64) return;
      await handleAnalyze({
        imageBase64: picked.assets[0].base64,
        mimeType: picked.assets[0].mimeType || 'image/jpeg',
      });
    } catch {
      setErrorMsg('Could not open camera on this device.');
    }
  };

  const verdictStyle =
    result?.status === 'HALAL'
      ? { bg: COLORS.emeraldMuted, border: COLORS.emerald, color: COLORS.emeraldLight, icon: 'checkmark-circle' }
      : result?.status === 'HARAM'
      ? { bg: COLORS.dangerMuted, border: COLORS.danger, color: COLORS.danger, icon: 'close-circle' }
      : { bg: COLORS.goldMuted, border: COLORS.gold, color: COLORS.goldLight, icon: 'warning' };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>AI Halal Label Scanner</Text>
          <Text style={styles.sub}>
            {entitlement.isPro ? 'Pro Unlimited Scans' : `${entitlement.remaining.halalScanToday}/${entitlement.limits.halalScanPerDay} free AI scans today`}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Photo Capture Hero Buttons */}
        <View style={styles.photoRow}>
          <TouchableOpacity style={styles.photoBtn} onPress={() => handlePickPhoto(true)}>
            <Ionicons name="camera" size={20} color={COLORS.bg} />
            <Text style={styles.photoBtnText}>Scan Label Photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.photoBtnSec} onPress={() => handlePickPhoto(false)}>
            <Ionicons name="image-outline" size={20} color={COLORS.emeraldLight} />
            <Text style={styles.photoBtnSecText}>Upload Photo</Text>
          </TouchableOpacity>
        </View>

        {/* Mode Switcher */}
        <View style={styles.segment}>
          {[
            { id: 'ingredients', label: 'Paste Text' },
            { id: 'barcode', label: 'Barcode' },
            { id: 'enumbers', label: 'E-Numbers (Offline)' },
          ].map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[styles.segBtn, mode === m.id && styles.segBtnActive]}
              onPress={() => setMode(m.id as any)}
            >
              <Text style={[styles.segText, mode === m.id && styles.segTextActive]}>{m.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {mode === 'ingredients' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Paste Ingredient List</Text>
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
                <Text style={styles.sampleText}>Try Haram Sample</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.sampleChip}
                onPress={() => setIngredientsText('Oats, honey, sunflower oil, soy lecithin (E322), pectin (E440)')}
              >
                <Text style={styles.sampleText}>Try Halal Sample</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={[styles.submitBtn, (!ingredientsText.trim() || loading) && { opacity: 0.5 }]}
              disabled={!ingredientsText.trim() || loading}
              onPress={() => handleAnalyze({ ingredientsText })}
            >
              <Text style={styles.submitText}>Check Halal Status</Text>
            </TouchableOpacity>
          </View>
        )}

        {mode === 'barcode' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Enter EAN / UPC Barcode Number</Text>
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
            <Text style={styles.loadingText}>Analyzing ingredients & E-numbers…</Text>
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
                <Text style={[styles.verdictStatus, { color: verdictStyle.color }]}>{result.status}</Text>
                <Text style={styles.verdictProduct}>{result.productName}</Text>
              </View>
            </View>
            <Text style={styles.verdictSummary}>{result.summary}</Text>

            {result.flaggedIngredients.length > 0 && (
              <View style={{ gap: 6, marginTop: 6 }}>
                <Text style={styles.subHead}>Flagged Ingredients:</Text>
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
          </View>
        )}
      </ScrollView>

      <UpgradeBannerModal
        visible={Boolean(upgradeMsg)}
        message={upgradeMsg}
        onClose={() => setUpgradeMsg('')}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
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
    backgroundColor: 'COLORS.fillSubtle',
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
  photoBtnText: { color: COLORS.bg, fontWeight: '800', fontSize: 13.5 },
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
  segment: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 12, padding: 3, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  segBtnActive: { backgroundColor: COLORS.emerald },
  segText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  segTextActive: { color: COLORS.bg },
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
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 14,
  },
  textArea: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    color: COLORS.text,
    fontSize: 14,
    minHeight: 92,
    textAlignVertical: 'top',
  },
  sampleRow: { flexDirection: 'row', gap: 8 },
  sampleChip: { backgroundColor: 'COLORS.fillSubtle', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  sampleText: { color: COLORS.emeraldLight, fontSize: 11.5, fontWeight: '700' },
  submitBtn: { backgroundColor: COLORS.emerald, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  submitText: { color: COLORS.bg, fontWeight: '800', fontSize: 14.5 },
  enumCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 11,
    gap: 4,
  },
  enumHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  enumCode: { fontSize: 13.5, fontWeight: '800', color: COLORS.text, flex: 1 },
  enumStatus: { fontSize: 11.5, fontWeight: '800' },
  enumReason: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
  loadingCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.card, borderRadius: 14, padding: 14 },
  loadingText: { color: COLORS.textMuted, fontSize: 13.5 },
  errBox: { backgroundColor: COLORS.dangerMuted, borderRadius: 12, padding: 11 },
  errText: { color: COLORS.danger, fontSize: 13 },
  verdictCard: { borderWidth: 1.5, borderRadius: 16, padding: 15, gap: 8 },
  verdictHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  verdictStatus: { fontSize: 20, fontWeight: '800' },
  verdictProduct: { fontSize: 13.5, fontWeight: '700', color: COLORS.text },
  verdictSummary: { fontSize: 13.5, color: COLORS.textSecondary, lineHeight: 20 },
  subHead: { fontSize: 12.5, fontWeight: '800', color: COLORS.text },
  flagRow: { backgroundColor: 'rgba(7,21,16,0.55)', borderRadius: 10, padding: 9, gap: 2 },
  flagName: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  flagReason: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
});
