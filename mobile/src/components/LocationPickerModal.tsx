import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import { fetchGeoReverse, fetchGeoSearch, type GeoPlaceResult } from '../services/location';
import { PRAYER_CITY_PRESETS } from '../utils/prayerTimes';
import { suggestPrayerMethodForCountry } from '../utils/prayerMethodForCountry';
import type { PrayerMethodCode } from '../types/superapp';

export interface SelectedLocation {
  cityName: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  countryCode?: string;
  suggestedMethod?: PrayerMethodCode;
}

interface LocationPickerModalProps {
  visible: boolean;
  serverUrl: string;
  language: string;
  initialLatitude?: number;
  initialLongitude?: number;
  onSelect: (loc: SelectedLocation) => void;
  onClose: () => void;
}

function buildLeafletHtml(lat: number, lon: number): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0d2219; }
</style>
</head>
<body>
<div id="map"></div>
<script>
  try {
    var map = L.map('map', { zoomControl: true }).setView([${lat}, ${lon}], 10);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
    var marker = L.marker([${lat}, ${lon}], { draggable: true }).addTo(map);
    function send(ll) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ lat: ll.lat, lng: ll.lng }));
      }
    }
    marker.on('dragend', function() { send(marker.getLatLng()); });
    map.on('click', function(e) {
      marker.setLatLng(e.latlng);
      send(e.latlng);
    });
  } catch (e) {
    document.body.innerHTML = '<div style="color:#fff;padding:20px;font-family:sans-serif;text-align:center;">Map failed to load offline. Switch to Cities tab.</div>';
  }
