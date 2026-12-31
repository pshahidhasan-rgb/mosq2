import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import { clampFontPx, FONT_PX_MAX, FONT_PX_MIN } from '../utils/textMetrics';

const QUICK_SIZES = [12, 14, 17, 20, 24, 30, 40, 50];

interface FontSizeControlProps {
  value: number;
  onChange: (nextPx: number) => void;
}

export function FontSizeControl({ value, onChange }: FontSizeControlProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [draft, setDraft] = useState(String(value));
  const [hint, setHint] = useState('');
  const repeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  useEffect(() => {
    return () => {
      if (repeatRef.current) clearInterval(repeatRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  const flashRangeHint = () => {
    setHint(t('settings.textSizeRange', { min: FONT_PX_MIN, max: FONT_PX_MAX }));
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setHint(''), 2500);
  };

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(String(value));
      return;
    }
    const parsed = parseFloat(trimmed.replace(',', '.'));
    const clamped = clampFontPx(trimmed, value);
    if (!Number.isFinite(parsed) || Math.round(parsed) !== clamped) {
      flashRangeHint();
    }
    setDraft(String(clamped));
    onChange(clamped);
  };

  const stepBy = (delta: number) => {
    const next = clampFontPx(value + delta, value);
    setDraft(String(next));
    onChange(next);
  };

  const startRepeat = (delta: number) => {
    if (repeatRef.current) clearInterval(repeatRef.current);
    repeatRef.current = setInterval(() => stepBy(delta), 140);
  };

  const stopRepeat = () => {
    if (repeatRef.current) {
      clearInterval(repeatRef.current);
      repeatRef.current = null;
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.stepperRow}>
        <TouchableOpacity
          style={styles.stepBtn}
          onPress={() => stepBy(-1)}
          onLongPress={() => startRepeat(-1)}
          onPressOut={stopRepeat}
          accessibilityLabel="Decrease text size"
        >
          <Ionicons name="remove" size={20} color={COLORS.text} />
        </TouchableOpacity>

        <View style={styles.inputWrap}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={(txt) => {
              const digits = txt.replace(/[^0-9]/g, '').slice(0, 3);
              setDraft(digits);
              const n = parseInt(digits, 10);
              if (Number.isFinite(n) && n >= FONT_PX_MIN && n <= FONT_PX_MAX) {
                onChange(n);
              }
            }}
            onEndEditing={commitDraft}
            onSubmitEditing={commitDraft}
            keyboardType="number-pad"
            returnKeyType="done"
            maxLength={3}
            selectTextOnFocus
          />
          <Text style={styles.unit}>px</Text>
        </View>

        <TouchableOpacity
          style={styles.stepBtn}
          onPress={() => stepBy(1)}
          onLongPress={() => startRepeat(1)}
          onPressOut={stopRepeat}
          accessibilityLabel="Increase text size"
        >
          <Ionicons name="add" size={20} color={COLORS.text} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.doneBtn} onPress={commitDraft}>
          <Text style={styles.doneText}>{t('common.done')}</Text>
        </TouchableOpacity>
      </View>

      {!!hint && <Text style={styles.hintText}>{hint}</Text>}

      <View style={styles.chipsRow}>
        {QUICK_SIZES.map((sz) => {
          const active = value === sz;
          return (
            <TouchableOpacity
              key={sz}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setDraft(String(sz));
                onChange(sz);
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{sz}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stepBtn: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      backgroundColor: COLORS.inputBg,
      borderWidth: 1.5,
      borderColor: COLORS.borderStrong,
      borderRadius: 12,
      height: 44,
      paddingHorizontal: 10,
    },
    input: {
      fontSize: 18,
      fontWeight: '800',
      color: COLORS.text,
      minWidth: 42,
      textAlign: 'center',
      padding: 0,
    },
    unit: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
    doneBtn: {
      height: 44,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: COLORS.emerald,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneText: { color: COLORS.onAccent, fontSize: 13, fontWeight: '800' },
    hintText: { fontSize: 12, fontWeight: '600', color: COLORS.goldLight },
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    chipActive: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.emerald,
    },
    chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.textMuted },
    chipTextActive: { color: COLORS.emeraldLight },
  });
