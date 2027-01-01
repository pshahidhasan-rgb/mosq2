import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getBookButtonLabel,
  getLocalizedRefLabel,
  isRtlLanguage,
} from '../constants/languages';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import { fetchAiExplanation, fetchScriptureCommentary } from '../services/api';
import type { CommentaryResponse, TranscriptSegment } from '../types/session';
import { normForCompare, pickSegmentText } from '../utils/segmentHelpers';
import { getTextMetrics } from '../utils/textMetrics';
import type { AiExplainRequestTarget } from './AiExplainModal';

const NOORPATH_ICON = require('../../assets/icon.png');
const HAS_ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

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
  onStopAudio?: () => void;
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
  onStopAudio,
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
  const { t } = useT();
  const scale = getTextMetrics(fontSize);
  const rtl = isRtlLanguage(language);
  const mainText = pickSegmentText(segment, language);
  const rawOriginal = (segment.arabic || '').trim();
  const originalIsArabic = HAS_ARABIC_RE.test(rawOriginal);
  const showOriginal =
    showArabic &&
    rawOriginal.length > 0 &&
    ((originalIsArabic && language !== 'ar') ||
      normForCompare(rawOriginal) !== normForCompare(mainText));

  const ref = segment.reference;
  const refLabel = ref ? getLocalizedRefLabel(ref, language) : '';
  const commentary = commentaryCache[language];
  const commentaryFontSize = Math.max(12, scale.body - 1);
  const commentaryLineHeight = Math.round(commentaryFontSize * 1.58);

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

  const handlePlayOrStop = () => {
    if (isSpeaking && onStopAudio) {
      onStopAudio();
    } else {
      onPlaySingle();
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={onSelect}
      style={[
        styles.card,
        isSelected && styles.cardSelected,
        isSpeaking && styles.cardSpeaking,
      ]}
    >
      {/* Card Top Meta Row (matches .trans-card-head in public/join.html) */}
      <View style={styles.topRow}>
        <View style={styles.topLeft}>
          <View style={styles.glyphWrap}>
            <Image source={NOORPATH_ICON} style={styles.glyphImg} resizeMode="cover" />
          </View>
          <Text style={[styles.cardNumText, isSelected && styles.cardNumSelected]}>
            #{cardNumber}
          </Text>
          {isSpeaking && (
            <View style={styles.playingPill}>
              <Ionicons name="volume-high" size={11} color={COLORS.emeraldLight} />
              <Text style={styles.playingPillText}>{t('card.playing')}</Text>
            </View>
          )}
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.actionPill}
            onPress={() =>
              onOpenAiExplain({
                text: mainText || rawOriginal || '',
                contextArabic: ref?.canonicalArabic || rawOriginal || '',
                referenceLabel: refLabel,
                referenceKind: ref?.kind || '',
              })
            }
          >
            <Ionicons name="sparkles-outline" size={12} color={COLORS.emeraldLight} />
            <Text style={styles.actionPillText}>{t('card.aiExplain')}</Text>
          </TouchableOpacity>

          {(isSelected || isSpeaking) && (
            <TouchableOpacity
              style={[styles.playCardBtn, isSpeaking && styles.playCardBtnActive]}
              onPress={handlePlayOrStop}
            >
              <Ionicons
                name={isSpeaking ? 'stop' : 'play'}
                size={11}
                color={isSpeaking ? COLORS.emeraldLight : COLORS.goldLight}
              />
              <Text style={[styles.playCardText, isSpeaking && styles.playCardTextActive]}>
                {isSpeaking ? t('card.stop') : t('card.playCard')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Main Translated Text */}
      <Text
        selectable
        allowFontScaling={false}
        style={[
          styles.mainText,
          { fontSize: scale.body, lineHeight: scale.lineHeight },
          rtl && styles.rtlText,
        ]}
      >
        {mainText || t('card.translating')}
      </Text>

      {/* Divider + Original Text (Arabic RTL or non-Arabic source speech) */}
      {showOriginal && (
        <>
          <View style={styles.divider} />
          <Text
            selectable
            allowFontScaling={false}
            style={
              originalIsArabic
                ? [
                    styles.arabicText,
                    { fontSize: scale.arabic, lineHeight: scale.arabicLineHeight },
                  ]
                : [
                    styles.originalPlainText,
                    { fontSize: scale.small, lineHeight: Math.round(scale.small * 1.55) },
                  ]
            }
          >
            {rawOriginal}
          </Text>
        </>
      )}

      {/* Scripture Reference Row + Collapsible Tafsir / Sharh Drawer */}
      {ref && !!refLabel && (
        <View style={styles.refContainer}>
          <View style={styles.refRow}>
            <View
              style={[
                styles.refBadge,
                ref.kind === 'quran' ? styles.refBadgeQuran : styles.refBadgeHadith,
              ]}
            >
              <Text
                style={[
                  styles.refBadgeText,
                  ref.kind === 'quran' ? styles.refTextQuran : styles.refTextHadith,
                  rtl && styles.rtlText,
                ]}
                numberOfLines={2}
              >
                {ref.kind === 'quran' ? '📖 ' : '📜 '}
                {refLabel}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.tafsirBtn, drawerOpen && styles.tafsirBtnOpen]}
              onPress={handleToggleDrawer}
              activeOpacity={0.8}
            >
              <Ionicons
                name="book-outline"
                size={13}
                color={drawerOpen ? COLORS.emeraldLight : COLORS.text}
              />
              <Text style={[styles.tafsirBtnText, drawerOpen && styles.tafsirBtnTextOpen]}>
                {getBookButtonLabel(ref.kind, language)} {drawerOpen ? '▴' : '▾'}
              </Text>
            </TouchableOpacity>
          </View>

          {drawerOpen && (
            <View style={styles.drawer}>
              {commentaryLoading ? (
                <View style={styles.drawerLoading}>
                  <ActivityIndicator size="small" color={COLORS.emerald} />
                  <Text style={styles.drawerLoadingText}>{t('card.searchingBooks')}</Text>
                </View>
              ) : commentaryError ? (
                <TouchableOpacity onPress={loadCommentary}>
                  <Text style={styles.drawerError}>{commentaryError}</Text>
                </TouchableOpacity>
              ) : commentary ? (
                <>
                  <View
                    style={[
                      styles.sourceBadge,
                      commentary.sourceType === 'authentic_book'
                        ? styles.sourceBadgeAuthentic
                        : styles.sourceBadgeAi,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sourceBadgeText,
                        commentary.sourceType === 'authentic_book'
                          ? styles.sourceBadgeTextAuthentic
                          : styles.sourceBadgeTextAi,
                      ]}
                    >
                      {commentary.sourceType === 'authentic_book' ? '📚 ' : '🤖 '}
                      {commentary.sourceBook || 'Authentic Commentary'}
                    </Text>
                  </View>

                  <Text
                    selectable
                    allowFontScaling={false}
                    style={[
                      styles.drawerBody,
                      { fontSize: commentaryFontSize, lineHeight: commentaryLineHeight },
                      rtl && styles.rtlText,
                    ]}
                  >
                    {commentary.explanation}
                  </Text>

                  <TouchableOpacity
                    style={styles.simpleInsideBtn}
                    onPress={handleSimpleInsideDrawer}
                    disabled={simpleLoading}
                  >
                    <Ionicons name="sparkles" size={13} color={COLORS.emeraldLight} />
                    <Text style={styles.simpleInsideBtnText}>{t('card.explainSimple')}</Text>
                  </TouchableOpacity>

                  {simpleOpen && (
                    <View style={styles.simpleBox}>
                      <Text style={styles.simpleBoxHeader}>✨ {t('card.simpleHeader')}</Text>
                      {simpleLoading ? (
                        <ActivityIndicator size="small" color={COLORS.emerald} />
                      ) : (
                        <Text
                          selectable
                          allowFontScaling={false}
                          style={[
                            styles.drawerBody,
                            { fontSize: commentaryFontSize, lineHeight: commentaryLineHeight },
                            rtl && styles.rtlText,
                          ]}
                        >
                          {simpleText}
                        </Text>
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

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: COLORS.card,
      borderWidth: 1.5,
      borderColor: COLORS.border,
      borderRadius: 14,
      paddingHorizontal: 15,
      paddingVertical: 14,
      marginBottom: 11,
      shadowColor: COLORS.shadow,
      shadowOpacity: 0.16,
      shadowOffset: { width: 0, height: 3 },
      shadowRadius: 8,
      elevation: 2,
    },
    cardSelected: {
      backgroundColor: COLORS.cardSelected,
      borderColor: COLORS.gold,
      borderWidth: 1.8,
      shadowColor: COLORS.gold,
      shadowOpacity: 0.2,
      shadowRadius: 10,
      elevation: 4,
    },
    cardSpeaking: {
      backgroundColor: COLORS.cardSelected,
      borderColor: COLORS.emerald,
      borderWidth: 2,
      shadowColor: COLORS.emerald,
      shadowOpacity: 0.28,
      shadowRadius: 12,
      elevation: 5,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 8,
      minHeight: 26,
    },
    topLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    glyphWrap: {
      width: 18,
      height: 18,
      borderRadius: 4,
      overflow: 'hidden',
      backgroundColor: COLORS.emeraldMuted,
    },
    glyphImg: {
      width: 18,
      height: 18,
    },
    cardNumText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: COLORS.textSubtle,
      letterSpacing: 0.3,
    },
    cardNumSelected: {
      color: COLORS.goldLight,
    },
    playingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
    },
    playingPillText: {
      fontSize: 10.5,
      fontWeight: '800',
      color: COLORS.emeraldLight,
    },
    actionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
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
      borderColor: COLORS.borderStrong,
    },
    actionPillText: {
      fontSize: 11,
      fontWeight: '800',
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
      borderColor: COLORS.gold,
    },
    playCardBtnActive: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.emerald,
    },
    playCardText: {
      fontSize: 11,
      fontWeight: '800',
      color: COLORS.goldLight,
    },
    playCardTextActive: {
      color: COLORS.emeraldLight,
    },
    mainText: {
      color: COLORS.text,
      fontWeight: '600',
    },
    divider: {
      height: 1,
      backgroundColor: COLORS.fillStrong,
      marginVertical: 10,
    },
    arabicText: {
      color: COLORS.textSecondary,
      writingDirection: 'rtl',
      textAlign: 'right',
    },
    originalPlainText: {
      color: COLORS.textMuted,
      fontWeight: '500',
    },
    rtlText: {
      writingDirection: 'rtl',
      textAlign: 'right',
    },
    refContainer: {
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: 1,
      borderStyle: 'dashed',
      borderTopColor: COLORS.fillStrong,
    },
    refRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      flexWrap: 'wrap',
    },
    refBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4.5,
      borderRadius: 999,
      borderWidth: 1,
      maxWidth: '72%',
    },
    refBadgeQuran: {
      backgroundColor: COLORS.goldMuted,
      borderColor: COLORS.gold,
    },
    refBadgeHadith: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.emerald,
    },
    refBadgeText: {
      fontSize: 11.5,
      fontWeight: '800',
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
      backgroundColor: COLORS.fillSubtle,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
    },
    tafsirBtnOpen: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.emerald,
    },
    tafsirBtnText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: COLORS.text,
    },
    tafsirBtnTextOpen: {
      color: COLORS.emeraldLight,
    },
    drawer: {
      marginTop: 10,
      backgroundColor: COLORS.surfaceElevated,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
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
      borderRadius: 10,
      borderWidth: 1,
      paddingHorizontal: 9,
      paddingVertical: 3.5,
      marginBottom: 8,
    },
    sourceBadgeAuthentic: {
      backgroundColor: COLORS.emeraldMuted,
      borderColor: COLORS.borderStrong,
    },
    sourceBadgeAi: {
      backgroundColor: COLORS.goldMuted,
      borderColor: COLORS.gold,
    },
    sourceBadgeText: {
      fontSize: 11,
      fontWeight: '800',
    },
    sourceBadgeTextAuthentic: {
      color: COLORS.emeraldLight,
    },
    sourceBadgeTextAi: {
      color: COLORS.goldLight,
    },
    drawerBody: {
      color: COLORS.textSecondary,
    },
    simpleInsideBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      gap: 5,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 6.5,
      borderRadius: 999,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1,
      borderColor: COLORS.emerald,
    },
    simpleInsideBtnText: {
      color: COLORS.emeraldLight,
      fontSize: 12,
      fontWeight: '800',
    },
    simpleBox: {
      marginTop: 10,
      padding: 10,
      borderRadius: 10,
      backgroundColor: COLORS.emeraldMuted,
      borderWidth: 1,
      borderColor: COLORS.borderStrong,
    },
    simpleBoxHeader: {
      fontSize: 10.5,
      fontWeight: '800',
      color: COLORS.emeraldLight,
      letterSpacing: 0.6,
      marginBottom: 5,
    },
  });
