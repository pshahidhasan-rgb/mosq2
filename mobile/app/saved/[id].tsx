import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AiExplainModal, type AiExplainRequestTarget } from '../../src/components/AiExplainModal';
import { AudioPlayerBar } from '../../src/components/AudioPlayerBar';
import { KhutbahDigestModal } from '../../src/components/KhutbahDigestModal';
import { LanguageModal } from '../../src/components/LanguageModal';
import { ReadingOptionsModal } from '../../src/components/ReadingOptionsModal';
import { TranscriptCard } from '../../src/components/TranscriptCard';
import { getLanguageOption } from '../../src/constants/languages';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { useKhutbahAudio } from '../../src/hooks/useKhutbahAudio';
import { postKhutbahDigest } from '../../src/services/api';
import type { KhutbahDigest } from '../../src/types/superapp';
import { formatSavedDate } from '../../src/utils/segmentHelpers';

export default function SavedKhutbahReaderScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { savedKhutbahs, preferences, updatePreferences } = useApp();

  const khutbah = useMemo(
    () => savedKhutbahs.find((k) => k.id === id) || null,
    [id, savedKhutbahs]
  );

  const [language, setLanguage] = useState(khutbah?.language || preferences.language);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [readingModalVisible, setReadingModalVisible] = useState(false);
  const [aiTarget, setAiTarget] = useState<AiExplainRequestTarget | null>(null);
  const [digestVisible, setDigestVisible] = useState(false);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestData, setDigestData] = useState<KhutbahDigest | null>(null);
  const [digestError, setDigestError] = useState('');

  const segments = khutbah?.segments || [];

  const handleOpenDigest = async () => {
    if (!khutbah || segments.length === 0) return;
    setDigestVisible(true);
    setDigestLoading(true);
    setDigestError('');
    try {
      const data = await postKhutbahDigest(preferences.serverUrl, {
        mosqueName: khutbah.mosqueName,
        transcripts: segments,
        language,
      });
      setDigestData(data);
    } catch {
      setDigestError('Could not generate digest right now.');
    } finally {
      setDigestLoading(false);
    }
  };
  const audio = useKhutbahAudio({
    segments,
    language,
    serverUrl: preferences.serverUrl,
  });

  if (!khutbah) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.notFoundWrap}>
          <Text style={styles.notFoundText}>Saved Khutbah not found.</Text>
          <TouchableOpacity style={styles.backBtnPill} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const langOpt = getLanguageOption(language);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {khutbah.mosqueName}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            Saved {formatSavedDate(khutbah.savedAt)}
          </Text>
        </View>

        <TouchableOpacity style={styles.iconBtn} onPress={handleOpenDigest}>
          <Ionicons name="sparkles-outline" size={18} color={COLORS.goldLight} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.iconBtn} onPress={() => setReadingModalVisible(true)}>
          <Text style={styles.aaText}>Aa</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.langPill} onPress={() => setLangModalVisible(true)}>
          <Text style={styles.langFlag}>{langOpt.flag}</Text>
          <Text style={styles.langCode}>{langOpt.code.toUpperCase()}</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={segments}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.feedContent}
        renderItem={({ item, index }) => (
          <TranscriptCard
            segment={item}
            cardNumber={index + 1}
            language={language}
            fontSize={preferences.fontSizePx}
            showArabic={preferences.showArabic}
            serverUrl={preferences.serverUrl}
            isSelected={audio.selectedKey === item.key}
            isSpeaking={audio.speakingKey === item.key}
            onSelect={() => audio.selectCard(item.key)}
            onPlaySingle={() => audio.playSingle(item.key)}
            onOpenAiExplain={(target) => setAiTarget(target)}
          />
        )}
      />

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
        onSelect={setLanguage}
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
        serverUrl={preferences.serverUrl}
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
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'COLORS.fillSubtle',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aaText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  headerSub: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  langFlag: { fontSize: 14 },
  langCode: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.emeraldLight,
  },
  feedContent: {
    padding: 14,
    paddingBottom: 24,
  },
  notFoundWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  notFoundText: {
    color: COLORS.textMuted,
    fontSize: 15,
  },
  backBtnPill: {
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  backBtnText: {
    color: COLORS.bg,
    fontWeight: '800',
  },
});
