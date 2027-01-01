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
import { useApp } from '../../src/context/AppContext';
import { useTheme } from '../../src/context/ThemeContext';
import { useT } from '../../src/i18n/I18nContext';
import { type ApiQuotaError, postAiScholar } from '../../src/services/api';
import { loadAiHistory, saveAiHistory } from '../../src/services/storage';
import { KhutbahAudioController } from '../../src/services/ttsPlayer';
import type { SavedAiChat } from '../../src/types/session';
import type { MadhhabCode, ScholarMessage } from '../../src/types/superapp';

const MADHHABS: Array<{ id: MadhhabCode; label: string }> = [
  { id: 'general', label: 'All Views' },
  { id: 'hanafi', label: 'Hanafi' },
  { id: 'shafii', label: 'Shafi’i' },
  { id: 'maliki', label: 'Maliki' },
  { id: 'hanbali', label: 'Hanbali' },
];

function stripMd(s: string): string {
  return String(s || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^\s*#{1,4}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '• ');
}

export default function AiMuftiScreen() {
  const router = useRouter();
  const { metrics } = useTheme();
  const { t } = useT();
  const { deviceId, preferences, madhhab, updateMadhhab, setEntitlementLocal } = useApp();

  // Qaf Obsidian Minimalist Palette (dark matte #0c0c0d, crisp white typography, subtle hairline borders)
  const bg = '#0c0c0d';
  const surface = '#151517';
  const border = 'rgba(255,255,255,0.11)';
  const textMain = '#f5f5f6';
  const textSub = 'rgba(245,245,246,0.58)';

  const [chatId, setChatId] = useState(`m_${Date.now()}`);
  const [messages, setMessages] = useState<ScholarMessage[]>([]);
  const [history, setHistory] = useState<SavedAiChat[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [madhhabOpen, setMadhhabOpen] = useState(false);
  const [searchChat, setSearchChat] = useState('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const scrollRef = useRef<any>(null);
  const audioRef = useRef<KhutbahAudioController | null>(null);

  useEffect(() => {
    loadAiHistory('mufti').then(setHistory).catch(() => {});
    audioRef.current = new KhutbahAudioController(() => {});
    return () => audioRef.current?.stop();
  }, []);

  const persistChat = async (id: string, msgs: ScholarMessage[]) => {
    if (msgs.length === 0) return;
    const firstUser = msgs.find((m) => m.role === 'user')?.content || 'New Consultation';
    const entry: SavedAiChat = {
      id,
      title: firstUser.slice(0, 56),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: msgs as any,
    };
    const next = [entry, ...history.filter((c) => c.id !== id)].slice(0, 25);
    setHistory(next);
    await saveAiHistory('mufti', next);
  };

  const handleNewChat = () => {
    setChatId(`m_${Date.now()}`);
    setMessages([]);
    setInput('');
    setDrawerOpen(false);
  };

  const handleSend = async (override?: string) => {
    const q = (override ?? input).trim();
    if (!q || loading) return;
    setInput('');
    setLoading(true);
    const userMsg: ScholarMessage = { id: `u_${Date.now()}`, role: 'user', content: q };
    const optimistic = [...messages, userMsg];
    setMessages(optimistic);

    try {
      const res = await postAiScholar(preferences.serverUrl, {
        deviceId,
        question: q,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        madhhab,
        language: preferences.language,
      });
      if (res.entitlement) setEntitlementLocal(res.entitlement);
      const reply: ScholarMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        escalateToImam: res.escalateToImam,
        disclaimer: res.disclaimer,
        provider: res.provider,
      };
      const updated = [...optimistic, reply];
      setMessages(updated);
      persistChat(chatId, updated);
    } catch (err) {
      const qErr = err as ApiQuotaError;
      if (qErr.entitlement) setEntitlementLocal(qErr.entitlement);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: qErr.message || 'Could not reach AI Mufti right now. Please retry.',
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const chips = [
    { icon: 'book-outline', label: t('ai.muftiChip1'), q: 'Explain Surah Al-Fatihah simply with key lessons.' },
    { icon: 'shield-checkmark-outline', label: t('ai.muftiChip2'), q: 'Is the hadith “Actions are judged by intentions” authentic and where is it recorded?' },
    { icon: 'time-outline', label: t('ai.muftiChip3'), q: 'What are the Sunnah prayers for Maghrib across the four schools?' },
    { icon: 'cash-outline', label: t('ai.muftiChip4'), q: 'What is the Zakat nisab threshold for gold and silver?' },
  ];

  const filteredHistory = history.filter((c) => c.title.toLowerCase().includes(searchChat.trim().toLowerCase()));

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: bg }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Minimal Qaf Header */}
        <View style={[styles.header, { borderBottomColor: border }]}>
          <TouchableOpacity style={styles.hdrBtn} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={21} color={textMain} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.hdrBtn} onPress={() => setDrawerOpen(true)}>
            <Ionicons name="menu-outline" size={22} color={textMain} />
          </TouchableOpacity>
          <Text style={[styles.brand, { color: textMain }]}>{t('ai.muftiTitle')}</Text>
          <View style={{ flex: 1 }} />
          <TouchableOpacity style={[styles.madhhabBtn, { backgroundColor: surface, borderColor: border }]} onPress={() => setMadhhabOpen(true)}>
            <Text style={[styles.madhhabText, { color: textMain }]}>
              {MADHHABS.find((m) => m.id === madhhab)?.label || 'All Views'}
            </Text>
            <Ionicons name="chevron-down" size={13} color={textSub} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.hdrBtn} onPress={() => router.push('/invite' as any)}>
            <Ionicons name="ticket-outline" size={19} color={textMain} />
          </TouchableOpacity>
        </View>

        {messages.length === 0 ? (
          /* Qaf Empty Centered Screen */
          <View style={styles.emptyCenter}>
            <Text style={[styles.headline, { color: textMain }]}>{t('ai.muftiHeadline')}</Text>

            <View style={[styles.pillComposer, { backgroundColor: surface, borderColor: border }]}>
              <TouchableOpacity style={styles.composerPlus} onPress={() => setMadhhabOpen(true)}>
                <Ionicons name="add" size={21} color={textSub} />
              </TouchableOpacity>
              <TextInput
                style={[styles.composerInput, { color: textMain }]}
                placeholder={t('ai.muftiPlaceholder')}
                placeholderTextColor={textSub}
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => handleSend()}
                returnKeyType="send"
              />
              <TouchableOpacity
                style={[styles.sendIconBtn, !!input.trim() && { backgroundColor: '#ffffff' }]}
                onPress={() => handleSend()}
                disabled={!input.trim() || loading}
              >
                <Ionicons name="arrow-up" size={17} color={input.trim() ? '#0c0c0d' : textSub} />
              </TouchableOpacity>
            </View>

            <View style={styles.chipsWrap}>
              {chips.map((c) => (
                <TouchableOpacity
                  key={c.label}
                  style={[styles.chip, { backgroundColor: surface, borderColor: border }]}
                  onPress={() => handleSend(c.q)}
                >
                  <Ionicons name={c.icon as any} size={14} color={textSub} />
                  <Text style={[styles.chipText, { color: textMain }]}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : (
          /* Qaf Clean Obsidian Conversation */
          <>
            <ScrollView ref={scrollRef} contentContainerStyle={styles.chatList}>
              {messages.map((msg) => (
                <View key={msg.id} style={msg.role === 'user' ? styles.userRow : styles.aiRow}>
                  {msg.role === 'user' ? (
                    <View style={[styles.userBubble, { backgroundColor: '#232327', borderColor: border }]}>
                      <Text allowFontScaling={false} style={{ color: textMain, fontSize: metrics.body, lineHeight: metrics.lineHeight }}>
                        {msg.content}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.aiBlock}>
                      <Text allowFontScaling={false} style={{ color: textMain, fontSize: metrics.body, lineHeight: metrics.lineHeight }}>
                        {stripMd(msg.content)}
                      </Text>
                      {msg.escalateToImam && (
                        <View style={styles.escalateBox}>
                          <Ionicons name="alert-circle-outline" size={15} color="#fbbf24" />
                          <Text style={styles.escalateText}>
                            Sensitive personal case — consult a qualified local Imam or Mufti directly.
                          </Text>
                        </View>
                      )}
                      {msg.citations && msg.citations.length > 0 && (
                        <View style={styles.citationsWrap}>
                          {msg.citations.map((c, idx) => (
                            <View key={idx} style={[styles.citePill, { backgroundColor: surface, borderColor: border }]}>
                              <Ionicons name="book-outline" size={11} color="#a1a1aa" />
                              <Text style={styles.citeText} numberOfLines={1}>{c.label}</Text>
                            </View>
                          ))}
                        </View>
                      )}
                      <View style={styles.aiActions}>
                        <TouchableOpacity onPress={() => audioRef.current?.playClip(preferences.serverUrl, msg.content.slice(0, 560), preferences.language, msg.id)}>
                          <Ionicons name="volume-high-outline" size={16} color={textSub} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleNewChat}>
                          <Ionicons name="create-outline" size={16} color={textSub} />
                        </TouchableOpacity>
                      </View>
                      {!!msg.disclaimer && <Text style={styles.disclaimer}>{msg.disclaimer}</Text>}
                    </View>
                  )}
                </View>
              ))}
              {loading && (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color="#d4d4d8" />
                  <Text style={{ color: textSub, fontSize: 13 }}>{t('ai.searching')}</Text>
                </View>
              )}
            </ScrollView>

            <View style={[styles.bottomBar, { borderTopColor: border, backgroundColor: bg }]}>
              <View style={[styles.pillComposer, { backgroundColor: surface, borderColor: border, marginHorizontal: 0 }]}>
                <TouchableOpacity style={styles.composerPlus} onPress={handleNewChat}>
                  <Ionicons name="add" size={21} color={textSub} />
                </TouchableOpacity>
                <TextInput
                  style={[styles.composerInput, { color: textMain }]}
                  placeholder={t('ai.muftiPlaceholder')}
                  placeholderTextColor={textSub}
                  value={input}
                  onChangeText={setInput}
                  onSubmitEditing={() => handleSend()}
                  returnKeyType="send"
                />
                <TouchableOpacity
                  style={[styles.sendIconBtn, !!input.trim() && { backgroundColor: '#ffffff' }]}
                  onPress={() => handleSend()}
                  disabled={!input.trim() || loading}
                >
                  <Ionicons name="arrow-up" size={17} color={input.trim() ? '#0c0c0d' : textSub} />
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
      </KeyboardAvoidingView>

      {/* Left Sidebar Drawer Modal (Qaf style: New Chat, Search, History) */}
      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setDrawerOpen(false)}>
          <Pressable style={[styles.sidebar, { backgroundColor: '#111113', borderRightColor: border }]} onPress={() => {}}>
            <View style={styles.sidebarHead}>
              <Text style={[styles.brand, { color: textMain }]}>NoorPath</Text>
              <TouchableOpacity onPress={() => setDrawerOpen(false)}>
                <Ionicons name="close" size={21} color={textSub} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={[styles.sideItem, { backgroundColor: surface, borderColor: border }]} onPress={handleNewChat}>
              <Ionicons name="create-outline" size={17} color={textMain} />
              <Text style={[styles.sideItemText, { color: textMain }]}>{t('ai.newChat')}</Text>
            </TouchableOpacity>
            <View style={[styles.sideSearch, { backgroundColor: surface, borderColor: border }]}>
              <Ionicons name="search" size={15} color={textSub} />
              <TextInput
                style={{ flex: 1, color: textMain, fontSize: 13 }}
                placeholder={t('common.search')}
                placeholderTextColor={textSub}
                value={searchChat}
                onChangeText={setSearchChat}
              />
            </View>
            <ScrollView style={{ marginTop: 10 }}>
              {filteredHistory.map((chat) => (
                <TouchableOpacity
                  key={chat.id}
                  style={styles.historyRow}
                  onPress={() => {
                    setChatId(chat.id);
                    setMessages(chat.messages as any);
                    setDrawerOpen(false);
                  }}
                >
                  <Ionicons name="chatbubble-outline" size={14} color={textSub} />
                  <Text style={{ color: textMain, fontSize: 13, flex: 1 }} numberOfLines={1}>
                    {chat.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Madhhab Picker Modal */}
      <Modal visible={madhhabOpen} transparent animationType="fade" onRequestClose={() => setMadhhabOpen(false)}>
        <Pressable style={styles.modalBackdropCenter} onPress={() => setMadhhabOpen(false)}>
          <Pressable style={[styles.madhhabSheet, { backgroundColor: surface, borderColor: border }]} onPress={() => {}}>
            <Text style={{ color: textMain, fontSize: 15, fontWeight: '800', marginBottom: 10 }}>
              {t('settings.madhhabLabel')}
            </Text>
            {MADHHABS.map((m) => (
              <TouchableOpacity
                key={m.id}
                style={[styles.madhhabOption, madhhab === m.id && { backgroundColor: 'rgba(255,255,255,0.1)' }]}
                onPress={() => {
                  updateMadhhab(m.id);
                  setMadhhabOpen(false);
                }}
              >
                <Text style={{ color: textMain, fontSize: 14, fontWeight: '700' }}>{m.label}</Text>
                {madhhab === m.id && <Ionicons name="checkmark" size={16} color="#ffffff" />}
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  hdrBtn: { padding: 6 },
  brand: { fontSize: 16, fontWeight: '800', letterSpacing: 0.2 },
  madhhabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  madhhabText: { fontSize: 12, fontWeight: '700' },
  emptyCenter: { flex: 1, justifyContent: 'center', paddingHorizontal: 18, paddingBottom: 40 },
  headline: { fontSize: 23, fontWeight: '700', textAlign: 'center', marginBottom: 24, letterSpacing: -0.3 },
  pillComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  composerPlus: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  composerInput: { flex: 1, fontSize: 15, paddingVertical: 6 },
  sendIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 18 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  chatList: { padding: 16, gap: 18, paddingBottom: 24 },
  userRow: { alignItems: 'flex-end' },
  aiRow: { alignItems: 'flex-start' },
  userBubble: { maxWidth: '84%', borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  aiBlock: { maxWidth: '96%', gap: 10 },
  escalateBox: {
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: 10,
    padding: 9,
  },
  escalateText: { color: '#fde68a', fontSize: 12, flex: 1 },
  citationsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  citePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  citeText: { color: '#d4d4d8', fontSize: 11, fontWeight: '600' },
  aiActions: { flexDirection: 'row', gap: 14, marginTop: 2 },
  disclaimer: { fontSize: 10.5, color: 'rgba(245,245,246,0.4)', lineHeight: 15 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  bottomBar: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', flexDirection: 'row' },
  sidebar: { width: '78%', maxWidth: 300, height: '100%', borderRightWidth: 1, padding: 16, paddingTop: 52, gap: 10 },
  sidebarHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, padding: 11 },
  sideItemText: { fontSize: 13.5, fontWeight: '700' },
  sideSearch: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 6 },
  modalBackdropCenter: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  madhhabSheet: { width: '100%', maxWidth: 320, borderRadius: 18, borderWidth: 1, padding: 16, gap: 6 },
  madhhabOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 12, borderRadius: 11 },
});
