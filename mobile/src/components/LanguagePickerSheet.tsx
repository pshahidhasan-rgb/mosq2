import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LANGUAGES, type LanguageOption } from '../constants/languages';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';

interface LanguagePickerSheetProps {
  visible: boolean;
  title?: string;
  selectedCode: string;
  includeAuto?: boolean;
  onSelect: (code: string) => void;
  onClose: () => void;
}

export function LanguagePickerSheet({
  visible,
  title,
  selectedCode,
  includeAuto = false,
  onSelect,
  onClose,
}: LanguagePickerSheetProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const [query, setQuery] = useState('');

  const items = useMemo<LanguageOption[]>(() => {
    const base: LanguageOption[] = includeAuto
      ? [{ code: 'auto', name: t('translate.autoDetect'), native: '✨ Detect any language', flag: '🌐' }, ...LANGUAGES]
      : LANGUAGES;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.native.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        (l.code === 'auto' && ('detect any'.includes(q) || 'any'.includes(q) || 'detect'.includes(q)))
    );
  }, [includeAuto, query, t]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{title || t('langModal.title')}</Text>
              <Text style={styles.subtitle}>{t('langModal.subtitle')}</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel={t('common.close')}>
              <Ionicons name="close" size={20} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={16} color={COLORS.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder={t('langModal.searchPlaceholder')}
              placeholderTextColor={COLORS.textSubtle}
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
            />
            {!!query && (
              <TouchableOpacity onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={16} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={items}
            keyExtractor={(item) => item.code}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const selected = item.code === selectedCode;
              return (
                <TouchableOpacity
                  style={[styles.row, selected && styles.rowSelected]}
                  activeOpacity={0.78}
                  onPress={() => {
                    onSelect(item.code);
                    setQuery('');
                    onClose();
                  }}
                >
                  <Text style={styles.flag}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.langName}>{item.name}</Text>
                    <Text style={styles.langNative}>{item.native}</Text>
                  </View>
                  {selected && (
                    <View style={styles.checkBadge}>
                      <Ionicons name="checkmark" size={14} color={COLORS.onAccent} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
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
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 28,
      maxHeight: '82%',
    },
    handle: {
      alignSelf: 'center',
      width: 42,
      height: 4,
      borderRadius: 2,
      backgroundColor: COLORS.fillStrong,
      marginBottom: 14,
    },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
    subtitle: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2 },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.fillSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: COLORS.inputBg,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      marginBottom: 10,
    },
    searchInput: { flex: 1, fontSize: 14, color: COLORS.text, padding: 0 },
    listContent: { gap: 7, paddingBottom: 12 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    rowSelected: {
      backgroundColor: COLORS.cardSelected,
      borderColor: COLORS.emerald,
    },
    flag: { fontSize: 24 },
    langName: { fontSize: 14.5, fontWeight: '700', color: COLORS.text },
    langNative: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 1 },
    checkBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: COLORS.emerald,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
