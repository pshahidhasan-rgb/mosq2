import React from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT_SCALE, type FontSizePreset } from '../constants/theme';

const PRESETS: FontSizePreset[] = ['S', 'M', 'L', 'XL'];

interface ReadingOptionsModalProps {
  visible: boolean;
  fontSize: FontSizePreset;
  showArabic: boolean;
  onChangeFontSize: (size: FontSizePreset) => void;
  onToggleArabic: (val: boolean) => void;
  onClose: () => void;
}

export function ReadingOptionsModal({
  visible,
  fontSize,
  showArabic,
  onChangeFontSize,
  onToggleArabic,
  onClose,
}: ReadingOptionsModalProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Reading Comfort</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Text Size</Text>
          <View style={styles.sizeRow}>
            {PRESETS.map((preset) => {
              const active = preset === fontSize;
              return (
                <TouchableOpacity
                  key={preset}
                  style={[styles.sizeBtn, active && styles.sizeBtnActive]}
                  onPress={() => onChangeFontSize(preset)}
                >
                  <Text style={[styles.sizeBtnText, active && styles.sizeBtnTextActive]}>
                    {preset}
                  </Text>
                  <Text style={styles.sizeBtnSub}>{FONT_SCALE[preset].label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Show Original Arabic</Text>
              <Text style={styles.switchSub}>
                Display Arabic speech / verse line underneath translation
              </Text>
            </View>
            <Switch
              value={showArabic}
              onValueChange={onToggleArabic}
              trackColor={{ false: 'rgba(255,255,255,0.2)', true: COLORS.emerald }}
              thumbColor="#ffffff"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 32,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 10,
  },
  sizeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  sizeBtn: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  sizeBtnActive: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: COLORS.emerald,
  },
  sizeBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  sizeBtnTextActive: {
    color: COLORS.emeraldLight,
  },
  sizeBtnSub: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
  },
  switchTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  switchSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