</script>
</body>
</html>`;
}

export function LocationPickerModal({
  visible,
  serverUrl,
  language,
  initialLatitude = 21.4225,
  initialLongitude = 39.8262,
  onSelect,
  onClose,
}: LocationPickerModalProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [tab, setTab] = useState<'search' | 'map' | 'cities'>('search');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeoPlaceResult[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [pin, setPin] = useState({ latitude: initialLatitude, longitude: initialLongitude });
  const [mapError, setMapError] = useState(false);
  const [resolvingPin, setResolvingPin] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      setPin({ latitude: initialLatitude, longitude: initialLongitude });
      setMapError(false);
    }
  }, [initialLatitude, initialLongitude, visible]);

  useEffect(() => {
    if (!visible || tab !== 'search') return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearchedOnce(false);
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const list = await fetchGeoSearch(serverUrl, q, language);
        setResults(list);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
        setSearchedOnce(true);
      }
    }, 350);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [language, query, serverUrl, tab, visible]);

  const mapHtml = useMemo(() => buildLeafletHtml(initialLatitude, initialLongitude), [initialLatitude, initialLongitude]);

  const handleConfirmPin = async () => {
    setResolvingPin(true);
    try {
      const place = await fetchGeoReverse(serverUrl, pin.latitude, pin.longitude, language);
      const cityLabel = [place.name, place.country].filter(Boolean).join(', ') || place.name;
      onSelect({
        cityName: cityLabel,
        latitude: pin.latitude,
        longitude: pin.longitude,
        timezone: place.timezone,
        countryCode: place.countryCode,
        suggestedMethod: suggestPrayerMethodForCountry(place.countryCode),
      });
      onClose();
    } finally {
      setResolvingPin(false);
    }
  };

  const renderMapView = () => {
    if (Platform.OS === 'web') {
      return (
        <View style={styles.mapFallback}>
          <Ionicons name="map-outline" size={32} color={COLORS.emeraldLight} />
          <Text style={styles.mapFallbackText}>{t('location.mapHint')}</Text>
          <View style={styles.webCoordRow}>
            <Text style={styles.coordLabel}>Lat: {pin.latitude.toFixed(4)} • Lng: {pin.longitude.toFixed(4)}</Text>
          </View>
          <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmPin} disabled={resolvingPin}>
            {resolvingPin ? <ActivityIndicator color={COLORS.onAccent} /> : <Text style={styles.confirmText}>{t('location.useThisPoint')}</Text>}
          </TouchableOpacity>
        </View>
      );
    }

    // Lazy-require WebView so Node unit tests & web stay isolated
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { WebView } = require('react-native-webview');

    return (
      <View style={styles.mapWrap}>
        <Text style={styles.mapHint}>{t('location.mapHint')}</Text>
        {mapError ? (
          <View style={styles.mapFallback}>
            <Ionicons name="cloud-offline-outline" size={28} color={COLORS.goldLight} />
            <Text style={styles.mapFallbackText}>{t('location.mapOffline')}</Text>
          </View>
        ) : (
          <View style={styles.webviewBox}>
            <WebView
              source={{ html: mapHtml, baseUrl: 'https://unpkg.com' }}
              javaScriptEnabled
              domStorageEnabled
              onError={() => setMapError(true)}
              onMessage={(ev: { nativeEvent?: { data?: string } }) => {
                try {
                  const data = JSON.parse(ev?.nativeEvent?.data || '{}');
                  if (Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
                    setPin({ latitude: data.lat, longitude: data.lng });
                  }
                } catch {}
              }}
            />
          </View>
        )}
        <View style={styles.mapFooter}>
          <Text style={styles.coordLabel}>
            {pin.latitude.toFixed(4)}, {pin.longitude.toFixed(4)}
          </Text>
          <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmPin} disabled={resolvingPin}>
            {resolvingPin ? (
              <ActivityIndicator size="small" color={COLORS.onAccent} />
            ) : (
              <Text style={styles.confirmText}>{t('location.useThisPoint')}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.fullScreen}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={22} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={styles.title}>{t('location.title')}</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={styles.tabsRow}>
          {(['search', 'map', 'cities'] as const).map((k) => (
            <TouchableOpacity
              key={k}
              style={[styles.tabBtn, tab === k && styles.tabBtnActive]}
              onPress={() => setTab(k)}
            >
              <Ionicons
                name={k === 'search' ? 'search' : k === 'map' ? 'map' : 'business'}
                size={15}
                color={tab === k ? COLORS.onAccent : COLORS.textMuted}
              />
              <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>
                {t(k === 'search' ? 'location.tabSearch' : k === 'map' ? 'location.tabMap' : 'location.tabCities')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'search' && (
          <View style={styles.tabBody}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color={COLORS.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder={t('location.searchPlaceholder')}
                placeholderTextColor={COLORS.textSubtle}
                autoFocus
                autoCorrect={false}
              />
              {!!query && (
                <TouchableOpacity onPress={() => setQuery('')}>
                  <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {searching ? (
              <View style={styles.stateBox}>
                <ActivityIndicator color={COLORS.emerald} />
                <Text style={styles.stateText}>{t('location.searching')}</Text>
              </View>
            ) : searchedOnce && results.length === 0 ? (
              <View style={styles.stateBox}>
                <Text style={styles.stateText}>{t('location.noResults')}</Text>
              </View>
            ) : (
              <FlatList
                data={results}
                keyExtractor={(item, idx) => `${item.name}_${item.latitude}_${idx}`}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
                renderItem={({ item }) => {
                  const sub = [item.admin1, item.country].filter(Boolean).join(', ');
                  return (
                    <TouchableOpacity
                      style={styles.cityRow}
                      onPress={() => {
                        onSelect({
                          cityName: [item.name, item.country].filter(Boolean).join(', ') || item.name,
                          latitude: item.latitude,
                          longitude: item.longitude,
                          timezone: item.timezone,
                          countryCode: item.countryCode,
                          suggestedMethod: suggestPrayerMethodForCountry(item.countryCode),
                        });
                        onClose();
                      }}
                    >
                      <Ionicons name="location-outline" size={18} color={COLORS.emeraldLight} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cityName}>{item.name}</Text>
                        {!!sub && <Text style={styles.citySub}>{sub}</Text>}
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </View>
        )}

        {tab === 'map' && renderMapView()}

        {tab === 'cities' && (
          <View style={styles.tabBody}>
            <FlatList
              data={PRAYER_CITY_PRESETS}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ gap: 8, paddingBottom: 28 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.cityRow}
                  onPress={() => {
                    onSelect({
                      cityName: `${item.name}, ${item.country}`,
                      latitude: item.latitude,
                      longitude: item.longitude,
                    });
                    onClose();
                  }}
                >
                  <Ionicons name="compass-outline" size={18} color={COLORS.goldLight} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cityName}>{item.name}</Text>
                    <Text style={styles.citySub}>{item.country}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                </TouchableOpacity>
              )}
            />
          </View>
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    fullScreen: { flex: 1, backgroundColor: COLORS.bg, paddingTop: 48 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingBottom: 12,
    },
    closeBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontSize: 17, fontWeight: '800', color: COLORS.text },
    tabsRow: {
      flexDirection: 'row',
      marginHorizontal: 14,
      marginBottom: 12,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      padding: 3,
      gap: 4,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingVertical: 9,
      borderRadius: 9,
    },
    tabBtnActive: { backgroundColor: COLORS.emerald },
    tabText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
    tabTextActive: { color: COLORS.onAccent },
    tabBody: { flex: 1, paddingHorizontal: 14 },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 11,
      marginBottom: 12,
    },
    searchInput: { flex: 1, fontSize: 15, color: COLORS.text, padding: 0 },
    stateBox: { padding: 28, alignItems: 'center', gap: 10 },
    stateText: { fontSize: 13.5, color: COLORS.textMuted, textAlign: 'center' },
    cityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 13,
    },
    cityName: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    citySub: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 1 },
    mapWrap: { flex: 1, paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
    mapHint: { fontSize: 12.5, color: COLORS.textMuted, textAlign: 'center' },
    webviewBox: {
      flex: 1,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    mapFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    coordLabel: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
    confirmBtn: {
      backgroundColor: COLORS.emerald,
      borderRadius: 12,
      paddingHorizontal: 18,
      paddingVertical: 12,
      minWidth: 160,
      alignItems: 'center',
    },
    confirmText: { color: COLORS.onAccent, fontSize: 14, fontWeight: '800' },
    mapFallback: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: 24,
    },
    mapFallbackText: { color: COLORS.textMuted, textAlign: 'center', fontSize: 14 },
    webCoordRow: { padding: 8 },
  });
