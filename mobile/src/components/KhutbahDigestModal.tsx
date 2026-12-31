import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Palette } from '../constants/palettes';
import type { KhutbahDigest } from '../types/superapp';

interface KhutbahDigestModalProps {
  visible: boolean;
  loading: boolean;
  digest: KhutbahDigest | null;
  error: string;
  onClose: () => void;
}

export function KhutbahDigestModal({
  visible,
  loading,
  digest,
  error,
  onClose,
}: KhutbahDigestModalProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="sparkles" size={18} color={COLORS.goldLight} />
              <Text style={styles.title}>AI Khutbah Digest</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {loading ? (
              <View style={styles.center}>
                <ActivityIndicator color={COLORS.emerald} />
                <Text style={styles.muted}>Summarizing sermon & extracting weekly actions…</Text>
              </View>
            ) : error ? (
              <Text style={styles.err}>{error}</Text>
            ) : digest ? (
              <>
                <Text style={styles.digestTitle}>{digest.title}</Text>

                {digest.summaryBullets.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.secLabel}>KEY TAKEAWAYS</Text>
                    {digest.summaryBullets.map((b, i) => (
                      <Text key={i} style={styles.bullet}>
                        • {b}
                      </Text>
                    ))}
                  </View>
                )}

                {digest.weeklyActions.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.secLabel}>ACTIONS FOR THIS WEEK</Text>
                    {digest.weeklyActions.map((a, i) => (
                      <Text key={i} style={styles.bullet}>
                        ✅ {a}
                      </Text>
                    ))}
                  </View>
                )}

                {digest.familyDiscussionQuestions.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.secLabel}>DINNER-TABLE DISCUSSION</Text>
                    {digest.familyDiscussionQuestions.map((q, i) => (
                      <Text key={i} style={styles.bullet}>
                        💬 {q}
                      </Text>
                    ))}
                  </View>
                )}

                {!!digest.reflectionDua && (
                  <View style={styles.duaBox}>
                    <Text style={styles.duaLabel}>CLOSING DU’A</Text>
                    <Text style={styles.duaText}>{digest.reflectionDua}</Text>
                  </View>
                )}
              </>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: COLORS.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    paddingBottom: 30,
    maxHeight: '85%',
  },
  handle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, backgroundColor: 'COLORS.trackOff', marginBottom: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'COLORS.fillSubtle', alignItems: 'center', justifyContent: 'center' },
  body: { gap: 12, paddingBottom: 14 },
  center: { paddingVertical: 24, alignItems: 'center', gap: 10 },
  muted: { color: COLORS.textMuted, fontSize: 13.5 },
  err: { color: COLORS.danger, fontSize: 13.5 },
  digestTitle: { fontSize: 17, fontWeight: '800', color: COLORS.goldLight },
  section: { backgroundColor: COLORS.card, borderRadius: 14, padding: 12, gap: 6, borderWidth: 1, borderColor: COLORS.border },
  secLabel: { fontSize: 10.5, fontWeight: '800', color: COLORS.emeraldLight, letterSpacing: 0.6 },
  bullet: { fontSize: 13.5, color: COLORS.textSecondary, lineHeight: 20 },
  duaBox: { backgroundColor: COLORS.goldMuted, borderRadius: 14, padding: 12, gap: 4 },
  duaLabel: { fontSize: 10.5, fontWeight: '800', color: COLORS.goldLight },
  duaText: { fontSize: 13.5, color: COLORS.text, fontStyle: 'italic', lineHeight: 20 },
});
