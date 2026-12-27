import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LanguageModal } from '../src/components/LanguageModal';
import { getLanguageOption } from '../src/constants/languages';
import { COLORS, DEFAULT_SERVER_URL, FONT_SCALE, type FontSizePreset } from '../src/constants/theme';
import { useApp } from '../src/context/AppContext';
import { fetchServerStatus } from '../src/services/api';
import { normalizeServerUrl } from '../src/utils/qrParser';

const PRESETS: FontSizePreset[] = ['S', 'M', 'L', 'XL'];

export default function SettingsScreen() {
  const router = useRouter();
  const { preferences, updatePreferences } = useApp();
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [serverDraft, setServerDraft] = useState(preferences.serverUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const langOpt = getLanguageOption(preferences.language);

  const handleSaveAndTestServer = async () => {
    const clean = normalizeServerUrl(serverDraft);
    setServerDraft(clean);
    await updatePreferences({ serverUrl: clean });

    setTesting(true);
    setTestResult(null);
    try {
      const status = await fetchServerStatus(clean);
      const qCount = status.providers?.scriptureDetector?.quranCount || 0;
      const hCount = status.providers?.scriptureDetector?.hadithCount || 0;
      setTestResult({
        ok: true,
        message: `Connected! Online with ${qCount.toLocaleString()} Ayahs & ${hCount.toLocaleString()} Hadiths.`,
      });
    } catch {
      setTestResult({
        ok: false,
        message: 'Could not connect to server. Check the URL and internet connection.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          <Ionicons name="chevron-back" size={20} color={COLORS.emeraldLight} />
          <Text style={{ color: COLORS.emeraldLight, fontSize: 13.5, fontWeight: '700' }}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>Personalize your Khutbah reading & voice experience</Text>

        {/* Preferred Language */}
        <Text style={styles.sectionLabel}>Default Translation Language</Text>
        <TouchableOpacity
          style={styles.rowCard}
          activeOpacity={0.8}
          onPress={() => setLangModalVisible(true)}
        >
          <Text style={styles.rowFlag}>{langOpt.flag}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{langOpt.name}</Text>
            <Text style={styles.rowSub}>{langOpt.native}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
        </TouchableOpacity>

        {/* Font Size */}
        <Text style={styles.sectionLabel}>Reading Text Size</Text>
        <View style={styles.sizeRow}>
          {PRESETS.map((preset) => {
            const active = preferences.fontSize === preset;
            return (
              <TouchableOpacity
                key={preset}
                style={[styles.sizeBtn, active && styles.sizeBtnActive]}
                onPress={() => updatePreferences({ fontSize: preset })}
              >
                <Text style={[styles.sizeBtnText, active && styles.sizeBtnTextActive]}>
                  {preset}
                </Text>
                <Text style={styles.sizeBtnSub}>{FONT_SCALE[preset].label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Toggles */}
        <Text style={styles.sectionLabel}>Display & Battery</Text>
        <View style={styles.toggleCard}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Show Original Arabic</Text>
              <Text style={styles.rowSub}>Display Arabic speech underneath each translated card</Text>
            </View>
            <Switch
              value={preferences.showArabic}
              onValueChange={(val) => updatePreferences({ showArabic: val })}
              trackColor={{ false: 'rgba(255,255,255,0.2)', true: COLORS.emerald }}
              thumbColor="#ffffff"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Keep Screen Awake</Text>
              <Text style={styles.rowSub}>Prevent screen sleep while reading live Khutbah</Text>
            </View>
            <Switch
              value={preferences.keepAwake}
              onValueChange={(val) => updatePreferences({ keepAwake: val })}
              trackColor={{ false: 'rgba(255,255,255,0.2)', true: COLORS.emerald }}
              thumbColor="#ffffff"
            />
          </View>
        </View>

        {/* Server Endpoint */}
        <Text style={styles.sectionLabel}>NoorPath Server Endpoint</Text>
        <View style={styles.serverCard}>
          <TextInput
            style={styles.serverInput}
            value={serverDraft}
            onChangeText={setServerDraft}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={DEFAULT_SERVER_URL}
            placeholderTextColor={COLORS.textSubtle}
          />
          <View style={styles.serverBtnRow}>
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={() => {
                setServerDraft(DEFAULT_SERVER_URL);
                updatePreferences({ serverUrl: DEFAULT_SERVER_URL });
                setTestResult(null);
              }}
            >
              <Text style={styles.resetBtnText}>Reset Default</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.testBtn}
              onPress={handleSaveAndTestServer}
              disabled={testing}
            >
              {testing ? (
                <ActivityIndicator size="small" color={COLORS.bg} />
              ) : (
                <Text style={styles.testBtnText}>Save & Test Connection</Text>
              )}
            </TouchableOpacity>
          </View>

          {testResult && (
            <View
              style={[
                styles.testBanner,
                testResult.ok ? styles.testBannerOk : styles.testBannerErr,
              ]}
            >
              <Ionicons
                name={testResult.ok ? 'checkmark-circle' : 'alert-circle'}
                size={17}
                color={testResult.ok ? COLORS.emeraldLight : COLORS.danger}
              />
              <Text
                style={[
                  styles.testBannerText,
                  { color: testResult.ok ? COLORS.emeraldLight : COLORS.danger },
                ]}
              >
                {testResult.message}
              </Text>
            </View>
          )}
        </View>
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
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 36,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
    marginBottom: 18,
  },
  sectionLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.4,
    marginTop: 14,
    marginBottom: 8,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
  },
  rowFlag: {
    fontSize: 24,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  rowSub: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  sizeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sizeBtn: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
  },
  sizeBtnActive: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: COLORS.emerald,
  },
  sizeBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  sizeBtnTextActive: {
    color: COLORS.emeraldLight,
  },
  sizeBtnSub: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  toggleCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginVertical: 12,
  },
  serverCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  serverInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 13.5,
  },
  serverBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  resetBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  resetBtnText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  testBtn: {
    flex: 1,
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    color: COLORS.bg,
    fontSize: 13.5,
    fontWeight: '800',
  },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
  },
  testBannerOk: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: COLORS.emerald,
  },
  testBannerErr: {
    backgroundColor: COLORS.dangerMuted,
    borderColor: COLORS.danger,
  },
  testBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
});
