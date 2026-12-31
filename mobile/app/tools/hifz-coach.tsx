import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { fetchSurahDetail } from '../../src/services/api';
import { loadHifzMastered, saveHifzMastered } from '../../src/services/storage';
import type { QuranAyahItem } from '../../src/types/superapp';

const QUICK_SURAHS = [
  { num: 1, label: 'Al-Fatihah' },
  { num: 112, label: 'Al-Ikhlas' },
  { num: 113, label: 'Al-Falaq' },
  { num: 114, label: 'An-Nas' },
  { num: 103, label: 'Al-Asr' },
  { num: 108, label: 'Al-Kawthar' },
  { num: 67, label: 'Al-Mulk' },
];

export default function HifzCoachScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ surah?: string }>();
  const { preferences } = useApp();

  const [selectedSurah, setSelectedSurah] = useState(Number(params.surah) || 1);
  const [ayahs, setAyahs] = useState<QuranAyahItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hideMode, setHideMode] = useState(true);
  const [revealedCount, setRevealedCount] = useState<Record<number, number>>({});
  const [mastered, setMastered] = useState<string[]>([]);

  useEffect(() => {
    loadHifzMastered().then(setMastered);
  }, []);

  useEffect(() => {
    setLoading(true);
    setRevealedCount({});
    fetchSurahDetail(preferences.serverUrl, selectedSurah, preferences.language, 1, 30)
      .then((res) => setAyahs(res.ayahs))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [preferences.language, preferences.serverUrl, selectedSurah]);

  const toggleMastered = (ayahKey: string) => {
    setMastered((prev) => {
      const next = prev.includes(ayahKey) ? prev.filter((k) => k !== ayahKey) : [...prev, ayahKey];
      saveHifzMastered(next);
      return next;
    });
  };

  const peekNextWord = (ayahNum: number, totalWords: number) => {
    setRevealedCount((prev) => ({
      ...prev,
      [ayahNum]: Math.min(totalWords, (prev[ayahNum] || 0) + 1),
    }));
  };

  const revealAll = (ayahNum: number, totalWords: number) => {
    setRevealedCount((prev) => ({
      ...prev,
      [ayahNum]: prev[ayahNum] === totalWords ? 0 : totalWords,
    }));
  };

  const masteredInSurah = ayahs.filter((a) => mastered.includes(`${a.surah}:${a.ayah}`)).length;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>AI Hifz Memorization Coach</Text>
          <Text style={styles.sub}>
            Hide-Ayah mode • {masteredInSurah}/{ayahs.length} Ayahs mastered
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.modePill, hideMode && styles.modePillActive]}
          onPress={() => setHideMode((h) => !h)}
        >
          <Ionicons
            name={hideMode ? 'eye-off-outline' : 'eye-outline'}
            size={15}
            color={hideMode ? COLORS.bg : COLORS.emeraldLight}
          />
          <Text style={[styles.modeText, hideMode && { color: COLORS.bg }]}>
            {hideMode ? 'Hidden' : 'Visible'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
          {QUICK_SURAHS.map((s) => (
            <TouchableOpacity
              key={s.num}
              style={[styles.chip, selectedSurah === s.num && styles.chipActive]}
              onPress={() => setSelectedSurah(s.num)}
            >
              <Text style={[styles.chipText, selectedSurah === s.num && styles.chipTextActive]}>
                {s.num}. {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={COLORS.emerald} />
          </View>
        ) : (
          ayahs.map((ayah) => {
            const key = `${ayah.surah}:${ayah.ayah}`;
            const isDone = mastered.includes(key);
            const words = ayah.ar.split(/\s+/).filter(Boolean);
            const shown = hideMode ? revealedCount[ayah.ayah] || 0 : words.length;
            const displayArabic = words
              .map((w, i) => (i < shown ? w : '▬▬▬'))
              .join(' ');

            return (
              <View key={key} style={[styles.card, isDone && styles.cardMastered]}>
                <View style={styles.cardTop}>
                  <Text style={styles.ayahLabel}>Ayah {ayah.surah}:{ayah.ayah}</Text>
                  <TouchableOpacity
                    style={[styles.masterBtn, isDone && styles.masterBtnActive]}
                    onPress={() => toggleMastered(key)}
                  >
                    <Ionicons
                      name={isDone ? 'checkmark-circle' : 'ellipse-outline'}
                      size={15}
                      color={isDone ? COLORS.bg : COLORS.emeraldLight}
                    />
                    <Text style={[styles.masterText, isDone && { color: COLORS.bg }]}>
                      {isDone ? 'Mastered' : 'Mark Mastered'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.arText}>{displayArabic}</Text>
                <Text style={styles.enHint}>{ayah.en}</Text>

                {hideMode && (
                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={styles.peekBtn}
                      onPress={() => peekNextWord(ayah.ayah, words.length)}
                    >
                      <Text style={styles.peekText}>Peek Next Word ({shown}/{words.length})</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.revealBtn}
                      onPress={() => revealAll(ayah.ayah, words.length)}
                    >
                      <Text style={styles.revealText}>{shown === words.length ? 'Hide Again' : 'Reveal All'}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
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
  title: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
  sub: { fontSize: 11.5, color: COLORS.textMuted },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.emeraldMuted,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  modePillActive: { backgroundColor: COLORS.emerald },
  modeText: { fontSize: 11.5, fontWeight: '800', color: COLORS.emeraldLight },
  content: { padding: 14, gap: 11, paddingBottom: 32 },
  quickRow: { gap: 7, paddingBottom: 4 },
  chip: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: COLORS.goldMuted, borderColor: COLORS.gold },
  chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.textMuted },
  chipTextActive: { color: COLORS.goldLight },
  loadingWrap: { padding: 40, alignItems: 'center' },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
    gap: 10,
  },
  cardMastered: { borderColor: COLORS.emerald },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ayahLabel: { fontSize: 12, fontWeight: '800', color: COLORS.goldLight },
  masterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  masterBtnActive: { backgroundColor: COLORS.emerald },
  masterText: { fontSize: 11.5, fontWeight: '700', color: COLORS.emeraldLight },
  arText: { fontSize: 22, color: COLORS.text, textAlign: 'right', writingDirection: 'rtl', lineHeight: 38 },
  enHint: { fontSize: 12.5, color: COLORS.textMuted, fontStyle: 'italic' },
  btnRow: { flexDirection: 'row', gap: 8 },
  peekBtn: {
    flex: 1,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  peekText: { color: COLORS.emeraldLight, fontSize: 12.5, fontWeight: '800' },
  revealBtn: {
    backgroundColor: 'COLORS.fillSubtle',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    justifyContent: 'center',
  },
  revealText: { color: COLORS.text, fontSize: 12.5, fontWeight: '700' },
});
