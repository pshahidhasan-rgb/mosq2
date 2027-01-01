import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Palette } from '../constants/palettes';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useT } from '../i18n/I18nContext';
import { KhutbahAudioController } from '../services/ttsPlayer';
import type { QuranAyahItem } from '../types/superapp';

export interface QuranReciter {
  id: string;
  name: string;
  folder: string;
}

export const QURAN_RECITERS: QuranReciter[] = [
  { id: 'alafasy', name: 'Mishary R. Al-Afasy', folder: 'Alafasy_128kbps' },
  { id: 'husary', name: 'Mahmoud Al-Husary', folder: 'Husary_128kbps' },
  { id: 'sudais', name: 'Abdurrahman As-Sudais', folder: 'Abdurrahmaan_As-Sudais_192kbps' },
  { id: 'abdulbasit', name: 'Abdul Basit (Murattal)', folder: 'Abdul_Basit_Murattal_192kbps' },
];

export function buildEveryAyahUrl(folder: string, surah: number, ayah: number): string {
  const s = String(Math.max(1, Math.min(114, surah))).padStart(3, '0');
  const a = String(Math.max(1, ayah)).padStart(3, '0');
  return `https://everyayah.com/data/${folder}/${s}${a}.mp3`;
}

interface QuranAudioPlayerProps {
  surahNumber: number;
  surahTitle: string;
  totalAyahs: number;
  ayahs?: QuranAyahItem[];
  language: string;
  serverUrl: string;
  autoPlaySignal?: number;
  onActiveAyahChange?: (ayahNum: number | null) => void;
  onChangeSurah?: (nextSurah: number) => void;
}

