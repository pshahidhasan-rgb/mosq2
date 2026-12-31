import React, { useCallback, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import type { Palette } from '../src/constants/palettes';
import { useApp } from '../src/context/AppContext';
import { parseQrTarget } from '../src/utils/qrParser';

export default function ScanQrScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { preferences } = useApp();
  const [permission, requestPermission] = useCameraPermissions();

  const [torch, setTorch] = useState(false);
  const [scanError, setScanError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const scanLockRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      scanLockRef.current = false;
      setScanError('');
      return () => {
        setIsScreenFocused(false);
      };
    }, [])
  );

  const navigateFromCode = (rawData: string) => {
    const parsed = parseQrTarget(rawData, preferences.serverUrl);
    if (!parsed) {
      setScanError('Unrecognized QR code. Please scan a NoorPath mosque QR code.');
      setTimeout(() => {
        scanLockRef.current = false;
      }, 1500);
      return;
    }

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    router.push({
      pathname: '/session/[id]',
      params: {
        id: parsed.sessionId,
        lang: parsed.language || preferences.language,
        host: parsed.serverBaseUrl,
      },
    });
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    setScanError('');
    navigateFromCode(data);
  };

  const handleManualSubmit = () => {
    setScanError('');
    const parsed = parseQrTarget(manualValue, preferences.serverUrl);
    if (!parsed) {
      setScanError('Enter a valid Mosque ID or NoorPath join URL.');
      return;
    }
    setManualValue('');
    router.push({
      pathname: '/session/[id]',
      params: {
        id: parsed.sessionId,
        lang: parsed.language || preferences.language,
        host: parsed.serverBaseUrl,
      },
    });
  };

  const renderCameraOrFallback = () => {
    if (Platform.OS === 'web') {
      return (
        <View style={styles.permissionCard}>
          <Ionicons name="qr-code-outline" size={44} color={COLORS.emeraldLight} />
          <Text style={styles.permTitle}>Camera QR Scanner</Text>
          <Text style={styles.permBody}>
            On iPhone & Android, pointing your camera here scans any mosque QR code and opens the Khutbah directly without leaving the app. On web preview, paste a QR link or Mosque code below:
          </Text>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.permissionCard}>
          <Text style={styles.permBody}>Checking camera permission…</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.permissionCard}>
          <Ionicons name="camera-outline" size={44} color={COLORS.emeraldLight} />
          <Text style={styles.permTitle}>Camera Access Needed</Text>
          <Text style={styles.permBody}>
            Allow camera access so NoorPath can scan mosque QR codes instantly inside the app.
          </Text>
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
            <Text style={styles.permBtnText}>Allow Camera</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.cameraContainer}>
        {isScreenFocused && (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
        )}

        {/* Emerald Viewfinder Overlay */}
        <View style={styles.overlayWrap} pointerEvents="box-none">
          <View style={styles.viewfinder}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
          <Text style={styles.scanHint}>Align the mosque QR code inside the frame</Text>

          <TouchableOpacity
            style={styles.torchBtn}
            onPress={() => setTorch((t) => !t)}
            activeOpacity={0.8}
          >
            <Ionicons
              name={torch ? 'flashlight' : 'flashlight-outline'}
              size={20}
              color={torch ? COLORS.goldLight : COLORS.text}
            />
            <Text style={styles.torchText}>{torch ? 'Torch On' : 'Torch Off'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backRow}>
          <Ionicons name="chevron-back" size={20} color={COLORS.emeraldLight} />
          <Text style={styles.backLabel}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Scan Mosque QR</Text>
        <Text style={styles.headerSub}>Instant in-app join — zero browser redirects</Text>
      </View>

      <View style={styles.scannerArea}>{renderCameraOrFallback()}</View>

      {!!scanError && (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
          <Text style={styles.errorBannerText}>{scanError}</Text>
        </View>
      )}

      {/* Manual Code / Link Fallback */}
      <View style={styles.manualSection}>
        <Text style={styles.manualLabel}>Or enter Mosque Code / QR Link</Text>
        <View style={styles.manualRow}>
          <TextInput
            style={styles.manualInput}
            placeholder="mnn-lvdwj1 or https://..."
            placeholderTextColor={COLORS.textSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            value={manualValue}
            onChangeText={setManualValue}
            onSubmitEditing={handleManualSubmit}
            returnKeyType="go"
          />
          <TouchableOpacity style={styles.manualBtn} onPress={handleManualSubmit}>
            <Text style={styles.manualBtnText}>Join</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 6 },
  backLabel: { color: COLORS.emeraldLight, fontSize: 13.5, fontWeight: '700' },
  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
  },
  headerSub: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  scannerArea: {
    flex: 1,
    marginHorizontal: 16,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
  },
  overlayWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
    padding: 20,
  },
  viewfinder: {
    width: 230,
    height: 230,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderColor: COLORS.emeraldLight,
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 12 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 12 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 12 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 12 },
  scanHint: {
    marginTop: 20,
    color: '#fff',
    fontSize: 13.5,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 4,
  },
  torchBtn: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(7, 21, 16, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  torchText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  permissionCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 26,
    gap: 12,
  },
  permTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
  },
  permBody: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  permBtn: {
    marginTop: 6,
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  permBtnText: {
    color: COLORS.bg,
    fontWeight: '800',
    fontSize: 14.5,
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerMuted,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorBannerText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  manualSection: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  manualLabel: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 8,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  manualInput: {
    flex: 1,
    backgroundColor: COLORS.card,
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
});
