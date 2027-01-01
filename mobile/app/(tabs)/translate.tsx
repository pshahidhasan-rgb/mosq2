import React, { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
import { AiExplainModal, type AiExplainRequestTarget } from '../../src/components/AiExplainModal';
import { AudioPlayerBar } from '../../src/components/AudioPlayerBar';
import { LanguageBar } from '../../src/components/LanguageBar';
import { LiveCardList } from '../../src/components/LiveCardList';
import { ReadingOptionsModal } from '../../src/components/ReadingOptionsModal';
import { ReadingText } from '../../src/components/ReadingText';
import { getLanguageOption, getLocalizedRefLabel } from '../../src/constants/languages';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useKhutbahAudio } from '../../src/hooks/useKhutbahAudio';
import { useLiveTranslator } from '../../src/hooks/useLiveTranslator';
import { useTextTranslator } from '../../src/hooks/useTextTranslator';
import { useT } from '../../src/i18n/I18nContext';

export default function TranslateTabScreen() {
  const router = useRouter();
  const { deviceId, preferences, updatePreferences, saveKhutbah } = useApp();
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const inputLang = preferences.liveInputLang || 'auto';
  const outputLang = preferences.liveOutputLang || preferences.language || 'en';
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedNote, setCopiedNote] = useState(false);
  const [readingModalVisible, setReadingModalVisible] = useState(false);
  const [aiTarget, setAiTarget] = useState<AiExplainRequestTarget | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const live = useLiveTranslator({
    serverUrl: preferences.serverUrl,
    deviceId,
    sourceLang: inputLang,
    targetLang: outputLang,
  });

  const typed = useTextTranslator({
    serverUrl: preferences.serverUrl,
    sourceLang: inputLang,
    targetLang: outputLang,
  });

  const audio = useKhutbahAudio({
    segments: live.cards,
    language: outputLang,
    serverUrl: preferences.serverUrl,
  });

  const isListening = live.phase === 'listening' || live.phase === 'reconnecting';
  const isStarting = live.phase === 'starting' || live.phase === 'stopping';

  const currentCardNumber = audio.speakingKey
    ? live.cards.findIndex((s) => s.key === audio.speakingKey) + 1 || null
    : null;
  const selectedCardNumber = audio.selectedKey
    ? live.cards.findIndex((s) => s.key === audio.selectedKey) + 1 || null
    : null;

  useEffect(() => {
    if (isListening) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.09, duration: 700, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    pulseAnim.setValue(1);
    return undefined;
  }, [isListening, pulseAnim]);

  useEffect(() => {
    if (!scrolledUp && isListening && (live.cards.length > 0 || live.liveText)) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 80);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [live.cards.length, live.liveText, isListening, scrolledUp]);

  const handleToggleMic = () => {
    if (isListening || live.phase === 'starting') {
      live.stop();
    } else {
      audio.stop();
      live.start();
    }
  };

  const handleSwap = () => {
    if (inputLang === 'auto' || inputLang === outputLang) return;
    updatePreferences({ liveInputLang: outputLang, liveOutputLang: inputLang });
  };

  const handleSaveSession = async () => {
    if (live.cards.length === 0) return;
    await saveKhutbah({
      sessionId: `live_${Date.now()}`,
      mosqueName: t('translate.title'),
      language: outputLang,
      segments: live.cards,
    });
    setSavedNotice(t('translate.savedOk'));
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleCopyTyped = async () => {
    if (!typed.result?.translation) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(typed.result.translation);
      }
      setCopiedNote(true);
      setTimeout(() => setCopiedNote(false), 1800);
    } catch {}
  };

  const handleAddTypedCard = () => {
    if (!typed.result?.translation || !typed.text.trim()) return;
    live.addManualCard({
      original: typed.text.trim(),
      translation: typed.result.translation,
      targetLang: outputLang,
      reference: typed.result.reference,
    });
    typed.clear();
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    setScrolledUp(distanceFromBottom > 180);
  };

  const scrollToLatest = () => {
    scrollRef.current?.scrollToEnd({ animated: true });
    setScrolledUp(false);
  };

  const statusText = live.usingFallback
    ? t('translate.statusFallback')
    : live.phase === 'listening'
    ? t('translate.statusListening')
    : live.phase === 'starting'
    ? t('translate.statusStarting')
    : live.phase === 'reconnecting'
    ? t('translate.statusReconnecting')
    : live.phase === 'error'
    ? live.errorMsg || t('translate.statusError')
    : inputLang !== 'auto' && inputLang === outputLang
    ? t('translate.sameLangNote')
    : t('translate.statusIdle');

  const statusColor =
    live.phase === 'listening'
      ? COLORS.emerald
      : live.phase === 'reconnecting'
      ? COLORS.gold
      : live.phase === 'error'
      ? COLORS.danger
      : COLORS.textMuted;

  const typedRef = typed.result?.reference || null;
  const typedRefLabel = typedRef ? getLocalizedRefLabel(typedRef, outputLang) : '';
  const typedIsQuran = typedRef?.kind === 'quran';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t('translate.title')}</Text>
            <Text style={styles.sub}>{t('translate.unlimitedTesting')}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setReadingModalVisible(true)}
              accessibilityLabel="Reading options and text size"
            >
              <Text style={styles.aaText}>Aa</Text>
            </TouchableOpacity>
            {live.cards.length > 0 && (
              <>
                <TouchableOpacity style={styles.actionChip} onPress={handleSaveSession}>
                  <Ionicons name="bookmark-outline" size={14} color={COLORS.emeraldLight} />
                  <Text style={styles.actionChipText}>{t('translate.saveSession')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => {
                    audio.stop();
                    live.clearCards();
                  }}
                  accessibilityLabel={t('common.clear')}
                >
                  <Ionicons name="trash-outline" size={15} color={COLORS.textMuted} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            onScroll={handleScroll}
            scrollEventThrottle={100}
          >
            {/* Compact Live Mosque Broadcast Card */}
            <TouchableOpacity style={styles.mosqueBanner} onPress={() => router.push('/live-mosques')}>
              <View style={styles.mosqueIcon}>
                <Ionicons name="qr-code-outline" size={18} color={COLORS.emeraldLight} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.mosqueTitle}>{t('translate.mosqueCardTitle')}</Text>
                <Text style={styles.mosqueSub}>{t('translate.mosqueCardSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            {/* Language Switch Bar (Input Detect Any + 11  ⇄  Output 11) */}
            <LanguageBar
              inputLang={inputLang}
              outputLang={outputLang}
              onChangeInput={(code) => updatePreferences({ liveInputLang: code })}
              onChangeOutput={(code) => updatePreferences({ liveOutputLang: code })}
              onSwap={handleSwap}
            />

            {/* Live Status Chip */}
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.statusText, { color: live.phase === 'error' ? COLORS.danger : COLORS.textMuted }]}>
                {statusText}
              </Text>
              {live.errorCode === 'mic_blocked' && (
                <TouchableOpacity onPress={() => Linking.openSettings().catch(() => {})}>
                  <Text style={styles.settingsLink}>{t('common.openSettings')}</Text>
                </TouchableOpacity>
              )}
            </View>

            {!!savedNotice && (
              <View style={styles.savedBanner}>
                <Ionicons name="checkmark-circle" size={16} color={COLORS.emeraldLight} />
                <Text style={styles.savedBannerText}>{savedNotice}</Text>
              </View>
            )}

            {/* Full Web-View Replica Cards (Tafsir/Sharh Drawer + AI Explain + Play Card) */}
            <LiveCardList
              cards={live.cards}
              liveText={live.liveText}
              liveOriginalText={live.liveOriginalText}
              outputLang={outputLang}
              fontSizePx={preferences.fontSizePx}
              showOriginal={preferences.showArabic}
              serverUrl={preferences.serverUrl}
              isListening={isListening}
              selectedKey={audio.selectedKey}
              speakingKey={audio.speakingKey}
              onSelectCard={audio.selectCard}
              onPlaySingleCard={audio.playSingle}
              onStopAudio={audio.stop}
              onOpenAiExplain={(target) => setAiTarget(target)}
            />

            {/* Big Animated Microphone Button */}
            <View style={styles.micSection}>
              <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
                <TouchableOpacity
                  style={[styles.micBtn, isListening && styles.micBtnListening]}
                  onPress={handleToggleMic}
                  disabled={isStarting}
                  activeOpacity={0.85}
                >
                  {isStarting ? (
                    <ActivityIndicator size="large" color={COLORS.onAccent} />
                  ) : (
                    <Ionicons
                      name={isListening ? 'stop' : 'mic'}
                      size={36}
                      color={isListening ? '#ffffff' : COLORS.onAccent}
                    />
                  )}
                </TouchableOpacity>
              </Animated.View>
              <Text style={styles.micLabel}>
                {isListening ? t('translate.micStop') : t('translate.micStart')}
              </Text>
            </View>

            {/* Real-Time Typed Text Translation */}
            <View style={styles.typeCard}>
              <View style={styles.typeHeader}>
                <Ionicons name="keypad-outline" size={16} color={COLORS.goldLight} />
                <Text style={styles.typeTitle}>{t('translate.typeTitle')}</Text>
                {!!typed.text && (
                  <TouchableOpacity onPress={typed.clear}>
                    <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <TextInput
                style={styles.typeInput}
                multiline
                maxLength={1500}
                placeholder={t('translate.typePlaceholder')}
                placeholderTextColor={COLORS.textSubtle}
                value={typed.text}
                onChangeText={typed.setText}
              />

              {typed.text.length >= 1200 && (
                <Text style={styles.charCount}>{typed.text.length}/1500</Text>
              )}

              {(typed.loading || typed.result || typed.error) && (
                <View style={styles.typeOutput}>
                  {typed.loading && !typed.result ? (
                    <ActivityIndicator size="small" color={COLORS.emerald} />
                  ) : typed.error ? (
                    <Text style={styles.errText}>{typed.error}</Text>
                  ) : typed.result ? (
                    <>
                      <View style={styles.typeMetaRow}>
                        <Text style={styles.qualityBadge}>
                          {typed.refining
                            ? t('translate.improving')
                            : typed.result.quality === 'refined'
                            ? t('translate.refined')
                            : t('translate.fast')}
                        </Text>
                        {!!typed.result.detectedLang && inputLang === 'auto' && (
                          <Text style={styles.detectedText}>
                            {t('translate.detected', {
                              lang: getLanguageOption(typed.result.detectedLang).name,
                            })}
                          </Text>
                        )}
                      </View>
                      <ReadingText kind="body">{typed.result.translation}</ReadingText>
                      {!!typedRefLabel && (
                        <View
                          style={[
                            styles.refPill,
                            typedIsQuran ? styles.refPillQuran : styles.refPillHadith,
                          ]}
                        >
                          <Text
                            style={[
                              styles.refPillText,
                              typedIsQuran ? styles.refPillTextQuran : styles.refPillTextHadith,
                            ]}
                          >
                            {typedIsQuran ? '📖 ' : '📜 '}
                            {typedRefLabel}
                          </Text>
                        </View>
                      )}
                      <View style={styles.typeActions}>
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() =>
                            setAiTarget({
                              text: typed.result!.translation,
                              contextArabic: typed.text.trim(),
                              referenceLabel: typedRefLabel,
                              referenceKind: typedRef?.kind || '',
                            })
                          }
                        >
                          <Ionicons name="sparkles-outline" size={13} color={COLORS.emeraldLight} />
                          <Text style={styles.smallBtnText}>{t('card.aiExplain')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.smallBtn} onPress={handleCopyTyped}>
                          <Ionicons name="copy-outline" size={13} color={COLORS.emeraldLight} />
                          <Text style={styles.smallBtnText}>
                            {copiedNote ? t('translate.copied') : t('translate.copy')}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.smallBtnPrimary} onPress={handleAddTypedCard}>
                          <Ionicons name="add-circle-outline" size={14} color={COLORS.onAccent} />
                          <Text style={styles.smallBtnPrimaryText}>{t('translate.addCard')}</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  ) : null}
                </View>
              )}
            </View>
          </ScrollView>

          {/* Floating ↓ Latest pill (matches #jump-latest in public/join.html) */}
          {scrolledUp && live.cards.length > 0 && (
            <TouchableOpacity style={styles.jumpLatestBtn} onPress={scrollToLatest} activeOpacity={0.85}>
              <Text style={styles.jumpLatestText}>{t('card.latest')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Universal Bottom Audio Player Bar (matches .comp-player-bar in public/join.html) */}
        {live.cards.length > 0 && (
          <AudioPlayerBar
            isPlaying={audio.isPlaying}
            isLoading={audio.isLoading}
            currentCardNumber={currentCardNumber}
            selectedCardNumber={selectedCardNumber}
            language={outputLang}
            hasSegments={live.cards.length > 0}
            onTogglePlay={audio.togglePlayAll}
            onClearSelection={audio.clearSelection}
          />
        )}
      </KeyboardAvoidingView>

      <ReadingOptionsModal
        visible={readingModalVisible}
        fontSizePx={preferences.fontSizePx}
        showArabic={preferences.showArabic}
        onChangeFontSize={(px) => updatePreferences({ fontSizePx: px })}
        onToggleArabic={(val) => updatePreferences({ showArabic: val })}
        onClose={() => setReadingModalVisible(false)}
      />

      <AiExplainModal
        visible={Boolean(aiTarget)}
        target={aiTarget}
        serverUrl={preferences.serverUrl}
        language={outputLang}
        onClose={() => setAiTarget(null)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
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
    title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    sub: { fontSize: 11.5, color: COLORS.emeraldLight, fontWeight: '600' },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    aaText: { fontSize: 12, fontWeight: '800', color: COLORS.text },
    actionChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    actionChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.emeraldLight },
    content: { padding: 14, gap: 12, paddingBottom: 28 },
    mosqueBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 11,
    },
    mosqueIcon: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: COLORS.emeraldMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    mosqueTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.text },
    mosqueSub: { fontSize: 11.5, color: COLORS.textMuted },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 4 },
    statusDot: { width: 8, height: 8, borderRadius: 4 },
    statusText: { flex: 1, fontSize: 12.5, fontWeight: '600' },
    settingsLink: { fontSize: 12, fontWeight: '800', color: COLORS.emeraldLight, textDecorationLine: 'underline' },
    savedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1,
      borderColor: COLORS.emerald,
      borderRadius: 10,
      padding: 10,
    },
    savedBannerText: { color: COLORS.emeraldLight, fontSize: 12.5, fontWeight: '700' },
    micSection: { alignItems: 'center', gap: 8, paddingVertical: 8 },
    micBtn: {
      width: 78,
      height: 78,
      borderRadius: 39,
      backgroundColor: COLORS.emerald,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: COLORS.shadow,
      shadowOpacity: 0.3,
      shadowRadius: 10,
      elevation: 4,
    },
    micBtnListening: { backgroundColor: COLORS.danger },
    micLabel: { fontSize: 13, fontWeight: '800', color: COLORS.textSecondary },
    typeCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      borderRadius: 16,
      padding: 13,
      gap: 10,
    },
    typeHeader: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    typeTitle: { flex: 1, fontSize: 13.5, fontWeight: '800', color: COLORS.goldLight },
    typeInput: {
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      padding: 12,
      color: COLORS.text,
      fontSize: 14.5,
      minHeight: 74,
      textAlignVertical: 'top',
    },
    charCount: { fontSize: 11, color: COLORS.textMuted, textAlign: 'right' },
    typeOutput: {
      backgroundColor: COLORS.surfaceElevated,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
    typeMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    qualityBadge: {
      fontSize: 10.5,
      fontWeight: '800',
      color: COLORS.emeraldLight,
      backgroundColor: COLORS.emeraldMuted,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
    },
    detectedText: { fontSize: 11.5, color: COLORS.textMuted, fontWeight: '600' },
    refPill: {
      alignSelf: 'flex-start',
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    refPillQuran: { backgroundColor: COLORS.goldMuted, borderColor: COLORS.gold },
    refPillHadith: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
    refPillText: { fontSize: 11.5, fontWeight: '800' },
    refPillTextQuran: { color: COLORS.goldLight },
    refPillTextHadith: { color: COLORS.emeraldLight },
    typeActions: { flexDirection: 'row', gap: 7, flexWrap: 'wrap', marginTop: 2 },
    smallBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.emeraldMuted,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    smallBtnText: { fontSize: 11.5, fontWeight: '700', color: COLORS.emeraldLight },
    smallBtnPrimary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.emerald,
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 6,
    },
    smallBtnPrimaryText: { fontSize: 11.5, fontWeight: '800', color: COLORS.onAccent },
    errText: { color: COLORS.danger, fontSize: 12.5 },
    jumpLatestBtn: {
      position: 'absolute',
      right: 16,
      bottom: 14,
      backgroundColor: COLORS.emerald,
      borderRadius: 999,
      paddingHorizontal: 15,
      paddingVertical: 9,
      shadowColor: COLORS.shadow,
      shadowOpacity: 0.35,
      shadowRadius: 10,
      elevation: 6,
    },
    jumpLatestText: { color: COLORS.onAccent, fontSize: 12.5, fontWeight: '800' },
  });
