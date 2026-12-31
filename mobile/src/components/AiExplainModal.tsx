import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isRtlLanguage } from '../constants/languages';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Palette } from '../constants/palettes';
import { fetchAiExplanation } from '../services/api';

export interface AiExplainRequestTarget {
  text: string;
  contextArabic?: string;
  referenceLabel?: string;
  referenceKind?: string;
}

interface AiExplainModalProps {
  visible: boolean;
  target: AiExplainRequestTarget | null;
  serverUrl: string;
  language: string;
  onClose: () => void;
}

export function AiExplainModal({
  visible,
  target,
  serverUrl,
  language,
  onClose,
}: AiExplainModalProps) {
  const { colors: COLORS, metrics } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [customPhrase, setCustomPhrase] = useState('');
  const [loading, setLoading] = useState(false);
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState('');

  const rtl = isRtlLanguage(language);

  const runExplain = async (phrase?: string) => {
    if (!target) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetchAiExplanation(serverUrl, {
        text: target.text,
        selectedText: phrase?.trim() || undefined,
        contextArabic: target.contextArabic || '',
        referenceLabel: target.referenceLabel || '',
        referenceKind: target.referenceKind || '',
        language,
      });
      setExplanation(res.explanation || 'Explanation is currently unavailable.');
    } catch {
      setError('Could not load AI explanation right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible && target) {
      setCustomPhrase('');
      setExplanation('');
      runExplain('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, target?.text, target?.referenceLabel, language]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="sparkles" size={18} color={COLORS.emeraldLight} />
              <Text style={styles.title}>Simple AI Explanation</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          {!!target?.referenceLabel && (
            <View style={styles.refPill}>
              <Text style={styles.refPillText}>{target.referenceLabel}</Text>
            </View>
          )}

          {!!target?.text && (
            <View style={styles.quoteBox}>
              <Text style={[styles.quoteText, rtl && styles.rtlText]} numberOfLines={3}>
                {target.text}
              </Text>
            </View>
          )}

          <View style={styles.askRow}>
            <TextInput
              style={styles.askInput}
              placeholder="Ask about a word or phrase…"
              placeholderTextColor={COLORS.textSubtle}
              value={customPhrase}
              onChangeText={setCustomPhrase}
              returnKeyType="send"
              onSubmitEditing={() => runExplain(customPhrase)}
            />
            <TouchableOpacity
              style={styles.askBtn}
              onPress={() => runExplain(customPhrase)}
              disabled={loading}
            >
              <Ionicons name="arrow-forward" size={17} color={COLORS.bg} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyContent}>
            {loading ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={COLORS.emerald} />
                <Text style={styles.loadingText}>Explaining in simple everyday terms…</Text>
              </View>
            ) : error ? (
              <View style={styles.errorWrap}>
                <Text style={styles.errorText}>{error}</Text>
                <TouchableOpacity style={styles.retryBtn} onPress={() => runExplain(customPhrase)}>
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <Text
                  selectable
                  allowFontScaling={false}
                  style={[
                    styles.bodyText,
                    { fontSize: metrics.body, lineHeight: metrics.lineHeight },
                    rtl && styles.rtlText,
                  ]}
                >
                  {explanation}
                </Text>
                <Text style={styles.footnote}>
                  AI-assisted educational explanation for understanding live points. For religious rulings, please consult a qualified scholar.
                </Text>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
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
    paddingBottom: 28,
    maxHeight: '84%',
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.trackOff,
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 17.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.fillSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.goldMuted,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  refPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.goldLight,
  },
  quoteBox: {
    backgroundColor: COLORS.fillSubtle,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.emerald,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  quoteText: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  askRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  askInput: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: COLORS.text,
    fontSize: 13.5,
  },
  askBtn: {
    width: 40,
    borderRadius: 12,
    backgroundColor: COLORS.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    maxHeight: 280,
  },
  bodyContent: {
    paddingVertical: 6,
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 20,
  },
  loadingText: {
    color: COLORS.textMuted,
    fontSize: 14,
  },
  errorWrap: {
    paddingVertical: 14,
    gap: 10,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 14,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.emerald,
  },
  retryText: {
    color: COLORS.emeraldLight,
    fontWeight: '700',
    fontSize: 13,
  },
  bodyText: {
    color: COLORS.textSecondary,
    fontSize: 15.5,
    lineHeight: 24,
  },
  footnote: {
    marginTop: 14,
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.textSubtle,
  },
  rtlText: {
    writingDirection: 'rtl',
    textAlign: 'right',
  },
});
