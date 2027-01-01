import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getLanguageOption } from '../constants/languages';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';

interface AudioPlayerBarProps {
  isPlaying: boolean;
  isLoading: boolean;
  currentCardNumber: number | null;
  selectedCardNumber: number | null;
  language: string;
  hasSegments: boolean;
  onTogglePlay: () => void;
  onClearSelection: () => void;
}

const BAR_HEIGHTS = [7, 14, 18, 12, 6];

export function AudioPlayerBar({
  isPlaying,
  isLoading,
  currentCardNumber,
  selectedCardNumber,
  language,
  hasSegments,
  onTogglePlay,
  onClearSelection,
}: AudioPlayerBarProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const langOpt = getLanguageOption(language);

  const barAnims = useRef(BAR_HEIGHTS.map(() => new Animated.Value(0.35))).current;

  useEffect(() => {
    if (isPlaying) {
      const loops = barAnims.map((anim, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(i * 90),
            Animated.timing(anim, { toValue: 1, duration: 420, useNativeDriver: true }),
            Animated.timing(anim, { toValue: 0.32, duration: 420, useNativeDriver: true }),
          ])
        )
      );
      loops.forEach((l) => l.start());
      return () => loops.forEach((l) => l.stop());
    }
    barAnims.forEach((anim) => anim.setValue(0.25));
    return undefined;
  }, [isPlaying, barAnims]);

  let title = t('card.listenFromStart');
  let subtitle = `${t('card.neuralVoice')} • ${langOpt.name}`;

  if (isLoading) {
    title = currentCardNumber ? t('card.speakingCard', { n: currentCardNumber }) : t('common.loading');
    subtitle = `${t('card.neuralVoice')} • ${langOpt.name}`;
  } else if (isPlaying && currentCardNumber) {
    title = t('card.speakingCard', { n: currentCardNumber });
    subtitle = `${t('card.playing')} • ${langOpt.name}`;
  } else if (selectedCardNumber) {
    title = t('card.playFromCard', { n: selectedCardNumber });
    subtitle = `${langOpt.name}`;
  } else if (hasSegments) {
    title = t('card.listenFromStart');
    subtitle = `${t('card.tapPlayAll')} • ${langOpt.name}`;
  } else {
    subtitle = `${t('card.waitingCards')} • ${langOpt.name}`;
  }

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[
          styles.playBtn,
          isPlaying && styles.playBtnActive,
          !hasSegments && !isPlaying && styles.playBtnDisabled,
        ]}
        onPress={onTogglePlay}
        disabled={!hasSegments && !isPlaying}
        activeOpacity={0.82}
        accessibilityLabel={isPlaying ? 'Pause audio playback' : 'Play audio from start'}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={COLORS.onAccent} />
        ) : (
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={21}
            color={COLORS.onAccent}
            style={!isPlaying ? { marginLeft: 2 } : undefined}
          />
        )}
      </TouchableOpacity>

      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>

      {selectedCardNumber && !isPlaying && (
        <TouchableOpacity
          style={styles.resetStartBtn}
          onPress={onClearSelection}
          activeOpacity={0.78}
        >
          <Text style={styles.resetStartText}>{t('card.fromFirst')}</Text>
        </TouchableOpacity>
      )}

      <View style={styles.freqBars} accessibilityElementsHidden>
        {BAR_HEIGHTS.map((h, i) => (
          <Animated.View
            key={i}
            style={[
              styles.freqBar,
              {
                height: h,
                opacity: isPlaying ? 1 : 0.42,
                transform: [{ scaleY: barAnims[i] }],
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      backgroundColor: COLORS.surface,
      borderTopWidth: 1,
      borderTopColor: COLORS.borderStrong,
      paddingHorizontal: 14,
      paddingVertical: 10,
      shadowColor: COLORS.shadow,
      shadowOpacity: 0.2,
      shadowOffset: { width: 0, height: -4 },
      shadowRadius: 10,
      elevation: 6,
    },
    playBtn: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: COLORS.emerald,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: COLORS.emerald,
      shadowOpacity: 0.36,
      shadowRadius: 8,
      elevation: 4,
    },
    playBtnActive: {
      backgroundColor: COLORS.gold,
      shadowColor: COLORS.gold,
    },
    playBtnDisabled: {
      opacity: 0.45,
    },
    meta: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      color: COLORS.text,
      fontSize: 14,
      fontWeight: '800',
    },
    subtitle: {
      color: COLORS.textMuted,
      fontSize: 11.5,
      marginTop: 1.5,
    },
    resetStartBtn: {
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.gold,
      backgroundColor: COLORS.goldMuted,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    resetStartText: {
      color: COLORS.goldLight,
      fontSize: 11,
      fontWeight: '800',
    },
    freqBars: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      height: 20,
      paddingLeft: 2,
    },
    freqBar: {
      width: 2.5,
      borderRadius: 2,
      backgroundColor: COLORS.emerald,
    },
  });
