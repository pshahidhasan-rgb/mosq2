import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../src/constants/theme';
import { useApp } from '../../src/context/AppContext';
import { requestAndSchedulePrayerAlerts } from '../../src/services/notifications';
import type { PrayerKey, PrayerMethodCode } from '../../src/types/superapp';
import {
  computePrayerDay,
  formatTimeShort,
  getCompassCardinal,
  haversineKm,
  PRAYER_CITY_PRESETS,
  PRAYER_LABELS,
} from '../../src/utils/prayerTimes';

const SALAH_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const METHODS: PrayerMethodCode[] = ['MWL', 'ISNA', 'UmmAlQura', 'Karachi', 'Egyptian', 'Turkey'];

export default function PrayerScreen() {
  const { prayerSettings, updatePrayerSettings, madhhab } = useApp();
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [alertStatus, setAlertStatus] = useState('');
  const [heading, setHeading] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 10000);
    return () => clearInterval(id);
  }, []);

  // Real-time Qibla magnetometer compass on native phones
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let sub: { remove: () => void } | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { Magnetometer } = require('expo-sensors');
      Magnetometer.setUpdateInterval(250);
      sub = Magnetometer.addListener((data: { x: number; y: number }) => {
        const angle = Math.atan2(data.y, data.x) * (180 / Math.PI);
        const normalized = (angle >= 0 ? angle : angle + 360);
        setHeading(normalized);
      });
    } catch {}
    return () => {
      sub?.remove();
    };
  }, []);

  const day = useMemo(
    () => computePrayerDay(prayerSettings, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prayerSettings, tick]
  );

  const handleUseGps = async () => {
    if (Platform.OS === 'web') {
      setAlertStatus('GPS works on iPhone/Android. Pick any city preset below for web preview.');
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Location = require('expo-location');
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setAlertStatus('Location permission denied — pick a city preset manually.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const patch = {
        cityName: 'Current GPS Location',
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        homeLatitude: prayerSettings.homeLatitude ?? pos.coords.latitude,
        homeLongitude: prayerSettings.homeLongitude ?? pos.coords.longitude,
      };
      await updatePrayerSettings(patch);
      setAlertStatus('Prayer times updated locally on your device (never sent to ad brokers).');
    } catch {
      setAlertStatus('Could not read GPS location. Select a city preset below.');
    }
  };

  const handleSyncAlerts = async (nextSettings = prayerSettings) => {
    const res = await requestAndSchedulePrayerAlerts(nextSettings);
    setAlertStatus(res.message);
  };

  const toggleMasterAlerts = async (val: boolean) => {
    const next = { ...prayerSettings, notificationsEnabled: val };
    await updatePrayerSettings({ notificationsEnabled: val });
    await handleSyncAlerts(next);
  };

  const toggleSingleAlert = async (key: PrayerKey, val: boolean) => {
    const next = { ...prayerSettings, alerts: { ...prayerSettings.alerts, [key]: val } };
    await updatePrayerSettings({ alerts: { [key]: val } as Record<PrayerKey, boolean> });
    if (prayerSettings.notificationsEnabled) {
      await handleSyncAlerts(next);
    }
  };

  const qiblaArrowRotation = heading !== null ? `${Math.round(day.qiblaDegrees - heading)}deg` : `${Math.round(day.qiblaDegrees)}deg`;
  const travelDistanceKm =
    prayerSettings.homeLatitude !== undefined && prayerSettings.homeLongitude !== undefined
      ? haversineKm(prayerSettings.homeLatitude, prayerSettings.homeLongitude, prayerSettings.latitude, prayerSettings.longitude)
      : 0;
  const isMusafir = travelDistanceKm >= 77;
  const isFriday = new Date().getDay() === 5;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Prayer Times</Text>
            <Text style={styles.subtitle}>{day.hijriDateText} • 100% Offline Math</Text>
          </View>
          <TouchableOpacity style={styles.cityBtn} onPress={() => setCityModalOpen(true)}>
            <Ionicons name="location-outline" size={14} color={COLORS.emeraldLight} />
            <Text style={styles.cityBtnText} numberOfLines={1}>
              {prayerSettings.cityName.split(',')[0]}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Next Prayer Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <Text style={styles.heroLabel}>NEXT PRAYER</Text>
            <View style={styles.privacyPill}>
              <Ionicons name="shield-checkmark" size={11} color={COLORS.emeraldLight} />
              <Text style={styles.privacyText}>Zero Location Tracking</Text>
            </View>
          </View>
          <View style={styles.heroMain}>
            <View>
              <Text style={styles.heroPrayer}>{PRAYER_LABELS[day.nextPrayer]}</Text>
              <Text style={styles.heroTime}>{formatTimeShort(day.nextPrayerTime)}</Text>
            </View>
            <View style={styles.countdownBox}>
              <Text style={styles.countdownSub}>Starts in</Text>
              <Text style={styles.countdownVal}>{day.countdownText}</Text>
            </View>
          </View>
        </View>

        {isFriday && (
          <View style={styles.fridayBanner}>
            <Ionicons name="sunny-outline" size={18} color={COLORS.goldLight} />
            <Text style={styles.fridayText}>
              Jumu’ah Mubarak! Remember to read Surah Al-Kahf & send Salawat today.
            </Text>
          </View>
        )}

        {/* Notification Permission Master Toggle */}
        <View style={styles.alertMasterCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Adhan & Prayer Alerts</Text>
            <Text style={styles.rowSub}>
              Schedule local phone alerts ({prayerSettings.preAlertMinutes > 0 ? `${prayerSettings.preAlertMinutes}m warning + exact time` : 'exact prayer time'})
            </Text>
          </View>
          <Switch
            value={prayerSettings.notificationsEnabled}
            onValueChange={toggleMasterAlerts}
            trackColor={{ false: 'rgba(255,255,255,0.2)', true: COLORS.emerald }}
            thumbColor="#fff"
          />
        </View>

        <View style={styles.preAlertRow}>
          {([0, 10, 15] as const).map((min) => (
            <TouchableOpacity
              key={min}
              style={[
                styles.chip,
                prayerSettings.preAlertMinutes === min && styles.chipActive,
              ]}
              onPress={async () => {
                await updatePrayerSettings({ preAlertMinutes: min });
                if (prayerSettings.notificationsEnabled) {
                  await handleSyncAlerts({ ...prayerSettings, preAlertMinutes: min });
                }
              }}
            >
              <Text style={[styles.chipText, prayerSettings.preAlertMinutes === min && styles.chipTextActive]}>
                {min === 0 ? 'At Adhan Only' : `${min}m Before`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {!!alertStatus && (
          <View style={styles.statusNote}>
            <Ionicons name="information-circle-outline" size={15} color={COLORS.emeraldLight} />
            <Text style={styles.statusNoteText}>{alertStatus}</Text>
          </View>
        )}

        {/* 5 Daily Salah Schedule */}
        <View style={styles.scheduleCard}>
          {SALAH_KEYS.map((key, idx) => {
            const isNext = day.nextPrayer === key;
            return (
              <View key={key}>
                <View style={[styles.prayerRow, isNext && styles.prayerRowNext]}>
                  <View style={styles.prayerNameCol}>
                    <Text style={[styles.prayerName, isNext && { color: COLORS.emeraldLight }]}>
                      {PRAYER_LABELS[key]}
                    </Text>
                    {isNext && <Text style={styles.nextTag}>NEXT</Text>}
                  </View>
                  <Text style={[styles.prayerTime, isNext && { color: COLORS.emeraldLight }]}>
                    {formatTimeShort(day[key])}
                  </Text>
                  <TouchableOpacity
                    onPress={() => toggleSingleAlert(key, !prayerSettings.alerts[key])}
                    style={styles.bellBtn}
                  >
                    <Ionicons
                      name={prayerSettings.alerts[key] ? 'notifications' : 'notifications-off-outline'}
                      size={18}
                      color={prayerSettings.alerts[key] ? COLORS.emeraldLight : COLORS.textSubtle}
                    />
                  </TouchableOpacity>
                </View>
                {idx < SALAH_KEYS.length - 1 && <View style={styles.divider} />}
              </View>
            );
          })}
        </View>

        {/* Sunnah & Night Times */}
        <View style={styles.sunnahRow}>
          <View style={styles.sunnahBox}>
            <Text style={styles.sunnahLabel}>Sunrise</Text>
            <Text style={styles.sunnahVal}>{formatTimeShort(day.sunrise)}</Text>
          </View>
          <View style={styles.sunnahBox}>
            <Text style={styles.sunnahLabel}>Islamic Midnight</Text>
            <Text style={styles.sunnahVal}>{formatTimeShort(day.midnight)}</Text>
          </View>
          <View style={styles.sunnahBox}>
            <Text style={styles.sunnahLabel}>Tahajjud (Last ⅓)</Text>
            <Text style={styles.sunnahVal}>{formatTimeShort(day.lastThirdStart)}</Text>
          </View>
        </View>

        {/* Qibla Compass Card */}
        <View style={styles.qiblaCard}>
          <View style={styles.compassRing}>
            <View style={{ transform: [{ rotate: qiblaArrowRotation }] }}>
              <Ionicons name="navigate" size={40} color={COLORS.goldLight} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.qiblaTitle}>Qibla Direction</Text>
            <Text style={styles.qiblaDeg}>
              {Math.round(day.qiblaDegrees)}° {getCompassCardinal(day.qiblaDegrees)} from North
            </Text>
            <Text style={styles.qiblaSub}>
              {Platform.OS === 'web'
                ? 'Static bearing from North on web preview; live magnetometer rotates on phone.'
                : 'Hold phone flat and rotate until the gold pointer aligns straight ahead.'}
            </Text>
          </View>
        </View>

        {/* Musafir (Traveler) Qasr Helper */}
        <View style={styles.musafirCard}>
          <View style={styles.musafirHead}>
            <Ionicons name="airplane-outline" size={18} color={COLORS.emeraldLight} />
            <Text style={styles.musafirTitle}>Musafir (Traveler) Qasr Helper</Text>
          </View>
          <Text style={styles.musafirBody}>
            {isMusafir
              ? `You are ~${Math.round(travelDistanceKm)} km from home (>77 km). You may shorten 4-rak’ah prayers (Dhuhr, Asr, Isha) to 2 rak’ahs.`
              : `No travel concession active${travelDistanceKm > 0 ? ` (${Math.round(travelDistanceKm)} km from home)` : ''}. Beyond ~77 km (48 miles), travelers may shorten 4-rak’ah prayers. ${madhhab === 'hanafi' ? 'Hanafi note: combine only at Arafah/Muzdalifah (apparent combining elsewhere).' : 'Shafi’i/Maliki/Hanbali allow combining Dhuhr+Asr and Maghrib+Isha when traveling.'}`}
          </Text>
        </View>

        {/* Calculation Method & Asr School */}
        <Text style={styles.sectionLabel}>Calculation Method & Asr School</Text>
        <View style={styles.wrapRow}>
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

        <View style={styles.asrRow}>
          <TouchableOpacity
            style={[styles.asrBtn, prayerSettings.asrMadhhab === 'standard' && styles.chipActive]}
            onPress={() => updatePrayerSettings({ asrMadhhab: 'standard' })}
          >
            <Text style={[styles.chipText, prayerSettings.asrMadhhab === 'standard' && styles.chipTextActive]}>
              Standard Asr (Shafi’i/Maliki/Hanbali)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.asrBtn, prayerSettings.asrMadhhab === 'hanafi' && styles.chipActive]}
            onPress={() => updatePrayerSettings({ asrMadhhab: 'hanafi' })}
          >
            <Text style={[styles.chipText, prayerSettings.asrMadhhab === 'hanafi' && styles.chipTextActive]}>
              Hanafi Asr (2× Shadow)
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* City Picker Modal */}
      <Modal visible={cityModalOpen} transparent animationType="slide" onRequestClose={() => setCityModalOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setCityModalOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Select Prayer Location</Text>
              <TouchableOpacity onPress={() => setCityModalOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.gpsBtn}
              onPress={() => {
                setCityModalOpen(false);
                handleUseGps();
              }}
            >
              <Ionicons name="locate" size={18} color={COLORS.bg} />
              <Text style={styles.gpsBtnText}>Use Current GPS (100% On-Device)</Text>
            </TouchableOpacity>
            <ScrollView style={{ maxHeight: 360 }}>
              {PRAYER_CITY_PRESETS.map((city) => (
                <TouchableOpacity
                  key={city.id}
                  style={styles.cityOption}
                  onPress={() => {
                    updatePrayerSettings({
                      cityName: `${city.name}, ${city.country}`,
                      latitude: city.latitude,
                      longitude: city.longitude,
                      homeLatitude: prayerSettings.homeLatitude ?? city.latitude,
                      homeLongitude: prayerSettings.homeLongitude ?? city.longitude,
                    });
                    setCityModalOpen(false);
                  }}
                >
                  <Text style={styles.cityOptionText}>
                    {city.name}, {city.country}
                  </Text>
                  {prayerSettings.cityName.startsWith(city.name) && (
                    <Ionicons name="checkmark-circle" size={18} color={COLORS.emeraldLight} />
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 15, paddingBottom: 32 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { fontSize: 21, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  cityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
    maxWidth: 140,
  },
  cityBtnText: { color: COLORS.emeraldLight, fontSize: 12.5, fontWeight: '700' },
  heroCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  heroLabel: { fontSize: 11, fontWeight: '800', color: COLORS.emeraldLight, letterSpacing: 0.7 },
  privacyPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.emeraldMuted, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  privacyText: { fontSize: 10.5, fontWeight: '700', color: COLORS.emeraldLight },
  heroMain: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  heroPrayer: { fontSize: 26, fontWeight: '800', color: COLORS.text },
  heroTime: { fontSize: 16, fontWeight: '700', color: COLORS.textMuted, marginTop: 2 },
  countdownBox: { alignItems: 'flex-end' },
  countdownSub: { fontSize: 11.5, color: COLORS.textMuted },
  countdownVal: { fontSize: 21, fontWeight: '800', color: COLORS.goldLight },
  fridayBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.goldMuted,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.4)',
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  fridayText: { flex: 1, fontSize: 12.5, color: COLORS.goldLight, fontWeight: '600' },
  alertMasterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 13,
  },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.text },
  rowSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  preAlertRow: { flexDirection: 'row', gap: 8, marginTop: 9, marginBottom: 10 },
  statusNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.emeraldMuted,
    borderRadius: 10,
    padding: 9,
    marginBottom: 10,
  },
  statusNoteText: { flex: 1, fontSize: 12, color: COLORS.emeraldLight },
  scheduleCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  prayerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 },
  prayerRowNext: { marginHorizontal: -14, paddingHorizontal: 14, backgroundColor: 'rgba(16,185,129,0.1)' },
  prayerNameCol: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  prayerName: { fontSize: 15.5, fontWeight: '700', color: COLORS.text },
  nextTag: { fontSize: 9.5, fontWeight: '800', color: COLORS.bg, backgroundColor: COLORS.emerald, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  prayerTime: { fontSize: 15.5, fontWeight: '800', color: COLORS.text, marginRight: 12 },
  bellBtn: { padding: 4 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)' },
  sunnahRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  sunnahBox: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    padding: 10,
    alignItems: 'center',
  },
  sunnahLabel: { fontSize: 10.5, color: COLORS.textMuted, fontWeight: '700', textAlign: 'center' },
  sunnahVal: { fontSize: 13.5, color: COLORS.goldLight, fontWeight: '800', marginTop: 3 },
  qiblaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  compassRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.bg,
    borderWidth: 2,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qiblaTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  qiblaDeg: { fontSize: 16.5, fontWeight: '800', color: COLORS.goldLight, marginTop: 2 },
  qiblaSub: { fontSize: 11.5, color: COLORS.textMuted, marginTop: 3, lineHeight: 16 },
  musafirCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 13,
    marginBottom: 14,
  },
  musafirHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 5 },
  musafirTitle: { fontSize: 14, fontWeight: '800', color: COLORS.emeraldLight },
  musafirBody: { fontSize: 12.5, color: COLORS.textMuted, lineHeight: 18 },
  sectionLabel: { fontSize: 12.5, fontWeight: '800', color: COLORS.textMuted, marginBottom: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
  chip: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  chipTextActive: { color: COLORS.emeraldLight },
  asrRow: { gap: 8 },
  asrBtn: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalBackdrop: { flex: 1, backgroundColor: COLORS.overlay, justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 30 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 17.5, fontWeight: '800', color: COLORS.text },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingVertical: 11,
    marginBottom: 12,
  },
  gpsBtnText: { color: COLORS.bg, fontWeight: '800', fontSize: 14 },
  cityOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  cityOptionText: { fontSize: 14.5, color: COLORS.text, fontWeight: '600' },
});
