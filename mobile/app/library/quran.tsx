import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { fetchQuranSurahs } from '../../src/services/api';
import type { SurahSummary } from '../../src/types/superapp';

export default function QuranSurahsScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { preferences } = useApp();
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    fetchQuranSurahs(preferences.serverUrl, preferences.language)
      .then(setSurahs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [preferences.language, preferences.serverUrl]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return surahs;
    return surahs.filter(
      (s) =>
        String(s.number) === q ||
        s.nameEn.toLowerCase().includes(q) ||
        s.localizedName.toLowerCase().includes(q) ||
        s.nameAr.includes(q)
    );
  }, [query, surahs]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Al-Qur’an al-Karim</Text>
          <Text style={styles.sub}>114 Surahs • Ad-Free Reading & Tafsir</Text>
        </View>
        <TouchableOpacity
          style={styles.hifzPill}
          onPress={() => router.push('/tools/hifz-coach')}
        >
          <Ionicons name="mic-outline" size={14} color={COLORS.goldLight} />
          <Text style={styles.hifzText}>Hifz</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={17} color={COLORS.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search Surah name or number (e.g. Kahf, 36)…"
          placeholderTextColor={COLORS.textSubtle}
          value={query}
          onChangeText={setQuery}
        />
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.emerald} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.number)}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.rowCard}
              activeOpacity={0.8}
              onPress={() =>
                router.push({ pathname: '/library/surah/[num]', params: { num: String(item.number) } })
              }
            >
              <View style={styles.numBadge}>
                <Text style={styles.numText}>{item.number}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.surahEn}>{item.localizedName || item.nameEn}</Text>
                <Text style={styles.surahMeta}>
                  {item.revelation} • {item.ayahCount} Ayahs
                </Text>
              </View>
              <Text style={styles.surahAr}>{item.nameAr}</Text>
            </TouchableOpacity>
          )}
        />
      )}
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
  hifzPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.goldMuted,
    borderColor: 'rgba(245,158,11,0.4)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  hifzText: { color: COLORS.goldLight, fontSize: 12, fontWeight: '800' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    marginBottom: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 10 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, paddingTop: 6, gap: 8 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 13,
  },
  numBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.emeraldMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { color: COLORS.emeraldLight, fontWeight: '800', fontSize: 13 },
  surahEn: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  surahMeta: { fontSize: 11.5, color: COLORS.textMuted, marginTop: 1 },
  surahAr: { fontSize: 18, color: COLORS.goldLight, fontWeight: '700' },
});
