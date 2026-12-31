import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LocationPickerModal, type SelectedLocation } from '../src/components/LocationPickerModal';
import { READING_INTERESTS } from '../src/constants/interests';
import { getLanguageOption, LANGUAGES } from '../src/constants/languages';
import type { Palette } from '../src/constants/palettes';
import { useApp } from '../src/context/AppContext';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import { useT } from '../src/i18n/I18nContext';
import { fetchGeoReverse, requestGpsLocation } from '../src/services/location';
import type { MadhhabCode, PrayerMethodCode } from '../src/types/superapp';
import { suggestPrayerMethodForCountry } from '../src/utils/prayerMethodForCountry';

const TOTAL_STEPS = 5;

const MADHHABS: Array<{ id: MadhhabCode; labelKey: string; descKey: string }> = [
  { id: 'hanafi', labelKey: 'madhhab.hanafi', descKey: 'madhhab.hanafiDesc' },
  { id: 'shafii', labelKey: 'madhhab.shafii', descKey: 'madhhab.shafiiDesc' },
  { id: 'maliki', labelKey: 'madhhab.maliki', descKey: 'madhhab.malikiDesc' },
  { id: 'hanbali', labelKey: 'madhhab.hanbali', descKey: 'madhhab.hanbaliDesc' },
  { id: 'general', labelKey: 'madhhab.general', descKey: 'madhhab.generalDesc' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { preferences, prayerSettings, madhhab, completeOnboarding } = useApp();
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, setDraftUiLanguage } = useT();

  const [step, setStep] = useState(1);
  const [selectedLang, setSelectedLang] = useState(preferences.uiLanguage || 'en');
  const [selectedLoc, setSelectedLoc] = useState<SelectedLocation | null>(null);
  const [selectedMadhhab, setSelectedMadhhab] = useState<MadhhabCode>(madhhab || 'general');
  const [selectedInterests, setSelectedInterests] = useState<string[]>(
    preferences.readingInterests.length > 0 ? preferences.readingInterests : []
  );

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsDeniedNote, setGpsDeniedNote] = useState<'none' | 'denied' | 'blocked'>('none');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftUiLanguage(selectedLang);
    return () => {
      setDraftUiLanguage(null);
    };
  }, [selectedLang, setDraftUiLanguage]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 1) {
        setStep((s) => s - 1);
        return true;
      }
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const handleUseGps = async () => {
    setGpsLoading(true);
    setGpsDeniedNote('none');
    try {
      const res = await requestGpsLocation();
      if (res.status === 'granted' && res.coords) {
        const place = await fetchGeoReverse(
          preferences.serverUrl,
          res.coords.latitude,
          res.coords.longitude,
          selectedLang
        );
        const cityLabel = [place.name, place.country].filter(Boolean).join(', ') || place.name;
        setSelectedLoc({
          cityName: cityLabel,
          latitude: res.coords.latitude,
          longitude: res.coords.longitude,
          timezone: place.timezone,
          countryCode: place.countryCode,
          suggestedMethod: suggestPrayerMethodForCountry(place.countryCode) as PrayerMethodCode,
        });
      } else {
        setGpsDeniedNote(res.status === 'blocked' ? 'blocked' : 'denied');
        setPickerOpen(true);
      }
    } finally {
      setGpsLoading(false);
    }
  };

  const toggleInterest = (id: string) => {
    setSelectedInterests((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const canAdvance =
    (step === 1 && Boolean(selectedLang)) ||
    (step === 2 && Boolean(selectedLoc)) ||
    (step === 3 && Boolean(selectedMadhhab)) ||
    (step === 4 && selectedInterests.length > 0) ||
    step === 5;

  const handleFinish = async () => {
    setSaving(true);
    try {
      const loc = selectedLoc || {
        cityName: prayerSettings.cityName,
        latitude: prayerSettings.latitude,
        longitude: prayerSettings.longitude,
        timezone: prayerSettings.timezone,
        countryCode: prayerSettings.countryCode,
        suggestedMethod: prayerSettings.method,
      };
      await completeOnboarding({
        language: selectedLang,
        madhhab: selectedMadhhab,
        readingInterests: selectedInterests,
        prayerSettings: {
          cityName: loc.cityName,
          latitude: loc.latitude,
          longitude: loc.longitude,
          homeLatitude: loc.latitude,
          homeLongitude: loc.longitude,
          timezone: loc.timezone,
          countryCode: loc.countryCode,
          method: loc.suggestedMethod || prayerSettings.method,
        },
      });
      setDraftUiLanguage(null);
      router.replace('/(tabs)/prayer');
    } finally {
      setSaving(false);
    }
  };

  const langOpt = getLanguageOption(selectedLang);
  const madhhabObj = MADHHABS.find((m) => m.id === selectedMadhhab) || MADHHABS[4];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Top Progress Bar */}
      <View style={styles.topBar}>
        {step > 1 ? (
          <TouchableOpacity style={styles.backBtn} onPress={() => setStep((s) => s - 1)}>
            <Ionicons name="chevron-back" size={20} color={COLORS.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 36 }} />
        )}
        <Text style={styles.stepText}>
          {t('onboarding.stepOf', { step, total: TOTAL_STEPS })}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${(step / TOTAL_STEPS) * 100}%` }]} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* STEP 1: Language */}
        {step === 1 && (
          <View style={styles.stepWrap}>
            <View style={styles.brandRow}>
              <Image source={require('../assets/icon.png')} style={styles.logo} />
            </View>
            <Text style={styles.title}>{t('onboarding.welcomeTitle')}</Text>
            <Text style={styles.sub}>{t('onboarding.welcomeSub')}</Text>

            <View style={styles.langGrid}>
              {LANGUAGES.map((l) => {
                const active = selectedLang === l.code;
                return (
                  <TouchableOpacity
                    key={l.code}
                    style={[styles.langCard, active && styles.cardActive]}
                    onPress={() => setSelectedLang(l.code)}
                  >
                    <Text style={styles.flag}>{l.flag}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.langName} numberOfLines={1}>{l.name}</Text>
                      <Text style={styles.langNative} numberOfLines={1}>{l.native}</Text>
                    </View>
                    {active && <Ionicons name="checkmark-circle" size={18} color={COLORS.emerald} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* STEP 2: Location */}
        {step === 2 && (
          <View style={styles.stepWrap}>
            <View style={styles.iconHero}>
              <Ionicons name="location" size={34} color={COLORS.emeraldLight} />
            </View>
            <Text style={styles.title}>{t('onboarding.locationTitle')}</Text>
            <Text style={styles.sub}>{t('onboarding.locationSub')}</Text>

            {selectedLoc && (
              <View style={styles.selectedLocCard}>
                <Ionicons name="checkmark-circle" size={22} color={COLORS.emeraldLight} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.selectedLocLabel}>{t('onboarding.locationSelected')}</Text>
                  <Text style={styles.selectedLocName}>{selectedLoc.cityName}</Text>
                </View>
              </View>
            )}

            {gpsDeniedNote !== 'none' && (
              <View style={styles.noteBox}>
                <Ionicons name="information-circle-outline" size={18} color={COLORS.goldLight} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={styles.noteText}>{t('onboarding.locationDenied')}</Text>
                  {gpsDeniedNote === 'blocked' && (
                    <TouchableOpacity onPress={() => Linking.openSettings().catch(() => {})}>
                      <Text style={styles.noteLink}>{t('common.openSettings')}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            <TouchableOpacity style={styles.primaryAction} onPress={handleUseGps} disabled={gpsLoading}>
              {gpsLoading ? (
                <ActivityIndicator color={COLORS.onAccent} />
              ) : (
                <>
                  <Ionicons name="locate" size={19} color={COLORS.onAccent} />
                  <Text style={styles.primaryActionText}>{t('onboarding.useGps')}</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryAction} onPress={() => setPickerOpen(true)}>
              <Ionicons name="map-outline" size={19} color={COLORS.emeraldLight} />
              <Text style={styles.secondaryActionText}>{t('onboarding.chooseManual')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* STEP 3: Madhhab */}
        {step === 3 && (
          <View style={styles.stepWrap}>
            <Text style={styles.title}>{t('onboarding.madhhabTitle')}</Text>
            <Text style={styles.sub}>{t('onboarding.madhhabSub')}</Text>
            <View style={{ gap: 9, marginTop: 8 }}>
              {MADHHABS.map((m) => {
                const active = selectedMadhhab === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.optionCard, active && styles.cardActive]}
                    onPress={() => setSelectedMadhhab(m.id)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optionTitle}>{t(m.labelKey)}</Text>
                      <Text style={styles.optionDesc}>{t(m.descKey)}</Text>
                    </View>
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={22}
                      color={active ? COLORS.emerald : COLORS.textMuted}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* STEP 4: Reading Interests */}
        {step === 4 && (
          <View style={styles.stepWrap}>
            <Text style={styles.title}>{t('onboarding.interestsTitle')}</Text>
            <Text style={styles.sub}>{t('onboarding.interestsSub')}</Text>

            <TouchableOpacity
              style={styles.surpriseBtn}
              onPress={() => setSelectedInterests(READING_INTERESTS.map((r) => r.id))}
            >
              <Ionicons name="sparkles-outline" size={16} color={COLORS.goldLight} />
              <Text style={styles.surpriseText}>{t('onboarding.surpriseMe')}</Text>
            </TouchableOpacity>

            <View style={styles.interestGrid}>
              {READING_INTERESTS.map((item) => {
                const active = selectedInterests.includes(item.id);
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.interestChip, active && styles.interestChipActive]}
                    onPress={() => toggleInterest(item.id)}
                  >
                    <Ionicons
                      name={item.icon as any}
                      size={17}
                      color={active ? COLORS.onAccent : COLORS.emeraldLight}
                    />
                    <Text style={[styles.interestText, active && styles.interestTextActive]}>
                      {t(item.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* STEP 5: Ready Summary */}
        {step === 5 && (
          <View style={styles.stepWrap}>
            <View style={styles.iconHero}>
              <Ionicons name="checkmark-done" size={34} color={COLORS.emeraldLight} />
            </View>
            <Text style={styles.title}>{t('onboarding.readyTitle')}</Text>
            <Text style={styles.sub}>{t('onboarding.readySub')}</Text>

            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('onboarding.summaryLang')}</Text>
                <Text style={styles.summaryValue}>{langOpt.flag} {langOpt.name}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('onboarding.summaryCity')}</Text>
                <Text style={styles.summaryValue}>{selectedLoc?.cityName || prayerSettings.cityName}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('onboarding.summaryMadhhab')}</Text>
                <Text style={styles.summaryValue}>{t(madhhabObj.labelKey)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('onboarding.summaryInterests')}</Text>
                <Text style={styles.summaryValue}>{selectedInterests.length}</Text>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {step < TOTAL_STEPS ? (
          <TouchableOpacity
            style={[styles.nextBtn, !canAdvance && { opacity: 0.45 }]}
            disabled={!canAdvance}
            onPress={() => setStep((s) => s + 1)}
          >
            <Text style={styles.nextBtnText}>{t('common.next')}</Text>
            <Ionicons name="arrow-forward" size={18} color={COLORS.onAccent} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.nextBtn} disabled={saving} onPress={handleFinish}>
            {saving ? (
              <ActivityIndicator color={COLORS.onAccent} />
            ) : (
              <>
                <Text style={styles.nextBtnText}>{t('onboarding.enterApp')}</Text>
                <Ionicons name="arrow-forward" size={18} color={COLORS.onAccent} />
              </>
            )}
          </TouchableOpacity>
        )}
      </View>

      <LocationPickerModal
        visible={pickerOpen}
        serverUrl={preferences.serverUrl}
        language={selectedLang}
        initialLatitude={selectedLoc?.latitude ?? prayerSettings.latitude}
        initialLongitude={selectedLoc?.longitude ?? prayerSettings.longitude}
        onSelect={(loc) => {
          setSelectedLoc(loc);
          setGpsDeniedNote('none');
        }}
        onClose={() => setPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    backBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepText: { fontSize: 12.5, fontWeight: '800', color: COLORS.textMuted },
    progressTrack: {
      height: 4,
      marginHorizontal: 16,
      borderRadius: 2,
      backgroundColor: COLORS.fillSubtle,
      overflow: 'hidden',
    },
    progressFill: { height: '100%', backgroundColor: COLORS.emerald, borderRadius: 2 },
    content: { padding: 18, paddingBottom: 28 },
    stepWrap: { gap: 12 },
    brandRow: { alignItems: 'center', marginBottom: 4 },
    logo: { width: 64, height: 64, borderRadius: 18 },
    iconHero: {
      alignSelf: 'center',
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    title: { fontSize: 23, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
    sub: { fontSize: 14, color: COLORS.textMuted, textAlign: 'center', lineHeight: 20, marginBottom: 6 },
    langGrid: { gap: 8 },
    langCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    cardActive: {
      backgroundColor: COLORS.cardSelected,
      borderColor: COLORS.emerald,
    },
    flag: { fontSize: 24 },
    langName: { fontSize: 14.5, fontWeight: '700', color: COLORS.text },
    langNative: { fontSize: 12, color: COLORS.textMuted },
    selectedLocCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1.5,
      borderColor: COLORS.emerald,
      borderRadius: 14,
      padding: 14,
    },
    selectedLocLabel: { fontSize: 11.5, fontWeight: '700', color: COLORS.emeraldLight },
    selectedLocName: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginTop: 2 },
    noteBox: {
      flexDirection: 'row',
      gap: 9,
      backgroundColor: COLORS.goldMuted,
      borderWidth: 1,
      borderColor: COLORS.gold,
      borderRadius: 13,
      padding: 12,
    },
    noteText: { fontSize: 12.5, color: COLORS.goldLight, lineHeight: 18 },
    noteLink: { fontSize: 12.5, fontWeight: '800', color: COLORS.emeraldLight, textDecorationLine: 'underline' },
    primaryAction: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: COLORS.emerald,
      borderRadius: 14,
      paddingVertical: 15,
      marginTop: 6,
    },
    primaryActionText: { color: COLORS.onAccent, fontSize: 15, fontWeight: '800' },
    secondaryAction: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.borderStrong,
      borderRadius: 14,
      paddingVertical: 14,
    },
    secondaryActionText: { color: COLORS.emeraldLight, fontSize: 15, fontWeight: '800' },
    optionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.border,
      borderRadius: 15,
      padding: 15,
    },
    optionTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
    optionDesc: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2 },
    surpriseBtn: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: COLORS.goldMuted,
      borderWidth: 1,
      borderColor: COLORS.gold,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    surpriseText: { fontSize: 12.5, fontWeight: '800', color: COLORS.goldLight },
    interestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, justifyContent: 'center', marginTop: 6 },
    interestChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    interestChipActive: { backgroundColor: COLORS.emerald, borderColor: COLORS.emerald },
    interestText: { fontSize: 13.5, fontWeight: '700', color: COLORS.text },
    interestTextActive: { color: COLORS.onAccent },
    summaryCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 16,
      gap: 12,
      marginTop: 8,
    },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    summaryLabel: { fontSize: 13.5, color: COLORS.textMuted, fontWeight: '600' },
    summaryValue: { fontSize: 14.5, color: COLORS.text, fontWeight: '800' },
    footer: { padding: 16, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.surface },
    nextBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: COLORS.emerald,
      borderRadius: 14,
      paddingVertical: 15,
    },
    nextBtnText: { color: COLORS.onAccent, fontSize: 15.5, fontWeight: '800' },
  });
