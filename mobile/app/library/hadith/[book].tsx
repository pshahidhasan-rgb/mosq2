import React, { useEffect, useState } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AiExplainModal, type AiExplainRequestTarget } from '../../../src/components/AiExplainModal';
import { HalalNativeAdCard } from '../../../src/components/HalalNativeAdCard';
import { useTheme, useThemedStyles } from '../../../src/context/ThemeContext';
import type { Palette } from '../../../src/constants/palettes';
import { useApp } from '../../../src/context/AppContext';
import { useKhutbahAudio } from '../../../src/hooks/useKhutbahAudio';
import { fetchHadithCollection, fetchScriptureCommentary } from '../../../src/services/api';
import type { TranscriptSegment } from '../../../src/types/session';
import type { HadithEntry } from '../../../src/types/superapp';

export default function HadithReaderScreen() {
  const { colors: COLORS, metrics } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { book } = useLocalSearchParams<{ book: string }>();
  const bookId = String(book || 'nawawi40');
  const { preferences, recordRecentRead } = useApp();

  const [title, setTitle] = useState(bookId);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<HadithEntry[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [aiTarget, setAiTarget] = useState<AiExplainRequestTarget | null>(null);
  const [openSharh, setOpenSharh] = useState<Record<number, { loading: boolean; source?: string; text?: string }>>({});

  const audioSegments: TranscriptSegment[] = items.map((h, i) => ({
    key: `hd_${h.book}_${h.number}`,
    seq: h.number,
    arabic: h.ar,
    translations: { en: h.en, [preferences.language]: h.en },
    order: i,
  }));
  const audio = useKhutbahAudio({
    segments: audioSegments,
    language: 'en',
    serverUrl: preferences.serverUrl,
  });

  const loadHadiths = async (pageNum: number, searchQ: string, reset: boolean) => {
    setLoading(true);
    try {
      const res = await fetchHadithCollection(preferences.serverUrl, bookId, {
        page: pageNum,
        pageSize: 18,
        q: searchQ,
        lang: preferences.language,
      });
      setTitle(res.collection.title);
      if (reset && res.collection) {
        recordRecentRead({
          key: `hadith:${bookId}`,
          type: 'hadith',
          id: bookId,
          title: res.collection.title,
          subtitle: `${res.total.toLocaleString()} entries`,
        });
      }
      setTotal(res.total);
      setHasMore(res.hasMore);
      setPage(pageNum);
      setItems((prev) => (reset ? res.items : [...prev, ...res.items]));
    } catch {
      // Ignore error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setOpenSharh({});
    loadHadiths(1, '', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, preferences.serverUrl, preferences.language]);

  const toggleSharh = async (item: HadithEntry) => {
    if (openSharh[item.number]) {
      setOpenSharh((prev) => {
        const next = { ...prev };
        delete next[item.number];
        return next;
      });
      return;
    }
    setOpenSharh((prev) => ({ ...prev, [item.number]: { loading: true } }));
    try {
      const data = await fetchScriptureCommentary(preferences.serverUrl, {
        kind: 'hadith',
        book: item.book,
        bookTitle: title,
        number: item.number,
        grade: item.grade,
        canonicalArabic: item.ar,
        canonicalEnglish: item.en,
        cardText: item.en,
        language: preferences.language,
      });
      setOpenSharh((prev) => ({
        ...prev,
        [item.number]: {
          loading: false,
          source: data.sourceBook || 'Authentic Commentary',
          text: data.explanation || 'Commentary unavailable.',
        },
      }));
    } catch {
      setOpenSharh((prev) => ({
        ...prev,
        [item.number]: { loading: false, source: 'Unavailable', text: 'Could not load Sharh right now.' },
      }));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.sub}>{total.toLocaleString()} authentic entries</Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={COLORS.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search keyword or Hadith #…"
          placeholderTextColor={COLORS.textSubtle}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => loadHadiths(1, query, true)}
          returnKeyType="search"
        />
        <TouchableOpacity onPress={() => loadHadiths(1, query, true)}>
          <Text style={styles.searchGo}>Search</Text>
        </TouchableOpacity>
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.emerald} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, idx) => `${item.book}_${item.number}_${idx}`}
          contentContainerStyle={styles.listContent}
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity style={styles.loadMoreBtn} onPress={() => loadHadiths(page + 1, query, false)}>
                <Text style={styles.loadMoreText}>Load More Hadiths</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ height: 22 }} />
            )
          }
          renderItem={({ item, index }) => {
            const sharh = openSharh[item.number];
            const audioKey = `hd_${item.book}_${item.number}`;
            const speaking = audio.speakingKey === audioKey;
            return (
              <View>
                <View style={[styles.card, speaking && styles.cardSpeaking]}>
                  <View style={styles.topRow}>
                    <View style={styles.refBadge}>
                      <Text style={styles.refText}>
                        {item.refLabel} • {item.grade}
                      </Text>
                    </View>
                    <View style={styles.actions}>
                      <TouchableOpacity style={styles.actBtn} onPress={() => audio.playSingle(audioKey)}>
                        <Ionicons name={speaking ? 'volume-high' : 'play-outline'} size={13} color={COLORS.goldLight} />
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.actBtn} onPress={() => toggleSharh(item)}>
                        <Text style={styles.actText}>Sharh</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actBtn}
                        onPress={() =>
                          setAiTarget({
                            text: item.en,
                            contextArabic: item.ar,
                            referenceLabel: item.refLabel,
                            referenceKind: 'hadith',
                          })
                        }
                      >
                        <Ionicons name="sparkles-outline" size={13} color={COLORS.emeraldLight} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {!!item.title && <Text style={styles.itemTitle}>{item.title}</Text>}
                  {!!item.ar && (
                    <Text
                      allowFontScaling={false}
                      style={[
                        styles.arText,
                        { fontSize: metrics.arabic, lineHeight: metrics.arabicLineHeight },
                      ]}
                    >
                      {item.ar}
                    </Text>
                  )}
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.enText,
                      { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                    ]}
                  >
                    {item.translated || item.en}
                  </Text>

                  {sharh && (
                    <View style={styles.sharhBox}>
                      {sharh.loading ? (
                        <ActivityIndicator size="small" color={COLORS.emerald} />
                      ) : (
                        <>
                          <Text style={styles.sharhSource}>📚 {sharh.source}</Text>
                          <Text
                            allowFontScaling={false}
                            style={[
                              styles.sharhBody,
                              { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                            ]}
                          >
                            {sharh.text}
                          </Text>
                        </>
                      )}
                    </View>
                  )}
                </View>

                {/* Respectful Inline Halal Reading Ad every 6 Hadiths for Free Users */}
                {(index + 1) % 6 === 0 && (
                  <HalalNativeAdCard placement="hadith" indexSeed={Math.floor(index / 6)} />
                )}
              </View>
            );
          }}
        />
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
  searchInput: { flex: 1, color: COLORS.text, fontSize: 13.5, paddingVertical: 9 },
  searchGo: { color: COLORS.emeraldLight, fontWeight: '800', fontSize: 13 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, paddingTop: 6 },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 11,
    gap: 8,
  },
  cardSpeaking: { borderColor: COLORS.gold, borderWidth: 1.5 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  refBadge: { backgroundColor: COLORS.emeraldMuted, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, maxWidth: '68%' },
  refText: { fontSize: 11, fontWeight: '800', color: COLORS.emeraldLight },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actBtn: {
    backgroundColor: COLORS.fillSubtle,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actText: { fontSize: 11, fontWeight: '700', color: COLORS.emeraldLight },
  itemTitle: { fontSize: 15, fontWeight: '800', color: COLORS.goldLight },
  arText: { fontSize: 18, color: COLORS.text, lineHeight: 30, textAlign: 'right', writingDirection: 'rtl' },
  enText: { fontSize: 14.5, color: COLORS.textSecondary, lineHeight: 22 },
  sharhBox: {
    backgroundColor: 'rgba(7,21,16,0.75)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    padding: 11,
    gap: 5,
  },
  sharhSource: { fontSize: 11.5, fontWeight: '800', color: COLORS.emeraldLight },
  sharhBody: { fontSize: 13.5, color: COLORS.textSecondary, lineHeight: 20 },
  loadMoreBtn: { backgroundColor: COLORS.emerald, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  loadMoreText: { color: COLORS.bg, fontWeight: '800', fontSize: 14 },
});
