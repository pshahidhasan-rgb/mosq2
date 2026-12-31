import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Palette } from '../constants/palettes';

interface UpgradeBannerModalProps {
  visible: boolean;
  message: string;
  onClose: () => void;
}

export function UpgradeBannerModal({ visible, message, onClose }: UpgradeBannerModalProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.iconCircle}>
            <Ionicons name="sparkles" size={26} color={COLORS.goldLight} />
          </View>
          <Text style={styles.title}>Upgrade to NoorPath Pro</Text>
          <Text style={styles.body}>{message}</Text>
          <TouchableOpacity
            style={styles.upgradeBtn}
            onPress={() => {
              onClose();
              router.push('/paywall');
            }}
          >
            <Text style={styles.upgradeText}>View Pro Plans & Free Trial</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dismissBtn} onPress={onClose}>
            <Text style={styles.dismissText}>Maybe Later</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.goldMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.text,
  },
  body: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  upgradeBtn: {
    width: '100%',
    backgroundColor: COLORS.gold,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 6,
  },
  upgradeText: {
    color: COLORS.bg,
    fontSize: 15,
    fontWeight: '800',
  },
  dismissBtn: {
    paddingVertical: 6,
  },
  dismissText: {
    color: COLORS.textMuted,
    fontSize: 13.5,
    fontWeight: '600',
  },
});
