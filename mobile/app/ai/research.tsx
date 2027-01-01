import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../../src/context/AppContext';
import { useTheme } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';
import { postAiResearch } from '../../src/services/api';
import type { ResearchResult } from '../../src/types/superapp';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' });

export default function AiResearchScreen() {
  const router = useRouter();
  const { metrics } = useTheme();
  const { t } = useT();
  const { preferences, madhhab } = useApp();

  const [input, setInput] = useState('');
  const [focus, setFocus] = useState('all');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<Array<{ id: string; query: string; result: ResearchResult }>>([]);

  const scrollRef = useRef<any>(null);

  useEffect(() => {
    if (turns.length > 0) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  }, [turns.length]);

  const studyCards = [
    { id: 'tafsir', icon: '📖', title: t('ai.researchCard1'), prompt: 'Compare classical Tafsir insights on Surah Al-Asr and how to apply them today', focus: 'tafsir' },
    { id: 'hadith', icon: '📜', title: t('ai.researchCard2'), prompt: 'Explain the authenticity grading system in Kutub al-Sittah (Sahih, Hasan, Daif)', focus: 'hadith' },
    { id: 'fiqh', icon: '⚖️', title: t('ai.researchCard3'), prompt: 'Summarize key differences between the four Sunni Madhhabs on combining prayers', focus: 'fiqh' },
    { id: 'history', icon: '🕌', title: t('ai.researchCard4'), prompt: 'Give an editorial overview of the Charter of Madinah and its historical lessons', focus: 'all' },
  ];

  const handleResearch = async (overrideQuery?: string, overrideFocus?: string) => {
    const q = (overrideQuery ?? input).trim();
    if (!q || loading) return;
    const useFocus = overrideFocus || focus;
    setInput('');
    setLoading(true);
    try {
      const res = await postAiResearch(preferences.serverUrl, {
        query: q,
        history: turns.slice(-3).map((tr) => ({ role: 'user', content: tr.query })),
        focus: useFocus,
        madhhab,
        language: preferences.language,
      });
      setTurns((prev) => [...prev, { id: `r_${Date.now()}`, query: q, result: res }]);
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          query: q,
          result: {
            title: q,
            summary: 'Could not complete research right now. Please check your connection and try again.',
            sections: [],
            classicalSources: [],
            webSources: [],
            studyQuestions: [],
            followUpTopics: [],
          },
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient colors={['#27221d', '#141312', '#0b0b0c']} style={styles.root}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* Editorial Top Bar */}
          <View style={styles.header}>
            <TouchableOpacity style={styles.glassCircle} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={20} color="#f5f1ea" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('ai.researchTitle')}</Text>
            <TouchableOpacity style={styles.glassCircle} onPress={() => setTurns([])}>
              <Ionicons name="refresh-outline" size={18} color="#f5f1ea" />
            </TouchableOpacity>
          </View>

          <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {turns.length === 0 ? (
              /* Image 7 Editorial Black "Travel AI" Inspired Empty Screen */
              <View style={styles.heroWrap}>
                <View style={styles.orbGlowOuter}>
                  <LinearGradient colors={['#ffffff', '#fde68a', '#78624a']} style={styles.orbStar}>
                    <Ionicons name="sparkles" size={28} color="#171411" />
                  </LinearGradient>
                </View>

                <Text style={styles.greetingSmall}>Assalamu Alaikum</Text>
                <Text style={styles.greetingMain}>{t('ai.researchGreeting')}</Text>

                <Text style={styles.gridLabel}>{t('ai.researchGreetingSub')}</Text>
                <View style={styles.cardGrid}>
                  {studyCards.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      activeOpacity={0.85}
                      style={styles.glassCard}
                      onPress={() => {
                        setFocus(c.focus);
                        handleResearch(c.prompt, c.focus);
                      }}
                    >
                      <Text style={styles.glassEmoji}>{c.icon}</Text>
                      <Text style={styles.glassCardTitle}>{c.title}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : (
              /* Editorial Study Briefs */
              <View style={{ gap: 18 }}>
                {turns.map((turn) => (
                  <View key={turn.id} style={styles.turnBlock}>
                    <Text style={styles.userQueryText}>{turn.query}</Text>

                    <View style={styles.briefCard}>
                      <Text style={styles.briefTitle}>{turn.result.title}</Text>
                      {!!turn.result.summary && (
                        <Text allowFontScaling={false} style={[styles.briefSummary, { fontSize: metrics.body, lineHeight: metrics.lineHeight }]}>
                          {turn.result.summary}
                        </Text>
                      )}

                      {turn.result.sections.map((sec, idx) => (
                        <View key={idx} style={styles.sectionBlock}>
                          <Text style={styles.sectionHeading}>{sec.heading}</Text>
                          <Text allowFontScaling={false} style={[styles.sectionBody, { fontSize: Math.max(12, metrics.body - 1), lineHeight: Math.round(Math.max(12, metrics.body - 1) * 1.56) }]}>
                            {sec.body}
                          </Text>
                        </View>
                      ))}

                      {turn.result.classicalSources.length > 0 && (
                        <View style={styles.sourceSection}>
                          <Text style={styles.sourceLabel}>{t('ai.classicalSources')}</Text>
                          {turn.result.classicalSources.map((s, i) => (
                            <View key={i} style={styles.sourceItem}>
                              <Text style={styles.sourceTitle}>{s.label}</Text>
                              <Text style={styles.sourceSnippet} numberOfLines={3}>{s.snippet}</Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {turn.result.webSources.length > 0 && (
                        <View style={styles.sourceSection}>
                          <Text style={styles.sourceLabel}>{t('ai.webSources')}</Text>
                          {turn.result.webSources.map((w, i) => (
                            <View key={i} style={styles.sourceItem}>
                              <Text style={styles.sourceTitle}>{w.title}</Text>
                              <Text style={styles.sourceSnippet} numberOfLines={2}>{w.snippet}</Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {turn.result.studyQuestions.length > 0 && (
                        <View style={styles.sourceSection}>
                          <Text style={styles.sourceLabel}>{t('ai.studyQuestions')}</Text>
                          {turn.result.studyQuestions.map((sq, i) => (
                            <Text key={i} style={styles.studyQ}>• {sq}</Text>
                          ))}
                        </View>
                      )}

                      {turn.result.followUpTopics.length > 0 && (
                        <View style={styles.followWrap}>
                          {turn.result.followUpTopics.map((ft, i) => (
                            <TouchableOpacity key={i} style={styles.followPill} onPress={() => handleResearch(ft)}>
                              <Text style={styles.followPillText}>{ft}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {loading && (
              <View style={styles.loadingCard}>
                <ActivityIndicator color="#fde68a" />
                <Text style={{ color: '#e6dfd4', fontSize: 13 }}>{t('ai.searching')}</Text>
              </View>
            )}
          </ScrollView>

          {/* Bottom Frosted Pill Bar (Image 7 style) */}
          <View style={styles.composerWrap}>
            <View style={styles.composerPill}>
              <TouchableOpacity style={styles.plusBtn} onPress={() => setFocus((f) => (f === 'all' ? 'tafsir' : f === 'tafsir' ? 'hadith' : f === 'hadith' ? 'fiqh' : 'all'))}>
                <Ionicons name="add" size={20} color="#e6dfd4" />
              </TouchableOpacity>
              <TextInput
                style={styles.composerInput}
                placeholder={t('ai.researchPlaceholder')}
                placeholderTextColor="rgba(245,241,234,0.46)"
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => handleResearch()}
                returnKeyType="send"
              />
              <TouchableOpacity onPress={() => handleResearch()} disabled={!input.trim() || loading}>
                <LinearGradient colors={['#ffffff', '#fde68a', '#9c8467']} style={styles.sendOrb}>
                  <Ionicons name="sparkles" size={16} color="#171411" />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  glassCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontFamily: SERIF, fontStyle: 'italic', color: '#f5f1ea' },
  scrollContent: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  heroWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 20 },
  orbGlowOuter: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(253,230,138,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  orbStar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  greetingSmall: { fontSize: 14, fontFamily: SERIF, fontStyle: 'italic', color: 'rgba(245,241,234,0.72)' },
  greetingMain: { fontSize: 27, fontFamily: SERIF, color: '#f5f1ea', textAlign: 'center', marginTop: 4, marginBottom: 26 },
  gridLabel: { alignSelf: 'flex-start', fontSize: 12, color: 'rgba(245,241,234,0.62)', marginBottom: 10, fontWeight: '600' },
  cardGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  glassCard: {
    width: '48.2%',
    minHeight: 106,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 15,
    justifyContent: 'space-between',
  },
  glassEmoji: { fontSize: 22 },
  glassCardTitle: { fontSize: 15, fontFamily: SERIF, fontStyle: 'italic', color: '#f5f1ea', marginTop: 8 },
  turnBlock: { gap: 10 },
  userQueryText: { fontSize: 20, fontFamily: SERIF, color: '#f5f1ea', textAlign: 'center', paddingHorizontal: 8 },
  briefCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.13)',
    borderRadius: 22,
    padding: 16,
    gap: 12,
  },
  briefTitle: { fontSize: 19, fontFamily: SERIF, fontWeight: '700', color: '#fde68a' },
  briefSummary: { color: '#f5f1ea' },
  sectionBlock: { gap: 4, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingTop: 10 },
  sectionHeading: { fontSize: 14, fontWeight: '800', color: '#fde68a' },
  sectionBody: { color: 'rgba(245,241,234,0.88)' },
  sourceSection: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingTop: 10, gap: 7 },
  sourceLabel: { fontSize: 11, fontWeight: '800', color: 'rgba(253,230,138,0.82)', letterSpacing: 0.6, textTransform: 'uppercase' },
  sourceItem: { backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 12, padding: 10, gap: 3 },
  sourceTitle: { fontSize: 12.5, fontWeight: '800', color: '#f5f1ea' },
  sourceSnippet: { fontSize: 12, color: 'rgba(245,241,234,0.72)', lineHeight: 17 },
  studyQ: { fontSize: 12.5, color: '#f5f1ea', lineHeight: 18 },
  followWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  followPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(253,230,138,0.3)',
    backgroundColor: 'rgba(253,230,138,0.1)',
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  followPillText: { fontSize: 11.5, color: '#fde68a', fontWeight: '600' },
  loadingCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 18 },
  composerWrap: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 6 },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28,25,22,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    borderRadius: 999,
    paddingLeft: 8,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 7,
  },
  plusBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  composerInput: { flex: 1, color: '#f5f1ea', fontSize: 14.5, paddingVertical: 6 },
  sendOrb: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
