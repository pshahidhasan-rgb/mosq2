import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { UpgradeBannerModal } from '../../src/components/UpgradeBannerModal';
import { getLocalizedRefLabel } from '../../src/constants/languages';
import { COLORS } from '../../src/constants/theme';
import { useApp } from '../../src/context/AppContext';
import { type ApiQuotaError, postPersonalTranscribeClip } from '../../src/services/api';
import type { ScriptureReference } from '../../src/types/session';

interface LiveClipCard {
  id: string;
  transcript: string;
  translation: string;
  reference: ScriptureReference | null;
}

const CHUNK_MS = 8000;

export default function PersonalTranslatorScreen() {
  const router = useRouter();
  const { deviceId, preferences, entitlement, setEntitlementLocal } = useApp();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isListening, setIsListening] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [cards, setCards] = useState<LiveClipCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [upgradeMsg, setUpgradeMsg] = useState('');

  const listeningRef = useRef(false);
  const cycleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clipStartAtRef = useRef(0);

  useEffect(() => {
    return () => {
      listeningRef.current = false;
      if (cycleTimerRef.current) clearTimeout(cycleTimerRef.current);
      if (Platform.OS !== 'web') {
        try {
          if (recorder.isRecording) recorder.stop().catch(() => {});
        } catch {}
        setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const translateClip = async (payload: {
    textOverride?: string;
    audioBase64?: string;
    mimeType?: string;
    durationMinutes?: number;
  }) => {
    setBusy(true);
    setStatusNote('');
    try {
      const res = await postPersonalTranscribeClip(preferences.serverUrl, {
        deviceId,
        sourceLang: 'auto',
        targetLang: preferences.language,
        durationMinutes: payload.durationMinutes || 0.15,
        textOverride: payload.textOverride,
        audioBase64: payload.audioBase64,
        mimeType: payload.mimeType,
      });
      if (res.entitlement) setEntitlementLocal(res.entitlement);
      if (res.requiresGeminiKey) {
        setStatusNote(
          'Add GEMINI_API_KEY in backend .env to enable live phone-mic audio transcription. You can paste Arabic/speech text below anytime.'
        );
        return false;
      }
      if (res.transcript || res.translation) {
        setCards((prev) => [
          {
            id: `clip_${Date.now()}`,
            transcript: res.transcript,
            translation: res.translation,
            reference: res.reference,
          },
          ...prev,
        ]);
        if (payload.textOverride) setTextInput('');
      }
      return true;
    } catch (err) {
      const qErr = err as ApiQuotaError;
      if (qErr.entitlement) setEntitlementLocal(qErr.entitlement);
      if (qErr.quotaExceeded) {
        setUpgradeMsg(qErr.message);
        listeningRef.current = false;
        setIsListening(false);
      } else {
        setStatusNote('Translation clip failed. Check connection and try again.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const stopAndUploadChunk = async (continueLoop: boolean) => {
    if (cycleTimerRef.current) {
      clearTimeout(cycleTimerRef.current);
      cycleTimerRef.current = null;
    }
    try {
      await recorder.stop();
      const uri = recorder.uri;
      const elapsedMin = Math.max(0.05, Math.min(2, (Date.now() - clipStartAtRef.current) / 60000));
      if (uri) {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { File } = require('expo-file-system');
        const audioFile = new File(uri);
        const audioBase64 = await audioFile.base64();
        try {
          audioFile.delete();
        } catch {}
        if (audioBase64) {
          const ok = await translateClip({
            audioBase64,
            mimeType: Platform.OS === 'android' ? 'audio/mp4' : 'audio/m4a',
            durationMinutes: elapsedMin,
          });
          if (!ok) {
            listeningRef.current = false;
            setIsListening(false);
            setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
            return;
          }
        }
      }
    } catch {
      setStatusNote('Could not capture audio clip. Please try again.');
      listeningRef.current = false;
      setIsListening(false);
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      return;
    }

    if (continueLoop && listeningRef.current) {
      try {
        await recorder.prepareToRecordAsync();
        clipStartAtRef.current = Date.now();
        recorder.record();
        cycleTimerRef.current = setTimeout(() => {
          if (listeningRef.current) stopAndUploadChunk(true);
        }, CHUNK_MS);
      } catch {
        listeningRef.current = false;
        setIsListening(false);
        setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
        setStatusNote('Microphone cycle paused. Tap Start Listening to resume.');
      }
    } else {
      listeningRef.current = false;
      setIsListening(false);
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  };

  const handleToggleListening = async () => {
    if (Platform.OS === 'web') {
      setStatusNote(
        'Live phone mic capture runs natively inside Expo Go / iOS / Android. Test translation & Quran detection using the speech box below!'
      );
      return;
    }

    if (isListening) {
      await stopAndUploadChunk(false);
      return;
    }

    setStatusNote('');
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setStatusNote('Microphone permission denied. Enable microphone access in Settings to translate live.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      clipStartAtRef.current = Date.now();
      recorder.record();
      listeningRef.current = true;
      setIsListening(true);
      setStatusNote('Listening via microphone… auto-translating every 8 seconds.');
      cycleTimerRef.current = setTimeout(() => {
        if (listeningRef.current) stopAndUploadChunk(true);
      }, CHUNK_MS);
    } catch {
      listeningRef.current = false;
      setIsListening(false);
      setStatusNote('Could not start microphone recording on this device.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Tarjam Anywhere</Text>
          <Text style={styles.sub}>
            {entitlement.remaining.personalMinutesMonth} mins left this month ({entitlement.isPro ? 'Pro' : 'Free Trial'})
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.heroCard, isListening && styles.heroCardRecording]}>
          <View style={[styles.micCircle, isListening && styles.micCircleRecording]}>
            <Ionicons name={isListening ? 'stop' : 'mic'} size={32} color={isListening ? '#fff' : COLORS.bg} />
          </View>
          <Text style={styles.heroTitle}>
            {isListening ? 'Listening Live…' : 'Translate Any Mosque or Lecture'}
          </Text>
          <Text style={styles.heroSub}>
            Even when a mosque does not run NoorPath TV, listen directly through your phone microphone with real-time scripture detection.
          </Text>
          <TouchableOpacity
            style={[styles.micBtn, isListening && styles.micBtnRecording]}
            onPress={handleToggleListening}
            disabled={busy && !isListening}
          >
            <Ionicons name={isListening ? 'stop-circle' : 'radio'} size={18} color={isListening ? '#fff' : COLORS.bg} />
            <Text style={[styles.micBtnText, isListening && { color: '#fff' }]}>
              {isListening ? 'Stop & Translate Clip' : 'Start Listening Mode'}
            </Text>
          </TouchableOpacity>
        </View>

        {!!statusNote && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={17} color={COLORS.goldLight} />
            <Text style={styles.noteText}>{statusNote}</Text>
          </View>
        )}

        <View style={styles.testCard}>
          <Text style={styles.label}>Translate Spoken Phrase / Paste Sermon Snippet</Text>
          <TextInput
            style={styles.input}
            multiline
            placeholder="e.g. الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين"
            placeholderTextColor={COLORS.textSubtle}
            value={textInput}
            onChangeText={setTextInput}
          />
          <TouchableOpacity
            style={[styles.translateBtn, (!textInput.trim() || busy) && { opacity: 0.5 }]}
            disabled={!textInput.trim() || busy}
            onPress={() => translateClip({ textOverride: textInput.trim() })}
          >
            {busy ? (
              <ActivityIndicator size="small" color={COLORS.bg} />
            ) : (
              <Text style={styles.translateBtnText}>Translate & Detect Scripture</Text>
            )}
          </TouchableOpacity>
        </View>

        {cards.map((c) => {
          const refLabel = c.reference ? getLocalizedRefLabel(c.reference, preferences.language) : '';
          return (
            <View key={c.id} style={styles.clipCard}>
              <Text style={styles.clipTr}>{c.translation}</Text>
              <Text style={styles.clipOrig}>{c.transcript}</Text>
              {!!refLabel && (
                <View style={styles.refPill}>
                  <Text style={styles.refPillText}>{refLabel}</Text>
                </View>
              )}
            </View>
          );
        })}
        </ScrollView>
      </KeyboardAvoidingView>

      <UpgradeBannerModal
        visible={Boolean(upgradeMsg)}
        message={upgradeMsg}
        onClose={() => setUpgradeMsg('')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16.5, fontWeight: '800', color: COLORS.text },
  sub: { fontSize: 11.5, color: COLORS.textMuted },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  heroCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  heroCardRecording: {
    borderColor: COLORS.danger,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  micCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.emerald, alignItems: 'center', justifyContent: 'center' },
  micCircleRecording: { backgroundColor: COLORS.danger },
  heroTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  heroSub: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 19 },
  micBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.emerald,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 11,
    marginTop: 4,
  },
  micBtnRecording: { backgroundColor: COLORS.danger },
  micBtnText: { color: COLORS.bg, fontWeight: '800', fontSize: 14 },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.goldMuted,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.4)',
    borderRadius: 12,
    padding: 11,
  },
  noteText: { flex: 1, fontSize: 12.5, color: COLORS.goldLight, lineHeight: 18 },
  testCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 11,
    color: COLORS.text,
    fontSize: 14,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  translateBtn: { backgroundColor: COLORS.emerald, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  translateBtnText: { color: COLORS.bg, fontWeight: '800', fontSize: 14 },
  clipCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  clipTr: { fontSize: 15, fontWeight: '600', color: COLORS.text, lineHeight: 22 },
  clipOrig: { fontSize: 15, color: COLORS.textMuted, textAlign: 'right', writingDirection: 'rtl' },
  refPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.goldMuted,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  refPillText: { fontSize: 11.5, fontWeight: '800', color: COLORS.goldLight },
});
