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
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { UpgradeBannerModal } from '../../src/components/UpgradeBannerModal';
import { useT } from '../../src/i18n/I18nContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { type ApiQuotaError, postAiDebater, postAiScholar } from '../../src/services/api';
import { KhutbahAudioController } from '../../src/services/ttsPlayer';
import type { DebaterMessage, MadhhabCode, ScholarMessage } from '../../src/types/superapp';

const MADHHABS: Array<{ id: MadhhabCode; label: string }> = [
  { id: 'general', label: 'All Views' },
  { id: 'hanafi', label: 'Hanafi' },
  { id: 'shafii', label: 'Shafi’i' },
  { id: 'maliki', label: 'Maliki' },
  { id: 'hanbali', label: 'Hanbali' },
];

const SCHOLAR_STARTERS = [
  'Does bleeding break Wudu across the 4 schools?',
  'How do I combine prayers while traveling?',
  'What is the difference between Fard and Sunnah?',
  'How do I repent sincerely and stay consistent?',
];

const DEBATER_STARTERS = [
  'If God is merciful, why does suffering exist?',
  'How do we know the Qur’an was preserved?',
  'What does Islam say about Jesus (Isa)?',
  'Does Islam give women dignity and rights?',
];

const WORLDVIEWS = ['agnostic', 'atheist', 'christian', 'secular', 'hindu'];

function stripLightMarkdown(text: string): string {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^\s*#{1,4}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '• ')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?]|$)/g, '$1$2');
}

