import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { FontSizeControl } from '../src/components/FontSizeControl';
import { LanguagePickerSheet } from '../src/components/LanguagePickerSheet';
import { LocationPickerModal } from '../src/components/LocationPickerModal';
import { ReadingText } from '../src/components/ReadingText';
import { READING_INTERESTS } from '../src/constants/interests';
import { getLanguageOption } from '../src/constants/languages';
import type { Palette } from '../src/constants/palettes';
import { DEFAULT_SERVER_URL, type ThemeMode } from '../src/constants/theme';
import { useApp } from '../src/context/AppContext';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import { useLiveTranslator } from '../src/hooks/useLiveTranslator';
import { useT } from '../src/i18n/I18nContext';
import { fetchServerStatus } from '../src/services/api';
import type { MadhhabCode, PrayerMethodCode } from '../src/types/superapp';
import { normalizeServerUrl } from '../src/utils/qrParser';

const METHODS: PrayerMethodCode[] = ['MWL', 'ISNA', 'UmmAlQura', 'Karachi', 'Egyptian', 'Turkey'];
const MADHHABS: MadhhabCode[] = ['general', 'hanafi', 'shafii', 'maliki', 'hanbali'];

export default function SettingsScreen() {
  const router = useRouter();
  const {
    deviceId,
    preferences,
    updatePreferences,
    prayerSettings,
    updatePrayerSettings,
    madhhab,
    updateMadhhab,
    resetOnboarding,
  } = useApp();
  const { colors: COLORS, metrics } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [pickingLang, setPickingLang] = useState<'ui' | 'content' | null>(null);
  const [locPickerOpen, setLocPickerOpen] = useState(false);
  const [serverDraft, setServerDraft] = useState(preferences.serverUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [demoText, setDemoText] = useState('');

  const demoVoice = useLiveTranslator({
    serverUrl: preferences.serverUrl,
    deviceId,
    sourceLang: 'auto',
    targetLang: preferences.uiLanguage || preferences.language || 'en',
    demo: true,
  });

  const isDemoListening = demoVoice.phase === 'listening' || demoVoice.phase === 'starting' || demoVoice.phase === 'reconnecting';

  useEffect(() => {
    const latest = demoVoice.liveText || demoVoice.liveOriginalText;
    if (latest) setDemoText(latest);
  }, [demoVoice.liveText, demoVoice.liveOriginalText]);

  useEffect(() => {
    if (demoVoice.cards.length > 0) {
      const top = demoVoice.cards[0];
      const txt = top.translations?.[preferences.uiLanguage] || top.text || top.arabic || '';
      if (txt) setDemoText(txt);
    }
  }, [demoVoice.cards, preferences.uiLanguage]);

  const uiLangOpt = getLanguageOption(preferences.uiLanguage);
  const contentLangOpt = getLanguageOption(preferences.language);
  const appVersion = Constants.expoConfig?.version || '1.2.0';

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
        message: t('settings.connectedMsg', {
          ayahs: qCount.toLocaleString(),
          hadiths: hCount.toLocaleString(),
        }),
      });
    } catch {
      setTestResult({
        ok: false,
        message: t('settings.connectError'),
      });
    } finally {
      setTesting(false);
    }
  };

  const toggleInterest = (id: string) => {
    const cur = preferences.readingInterests || [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    updatePreferences({ readingInterests: next });
  };

  const handleResetOnboarding = async () => {
    await resetOnboarding();
    router.replace('/onboarding');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => router.back()} style={styles.backRow}>
            <Ionicons name="chevron-back" size={20} color={COLORS.emeraldLight} />
            <Text style={styles.backText}>{t('common.back')}</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{t('settings.title')}</Text>
          <Text style={styles.subtitle}>{t('settings.subtitle')}</Text>

          {/* Appearance: Light / Dark / System */}
          <Text style={styles.sectionLabel}>{t('settings.appearance')}</Text>
          <View style={styles.segmentRow}>
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => {
              const active = preferences.themeMode === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  style={[styles.segBtn, active && styles.segBtnActive]}
                  onPress={() => updatePreferences({ themeMode: mode })}
                >
                  <Ionicons
                    name={mode === 'light' ? 'sunny-outline' : mode === 'dark' ? 'moon-outline' : 'phone-portrait-outline'}
                    size={16}
                    color={active ? COLORS.onAccent : COLORS.textMuted}
                  />
                  <Text style={[styles.segText, active && styles.segTextActive]}>
                    {t(mode === 'light' ? 'settings.themeLight' : mode === 'dark' ? 'settings.themeDark' : 'settings.themeSystem')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Languages: App UI + Default Translation */}
          <Text style={styles.sectionLabel}>{t('settings.languageSection')}</Text>
          <View style={styles.groupCard}>
            <TouchableOpacity style={styles.langRow} onPress={() => setPickingLang('ui')}>
              <Text style={styles.rowFlag}>{uiLangOpt.flag}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('settings.appLanguage')}</Text>
                <Text style={styles.rowSub}>
                  {uiLangOpt.name} ({uiLangOpt.native})
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <View style={styles.divider} />

            <TouchableOpacity style={styles.langRow} onPress={() => setPickingLang('content')}>
              <Text style={styles.rowFlag}>{contentLangOpt.flag}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('settings.transLanguage')}</Text>
                <Text style={styles.rowSub}>
                  {contentLangOpt.name} ({contentLangOpt.native})
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Reading Text Size (Numeric 10-50) + Live Demo Box (Type or Speak) */}
          <Text style={styles.sectionLabel}>{t('settings.readingSection')}</Text>
          <View style={styles.card}>
            <FontSizeControl
              value={preferences.fontSizePx}
              onChange={(nextPx) => updatePreferences({ fontSizePx: nextPx })}
            />

            <View style={styles.demoBox}>
              <View style={styles.demoHeader}>
                <Text style={styles.demoTitle}>{t('settings.demoTitle')}</Text>
                <TouchableOpacity
                  style={[styles.demoSpeakBtn, isDemoListening && styles.demoSpeakBtnActive]}
                  onPress={() => (isDemoListening ? demoVoice.stop() : demoVoice.start())}
                >
                  <Ionicons
                    name={isDemoListening ? 'stop' : 'mic-outline'}
                    size={14}
                    color={isDemoListening ? '#ffffff' : COLORS.onAccent}
                  />
                  <Text style={[styles.demoSpeakText, isDemoListening && { color: '#ffffff' }]}>
                    {isDemoListening ? t('settings.demoStop') : t('settings.demoSpeak')}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.demoHint}>{t('settings.demoHint')}</Text>
              <TextInput
                allowFontScaling={false}
                style={[
                  styles.demoInput,
                  { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                ]}
                multiline
                value={demoText}
                onChangeText={setDemoText}
                placeholder={t('settings.demoDefaultSentence')}
                placeholderTextColor={COLORS.textSubtle}
              />
              {preferences.showArabic && (
                <ReadingText kind="arabic" style={styles.demoArabic}>
                  {t('settings.demoArabicLine')}
                </ReadingText>
              )}
              <Text style={styles.demoFoot}>
                {demoVoice.errorMsg ? demoVoice.errorMsg : t('settings.demoSpeakHint')}
              </Text>
            </View>
          </View>

          {/* Display & Battery */}
          <Text style={styles.sectionLabel}>{t('settings.displaySection')}</Text>
          <View style={styles.card}>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('settings.showArabic')}</Text>
                <Text style={styles.rowSub}>{t('settings.showArabicSub')}</Text>
              </View>
              <Switch
                value={preferences.showArabic}
                onValueChange={(val) => updatePreferences({ showArabic: val })}
                trackColor={{ false: COLORS.trackOff, true: COLORS.emerald }}
                thumbColor="#ffffff"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('settings.keepAwake')}</Text>
                <Text style={styles.rowSub}>{t('settings.keepAwakeSub')}</Text>
              </View>
              <Switch
                value={preferences.keepAwake}
                onValueChange={(val) => updatePreferences({ keepAwake: val })}
                trackColor={{ false: COLORS.trackOff, true: COLORS.emerald }}
                thumbColor="#ffffff"
              />
            </View>
          </View>

          {/* Prayer & Location */}
          <Text style={styles.sectionLabel}>{t('settings.prayerSection')}</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.langRow} onPress={() => setLocPickerOpen(true)}>
              <Ionicons name="location-outline" size={22} color={COLORS.emeraldLight} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('settings.cityLabel')}</Text>
                <Text style={styles.rowSub}>{prayerSettings.cityName}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
            <View style={styles.divider} />
            <Text style={styles.miniLabel}>{t('settings.methodLabel')}</Text>
            <View style={styles.chipWrap}>
              {METHODS.map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, prayerSettings.method === m && styles.chipActive]}
                  onPress={() => updatePrayerSettings({ method: m })}
                >
                  <Text style={[styles.chipText, prayerSettings.method === m && styles.chipTextActive]}>
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Personalization: Madhhab & Interests */}
          <Text style={styles.sectionLabel}>{t('settings.personalizationSection')}</Text>
          <View style={styles.card}>
            <Text style={styles.miniLabel}>{t('settings.madhhabLabel')}</Text>
            <View style={styles.chipWrap}>
              {MADHHABS.map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, madhhab === m && styles.chipActive]}
                  onPress={() => {
                    updateMadhhab(m);
                    updatePrayerSettings({ asrMadhhab: m === 'hanafi' ? 'hanafi' : 'standard' });
                  }}
                >
                  <Text style={[styles.chipText, madhhab === m && styles.chipTextActive]}>
                    {t(`madhhab.${m}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.divider} />
            <Text style={styles.miniLabel}>{t('settings.interestsLabel')}</Text>
            <View style={styles.chipWrap}>
              {READING_INTERESTS.map((item) => {
                const active = preferences.readingInterests.includes(item.id);
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => toggleInterest(item.id)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {t(item.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Server & Advanced */}
          <Text style={styles.sectionLabel}>{t('settings.advancedSection')}</Text>
          <View style={styles.card}>
            <Text style={styles.miniLabel}>{t('settings.serverLabel')}</Text>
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
                <Text style={styles.resetBtnText}>{t('settings.resetDefault')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.testBtn}
                onPress={handleSaveAndTestServer}
                disabled={testing}
              >
                {testing ? (
                  <ActivityIndicator size="small" color={COLORS.onAccent} />
                ) : (
                  <Text style={styles.testBtnText}>{t('settings.saveTest')}</Text>
                )}
              </TouchableOpacity>
            </View>

            {testResult && (
              <View style={[styles.testBanner, testResult.ok ? styles.testBannerOk : styles.testBannerErr]}>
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

            <View style={styles.divider} />

            <TouchableOpacity style={styles.langRow} onPress={handleResetOnboarding}>
              <Ionicons name="refresh-circle-outline" size={22} color={COLORS.goldLight} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('settings.resetOnboarding')}</Text>
                <Text style={styles.rowSub}>{t('settings.resetOnboardingSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <View style={styles.divider} />
            <View style={styles.toggleRow}>
              <Text style={styles.rowSub}>{t('settings.versionLabel')}</Text>
              <Text style={styles.versionVal}>v{appVersion}</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LanguagePickerSheet
        visible={pickingLang !== null}
        title={pickingLang === 'ui' ? t('settings.appLanguage') : t('settings.transLanguage')}
        selectedCode={pickingLang === 'ui' ? preferences.uiLanguage : preferences.language}
        onSelect={(code) => {
          if (pickingLang === 'ui') {
            updatePreferences({ uiLanguage: code });
          } else {
            updatePreferences({ language: code, liveOutputLang: code });
          }
        }}
        onClose={() => setPickingLang(null)}
      />

      <LocationPickerModal
        visible={locPickerOpen}
        serverUrl={preferences.serverUrl}
        language={preferences.uiLanguage}
        initialLatitude={prayerSettings.latitude}
        initialLongitude={prayerSettings.longitude}
        onSelect={(loc) => {
          updatePrayerSettings({
            cityName: loc.cityName,
            latitude: loc.latitude,
            longitude: loc.longitude,
            timezone: loc.timezone,
            countryCode: loc.countryCode,
            ...(loc.suggestedMethod ? { method: loc.suggestedMethod } : {}),
          });
        }}
        onClose={() => setLocPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 38 },
    backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
    backText: { color: COLORS.emeraldLight, fontSize: 13.5, fontWeight: '700' },
    title: { fontSize: 22, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 2, marginBottom: 12 },
    sectionLabel: {
      fontSize: 12.5,
      fontWeight: '800',
      color: COLORS.textMuted,
      letterSpacing: 0.4,
      marginTop: 16,
      marginBottom: 8,
    },
    segmentRow: {
      flexDirection: 'row',
      gap: 6,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 4,
    },
    segBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: 10,
    },
    segBtnActive: { backgroundColor: COLORS.emerald },
    segText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
    segTextActive: { color: COLORS.onAccent },
    groupCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 14,
    },
    card: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 14,
      gap: 10,
    },
    langRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    rowFlag: { fontSize: 24 },
    rowTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.text },
    rowSub: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 1 },
    toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    divider: { height: 1, backgroundColor: COLORS.fillStrong, marginVertical: 4 },
    miniLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      paddingHorizontal: 11,
      paddingVertical: 6.5,
      borderRadius: 999,
      backgroundColor: COLORS.surfaceElevated,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    chipActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
    chipText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
    chipTextActive: { color: COLORS.emeraldLight },
    demoBox: {
      backgroundColor: COLORS.surfaceElevated,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      borderRadius: 14,
      padding: 12,
      gap: 8,
      marginTop: 4,
    },
    demoHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    demoTitle: { fontSize: 12.5, fontWeight: '800', color: COLORS.emeraldLight },
    demoSpeakBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.emerald,
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 5,
    },
    demoSpeakBtnActive: { backgroundColor: COLORS.danger },
    demoSpeakText: { fontSize: 12, fontWeight: '800', color: COLORS.onAccent },
    demoHint: { fontSize: 11.5, color: COLORS.textMuted },
    demoInput: {
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 10,
      padding: 10,
      color: COLORS.text,
      minHeight: 54,
      textAlignVertical: 'top',
    },
    demoArabic: { color: COLORS.goldLight, paddingTop: 2 },
    demoFoot: { fontSize: 11, color: COLORS.textSubtle },
    serverInput: {
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: COLORS.text,
      fontSize: 13.5,
    },
    serverBtnRow: { flexDirection: 'row', gap: 8 },
    resetBtn: {
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      justifyContent: 'center',
    },
    resetBtnText: { color: COLORS.textMuted, fontSize: 13, fontWeight: '700' },
    testBtn: {
      flex: 1,
      backgroundColor: COLORS.emerald,
      borderRadius: 12,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    testBtnText: { color: COLORS.onAccent, fontSize: 13.5, fontWeight: '800' },
    testBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 10, borderWidth: 1 },
    testBannerOk: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
    testBannerErr: { backgroundColor: COLORS.dangerMuted, borderColor: COLORS.danger },
    testBannerText: { flex: 1, fontSize: 12.5, fontWeight: '600' },
    versionVal: { fontSize: 13, fontWeight: '800', color: COLORS.textSecondary },
  });
