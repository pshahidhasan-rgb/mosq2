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
import { AiExplainModal, type AiExplainRequestTarget } from '../../../src/components/AiExplainModal';
import { HalalNativeAdCard } from '../../../src/components/HalalNativeAdCard';
import { useTheme, useThemedStyles } from '../../../src/context/ThemeContext';
import type { Palette } from '../../../src/constants/palettes';
import { useApp } from '../../../src/context/AppContext';
import { useKhutbahAudio } from '../../../src/hooks/useKhutbahAudio';
import { fetchCuratedBook } from '../../../src/services/api';
import type { TranscriptSegment } from '../../../src/types/session';
import type { CuratedBook, MadhhabCode } from '../../../src/types/superapp';

const MADHHABS: Array<{ id: MadhhabCode; label: string }> = [
  { id: 'general', label: 'All Views' },
  { id: 'hanafi', label: 'Hanafi' },
  { id: 'shafii', label: 'Shafi’i' },
  { id: 'maliki', label: 'Maliki' },
  { id: 'hanbali', label: 'Hanbali' },
];

export default function CuratedBookReaderScreen() {
  const { colors: COLORS, metrics } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { preferences, madhhab, updateMadhhab, recordRecentRead } = useApp();

  const [book, setBook] = useState<CuratedBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [aiTarget, setAiTarget] = useState<AiExplainRequestTarget | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchCuratedBook(preferences.serverUrl, String(id || ''), preferences.language)
      .then((b) => {
        setBook(b);
        if (b) {
          recordRecentRead({
            key: `book:${b.id}`,
            type: 'book',
            id: b.id,
            title: b.title,
            subtitle: b.subtitle || b.badge,
          });
        }
      })
      .catch(() => setBook(null))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, preferences.serverUrl, preferences.language]);

  const categories = book
    ? Array.from(new Set(['All', ...book.chapters.map((c) => c.category || '').filter(Boolean)]))
    : ['All'];

  const chapters = book
    ? book.chapters.filter((c) => categoryFilter === 'All' || c.category === categoryFilter)
    : [];

  const audioSegments: TranscriptSegment[] = chapters.map((c, idx) => ({
    key: c.id,
    seq: idx + 1,
    arabic: c.arabic || '',
    translations: { en: `${c.title}. ${c.body}`, [preferences.language]: `${c.title}. ${c.body}` },
    order: idx,
  }));
  const audio = useKhutbahAudio({
    segments: audioSegments,
    language: 'en',
    serverUrl: preferences.serverUrl,
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {book?.title || 'Book Reader'}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {book?.subtitle || 'Authentic ordered chapters'}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.emerald} />
        </View>
      ) : !book ? (
        <View style={styles.loadingWrap}>
          <Text style={{ color: COLORS.textMuted }}>Book could not be loaded.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* Optional Madhhab Filter Pills for Fiqh Book */}
          {book.supportsMadhhab && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
              {MADHHABS.map((m) => (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.pill, madhhab === m.id && styles.pillActive]}
                  onPress={() => updateMadhhab(m.id)}
                >
                  <Text style={[styles.pillText, madhhab === m.id && styles.pillTextActive]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Optional Category / Mood Filter Pills */}
          {categories.length > 2 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[styles.pill, categoryFilter === cat && styles.pillActiveGold]}
                  onPress={() => setCategoryFilter(cat)}
                >
                  <Text style={[styles.pillText, categoryFilter === cat && { color: COLORS.goldLight }]}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {chapters.map((ch, idx) => {
            const madhhabNote =
              ch.madhhabNotes && (ch.madhhabNotes[madhhab] || ch.madhhabNotes.general);
            const speaking = audio.speakingKey === ch.id;
            return (
              <View key={ch.id}>
                <View style={[styles.card, speaking && styles.cardSpeaking]}>
                  <View style={styles.topRow}>
                    <Text style={styles.categoryTag}>{ch.category || book.badge}</Text>
                    <View style={styles.actions}>
                      <TouchableOpacity style={styles.actBtn} onPress={() => audio.playSingle(ch.id)}>
                        <Ionicons name={speaking ? 'volume-high' : 'play-outline'} size={13} color={COLORS.goldLight} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actBtn}
                        onPress={() =>
                          setAiTarget({
                            text: `${ch.title}: ${ch.body}`,
                            contextArabic: ch.arabic || '',
                            referenceLabel: ch.reference || book.title,
                          })
                        }
                      >
                        <Ionicons name="sparkles-outline" size={13} color={COLORS.emeraldLight} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <Text style={styles.chTitle}>{ch.title}</Text>
                  {!!ch.arabic && (
                    <Text
                      allowFontScaling={false}
                      style={[
                        styles.arText,
                        { fontSize: metrics.arabic, lineHeight: metrics.arabicLineHeight },
                      ]}
                    >
                      {ch.arabic}
                    </Text>
                  )}
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.bodyText,
                      { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                    ]}
                  >
                    {ch.body}
                  </Text>

                  {!!madhhabNote && (
                    <View style={styles.madhhabBox}>
                      <Text style={styles.madhhabTitle}>
                        {MADHHABS.find((m) => m.id === madhhab)?.label || 'Scholarly'} Note
                      </Text>
                      <Text
                        allowFontScaling={false}
                        style={[
                          styles.madhhabBody,
                          { fontSize: Math.max(11, metrics.body - 1), lineHeight: Math.round(metrics.lineHeight * 0.94) },
                        ]}
                      >
                        {madhhabNote}
                      </Text>
                    </View>
                  )}

                  {!!ch.reference && (
                    <Text style={styles.refLine}>Reference: {ch.reference}</Text>
                  )}
                </View>

                {idx === 2 && <HalalNativeAdCard placement="book" indexSeed={1} />}
              </View>
            );
          })}
          <HalalNativeAdCard placement="book" indexSeed={2} />
        </ScrollView>
      )}

      <AiExplainModal
        visible={Boolean(aiTarget)}
        target={aiTarget}
        serverUrl={preferences.serverUrl}
        language={preferences.language}
        onClose={() => setAiTarget(null)}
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
    backgroundColor: COLORS.fillSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  sub: { fontSize: 11.5, color: COLORS.textMuted },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 14, paddingBottom: 32, gap: 10 },
  pillRow: { gap: 7, paddingBottom: 4 },
  pill: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
  pillActiveGold: { backgroundColor: COLORS.goldMuted, borderColor: COLORS.gold },
  pillText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  pillTextActive: { color: COLORS.emeraldLight },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
    gap: 8,
  },
  cardSpeaking: { borderColor: COLORS.gold, borderWidth: 1.5 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  categoryTag: { fontSize: 11, fontWeight: '800', color: COLORS.emeraldLight },
  actions: { flexDirection: 'row', gap: 6 },
  actBtn: {
    backgroundColor: COLORS.fillSubtle,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  arText: { fontSize: 20, color: COLORS.goldLight, textAlign: 'right', writingDirection: 'rtl', lineHeight: 33 },
  bodyText: { fontSize: 14.5, color: COLORS.textSecondary, lineHeight: 22 },
  madhhabBox: {
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderLeftWidth: 3,
    borderLeftColor: COLORS.emerald,
    borderRadius: 8,
    padding: 10,
    gap: 3,
  },
  madhhabTitle: { fontSize: 11.5, fontWeight: '800', color: COLORS.emeraldLight },
  madhhabBody: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 },
  refLine: { fontSize: 11.5, color: COLORS.textSubtle, fontWeight: '600', marginTop: 2 },
});
