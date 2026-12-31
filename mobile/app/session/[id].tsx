import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';
import { AiExplainModal, type AiExplainRequestTarget } from '../../src/components/AiExplainModal';
import { AudioPlayerBar } from '../../src/components/AudioPlayerBar';
import { KhutbahDigestModal } from '../../src/components/KhutbahDigestModal';
import { LanguageModal } from '../../src/components/LanguageModal';
import { ReadingOptionsModal } from '../../src/components/ReadingOptionsModal';
import { TranscriptCard } from '../../src/components/TranscriptCard';
import { getLanguageOption, isRtlLanguage } from '../../src/constants/languages';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { getTextMetrics } from '../../src/utils/textMetrics';
import { useApp } from '../../src/context/AppContext';
import { useKhutbahAudio } from '../../src/hooks/useKhutbahAudio';
import { useLiveSession } from '../../src/hooks/useLiveSession';
import { postKhutbahDigest } from '../../src/services/api';
import type { KhutbahDigest } from '../../src/types/superapp';
import { normalizeServerUrl } from '../../src/utils/qrParser';

export default function LiveSessionScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; lang?: string; host?: string }>();
  const { preferences, updatePreferences, recordRecentMosque, saveKhutbah } = useApp();

  const sessionId = String(params.id || '').trim();
  const serverUrl = normalizeServerUrl(params.host || preferences.serverUrl);
  const [language, setLanguage] = useState<string>(params.lang || preferences.language || 'en');
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [readingModalVisible, setReadingModalVisible] = useState(false);
  const [aiTarget, setAiTarget] = useState<AiExplainRequestTarget | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [digestVisible, setDigestVisible] = useState(false);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestData, setDigestData] = useState<KhutbahDigest | null>(null);
  const [digestError, setDigestError] = useState('');

  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    if (!preferences.keepAwake) return;
    activateKeepAwakeAsync('noorpath-live').catch(() => {});
    return () => {
      deactivateKeepAwake('noorpath-live').catch(() => {});
    };
  }, [preferences.keepAwake]);

  const handleSessionResolved = useCallback(
    (info: { id: string; mosqueName: string }) => {
      recordRecentMosque({
        id: info.id,
        mosqueName: info.mosqueName,
        serverUrl,
      }).catch(() => {});
    },
    [recordRecentMosque, serverUrl]
  );

  const {
    segments,
    liveText,
    liveOriginalText,
    status,
    mosqueName,
    connectionState,
    notFound,
    changeLanguage,
  } = useLiveSession({
    sessionId,
    serverUrl,
    language,
    onSessionResolved: handleSessionResolved,
  });

  const audio = useKhutbahAudio({
    segments,
    language,
    serverUrl,
  });

  const handleSelectLanguage = (newLang: string) => {
    setLanguage(newLang);
    updatePreferences({ language: newLang });
    changeLanguage(newLang);
  };

  const handleOpenDigest = async () => {
    if (segments.length === 0) return;
    setDigestVisible(true);
    setDigestLoading(true);
    setDigestError('');
    try {
      const data = await postKhutbahDigest(serverUrl, {
        mosqueName,
        transcripts: segments,
        language,
      });
      setDigestData(data);
    } catch {
      setDigestError('Could not generate Khutbah digest right now.');
    } finally {
      setDigestLoading(false);
    }
  };

  const handleSaveKhutbah = async () => {
    if (segments.length === 0) return;
    await saveKhutbah({
      sessionId,
      mosqueName,
      language,
      segments,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    setScrolledUp(distanceFromBottom > 140);
  };

  const scrollToLatest = () => {
    flatListRef.current?.scrollToEnd({ animated: true });
    setScrolledUp(false);
  };

  useEffect(() => {
    if (!scrolledUp && (segments.length > 0 || liveText)) {
      const timer = setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [segments.length, liveText, scrolledUp]);

  if (!sessionId || notFound) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.notFoundBox}>
          <Ionicons name="alert-circle-outline" size={44} color={COLORS.danger} />
          <Text style={styles.notFoundTitle}>Session Not Found</Text>
          <Text style={styles.notFoundSub}>
            This mosque broadcast may have ended or been removed. Scan a fresh QR code from the mosque display.
          </Text>
          <TouchableOpacity style={styles.notFoundBtn} onPress={() => router.replace('/(tabs)/prayer')}>
            <Text style={styles.notFoundBtnText}>Back to Home</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const langOpt = getLanguageOption(language);
  const scale = getTextMetrics(preferences.fontSizePx);
  const rtl = isRtlLanguage(language);

  const badgeConfig =
    status === 'active'
      ? { label: 'LIVE', bg: COLORS.emeraldMuted, border: 'rgba(16,185,129,0.45)', color: COLORS.emeraldLight }
      : status === 'paused'
      ? { label: 'PAUSED', bg: COLORS.goldMuted, border: 'rgba(245,158,11,0.45)', color: COLORS.goldLight }
      : { label: 'ENDED', bg: COLORS.dangerMuted, border: 'rgba(239,68,68,0.45)', color: COLORS.danger };

  const renderFooter = () => {
    if (!liveText && !liveOriginalText) {
      if (segments.length === 0) {
        return (
          <View style={styles.waitingCard}>
            <ActivityIndicator size="small" color={COLORS.emerald} />
            <Text style={styles.waitingTitle}>
              {status === 'paused'
                ? 'Khutbah Translation Paused'
                : status === 'ended'
                ? 'Khutbah Session Concluded'
                : 'Listening for the Khutbah…'}
            </Text>
            <Text style={styles.waitingSub}>
              Live translated cards & Quran/Hadith references will appear here automatically.
            </Text>
          </View>
        );
      }
      return <View style={{ height: 14 }} />;
    }

    return (
      <View style={styles.liveCard}>
        <View style={styles.liveCardHeader}>
          <View style={styles.livePulseDot} />
          <Text style={styles.liveCardLabel}>Translating Live…</Text>
        </View>
        {!!liveText && (
          <Text
            style={[
              styles.liveMainText,
              { fontSize: scale.body, lineHeight: scale.lineHeight },
              rtl && styles.rtlText,
            ]}
          >
            {liveText}
          </Text>
        )}
        {preferences.showArabic && !!liveOriginalText && language !== 'ar' && (
          <Text
            style={[
              styles.liveArabicText,
              { fontSize: scale.arabic, lineHeight: scale.arabicLineHeight },
            ]}
          >
            {liveOriginalText}
          </Text>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Compact Dark Emerald Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <View style={styles.titleLine}>
            <Text style={styles.mosqueTitle} numberOfLines={1}>
              {mosqueName}
            </Text>
            <View
              style={[
                styles.liveBadge,
                { backgroundColor: badgeConfig.bg, borderColor: badgeConfig.border },
              ]}
            >
              <Text style={[styles.liveBadgeText, { color: badgeConfig.color }]}>
                {badgeConfig.label}
              </Text>
            </View>
          </View>
          <Text style={styles.connSub} numberOfLines={1}>
            {connectionState === 'connected'
              ? `${segments.length} card${segments.length === 1 ? '' : 's'} • Real-time sync`
              : connectionState === 'connecting'
              ? 'Connecting to mosque stream…'
              : 'Reconnecting stream…'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={handleOpenDigest}
          disabled={segments.length === 0}
          accessibilityLabel="AI Khutbah Digest"
        >
          <Ionicons name="sparkles-outline" size={18} color={COLORS.goldLight} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={handleSaveKhutbah}
          disabled={segments.length === 0}
          accessibilityLabel="Save Khutbah offline"
        >
          <Ionicons
            name={savedNotice ? 'bookmark' : 'bookmark-outline'}
            size={19}
            color={savedNotice ? COLORS.goldLight : COLORS.text}
          />
        </TouchableOpacity>

        <TouchableOpacity style={styles.iconBtn} onPress={() => setReadingModalVisible(true)}>
          <Text style={styles.aaText}>Aa</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.langPill} onPress={() => setLangModalVisible(true)}>
          <Text style={styles.langFlag}>{langOpt.flag}</Text>
          <Text style={styles.langCode}>{langOpt.code.toUpperCase()}</Text>
        </TouchableOpacity>
      </View>

      {savedNotice && (
        <View style={styles.savedToast}>
          <Ionicons name="checkmark-circle" size={16} color={COLORS.emeraldLight} />
          <Text style={styles.savedToastText}>Saved to offline Khutbahs!</Text>
        </View>
      )}

      {/* Main Manuscript Feed */}
      <View style={styles.feedWrap}>
        <FlatList
          ref={flatListRef}
          data={segments}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.feedContent}
          onScroll={handleScroll}
          scrollEventThrottle={120}
          ListFooterComponent={renderFooter}
          renderItem={({ item, index }) => (
            <TranscriptCard
              segment={item}
              cardNumber={index + 1}
              language={language}
              fontSize={preferences.fontSizePx}
              showArabic={preferences.showArabic}
              serverUrl={serverUrl}
              isSelected={audio.selectedKey === item.key}
              isSpeaking={audio.speakingKey === item.key}
              onSelect={() => audio.selectCard(item.key)}
              onPlaySingle={() => audio.playSingle(item.key)}
              onOpenAiExplain={(target) => setAiTarget(target)}
            />
          )}
        />

        {scrolledUp && (
          <TouchableOpacity style={styles.jumpBtn} onPress={scrollToLatest} activeOpacity={0.88}>
            <Ionicons name="arrow-down" size={14} color={COLORS.bg} />
            <Text style={styles.jumpBtnText}>Latest</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Persistent Universal Audio Player */}
      <AudioPlayerBar
        isPlaying={audio.isPlaying}
        isLoading={audio.isLoading}
        currentCardNumber={audio.currentCardNumber}
        selectedCardNumber={audio.selectedCardNumber}
        language={language}
        hasSegments={segments.length > 0}
        onTogglePlay={audio.togglePlayAll}
        onClearSelection={audio.clearSelection}
      />

      <LanguageModal
        visible={langModalVisible}
        selectedCode={language}
        onSelect={handleSelectLanguage}
        onClose={() => setLangModalVisible(false)}
      />

      <ReadingOptionsModal
        visible={readingModalVisible}
        fontSizePx={preferences.fontSizePx}
        showArabic={preferences.showArabic}
        onChangeFontSize={(size) => updatePreferences({ fontSizePx: size })}
        onToggleArabic={(val) => updatePreferences({ showArabic: val })}
        onClose={() => setReadingModalVisible(false)}
      />

      <AiExplainModal
        visible={Boolean(aiTarget)}
        target={aiTarget}
        serverUrl={serverUrl}
        language={language}
        onClose={() => setAiTarget(null)}
      />

      <KhutbahDigestModal
        visible={digestVisible}
        loading={digestLoading}
        digest={digestData}
        error={digestError}
        onClose={() => setDigestVisible(false)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'COLORS.fillSubtle',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aaText: {
    color: COLORS.text,
    fontSize: 13.5,
    fontWeight: '800',
  },
  headerCenter: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mosqueTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    flexShrink: 1,
  },
  liveBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  liveBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  connSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  langFlag: { fontSize: 13.5 },
  langCode: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.emeraldLight,
  },
  savedToast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.emeraldMuted,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 6,
  },
  savedToastText: {
    color: COLORS.emeraldLight,
    fontSize: 12.5,
    fontWeight: '700',
  },
  feedWrap: {
    flex: 1,
    position: 'relative',
  },
  feedContent: {
    padding: 14,
    paddingBottom: 26,
    flexGrow: 1,
  },
  waitingCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  waitingTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  waitingSub: {
    color: COLORS.textMuted,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  liveCard: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1.5,
    borderColor: COLORS.emerald,
    borderRadius: 16,
    padding: 15,
    marginTop: 4,
  },
  liveCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 8,
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.emeraldLight,
  },
  liveCardLabel: {
    color: COLORS.emeraldLight,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  liveMainText: {
    color: COLORS.text,
    fontWeight: '500',
  },
  liveArabicText: {
    color: COLORS.textMuted,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'COLORS.fillStrong',
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  rtlText: {
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  jumpBtn: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.emerald,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  jumpBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  notFoundBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  notFoundTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.text,
  },
  notFoundSub: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  notFoundBtn: {
    marginTop: 8,
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  notFoundBtnText: {
    color: COLORS.bg,
    fontWeight: '800',
    fontSize: 14.5,
  },
});
