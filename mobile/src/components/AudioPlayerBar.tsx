import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getLanguageOption } from '../constants/languages';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Palette } from '../constants/palettes';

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
  const langOpt = getLanguageOption(language);

  let title = 'Listen to Khutbah Audio';
  let subtitle = `Neural voice • ${langOpt.name}`;

  if (isLoading) {
    title = currentCardNumber ? `Preparing Card #${currentCardNumber}…` : 'Loading Studio Voice…';
    subtitle = `${langOpt.name} neural voice`;
  } else if (isPlaying && currentCardNumber) {
    title = `Speaking Card #${currentCardNumber}`;
    subtitle = `Playing live queue • ${langOpt.name}`;
  } else if (selectedCardNumber) {
    title = `Play from Card #${selectedCardNumber}`;
    subtitle = `Tap ▶ to start from #${selectedCardNumber} • ${langOpt.name}`;
  } else if (hasSegments) {
    title = 'Play from Card #1';
    subtitle = `Tap ▶ to listen • ${langOpt.name}`;
  } else {
    subtitle = `Waiting for Khutbah cards • ${langOpt.name}`;
  }

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[styles.playBtn, !hasSegments && styles.playBtnDisabled]}
        onPress={onTogglePlay}
        disabled={!hasSegments && !isPlaying}
        activeOpacity={0.8}
        accessibilityLabel={isPlaying ? 'Pause Khutbah audio' : 'Play Khutbah audio'}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={COLORS.bg} />
        ) : (
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={20}
            color={COLORS.bg}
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

      {selectedCardNumber && !isPlaying ? (
        <TouchableOpacity style={styles.clearBtn} onPress={onClearSelection} activeOpacity={0.75}>
          <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
          <Text style={styles.clearText}>#{selectedCardNumber}</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.eqBadge}>
          <Ionicons
            name={isPlaying ? 'volume-high' : 'headset-outline'}
            size={17}
            color={isPlaying ? COLORS.emeraldLight : COLORS.textMuted}
          />
        </View>
      )}
    </View>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(13, 34, 25, 0.98)',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.emerald,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.emerald,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  playBtnDisabled: {
    opacity: 0.45,
  },
  meta: {
    flex: 1,
  },
  title: {
    color: COLORS.text,
    fontSize: 14.5,
    fontWeight: '700',
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'COLORS.fillSubtle',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  clearText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  eqBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'COLORS.fillSubtle',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
