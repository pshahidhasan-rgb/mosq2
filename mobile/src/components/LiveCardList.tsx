import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getLocalizedRefLabel } from '../constants/languages';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import type { TranscriptSegment } from '../types/session';
import { ReadingText } from './ReadingText';

interface LiveCardListProps {
  cards: TranscriptSegment[];
  liveText: string;
  liveOriginalText: string;
  outputLang: string;
  showOriginal: boolean;
  onSpeakCard?: (key: string, text: string) => void;
}

export function LiveCardList({
  cards,
  liveText,
  liveOriginalText,
  outputLang,
  showOriginal,
  onSpeakCard,
}: LiveCardListProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const hasLive = Boolean(liveText.trim() || liveOriginalText.trim());

  if (!hasLive && cards.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="mic-outline" size={26} color={COLORS.textMuted} />
        <Text style={styles.emptyText}>{t('translate.emptyCards')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {hasLive && (
        <View style={[styles.card, styles.liveCard]}>
          <View style={styles.liveDotRow}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadge}>LIVE</Text>
          </View>
          {!!liveText.trim() && (
            <ReadingText kind="body" style={styles.liveBody}>
              {liveText}
            </ReadingText>
          )}
          {showOriginal && !!liveOriginalText.trim() && (
            <ReadingText kind="small" style={styles.origText}>
              {liveOriginalText}
            </ReadingText>
          )}
        </View>
      )}

      {cards.map((card) => {
        const display = card.translations?.[outputLang] || card.text || card.arabic || '';
        const refLabel = card.reference ? getLocalizedRefLabel(card.reference, outputLang) : '';
        const isTyped = card.key.startsWith('txt_');
        return (
          <View key={card.key} style={styles.card}>
            <View style={styles.cardTop}>
              <Ionicons
                name={isTyped ? 'keypad-outline' : 'mic-outline'}
                size={13}
                color={COLORS.textMuted}
              />
              <View style={{ flex: 1 }} />
              {onSpeakCard && !!display && (
                <TouchableOpacity
                  style={styles.speakChip}
                  onPress={() => onSpeakCard(card.key, display)}
                >
                  <Ionicons name="volume-high-outline" size={13} color={COLORS.emeraldLight} />
                  <Text style={styles.speakChipText}>{t('translate.speak')}</Text>
                </TouchableOpacity>
              )}
            </View>
            <ReadingText kind="body">{display}</ReadingText>
            {showOriginal && !!card.arabic && card.arabic !== display && (
              <ReadingText
                kind={/[\u0600-\u06FF]/.test(card.arabic) ? 'arabic' : 'small'}
                style={styles.origText}
              >
                {card.arabic}
              </ReadingText>
            )}
            {!!refLabel && (
              <View style={styles.refPill}>
                <Text style={styles.refPillText}>{refLabel}</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    list: { gap: 10 },
    emptyBox: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center',
      gap: 8,
    },
    emptyText: {
      fontSize: 13.5,
      color: COLORS.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
    card: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 15,
      padding: 13,
      gap: 7,
    },
    liveCard: {
      backgroundColor: COLORS.cardSelected,
      borderColor: COLORS.emerald,
      borderWidth: 1.5,
    },
    liveDotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.emerald },
    liveBadge: { fontSize: 10.5, fontWeight: '800', color: COLORS.emeraldLight, letterSpacing: 0.7 },
    liveBody: { fontWeight: '600' },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    speakChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.emeraldMuted,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    speakChipText: { fontSize: 11, fontWeight: '700', color: COLORS.emeraldLight },
    origText: { color: COLORS.textMuted, marginTop: 2 },
    refPill: {
      alignSelf: 'flex-start',
      backgroundColor: COLORS.goldMuted,
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 3,
      marginTop: 2,
    },
    refPillText: { fontSize: 11, fontWeight: '800', color: COLORS.goldLight },
  });
