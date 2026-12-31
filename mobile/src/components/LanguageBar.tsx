import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getLanguageOption } from '../constants/languages';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import { LanguagePickerSheet } from './LanguagePickerSheet';

interface LanguageBarProps {
  inputLang: string;
  outputLang: string;
  onChangeInput: (code: string) => void;
  onChangeOutput: (code: string) => void;
  onSwap: () => void;
}

export function LanguageBar({
  inputLang,
  outputLang,
  onChangeInput,
  onChangeOutput,
  onSwap,
}: LanguageBarProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const [picking, setPicking] = useState<'input' | 'output' | null>(null);

  const canSwap = inputLang !== 'auto' && inputLang !== outputLang;
  const inLabel = inputLang === 'auto' ? t('translate.autoDetect') : getLanguageOption(inputLang).name;
  const inFlag = inputLang === 'auto' ? '🌐' : getLanguageOption(inputLang).flag;
  const outOpt = getLanguageOption(outputLang);

  return (
    <View style={styles.bar}>
      <TouchableOpacity style={styles.sideBtn} onPress={() => setPicking('input')}>
        <Text style={styles.flag}>{inFlag}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.meta}>{t('translate.inputLang')}</Text>
          <Text style={styles.lang} numberOfLines={1}>{inLabel}</Text>
        </View>
        <Ionicons name="chevron-down" size={14} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.swapBtn, !canSwap && styles.swapDisabled]}
        onPress={onSwap}
        disabled={!canSwap}
        accessibilityLabel={t('translate.swapTooltip')}
      >
        <Ionicons name="swap-horizontal" size={18} color={canSwap ? COLORS.onAccent : COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity style={styles.sideBtn} onPress={() => setPicking('output')}>
        <Text style={styles.flag}>{outOpt.flag}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.meta}>{t('translate.outputLang')}</Text>
          <Text style={styles.lang} numberOfLines={1}>{outOpt.name}</Text>
        </View>
        <Ionicons name="chevron-down" size={14} color={COLORS.textMuted} />
      </TouchableOpacity>

      <LanguagePickerSheet
        visible={picking !== null}
        title={picking === 'input' ? t('translate.inputLang') : t('translate.outputLang')}
        selectedCode={picking === 'input' ? inputLang : outputLang}
        includeAuto={picking === 'input'}
        onSelect={(code) => {
          if (picking === 'input') onChangeInput(code);
          else if (picking === 'output') onChangeOutput(code);
        }}
        onClose={() => setPicking(null)}
      />
    </View>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 15,
      padding: 6,
    },
    sideBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      backgroundColor: COLORS.surfaceElevated,
      borderRadius: 11,
      paddingHorizontal: 9,
      paddingVertical: 8,
    },
    flag: { fontSize: 18 },
    meta: { fontSize: 9.5, color: COLORS.textMuted, fontWeight: '700' },
    lang: { fontSize: 13, color: COLORS.text, fontWeight: '800' },
    swapBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.emerald,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swapDisabled: { backgroundColor: COLORS.fillSubtle },
  });
