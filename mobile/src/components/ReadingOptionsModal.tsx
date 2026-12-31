import React from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import { FontSizeControl } from './FontSizeControl';

interface ReadingOptionsModalProps {
  visible: boolean;
  fontSizePx: number;
  showArabic: boolean;
  onChangeFontSize: (sizePx: number) => void;
  onToggleArabic: (val: boolean) => void;
  onClose: () => void;
}

export function ReadingOptionsModal({
  visible,
  fontSizePx,
  showArabic,
  onChangeFontSize,
  onToggleArabic,
  onClose,
}: ReadingOptionsModalProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{t('readingModal.title')}</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>{t('readingModal.sizeLabel')}</Text>
          <FontSizeControl value={fontSizePx} onChange={onChangeFontSize} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>{t('settings.showArabic')}</Text>
              <Text style={styles.switchSub}>{t('settings.showArabicSub')}</Text>
            </View>
            <Switch
              value={showArabic}
              onValueChange={onToggleArabic}
              trackColor={{ false: COLORS.trackOff, true: COLORS.emerald }}
              thumbColor="#ffffff"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: COLORS.overlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: COLORS.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 30,
      gap: 14,
    },
    handle: {
      alignSelf: 'center',
      width: 42,
      height: 4,
      borderRadius: 2,
      backgroundColor: COLORS.fillStrong,
    },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 14,
      padding: 13,
      marginTop: 4,
    },
    switchTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.text },
    switchSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  });
