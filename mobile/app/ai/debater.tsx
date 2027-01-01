import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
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
import { type ApiQuotaError, postAiDebater } from '../../src/services/api';
import { loadAiHistory, saveAiHistory } from '../../src/services/storage';
import { KhutbahAudioController } from '../../src/services/ttsPlayer';
import type { SavedAiChat } from '../../src/types/session';
import type { DebaterMessage } from '../../src/types/superapp';

const WORLDVIEWS = ['agnostic', 'atheist', 'christian', 'secular', 'hindu'];

export default function AiDebaterScreen() {
  const router = useRouter();
  const { metrics } = useTheme();
  const { t } = useT();
  const { deviceId, preferences, entitlement, setEntitlementLocal } = useApp();

  const [chatId, setChatId] = useState(`d_${Date.now()}`);
  const [debateMode, setDebateMode] = useState<'seeker' | 'debate' | 'dawah_practice'>('seeker');
  const [worldview, setWorldview] = useState('agnostic');
  const [history, setHistory] = useState<SavedAiChat[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<DebaterMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'How can I help you explore Islam, philosophy, or thoughtful dialogue today?',
      suggestedFollowUps: [
        'If God is merciful, why does suffering exist?',
        'How do we know the Qur’an was preserved?',
      ],
    },
  ]);

  const scrollRef = useRef<any>(null);
  const audioRef = useRef<KhutbahAudioController | null>(null);

  useEffect(() => {
    loadAiHistory('debater').then(setHistory).catch(() => {});
    audioRef.current = new KhutbahAudioController(() => {});
    return () => audioRef.current?.stop();
  }, []);

  const persistChat = async (id: string, msgs: DebaterMessage[]) => {
    const firstUser = msgs.find((m) => m.role === 'user')?.content;
    if (!firstUser) return;
    const entry: SavedAiChat = {
      id,
      title: firstUser.slice(0, 56),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: msgs as any,
    };
    const next = [entry, ...history.filter((c) => c.id !== id)].slice(0, 25);
    setHistory(next);
    await saveAiHistory('debater', next);
  };

  const handleNewChat = () => {
    setChatId(`d_${Date.now()}`);
    setMessages([
      {
        id: 'welcome_' + Date.now(),
        role: 'assistant',
        content: 'How can I help you explore Islam, philosophy, or thoughtful dialogue today?',
      },
    ]);
    setDrawerOpen(false);
  };

  const handleSend = async (override?: string) => {
    const msg = (override ?? input).trim();
    if (!msg || loading) return;
    setInput('');
    setLoading(true);
    const userMsg: DebaterMessage = { id: `u_${Date.now()}`, role: 'user', content: msg };
    const nextMsgs = [...messages, userMsg];
    setMessages(nextMsgs);

    try {
      const res = await postAiDebater(preferences.serverUrl, {
        deviceId,
        message: msg,
        history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        mode: debateMode,
        worldview,
        language: preferences.language,
      });
      if (res.entitlement) setEntitlementLocal(res.entitlement);
      const reply: DebaterMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        mode: debateMode,
        keyTakeaways: res.keyTakeaways,
        suggestedFollowUps: res.suggestedFollowUps,
        citations: res.citations,
        coachFeedback: res.coachFeedback,
        provider: res.provider,
      };
      const finalMsgs = [...nextMsgs, reply];
      setMessages(finalMsgs);
      persistChat(chatId, finalMsgs);
    } catch (err) {
      const qErr = err as ApiQuotaError;
      if (qErr.entitlement) setEntitlementLocal(qErr.entitlement);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: qErr.message || 'Dialogue service is momentarily busy. Please try again.',
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const handleCopy = async (txt: string) => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(txt);
      }
    } catch {}
  };

  return (
    <LinearGradient colors={['#1d2e17', '#0b140d', '#070b08']} style={styles.root}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* Top Bar */}
          <View style={styles.header}>
            <TouchableOpacity style={styles.roundBtn} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={20} color="#e5f5d8" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t('ai.debaterTitle')}</Text>
              <Text style={styles.sub}>{debateMode === 'seeker' ? 'Seeker Guide' : debateMode === 'debate' ? 'Socratic Debate' : `Dawah (${worldview})`}</Text>
            </View>
            <TouchableOpacity style={styles.roundBtn} onPress={handleNewChat}>
              <Ionicons name="add" size={21} color="#a3e635" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.roundBtn} onPress={() => setDrawerOpen(true)}>
              <Ionicons name="time-outline" size={20} color="#e5f5d8" />
            </TouchableOpacity>
          </View>

          {/* Mode Pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeRow}>
            {[
              { id: 'seeker', label: 'Seeker' },
              { id: 'debate', label: 'Debate' },
              { id: 'dawah_practice', label: entitlement.isPro ? 'Dawah Coach' : 'Dawah (Pro)' },
            ].map((md) => (
              <TouchableOpacity
                key={md.id}
                style={[styles.modePill, debateMode === md.id && styles.modePillActive]}
                onPress={() => setDebateMode(md.id as any)}
              >
                <Text style={[styles.modeText, debateMode === md.id && styles.modeTextActive]}>{md.label}</Text>
              </TouchableOpacity>
            ))}
            {debateMode === 'dawah_practice' &&
              WORLDVIEWS.map((wv) => (
                <TouchableOpacity
                  key={wv}
                  style={[styles.modePill, worldview === wv && styles.wvActive]}
                  onPress={() => setWorldview(wv)}
                >
                  <Text style={[styles.modeText, worldview === wv && { color: '#bef264' }]}>{wv}</Text>
                </TouchableOpacity>
              ))}
          </ScrollView>

          {/* Green Ambient Chat Stream (Image 6 style) */}
          <ScrollView ref={scrollRef} contentContainerStyle={styles.chatArea}>
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <View key={msg.id} style={isUser ? styles.userRow : styles.aiRow}>
                  {!isUser && (
                    <LinearGradient colors={['#4ade80', '#166534']} style={styles.orbAvatar}>
                      <View style={styles.orbInner} />
                    </LinearGradient>
                  )}

                  <View style={{ maxWidth: isUser ? '82%' : '86%', gap: 6 }}>
                    <View style={[isUser ? styles.userBubble : styles.aiBubble]}>
                      <Text allowFontScaling={false} style={{ color: '#f4f9ef', fontSize: metrics.body, lineHeight: metrics.lineHeight }}>
                        {msg.content}
                      </Text>

                      {msg.keyTakeaways && msg.keyTakeaways.length > 0 && (
                        <View style={styles.takeawayBox}>
                          {msg.keyTakeaways.map((kt, i) => (
                            <Text key={i} style={styles.takeawayText}>• {kt}</Text>
                          ))}
                        </View>
                      )}

                      {msg.coachFeedback && (
                        <View style={styles.coachBox}>
                          <Text style={styles.coachLabel}>COACH FEEDBACK</Text>
                          {!!msg.coachFeedback.strengths && <Text style={styles.coachText}>+ {msg.coachFeedback.strengths}</Text>}
                          {!!msg.coachFeedback.improve && <Text style={styles.coachText}>→ {msg.coachFeedback.improve}</Text>}
                        </View>
                      )}
                    </View>

                    {/* Action icon row below AI bubble (matches Image 6) */}
                    {!isUser && (
                      <View style={styles.actionIcons}>
                        <TouchableOpacity style={styles.actCircle} onPress={() => handleCopy(msg.content)}>
                          <Ionicons name="copy-outline" size={13} color="#b7c9b0" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.actCircle}
                          onPress={() => setLikedIds((p) => ({ ...p, [msg.id]: !p[msg.id] }))}
                        >
                          <Ionicons name={likedIds[msg.id] ? 'thumbs-up' : 'thumbs-up-outline'} size={13} color={likedIds[msg.id] ? '#a3e635' : '#b7c9b0'} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.actCircle}
                          onPress={() => audioRef.current?.playClip(preferences.serverUrl, msg.content.slice(0, 560), preferences.language, msg.id)}
                        >
                          <Ionicons name="volume-high-outline" size={13} color="#b7c9b0" />
                        </TouchableOpacity>
                        {idx > 0 && (
                          <TouchableOpacity
                            style={styles.actCircle}
                            onPress={() => {
                              const prevUser = messages.slice(0, idx).reverse().find((m) => m.role === 'user');
                              if (prevUser) handleSend(prevUser.content);
                            }}
                          >
                            <Ionicons name="refresh-outline" size={13} color="#b7c9b0" />
                          </TouchableOpacity>
                        )}
                      </View>
                    )}

                    {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                      <View style={styles.followRow}>
                        {msg.suggestedFollowUps.map((fq, i) => (
                          <TouchableOpacity key={i} style={styles.followChip} onPress={() => handleSend(fq)}>
                            <Text style={styles.followText}>{fq}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
            {loading && (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#a3e635" />
                <Text style={{ color: '#b7c9b0', fontSize: 13 }}>{t('ai.thinking')}</Text>
              </View>
            )}
          </ScrollView>

          {/* Bottom Composer (Image 6 style with glowing lime-green circular Send button) */}
          <View style={styles.composerWrap}>
            <View style={styles.composerBox}>
              <TextInput
                style={styles.composerInput}
                placeholder={t('ai.debaterPlaceholder')}
                placeholderTextColor="rgba(229,245,216,0.48)"
                value={input}
                onChangeText={setInput}
                multiline
                maxLength={800}
              />
              <TouchableOpacity
                style={styles.sendWrap}
                onPress={() => handleSend()}
                disabled={!input.trim() || loading}
              >
                <LinearGradient colors={['#a3e635', '#22c55e']} style={styles.sendCircle}>
                  <Ionicons name="send" size={16} color="#061209" />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* History Chat Drawer Modal */}
        <Modal visible={drawerOpen} transparent animationType="slide" onRequestClose={() => setDrawerOpen(false)}>
          <Pressable style={styles.modalBg} onPress={() => setDrawerOpen(false)}>
            <Pressable style={styles.historySheet} onPress={() => {}}>
              <View style={styles.histHead}>
                <Text style={styles.histTitle}>{t('ai.history')}</Text>
                <TouchableOpacity style={styles.newChatPill} onPress={handleNewChat}>
                  <Text style={styles.newChatText}>+ {t('ai.newChat')}</Text>
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={{ gap: 8 }}>
                {history.map((h) => (
                  <TouchableOpacity
                    key={h.id}
                    style={styles.histCard}
                    onPress={() => {
                      setChatId(h.id);
                      setMessages(h.messages as any);
                      setDrawerOpen(false);
                    }}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={16} color="#a3e635" />
                    <Text style={styles.histItemText} numberOfLines={1}>{h.title}</Text>
                  </TouchableOpacity>
                ))}
                {history.length === 0 && (
                  <Text style={{ color: 'rgba(229,245,216,0.5)', fontSize: 13, textAlign: 'center', marginTop: 20 }}>
                    No saved conversations yet.
                  </Text>
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  roundBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16.5, fontWeight: '800', color: '#f4f9ef' },
  sub: { fontSize: 11, color: '#a3e635', fontWeight: '600' },
  modeRow: { paddingHorizontal: 14, paddingBottom: 8, gap: 7 },
  modePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  modePillActive: { borderColor: '#a3e635', backgroundColor: 'rgba(163,230,53,0.16)' },
  wvActive: { borderColor: '#4ade80', backgroundColor: 'rgba(74,222,128,0.18)' },
  modeText: { fontSize: 12, fontWeight: '700', color: 'rgba(244,249,239,0.72)' },
  modeTextActive: { color: '#bef264' },
  chatArea: { padding: 14, gap: 16, paddingBottom: 24 },
  userRow: { alignItems: 'flex-end' },
  aiRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  orbAvatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  orbInner: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#ecfccb' },
  userBubble: {
    backgroundColor: 'rgba(132, 169, 64, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(163, 230, 53, 0.3)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  aiBubble: {
    backgroundColor: 'rgba(17, 29, 21, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(163, 230, 53, 0.14)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  takeawayBox: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingTop: 7, gap: 3 },
  takeawayText: { color: '#d9f99d', fontSize: 12.5, lineHeight: 18 },
  coachBox: { backgroundColor: 'rgba(163,230,53,0.1)', borderRadius: 10, padding: 8, gap: 3 },
  coachLabel: { fontSize: 10, fontWeight: '800', color: '#bef264', letterSpacing: 0.6 },
  coachText: { fontSize: 12, color: '#e5f5d8', lineHeight: 17 },
  actionIcons: { flexDirection: 'row', gap: 8, paddingLeft: 2 },
  actCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  followRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  followChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.28)',
    backgroundColor: 'rgba(20,38,22,0.7)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  followText: { color: '#d9f99d', fontSize: 11.5, fontWeight: '600' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 38 },
  composerWrap: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 6 },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 26, 18, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(163, 230, 53, 0.25)',
    borderRadius: 22,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  composerInput: { flex: 1, color: '#f4f9ef', fontSize: 14.5, maxHeight: 96, paddingVertical: 6 },
  sendWrap: { borderRadius: 20, overflow: 'hidden' },
  sendCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  historySheet: {
    backgroundColor: '#0e1710',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: 'rgba(163,230,53,0.25)',
    padding: 18,
    maxHeight: '72%',
    gap: 12,
  },
  histHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  histTitle: { fontSize: 18, fontWeight: '800', color: '#f4f9ef' },
  newChatPill: {
    backgroundColor: 'rgba(163,230,53,0.18)',
    borderWidth: 1,
    borderColor: '#a3e635',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  newChatText: { color: '#bef264', fontSize: 12.5, fontWeight: '800' },
  histCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.16)',
    borderRadius: 14,
    padding: 12,
  },
  histItemText: { color: '#f4f9ef', fontSize: 13.5, flex: 1, fontWeight: '600' },
});
