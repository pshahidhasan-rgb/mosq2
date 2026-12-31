import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getBookButtonLabel,
  getLocalizedRefLabel,
  isRtlLanguage,
} from '../constants/languages';
import { getTextMetrics } from '../utils/textMetrics';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Palette } from '../constants/palettes';
import { fetchAiExplanation, fetchScriptureCommentary } from '../services/api';
import type { CommentaryResponse, TranscriptSegment } from '../types/session';
import { pickSegmentText } from '../utils/segmentHelpers';
import type { AiExplainRequestTarget } from './AiExplainModal';

interface TranscriptCardProps {
  segment: TranscriptSegment;
  cardNumber: number;
  language: string;
  fontSize: number;
  showArabic: boolean;
  serverUrl: string;
  isSelected: boolean;
  isSpeaking: boolean;
  onSelect: () => void;
  onPlaySingle: () => void;
  onOpenAiExplain: (target: AiExplainRequestTarget) => void;
}

export function TranscriptCard({
  segment,
  cardNumber,
  language,
  fontSize,
  showArabic,
  serverUrl,
  isSelected,
  isSpeaking,
  onSelect,
  onPlaySingle,
  onOpenAiExplain,
}: TranscriptCardProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commentaryLoading, setCommentaryLoading] = useState(false);
  const [commentaryCache, setCommentaryCache] = useState<Record<string, CommentaryResponse>>({});
  const [commentaryError, setCommentaryError] = useState('');

  const [simpleOpen, setSimpleOpen] = useState(false);
  const [simpleLoading, setSimpleLoading] = useState(false);
  const [simpleText, setSimpleText] = useState('');

  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const scale = getTextMetrics(fontSize);
  const rtl = isRtlLanguage(language);
  const mainText = pickSegmentText(segment, language);
  const ref = segment.reference;
  const refLabel = ref ? getLocalizedRefLabel(ref, language) : '';
  const commentary = commentaryCache[language];

  const loadCommentary = async () => {
    if (!ref) return;
    if (commentaryCache[language]) return;
    setCommentaryLoading(true);
    setCommentaryError('');
    try {
      const data = await fetchScriptureCommentary(serverUrl, {
        kind: ref.kind,
        surah: ref.surah,
        ayah: ref.ayah,
        ayahEnd: ref.ayahEnd || null,
        book: ref.book,
        bookTitle: ref.bookTitle || null,
        number: ref.number,
        grade: ref.grade,
        canonicalArabic: ref.canonicalArabic || segment.arabic || '',
        canonicalEnglish: ref.canonicalEnglish || segment.translations?.en || '',
        cardText: mainText,
        language,
      });
      setCommentaryCache((prev) => ({ ...prev, [language]: data }));
    } catch {
      setCommentaryError('Could not load commentary right now. Tap to retry.');
    } finally {
      setCommentaryLoading(false);
    }
  };

  useEffect(() => {
    if (drawerOpen && ref && !commentaryCache[language]) {
      loadCommentary();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerOpen, language]);

  const handleToggleDrawer = () => {
    const next = !drawerOpen;
    setDrawerOpen(next);
    if (next && ref && !commentaryCache[language]) {
      loadCommentary();
    }
  };

  const handleSimpleInsideDrawer = async () => {
    setSimpleOpen(true);
    setSimpleLoading(true);
    try {
      const res = await fetchAiExplanation(serverUrl, {
        text: mainText,
        contextArabic: ref?.canonicalArabic || segment.arabic || '',
        referenceLabel: refLabel,
        referenceKind: ref?.kind || '',
        existingCommentary: commentary?.explanation || '',
        language,
      });
      setSimpleText(res.explanation || 'Unable to simplify right now.');
    } catch {
      setSimpleText('Could not load simple AI explanation right now.');
    } finally {
      setSimpleLoading(false);
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onSelect}
      style={[
        styles.card,
        isSelected && styles.cardSelected,
        isSpeaking && styles.cardSpeaking,
      ]}
    >
      {/* Card Top Meta Row */}
      <View style={styles.topRow}>
        <View style={styles.cardNumPill}>
          <Text style={styles.cardNumText}>#{cardNumber}</Text>
          {isSpeaking && <Text style={styles.speakingTag}>SPEAKING</Text>}
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.actionPill}
            onPress={() =>
              onOpenAiExplain({
                text: mainText || segment.arabic || '',
                contextArabic: ref?.canonicalArabic || segment.arabic || '',
                referenceLabel: refLabel,
                referenceKind: ref?.kind || '',
              })
            }
          >
            <Ionicons name="sparkles-outline" size={13} color={COLORS.emeraldLight} />
            <Text style={styles.actionPillText}>AI Explain</Text>
          </TouchableOpacity>

          {(isSelected || isSpeaking) && (
            <TouchableOpacity style={styles.playCardBtn} onPress={onPlaySingle}>
              <Ionicons name="play" size={12} color={COLORS.goldLight} />
              <Text style={styles.playCardText}>Play card</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Main Translated Text */}
      <Text
        selectable
        style={[
          styles.mainText,
          { fontSize: scale.body, lineHeight: scale.lineHeight },
          rtl && styles.rtlText,
        ]}
      >
        {mainText || '...'}
      </Text>

      {/* Original Arabic Sub-Text (when enabled & language !== 'ar') */}
      {showArabic && !!segment.arabic && language !== 'ar' && (
        <Text
          selectable
          style={[
            styles.arabicText,
            { fontSize: scale.arabic, lineHeight: scale.arabicLineHeight },
          ]}
        >
          {segment.arabic}
        </Text>
      )}

      {/* Scripture Reference Row */}
      {ref && !!refLabel && (
        <View style={styles.refContainer}>
          <View style={styles.refRow}>
            <View
              style={[
                styles.refBadge,
                ref.kind === 'quran' ? styles.refBadgeQuran : styles.refBadgeHadith,
              ]}
            >
              <Ionicons
                name={ref.kind === 'quran' ? 'book' : 'document-text'}
                size={13}
                color={ref.kind === 'quran' ? COLORS.goldLight : COLORS.emeraldLight}
              />
              <Text
                style={[
                  styles.refBadgeText,
                  ref.kind === 'quran' ? styles.refTextQuran : styles.refTextHadith,
                ]}
                numberOfLines={2}
              >
                {refLabel}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.tafsirBtn, drawerOpen && styles.tafsirBtnOpen]}
              onPress={handleToggleDrawer}
              activeOpacity={0.8}
            >
              <Ionicons name="book-outline" size={14} color={COLORS.emeraldLight} />
              <Text style={styles.tafsirBtnText}>
                {getBookButtonLabel(ref.kind, language)} {drawerOpen ? '▴' : '▾'}
              </Text>
            </TouchableOpacity>
          </View>

          {drawerOpen && (
            <View style={styles.drawer}>
              {commentaryLoading ? (
                <View style={styles.drawerLoading}>
                  <ActivityIndicator size="small" color={COLORS.emerald} />
                  <Text style={styles.drawerLoadingText}>Searching authentic books…</Text>
                </View>
              ) : commentaryError ? (
                <TouchableOpacity onPress={loadCommentary}>
                  <Text style={styles.drawerError}>{commentaryError}</Text>
                </TouchableOpacity>
              ) : commentary ? (
                <>
                  <View style={styles.sourceBadge}>
                    <Text style={styles.sourceBadgeText}>
                      {commentary.sourceType === 'authentic_book' ? '📚 ' : '🤖 '}
                      {commentary.sourceBook || 'Authentic Commentary'}
                    </Text>
                  </View>
                  <Text style={[styles.drawerBody, rtl && styles.rtlText]}>
                    {commentary.explanation}
                  </Text>

                  <TouchableOpacity
                    style={styles.simpleInsideBtn}
                    onPress={handleSimpleInsideDrawer}
                    disabled={simpleLoading}
                  >
                    <Ionicons name="sparkles" size={14} color={COLORS.emeraldLight} />
                    <Text style={styles.simpleInsideBtnText}>Explain Simply with AI</Text>
                  </TouchableOpacity>

                  {simpleOpen && (
                    <View style={styles.simpleBox}>
                      <Text style={styles.simpleBoxHeader}>✨ SIMPLE AI EXPLANATION</Text>
                      {simpleLoading ? (
                        <ActivityIndicator size="small" color={COLORS.emerald} />
                      ) : (
                        <Text style={[styles.drawerBody, rtl && styles.rtlText]}>{simpleText}</Text>
                      )}
                    </View>
                  )}
                </>
              ) : null}
            </View>
          )}
        </View>
      )}
    </TouchableOpacity>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
    marginBottom: 12,
  },
  cardSelected: {
    backgroundColor: COLORS.cardSelected,
    borderColor: COLORS.emerald,
    borderWidth: 1.5,
  },
  cardSpeaking: {
    borderColor: COLORS.gold,
    borderWidth: 1.8,
    shadowColor: COLORS.gold,
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardNumPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardNumText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSubtle,
  },
  speakingTag: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.goldLight,
    backgroundColor: COLORS.goldMuted,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  actionPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.emeraldLight,
  },
  playCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.goldMuted,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  playCardText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.goldLight,
  },
  mainText: {
    color: COLORS.text,
    fontWeight: '500',
  },
  arabicText: {
    color: COLORS.textMuted,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  rtlText: {
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  refContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  refBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '72%',
  },
  refBadgeQuran: {
    backgroundColor: COLORS.goldMuted,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  refBadgeHadith: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  refBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  refTextQuran: {
    color: COLORS.goldLight,
  },
  refTextHadith: {
    color: COLORS.emeraldLight,
  },
  tafsirBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tafsirBtnOpen: {
    backgroundColor: COLORS.emeraldMuted,
    borderColor: COLORS.emerald,
  },
  tafsirBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.emeraldLight,
  },
  drawer: {
    marginTop: 10,
    backgroundColor: 'rgba(7, 21, 16, 0.72)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  drawerLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerLoadingText: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
  drawerError: {
    color: COLORS.danger,
    fontSize: 13,
  },
  sourceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.emeraldMuted,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginBottom: 8,
  },
  sourceBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.emeraldLight,
  },
  drawerBody: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  simpleInsideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.emerald,
  },
  simpleInsideBtnText: {
    color: COLORS.emeraldLight,
    fontSize: 12.5,
    fontWeight: '700',
  },
  simpleBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  simpleBoxHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.emeraldLight,
    letterSpacing: 0.6,
    marginBottom: 6,
  },
});