export default function AiGuideScreen() {
  const { colors: COLORS, metrics } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const params = useLocalSearchParams<{ tab?: string }>();
  const {
    deviceId,
    preferences,
    madhhab,
    updateMadhhab,
    entitlement,
    setEntitlementLocal,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'scholar' | 'debater'>(
    params.tab === 'debater' ? 'debater' : 'scholar'
  );
  const [debateMode, setDebateMode] = useState<'seeker' | 'debate' | 'dawah_practice'>('seeker');
  const [worldview, setWorldview] = useState('agnostic');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [upgradeMsg, setUpgradeMsg] = useState('');

  const [scholarMsgs, setScholarMsgs] = useState<ScholarMessage[]>([
    {
      id: 'welcome_scholar',
      role: 'assistant',
      content:
        'Assalamu Alaikum! I am your NoorPath AI Scholar Companion — grounded in the Qur’an, Sahihayn, Kutub al-Sittah, and classical books. Ask about worship, Fiqh differences across Madhhabs, or everyday Islamic guidance.',
      disclaimer:
        'Educational research assistant — consult a qualified local Imam or Mufti for binding personal fatwas.',
    },
  ]);

  const [debaterMsgs, setDebaterMsgs] = useState<DebaterMessage[]>([
    {
      id: 'welcome_debater',
      role: 'assistant',
      content:
        'Welcome! This space is built for curious non-Muslims, seekers, and thoughtful dialogue. Ask any honest question about God, Islam, science, history, or comparative religion — switch to Debate mode for Socratic philosophy or Dawah Practice to train with coaching.',
      suggestedFollowUps: DEBATER_STARTERS.slice(0, 2),
    },
  ]);

  const scrollRef = useRef<any>(null);
  const audioRef = useRef<KhutbahAudioController | null>(null);

  useEffect(() => {
    if (params.tab === 'debater' || params.tab === 'scholar') {
      setActiveTab(params.tab);
    }
  }, [params.tab]);

  useEffect(() => {
    audioRef.current = new KhutbahAudioController(() => {});
    return () => audioRef.current?.stop();
  }, []);

  const speakText = (id: string, text: string) => {
    audioRef.current?.playClip(preferences.serverUrl, text.slice(0, 580), preferences.language, id);
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;
    setInput('');
    setLoading(true);

    if (activeTab === 'scholar') {
      const userMsg: ScholarMessage = { id: `u_${Date.now()}`, role: 'user', content: text };
      setScholarMsgs((prev) => [...prev, userMsg]);
      try {
        const res = await postAiScholar(preferences.serverUrl, {
          deviceId,
          question: text,
          history: scholarMsgs.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          madhhab,
          language: preferences.language,
        });
        if (res.entitlement) setEntitlementLocal(res.entitlement);
        setScholarMsgs((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: res.answer,
            citations: res.citations,
            escalateToImam: res.escalateToImam,
            disclaimer: res.disclaimer,
            provider: res.provider,
          },
        ]);
      } catch (err) {
        const qErr = err as ApiQuotaError;
        if (qErr.entitlement) setEntitlementLocal(qErr.entitlement);
        if (qErr.quotaExceeded || qErr.proRequired) {
          setUpgradeMsg(qErr.message);
        } else {
          setScholarMsgs((prev) => [
            ...prev,
            {
              id: `e_${Date.now()}`,
              role: 'assistant',
              content: 'Could not reach AI Scholar right now. Please check your connection and retry.',
            },
          ]);
        }
      } finally {
        setLoading(false);
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
      }
      return;
    }

    // Debater / Explore Islam
    const userMsg: DebaterMessage = { id: `du_${Date.now()}`, role: 'user', content: text };
    setDebaterMsgs((prev) => [...prev, userMsg]);
    try {
      const res = await postAiDebater(preferences.serverUrl, {
        deviceId,
        message: text,
        history: debaterMsgs.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        mode: debateMode,
        worldview,
        language: preferences.language,
      });
      if (res.entitlement) setEntitlementLocal(res.entitlement);
      setDebaterMsgs((prev) => [
        ...prev,
        {
          id: `da_${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          mode: debateMode,
          keyTakeaways: res.keyTakeaways,
          suggestedFollowUps: res.suggestedFollowUps,
          citations: res.citations,
          coachFeedback: res.coachFeedback,
          provider: res.provider,
        },
      ]);
    } catch (err) {
      const qErr = err as ApiQuotaError;
      if (qErr.entitlement) setEntitlementLocal(qErr.entitlement);
      if (qErr.quotaExceeded || qErr.proRequired) {
        setUpgradeMsg(qErr.message);
      } else {
        setDebaterMsgs((prev) => [
          ...prev,
          {
            id: `de_${Date.now()}`,
            role: 'assistant',
            content: 'Dialogue service is momentarily busy. Please try again.',
          },
        ]);
      }
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const quotaLabel = entitlement.isPro
    ? 'PRO ∞'
    : activeTab === 'scholar'
    ? `${entitlement.remaining.scholarToday}/${entitlement.limits.scholarPerDay} free`
    : `${entitlement.remaining.debaterToday}/${entitlement.limits.debaterPerDay} free`;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={68}
      >
        {/* Top Switch Header */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <Text style={styles.title}>{t('ai.title')}</Text>
            <View style={[styles.quotaBadge, entitlement.isPro && styles.quotaPro]}>
              <Text style={[styles.quotaText, entitlement.isPro && { color: COLORS.emeraldLight }]}>
                {quotaLabel}
              </Text>
            </View>
          </View>

          <View style={styles.segmentWrap}>
            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'scholar' && styles.segmentActive]}
              onPress={() => setActiveTab('scholar')}
            >
              <Ionicons
                name="school-outline"
                size={15}
                color={activeTab === 'scholar' ? COLORS.bg : COLORS.textMuted}
              />
              <Text style={[styles.segmentText, activeTab === 'scholar' && styles.segmentTextActive]}>
                {t('ai.tabScholar')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'debater' && styles.segmentActiveGold]}
              onPress={() => setActiveTab('debater')}
            >
              <Ionicons
                name="chatbubbles-outline"
                size={15}
                color={activeTab === 'debater' ? COLORS.bg : COLORS.textMuted}
              />
              <Text style={[styles.segmentText, activeTab === 'debater' && styles.segmentTextActive]}>
                {t('ai.tabDebater')}
              </Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'scholar' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subPills}>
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
          ) : (
            <View style={{ gap: 6 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subPills}>
                {[
                  { id: 'seeker', label: '🌱 Seeker' },
                  { id: 'debate', label: '⚖️ Debate' },
                  { id: 'dawah_practice', label: entitlement.isPro ? '🎯 Dawah' : '🎯 Dawah (Pro)' },
                ].map((md) => (
                  <TouchableOpacity
                    key={md.id}
                    style={[styles.pill, debateMode === md.id && styles.pillActiveGold]}
                    onPress={() => setDebateMode(md.id as any)}
                  >
                    <Text style={[styles.pillText, debateMode === md.id && { color: COLORS.goldLight }]}>
                      {md.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {debateMode === 'dawah_practice' && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subPills}>
                  {WORLDVIEWS.map((wv) => (
                    <TouchableOpacity
                      key={wv}
                      style={[styles.pill, worldview === wv && styles.pillActive]}
                      onPress={() => setWorldview(wv)}
                    >
                      <Text style={[styles.pillText, worldview === wv && styles.pillTextActive]}>
                        {wv.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </View>

        {/* Chat Stream */}
        <ScrollView ref={scrollRef} contentContainerStyle={styles.chatContent}>
          {activeTab === 'scholar'
            ? scholarMsgs.map((msg) => (
                <View
                  key={msg.id}
                  style={[styles.bubble, msg.role === 'user' ? styles.userBubble : styles.aiBubble]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[
                      msg.role === 'user' ? styles.userText : styles.aiText,
                      { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                    ]}
                  >
                    {msg.role === 'assistant' ? stripLightMarkdown(msg.content) : msg.content}
                  </Text>

                  {msg.escalateToImam && (
                    <View style={styles.escalateBox}>
                      <Ionicons name="alert-circle" size={16} color={COLORS.goldLight} />
                      <Text style={styles.escalateText}>
                        Sensitive personal case — please consult a qualified local Imam or Mufti directly.
                      </Text>
                    </View>
                  )}

                  {msg.citations && msg.citations.length > 0 && (
                    <View style={styles.citationsWrap}>
                      <Text style={styles.citationsTitle}>Verified Sources:</Text>
                      {msg.citations.map((c, idx) => (
                        <View key={`${c.label}_${idx}`} style={styles.citationChip}>
                          <Text style={styles.citationLabel}>{c.label}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {msg.role === 'assistant' && msg.id !== 'welcome_scholar' && (
                    <View style={styles.bubbleFooter}>
                      <TouchableOpacity
                        style={styles.voiceBtn}
                        onPress={() => speakText(msg.id, msg.content)}
                      >
                        <Ionicons name="volume-high-outline" size={14} color={COLORS.emeraldLight} />
                        <Text style={styles.voiceBtnText}>Listen</Text>
                      </TouchableOpacity>
                      {!!msg.provider && <Text style={styles.providerTag}>{msg.provider}</Text>}
                    </View>
                  )}
                </View>
              ))
            : debaterMsgs.map((msg) => (
                <View
                  key={msg.id}
                  style={[styles.bubble, msg.role === 'user' ? styles.userBubble : styles.aiBubble]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[
                      msg.role === 'user' ? styles.userText : styles.aiText,
                      { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                    ]}
                  >
                    {msg.role === 'assistant' ? stripLightMarkdown(msg.content) : msg.content}
                  </Text>

                  {msg.keyTakeaways && msg.keyTakeaways.length > 0 && (
                    <View style={styles.takeawayBox}>
                      <Text style={styles.takeawayTitle}>Key Takeaways</Text>
                      {msg.keyTakeaways.map((tk, i) => (
                        <Text key={i} style={styles.takeawayItem}>
                          • {tk}
                        </Text>
                      ))}
                    </View>
                  )}

                  {msg.coachFeedback && (
                    <View style={styles.coachBox}>
                      <Text style={styles.coachTitle}>🎯 Dawah Coach Feedback</Text>
                      {!!msg.coachFeedback.strengths && (
                        <Text style={styles.coachText}>✅ {msg.coachFeedback.strengths}</Text>
                      )}
                      {!!msg.coachFeedback.improve && (
                        <Text style={styles.coachText}>💡 {msg.coachFeedback.improve}</Text>
                      )}
                      {!!msg.coachFeedback.suggestedProof && (
                        <Text style={styles.coachText}>📖 Try citing: {msg.coachFeedback.suggestedProof}</Text>
                      )}
                    </View>
                  )}

                  {msg.citations && msg.citations.length > 0 && (
                    <View style={styles.citationsWrap}>
                      {msg.citations.map((c, idx) => (
                        <View key={`${c.label}_${idx}`} style={styles.citationChip}>
                          <Text style={styles.citationLabel}>
                            {c.label}
                            {c.note ? ` — ${c.note}` : ''}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                    <View style={styles.followUpWrap}>
                      {msg.suggestedFollowUps.map((f, i) => (
                        <TouchableOpacity
                          key={i}
                          style={styles.followUpChip}
                          onPress={() => handleSend(f)}
                        >
                          <Text style={styles.followUpText}>{f}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              ))}

          {/* Starter chips when conversation is fresh */}
          {((activeTab === 'scholar' && scholarMsgs.length === 1) ||
            (activeTab === 'debater' && debaterMsgs.length === 1)) && (
            <View style={styles.starterGrid}>
              {(activeTab === 'scholar' ? SCHOLAR_STARTERS : DEBATER_STARTERS).map((prompt) => (
                <TouchableOpacity
                  key={prompt}
                  style={styles.starterCard}
                  onPress={() => handleSend(prompt)}
                >
                  <Text style={styles.starterText}>{prompt}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {loading && (
            <View style={styles.loadingBubble}>
              <ActivityIndicator size="small" color={COLORS.emerald} />
              <Text style={styles.loadingText}>
                {activeTab === 'scholar'
                  ? 'Searching Qur’an, Sahihayn & classical books…'
                  : 'Preparing thoughtful response…'}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Bottom Input Composer */}
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            placeholder={
              activeTab === 'scholar'
                ? 'Ask an Islamic question…'
                : debateMode === 'dawah_practice'
                ? 'Write your Dawah response…'
                : 'Ask or challenge any idea respectfully…'
            }
            placeholderTextColor={COLORS.textSubtle}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => handleSend()}
            returnKeyType="send"
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || loading) && { opacity: 0.45 }]}
            onPress={() => handleSend()}
            disabled={!input.trim() || loading}
          >
            <Ionicons name="send" size={18} color={COLORS.bg} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <UpgradeBannerModal
        visible={Boolean(upgradeMsg)}
        message={upgradeMsg}
        onClose={() => setUpgradeMsg('')}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 9,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 19, fontWeight: '800', color: COLORS.text },
  quotaBadge: {
    backgroundColor: COLORS.goldMuted,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.4)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  quotaPro: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
  quotaText: { fontSize: 11, fontWeight: '800', color: COLORS.goldLight },
  segmentWrap: { flexDirection: 'row', backgroundColor: COLORS.bg, borderRadius: 12, padding: 3, gap: 4 },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 9,
    paddingVertical: 8,
  },
  segmentActive: { backgroundColor: COLORS.emerald },
  segmentActiveGold: { backgroundColor: COLORS.gold },
  segmentText: { fontSize: 13, fontWeight: '800', color: COLORS.textMuted },
  segmentTextActive: { color: COLORS.bg },
  subPills: { gap: 6 },
  pill: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4.5,
  },
  pillActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
  pillActiveGold: { backgroundColor: COLORS.goldMuted, borderColor: COLORS.gold },
  pillText: { fontSize: 11.5, fontWeight: '700', color: COLORS.textMuted },
  pillTextActive: { color: COLORS.emeraldLight },
  chatContent: { padding: 14, gap: 10, paddingBottom: 20 },
  bubble: { borderRadius: 16, padding: 13, maxWidth: '92%', gap: 8 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: COLORS.emerald, borderBottomRightRadius: 4 },
  aiBubble: { alignSelf: 'flex-start', backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderBottomLeftRadius: 4 },
  userText: { color: COLORS.bg, fontSize: 14.5, fontWeight: '600', lineHeight: 21 },
  aiText: { color: COLORS.textSecondary, fontSize: 14.5, lineHeight: 22 },
  escalateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.goldMuted,
    borderRadius: 10,
    padding: 9,
  },
  escalateText: { flex: 1, fontSize: 12, color: COLORS.goldLight, fontWeight: '600' },
  citationsWrap: { gap: 4, paddingTop: 4 },
  citationsTitle: { fontSize: 11, fontWeight: '800', color: COLORS.emeraldLight },
  citationChip: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.28)',
  },
  citationLabel: { fontSize: 11.5, color: COLORS.emeraldLight, fontWeight: '600' },
  takeawayBox: { backgroundColor: 'COLORS.fillSubtle', borderRadius: 10, padding: 9, gap: 3 },
  takeawayTitle: { fontSize: 11.5, fontWeight: '800', color: COLORS.goldLight },
  takeawayItem: { fontSize: 12.5, color: COLORS.textSecondary, lineHeight: 18 },
  coachBox: { backgroundColor: COLORS.goldMuted, borderRadius: 10, padding: 9, gap: 4 },
  coachTitle: { fontSize: 12, fontWeight: '800', color: COLORS.goldLight },
  coachText: { fontSize: 12.5, color: COLORS.textSecondary, lineHeight: 18 },
  followUpWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  followUpChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  followUpText: { fontSize: 11.5, color: COLORS.emeraldLight, fontWeight: '600' },
  bubbleFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  voiceBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  voiceBtnText: { fontSize: 12, color: COLORS.emeraldLight, fontWeight: '700' },
  providerTag: { fontSize: 10.5, color: COLORS.textSubtle },
  starterGrid: { gap: 7, marginTop: 6 },
  starterCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
  },
  starterText: { fontSize: 13, color: COLORS.emeraldLight, fontWeight: '600' },
  loadingBubble: { flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'flex-start', backgroundColor: COLORS.card, borderRadius: 14, padding: 12 },
  loadingText: { color: COLORS.textMuted, fontSize: 13 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
