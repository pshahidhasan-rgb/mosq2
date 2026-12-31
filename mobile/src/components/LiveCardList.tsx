import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isRtlLanguage } from '../constants/languages';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import type { TranscriptSegment } from '../types/session';
import { normForCompare } from '../utils/segmentHelpers';
import { getTextMetrics } from '../utils/textMetrics';
import type { AiExplainRequestTarget } from './AiExplainModal';
import { TranscriptCard } from './TranscriptCard';

const NOORPATH_ICON = require('../../assets/icon.png');
const HAS_ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

interface LiveCardListProps {
  cards: TranscriptSegment[];
  liveText: string;
  liveOriginalText: string;
  outputLang: string;
  fontSizePx: number;
  showOriginal: boolean;
  serverUrl: string;
  isListening: boolean;
  selectedKey: string | null;
  speakingKey: string | null;
  onSelectCard: (key: string) => void;
  onPlaySingleCard: (key: string) => void;
  onStopAudio: () => void;
  onOpenAiExplain: (target: AiExplainRequestTarget) => void;
}

export function LiveCardList({
  cards,
  liveText,
  liveOriginalText,
  outputLang,
  fontSizePx,
  showOriginal,
  serverUrl,
  isListening,
  selectedKey,
  speakingKey,
  onSelectCard,
  onPlaySingleCard,
  onStopAudio,
  onOpenAiExplain,
}: LiveCardListProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const scale = getTextMetrics(fontSizePx);
  const rtl = isRtlLanguage(outputLang);

  const dotAnims = useRef([0, 1, 2].map(() => new Animated.Value(0.45))).current;
  const cursorAnim = useRef(new Animated.Value(1)).current;

  const hasLive = Boolean(liveText.trim() || liveOriginalText.trim());
  const cleanLiveTrans = liveText.trim();
  const cleanLiveOrig = liveOriginalText.trim();
  const liveOrigIsArabic = HAS_ARABIC_RE.test(cleanLiveOrig);
  const showLiveOrig =
    showOriginal &&
    cleanLiveOrig.length > 0 &&
    ((liveOrigIsArabic && outputLang !== 'ar') ||
      normForCompare(cleanLiveOrig) !== normForCompare(cleanLiveTrans));

  useEffect(() => {
    if (isListening && !hasLive) {
      const loops = dotAnims.map((anim, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(i * 140),
            Animated.timing(anim, { toValue: 1, duration: 480, useNativeDriver: true }),
            Animated.timing(anim, { toValue: 0.35, duration: 480, useNativeDriver: true }),
          ])
        )
      );
      loops.forEach((l) => l.start());
      return () => loops.forEach((l) => l.stop());
    }
    return undefined;
  }, [isListening, hasLive, dotAnims]);

  useEffect(() => {
    if (hasLive) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(cursorAnim, { toValue: 0.15, duration: 400, useNativeDriver: true }),
          Animated.timing(cursorAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    return undefined;
  }, [hasLive, cursorAnim]);

  if (!hasLive && !isListening && cards.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <View style={styles.emptyIconWrap}>
          <Image source={NOORPATH_ICON} style={styles.emptyIcon} resizeMode="cover" />
        </View>
        <Text style={styles.emptyTitle}>Real-Time Translation Cards</Text>
        <Text style={styles.emptyText}>{t('translate.emptyCards')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {cards.map((card, idx) => (
        <TranscriptCard
          key={card.key}
          segment={card}
          cardNumber={idx + 1}
          language={outputLang}
          fontSize={fontSizePx}
          showArabic={showOriginal}
          serverUrl={serverUrl}
          isSelected={selectedKey === card.key}
          isSpeaking={speakingKey === card.key}
          onSelect={() => onSelectCard(card.key)}
          onPlaySingle={() => onPlaySingleCard(card.key)}
          onStopAudio={onStopAudio}
          onOpenAiExplain={onOpenAiExplain}
        />
      ))}

      {/* Active live-streaming card (matches .trans-card.live-card in public/join.html) */}
      {hasLive && (
        <View style={styles.liveCard}>
          <View style={styles.liveHead}>
            <View style={styles.glyphWrap}>
              <Image source={NOORPATH_ICON} style={styles.glyphImg} resizeMode="cover" />
            </View>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.livePillText}>LIVE</Text>
            </View>
          </View>

          <Text
            allowFontScaling={false}
            style={[
              styles.liveBody,
              { fontSize: scale.body, lineHeight: scale.lineHeight },
              rtl && styles.rtlText,
            ]}
          >
            {cleanLiveTrans || 'Translating…'}
            {!!cleanLiveTrans && (
              <Animated.Text style={[styles.cursor, { opacity: cursorAnim }]}>
                {' ▍'}
              </Animated.Text>
            )}
          </Text>

          {showLiveOrig && (
            <>
              <View style={styles.divider} />
              <Text
                allowFontScaling={false}
                style={
                  liveOrigIsArabic
                    ? [
                        styles.liveArabic,
                        { fontSize: scale.arabic, lineHeight: scale.arabicLineHeight },
                      ]
                    : [
                        styles.liveOrigPlain,
                        { fontSize: scale.small, lineHeight: Math.round(scale.small * 1.55) },
                      ]
                }
              >
                {cleanLiveOrig}
              </Text>
            </>
          )}
        </View>
      )}

      {/* Listening wave indicator (matches #listening-indicator in public/join.html) */}
      {isListening && !hasLive && (
        <View style={styles.listeningBox}>
          <View style={styles.glyphWrap}>
            <Image source={NOORPATH_ICON} style={styles.glyphImg} resizeMode="cover" />
          </View>
          <View style={styles.waveRow}>
            {[10, 15, 12].map((h, i) => (
              <Animated.View
                key={i}
                style={[styles.waveDot, { height: h, transform: [{ scaleY: dotAnims[i] }] }]}
              />
            ))}
          </View>
          <Text style={styles.listeningText}>Listening…</Text>
        </View>
      )}

      {(cards.length > 0 || isListening) && (
        <View style={styles.disclaimerRow}>
          <Ionicons name="information-circle-outline" size={13} color={COLORS.textSubtle} />
          <Text style={styles.disclaimerText}>
            Translations are made by AI in real time and may contain mistakes. For religious rulings, ask a scholar.
          </Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    list: { gap: 2 },
    emptyBox: {
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center',
      gap: 8,
    },
    emptyIconWrap: {
      width: 44,
      height: 44,
      borderRadius: 12,
      overflow: 'hidden',
      marginBottom: 2,
    },
    emptyIcon: { width: 44, height: 44 },
    emptyTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
    emptyText: {
      fontSize: 13,
      color: COLORS.textMuted,
      textAlign: 'center',
      lineHeight: 19,
    },
    liveCard: {
      backgroundColor: COLORS.cardSelected,
      borderWidth: 1.6,
      borderColor: COLORS.emerald,
      borderRadius: 14,
      paddingHorizontal: 15,
      paddingVertical: 14,
      marginBottom: 11,
      shadowColor: COLORS.emerald,
      shadowOpacity: 0.2,
      shadowRadius: 10,
      elevation: 3,
    },
    liveHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginBottom: 8,
    },
    glyphWrap: {
      width: 18,
      height: 18,
      borderRadius: 4,
      overflow: 'hidden',
      backgroundColor: COLORS.emeraldMuted,
    },
    glyphImg: { width: 18, height: 18 },
    livePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.emerald },
    livePillText: {
      fontSize: 10,
      fontWeight: '800',
      color: COLORS.emeraldLight,
      letterSpacing: 0.7,
    },
    liveBody: { color: COLORS.text, fontWeight: '600' },
    cursor: { color: COLORS.emerald, fontWeight: '800' },
    divider: { height: 1, backgroundColor: COLORS.fillStrong, marginVertical: 10 },
    liveArabic: {
      color: COLORS.textSecondary,
      writingDirection: 'rtl',
      textAlign: 'right',
    },
    liveOrigPlain: { color: COLORS.textMuted, fontWeight: '500' },
    rtlText: { writingDirection: 'rtl', textAlign: 'right' },
    listeningBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      paddingHorizontal: 15,
      paddingVertical: 12,
      marginBottom: 10,
    },
    waveRow: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 16 },
    waveDot: { width: 3, borderRadius: 2, backgroundColor: COLORS.emerald },
    listeningText: { fontSize: 13.5, fontWeight: '600', color: COLORS.textMuted },
    disclaimerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      paddingHorizontal: 4,
      paddingTop: 2,
      paddingBottom: 6,
    },
    disclaimerText: {
      flex: 1,
      fontSize: 11,
      lineHeight: 15.5,
      color: COLORS.textSubtle,
    },
  });