export function QuranAudioPlayer({
  surahNumber,
  surahTitle,
  totalAyahs,
  ayahs = [],
  language,
  serverUrl,
  autoPlaySignal = 0,
  onActiveAyahChange,
  onChangeSurah,
}: QuranAudioPlayerProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [expanded, setExpanded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentAyah, setCurrentAyah] = useState(1);
  const [reciterIdx, setReciterIdx] = useState(0);
  const [surahRepeat, setSurahRepeat] = useState(1);
  const [ayahRepeat, setAyahRepeat] = useState(1);
  const [continuousAll, setContinuousAll] = useState(true);
  const [playTranslation, setPlayTranslation] = useState(false);

  const ctrlRef = useRef<KhutbahAudioController | null>(null);
  const runIdRef = useRef(0);
  const stateRef = useRef({
    surahNumber,
    totalAyahs,
    reciterIdx,
    surahRepeat,
    ayahRepeat,
    continuousAll,
    playTranslation,
    language,
    serverUrl,
    ayahs,
  });

  stateRef.current = {
    surahNumber,
    totalAyahs,
    reciterIdx,
    surahRepeat,
    ayahRepeat,
    continuousAll,
    playTranslation,
    language,
    serverUrl,
    ayahs,
  };

  useEffect(() => {
    const ctrl = new KhutbahAudioController((snap) => {
      setIsLoading(snap.isLoading);
      if (!snap.isPlaying && !snap.isLoading) {
        // controlled by queue runner
      }
    });
    ctrlRef.current = ctrl;
    return () => {
      runIdRef.current += 1;
      ctrl.stop();
    };
  }, []);

  useEffect(() => {
    setCurrentAyah(1);
  }, [surahNumber]);

  const stopPlayback = () => {
    runIdRef.current += 1;
    ctrlRef.current?.stop();
    setIsPlaying(false);
    setIsLoading(false);
    onActiveAyahChange?.(null);
  };

  const startFromAyah = async (startAyah: number) => {
    if (!ctrlRef.current || totalAyahs <= 0) return;
    const myRun = ++runIdRef.current;
    setIsPlaying(true);

    let sRepeatLeft = stateRef.current.surahRepeat;
    let ayah = Math.max(1, Math.min(stateRef.current.totalAyahs, startAyah));

    while (myRun === runIdRef.current) {
      const cfg = stateRef.current;
      const reciter = QURAN_RECITERS[cfg.reciterIdx] || QURAN_RECITERS[0];
      setCurrentAyah(ayah);
      onActiveAyahChange?.(ayah);

      for (let r = 0; r < cfg.ayahRepeat; r++) {
        if (myRun !== runIdRef.current) return;
        const url = buildEveryAyahUrl(reciter.folder, cfg.surahNumber, ayah);
        const outcome = await ctrlRef.current.playRemoteUrl(url, `q_${cfg.surahNumber}_${ayah}`);
        if (myRun !== runIdRef.current || outcome === 'cancelled') return;
        if (outcome === 'error') {
          stopPlayback();
          return;
        }
      }

      // Optional spoken translation after Arabic recitation
      if (cfg.playTranslation && cfg.language !== 'ar') {
        const match = cfg.ayahs.find((a) => a.ayah === ayah);
        const trText = match?.translation || match?.en || '';
        if (trText && myRun === runIdRef.current) {
          const out = await ctrlRef.current.playClip(
            cfg.serverUrl,
            trText.slice(0, 520),
            cfg.language,
            `qt_${cfg.surahNumber}_${ayah}`
          );
          if (myRun !== runIdRef.current || out === 'cancelled') return;
        }
      }

      if (ayah < cfg.totalAyahs) {
        ayah += 1;
      } else if (sRepeatLeft > 1) {
        sRepeatLeft -= 1;
        ayah = 1;
      } else if (cfg.continuousAll && onChangeSurah && cfg.surahNumber < 114) {
        onChangeSurah(cfg.surahNumber + 1);
        break;
      } else {
        stopPlayback();
        break;
      }
    }
  };

  useEffect(() => {
    if (autoPlaySignal > 0) {
      startFromAyah(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlaySignal]);

  const togglePlay = () => {
    if (isPlaying) stopPlayback();
    else startFromAyah(currentAyah);
  };

  const skipAyah = (delta: number) => {
    const next = Math.max(1, Math.min(Math.max(1, totalAyahs), currentAyah + delta));
    setCurrentAyah(next);
    if (isPlaying) startFromAyah(next);
  };

  const skipSurah = (delta: number) => {
    if (!onChangeSurah) return;
    const next = Math.max(1, Math.min(114, surahNumber + delta));
    if (next !== surahNumber) {
      stopPlayback();
      onChangeSurah(next);
    }
  };

  const progress = totalAyahs > 0 ? Math.min(1, currentAyah / totalAyahs) : 0;
  const activeReciter = QURAN_RECITERS[reciterIdx] || QURAN_RECITERS[0];

  return (
    <View style={styles.wrap}>
      {/* Top grabber / expand toggle */}
      <TouchableOpacity style={styles.topStrip} onPress={() => setExpanded((e) => !e)} activeOpacity={0.85}>
        <View style={styles.handleBar} />
        <View style={styles.stripMeta}>
          <Text style={styles.stripTitle} numberOfLines={1}>
            {surahNumber}. {surahTitle}
          </Text>
          <Text style={styles.stripSub}>
            {activeReciter.name} • {currentAyah}/{totalAyahs} {t('library.ayahs')}
          </Text>
        </View>
        <Ionicons name={expanded ? 'chevron-down' : 'chevron-up'} size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      {/* Main Transport Row (inspired by reference QuranPlayer) */}
      <View style={styles.controlsRow}>
        <TouchableOpacity style={styles.ctrlBtn} onPress={() => skipSurah(-1)} disabled={!onChangeSurah || surahNumber <= 1}>
          <Ionicons name="play-skip-back" size={18} color={onChangeSurah && surahNumber > 1 ? COLORS.text : COLORS.textSubtle} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.ctrlBtn} onPress={() => skipAyah(-1)}>
          <Ionicons name="play-back" size={18} color={COLORS.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.mainPlayBtn} onPress={togglePlay} activeOpacity={0.85}>
          {isLoading ? (
            <ActivityIndicator size="small" color={COLORS.onAccent} />
          ) : (
            <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color={COLORS.onAccent} style={!isPlaying ? { marginLeft: 2 } : undefined} />
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.ctrlBtn} onPress={() => skipAyah(1)}>
          <Ionicons name="play-forward" size={18} color={COLORS.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.ctrlBtn} onPress={() => skipSurah(1)} disabled={!onChangeSurah || surahNumber >= 114}>
          <Ionicons name="play-skip-forward" size={18} color={onChangeSurah && surahNumber < 114 ? COLORS.text : COLORS.textSubtle} />
        </TouchableOpacity>
      </View>

      {/* Ayah Progress Line */}
      <View style={styles.progressRow}>
        <Text style={styles.progNum}>{currentAyah}</Text>
        <View style={styles.progTrack}>
          <View style={[styles.progFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <Text style={styles.progNum}>{totalAyahs}</Text>
      </View>

      {/* Expandable Repeat + Reciter + Translation Audio Sheet */}
      {expanded && (
        <View style={styles.expandedBox}>
          <View style={styles.repeatRow}>
            <TouchableOpacity
              style={styles.repeatPill}
              onPress={() => setSurahRepeat((n) => (n >= 5 ? 1 : n + 1))}
            >
              <Text style={styles.repeatLabel}>{t('library.surahRepeat')}</Text>
              <Text style={styles.repeatVal}>{surahRepeat}×</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeToggle, continuousAll && styles.modeToggleActive]}
              onPress={() => setContinuousAll((v) => !v)}
            >
              <Ionicons name="repeat" size={15} color={continuousAll ? COLORS.onAccent : COLORS.text} />
              <Text style={[styles.modeToggleText, continuousAll && { color: COLORS.onAccent }]}>
                {continuousAll ? t('library.repeatAll') : t('library.repeatOne')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.repeatPill}
              onPress={() => setAyahRepeat((n) => (n >= 5 ? 1 : n + 1))}
            >
              <Text style={styles.repeatLabel}>{t('library.ayahRepeat')}</Text>
              <Text style={styles.repeatVal}>{ayahRepeat}×</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionMini}>{t('library.reciterLabel')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reciterList}>
            {QURAN_RECITERS.map((rec, idx) => (
              <TouchableOpacity
                key={rec.id}
                style={[styles.reciterChip, reciterIdx === idx && styles.reciterChipActive]}
                onPress={() => {
                  setReciterIdx(idx);
                  if (isPlaying) setTimeout(() => startFromAyah(currentAyah), 40);
                }}
              >
                <Text style={[styles.reciterText, reciterIdx === idx && { color: COLORS.onAccent }]}>
                  {rec.name}
                </Text>
                <Ionicons
                  name={reciterIdx === idx ? 'checkmark-circle' : 'ellipse-outline'}
                  size={14}
                  color={reciterIdx === idx ? COLORS.onAccent : COLORS.textMuted}
                />
              </TouchableOpacity>
            ))}
          </ScrollView>

          {language !== 'ar' && ayahs.length > 0 && (
            <TouchableOpacity
              style={[styles.trRow, playTranslation && styles.trRowActive]}
              onPress={() => setPlayTranslation((v) => !v)}
            >
              <Ionicons
                name={playTranslation ? 'checkbox' : 'square-outline'}
                size={19}
                color={playTranslation ? COLORS.emeraldLight : COLORS.textMuted}
              />
              <Text style={styles.trText}>{t('library.translationAudio')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const makeStyles = (COLORS: Palette) =>
  StyleSheet.create({
    wrap: {
      backgroundColor: COLORS.surface,
      borderTopWidth: 2,
      borderTopColor: COLORS.emerald,
      paddingHorizontal: 14,
      paddingTop: 6,
      paddingBottom: 12,
      shadowColor: COLORS.shadow,
      shadowOpacity: 0.25,
      shadowOffset: { width: 0, height: -4 },
      shadowRadius: 12,
      elevation: 8,
    },
    topStrip: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 4,
    },
    handleBar: {
      position: 'absolute',
      top: 0,
      left: '44%',
      width: 36,
      height: 3.5,
      borderRadius: 2,
      backgroundColor: COLORS.fillStrong,
    },
    stripMeta: { flex: 1, paddingTop: 4 },
    stripTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
    stripSub: { fontSize: 11, color: COLORS.textMuted },
    controlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 18,
      marginTop: 6,
    },
    ctrlBtn: { padding: 6 },
    mainPlayBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: COLORS.emerald,
      alignItems: 'center',
      justifyContent: 'center',
    },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
    progNum: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted, minWidth: 22, textAlign: 'center' },
    progTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: COLORS.fillStrong, overflow: 'hidden' },
    progFill: { height: 4, borderRadius: 2, backgroundColor: COLORS.emerald },
    expandedBox: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border, gap: 10 },
    repeatRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    repeatPill: {
      flex: 1,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 10,
      paddingVertical: 6,
      paddingHorizontal: 10,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    repeatLabel: { fontSize: 10.5, fontWeight: '700', color: COLORS.textMuted },
    repeatVal: { fontSize: 12.5, fontWeight: '800', color: COLORS.text },
    modeToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    modeToggleActive: { backgroundColor: COLORS.emerald, borderColor: COLORS.emerald },
    modeToggleText: { fontSize: 11.5, fontWeight: '800', color: COLORS.text },
    sectionMini: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted },
    reciterList: { gap: 7 },
    reciterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 6,
    },
    reciterChipActive: { backgroundColor: COLORS.emerald, borderColor: COLORS.emerald },
    reciterText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
    trRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    trRowActive: { borderColor: COLORS.emerald, backgroundColor: COLORS.emeraldMuted },
    trText: { fontSize: 12.5, fontWeight: '700', color: COLORS.text },
  });
