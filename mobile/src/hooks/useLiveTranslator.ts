import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioStream,
  type AudioStreamBuffer,
} from 'expo-audio';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  closePersonalLive,
  sendPersonalTrialHeartbeat,
  startPersonalLive,
  translateLiveText,
} from '../services/liveApi';
import { convertBufferTo16kInt16, FrameAccumulator } from '../services/pcm';
import { postPersonalTranscribeClip } from '../services/api';
import { normalizeServerUrl } from '../utils/qrParser';
import type { TranscriptSegment } from '../types/session';
import { useLiveSession } from './useLiveSession';

export type LivePhase = 'idle' | 'starting' | 'listening' | 'reconnecting' | 'stopping' | 'error';

interface UseLiveTranslatorOptions {
  serverUrl: string;
  deviceId: string;
  sourceLang: string;
  targetLang: string;
  demo?: boolean;
}

const RING_MAX_FRAMES = 30; // ~3 seconds at 100ms per frame
const FALLBACK_TIMEOUT_MS = 3500;
const FALLBACK_CLIP_MS = 3200;

export function useLiveTranslator({
  serverUrl,
  deviceId,
  sourceLang,
  targetLang,
  demo = false,
}: UseLiveTranslatorOptions) {
  const [phase, setPhase] = useState<LivePhase>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState<'mic_denied' | 'mic_blocked' | 'network' | 'demo_limit' | ''>('');
  const [usingFallback, setUsingFallback] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [historyCards, setHistoryCards] = useState<TranscriptSegment[]>([]);
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [retroBusy, setRetroBusy] = useState(false);

  const sessionIdRef = useRef('');
  const tokenRef = useRef('');
  const liveSegmentsRef = useRef<TranscriptSegment[]>([]);
  const pubWsRef = useRef<WebSocket | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const trialBeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackLoopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backgroundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const phaseRef = useRef<LivePhase>('idle');
  const sourceLangRef = useRef(sourceLang);
  const targetLangRef = useRef(targetLang);
  const ringRef = useRef<ArrayBuffer[]>([]);
  const accumulatorRef = useRef(new FrameAccumulator(1600));
  const gotFirstBufferRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const fallbackActiveRef = useRef(false);
  const unmountedRef = useRef(false);

  phaseRef.current = phase;
  sourceLangRef.current = sourceLang;
  targetLangRef.current = targetLang;

  // Attendee socket reusing the exact same Soniox streaming display pipeline as Mosque broadcasts
  const liveSession = useLiveSession({
    sessionId: activeSessionId,
    serverUrl,
    language: targetLang,
  });

  liveSegmentsRef.current = liveSession.segments;

  const fallbackRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const sendBinaryFrame = useCallback((buf: ArrayBuffer) => {
    const ws = pubWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      // Backpressure guard: skip if send buffer exceeds 512 KB
      if ((ws as any).bufferedAmount > 512 * 1024) return;
      try {
        ws.send(buf);
      } catch {}
    } else {
      ringRef.current.push(buf);
      if (ringRef.current.length > RING_MAX_FRAMES) {
        ringRef.current.shift();
      }
    }
  }, []);

  const handleAudioBuffer = useCallback(
    (buffer: AudioStreamBuffer) => {
      if (phaseRef.current !== 'listening' && phaseRef.current !== 'starting' && phaseRef.current !== 'reconnecting') {
        return;
      }
      gotFirstBufferRef.current = true;
      if (fallbackCheckTimerRef.current) {
        clearTimeout(fallbackCheckTimerRef.current);
        fallbackCheckTimerRef.current = null;
      }
      try {
        const pcm16 = convertBufferTo16kInt16(
          buffer.data,
          buffer.sampleRate || 16000,
          buffer.channels || 1,
          'int16'
        );
        const frames = accumulatorRef.current.push(pcm16);
        for (const frame of frames) {
          const slice = frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength) as ArrayBuffer;
          sendBinaryFrame(slice);
        }
        if (phaseRef.current === 'starting' && pubWsRef.current?.readyState === WebSocket.OPEN) {
          setPhase('listening');
        }
      } catch {}
    },
    [sendBinaryFrame]
  );

  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: 'int16',
    onBuffer: handleAudioBuffer,
  });

  const clearTimers = () => {
    if (heartbeatTimerRef.current) { clearInterval(heartbeatTimerRef.current); heartbeatTimerRef.current = null; }
    if (trialBeatRef.current) { clearInterval(trialBeatRef.current); trialBeatRef.current = null; }
    if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null; }
    if (fallbackCheckTimerRef.current) { clearTimeout(fallbackCheckTimerRef.current); fallbackCheckTimerRef.current = null; }
    if (fallbackLoopTimerRef.current) { clearTimeout(fallbackLoopTimerRef.current); fallbackLoopTimerRef.current = null; }
    if (backgroundTimerRef.current) { clearTimeout(backgroundTimerRef.current); backgroundTimerRef.current = null; }
  };

  const stopInternal = useCallback(
    async (nextPhase: LivePhase = 'idle') => {
      fallbackActiveRef.current = false;
      clearTimers();

      if (Platform.OS !== 'web') {
        try {
          if (stream && stream.isStreaming) {
            stream.stop();
          }
        } catch {}
        try {
          if (fallbackRecorder.isRecording) {
            await fallbackRecorder.stop().catch(() => {});
          }
        } catch {}
      }

      const sid = sessionIdRef.current;
      const tok = tokenRef.current;
      const ws = pubWsRef.current;
      pubWsRef.current = null;

      // Persist finalized Soniox cards from this mic run into historyCards before clearing activeSessionId
      if (sid && liveSegmentsRef.current.length > 0) {
        const snapshot = liveSegmentsRef.current.map((seg) => ({
          ...seg,
          key: seg.key.startsWith(`${sid}_`) ? seg.key : `${sid}_${seg.key}`,
        }));
        setHistoryCards((prev) => {
          const seen = new Set(prev.map((c) => c.key));
          const additions = snapshot.filter((s) => !seen.has(s.key));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      }

      if (ws) {
        try {
          if (ws.readyState === WebSocket.OPEN && sid) {
            ws.send(JSON.stringify({ type: 'MIC_OFF', sessionId: sid, token: tok }));
          }
          ws.onclose = null;
          ws.close();
        } catch {}
      }

      if (sid && tok) {
        closePersonalLive(serverUrl, sid, tok).catch(() => {});
      }

      sessionIdRef.current = '';
      tokenRef.current = '';
      ringRef.current = [];
      accumulatorRef.current.reset();
      setActiveSessionId('');
      setUsingFallback(false);

      try {
        deactivateKeepAwake('noorpath-live-translate');
      } catch {}
      if (Platform.OS !== 'web') {
        setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      }

      if (!unmountedRef.current) {
        setPhase(nextPhase);
      }
    },
    [fallbackRecorder, serverUrl, stream]
  );

  const runFallbackClipLoop = useCallback(async () => {
    if (!fallbackActiveRef.current || unmountedRef.current) return;
    try {
      await fallbackRecorder.prepareToRecordAsync();
      fallbackRecorder.record();
      fallbackLoopTimerRef.current = setTimeout(async () => {
        if (!fallbackActiveRef.current || unmountedRef.current) return;
        try {
          await fallbackRecorder.stop();
          const uri = fallbackRecorder.uri;
          if (uri) {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { File } = require('expo-file-system');
            const f = new File(uri);
            const b64 = await f.base64();
            try { f.delete(); } catch {}
            if (b64) {
              const res = await postPersonalTranscribeClip(serverUrl, {
                deviceId,
                sourceLang: sourceLangRef.current,
                targetLang: targetLangRef.current,
                audioBase64: b64,
                mimeType: Platform.OS === 'android' ? 'audio/mp4' : 'audio/m4a',
              });
              if (res.transcript || res.translation) {
                setHistoryCards((prev) => [
                  ...prev,
                  {
                    key: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                    arabic: res.transcript || '',
                    text: res.translation || '',
                    translations: { [targetLangRef.current]: res.translation || '' },
                    reference: res.reference || null,
                    order: Date.now(),
                    timestamp: Date.now(),
                  },
                ]);
              }
            }
          }
        } catch {}
        if (fallbackActiveRef.current) runFallbackClipLoop();
      }, FALLBACK_CLIP_MS);
    } catch {
      fallbackActiveRef.current = false;
      setErrorMsg('Could not capture microphone audio on this device.');
      setPhase('error');
    }
  }, [deviceId, fallbackRecorder, serverUrl]);

  const startPublisherSocket = useCallback(
    (sessionId: string, token: string) => {
      const base = normalizeServerUrl(serverUrl).replace(/^http/i, 'ws');
      const wsUrl = `${base}/ws?session=${encodeURIComponent(sessionId)}&role=admin&token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      pubWsRef.current = ws;

      ws.onopen = () => {
        if (pubWsRef.current !== ws) return;
        reconnectAttemptsRef.current = 0;
        try {
          ws.send(JSON.stringify({ type: 'JOIN_ROOM', sessionId, role: 'admin', token }));
          ws.send(JSON.stringify({ type: 'SET_SOURCE_LANGUAGE', sessionId, sourceLang: sourceLangRef.current, token }));
        } catch {}

        // Flush buffered audio frames captured during reconnect
        while (ringRef.current.length > 0) {
          const frame = ringRef.current.shift();
          if (frame) {
            try { ws.send(frame); } catch {}
          }
        }

        if (gotFirstBufferRef.current) {
          setPhase('listening');
        }
      };

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(String(ev.data || '{}'));
          if (data.type === 'SESSION_LIMIT') {
            setErrorCode('demo_limit');
            setErrorMsg(data.reason === 'demo' ? 'Voice preview finished (35s limit).' : 'Session limit reached.');
            stopInternal('idle');
            return;
          }
          if (data.type === 'SESSION_NOT_FOUND') {
            // Re-create live session transparently if reaped
            if (phaseRef.current === 'listening' || phaseRef.current === 'reconnecting') {
              startPersonalLive(serverUrl, {
                deviceId,
                sourceLang: sourceLangRef.current,
                targetLang: targetLangRef.current,
                demo,
              })
                .then((fresh) => {
                  if (phaseRef.current === 'idle' || phaseRef.current === 'stopping') return;
                  sessionIdRef.current = fresh.sessionId;
                  tokenRef.current = fresh.token;
                  setActiveSessionId(fresh.sessionId);
                  startPublisherSocket(fresh.sessionId, fresh.token);
                })
                .catch(() => {});
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        if (pubWsRef.current !== ws) return;
        if (phaseRef.current !== 'listening' && phaseRef.current !== 'reconnecting' && phaseRef.current !== 'starting') {
          return;
        }
        if (reconnectAttemptsRef.current >= 10) {
          setErrorCode('network');
          setErrorMsg('Live connection lost. Tap Start Mic to reconnect.');
          stopInternal('error');
          return;
        }
        setPhase('reconnecting');
        const delay = Math.min(3000, 400 * Math.pow(2, Math.min(reconnectAttemptsRef.current, 3)));
        reconnectAttemptsRef.current += 1;
        reconnectTimerRef.current = setTimeout(() => {
          if (sessionIdRef.current && tokenRef.current) {
            startPublisherSocket(sessionIdRef.current, tokenRef.current);
          }
        }, delay);
      };

      ws.onerror = () => {};
    },
    [demo, deviceId, serverUrl, stopInternal]
  );

  const start = useCallback(async () => {
    if (phaseRef.current === 'starting' || phaseRef.current === 'listening') return;
    setErrorMsg('');
    setErrorCode('');
    setUsingFallback(false);
    gotFirstBufferRef.current = false;
    ringRef.current = [];
    accumulatorRef.current.reset();

    if (Platform.OS === 'web') {
      setErrorMsg('Live streaming microphone works on Android & iOS. Use Type to Translate below on web.');
      setPhase('error');
      return;
    }

    setPhase('starting');
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setErrorCode(perm.canAskAgain === false ? 'mic_blocked' : 'mic_denied');
        setErrorMsg('Microphone permission is required for real-time translation.');
        setPhase('error');
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      const session = await startPersonalLive(serverUrl, {
        deviceId,
        sourceLang: sourceLangRef.current,
        targetLang: targetLangRef.current,
        demo,
      });

      sessionIdRef.current = session.sessionId;
      tokenRef.current = session.token;
      setActiveSessionId(session.sessionId);

      startPublisherSocket(session.sessionId, session.token);

      heartbeatTimerRef.current = setInterval(() => {
        const ws = pubWsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN && sessionIdRef.current) {
          try {
            ws.send(JSON.stringify({ type: 'PUBLISHER_HEARTBEAT', sessionId: sessionIdRef.current }));
          } catch {}
        }
      }, 3000);

      trialBeatRef.current = setInterval(() => {
        if (sessionIdRef.current && tokenRef.current) {
          sendPersonalTrialHeartbeat(serverUrl, sessionIdRef.current, tokenRef.current);
        }
      }, 15000);

      activateKeepAwakeAsync('noorpath-live-translate').catch(() => {});

      try {
        await stream.start();
        setPhase('listening');
        // Fallback safety net: if device never emits PCM buffers within 3.5s, fall back to clip mode
        fallbackCheckTimerRef.current = setTimeout(() => {
          if (!gotFirstBufferRef.current && phaseRef.current === 'listening') {
            try { stream.stop(); } catch {}
            setUsingFallback(true);
            fallbackActiveRef.current = true;
            runFallbackClipLoop();
          }
        }, FALLBACK_TIMEOUT_MS);
      } catch {
        // Device rejected raw AudioStream — fall back transparently to clip mode
        setUsingFallback(true);
        fallbackActiveRef.current = true;
        setPhase('listening');
        runFallbackClipLoop();
      }
    } catch (err) {
      setErrorCode('network');
      setErrorMsg(err instanceof Error ? err.message : 'Could not start live translation.');
      await stopInternal('error');
    }
  }, [demo, deviceId, runFallbackClipLoop, serverUrl, startPublisherSocket, stopInternal, stream]);

  const stop = useCallback(async () => {
    setPhase('stopping');
    await stopInternal('idle');
  }, [stopInternal]);

  // Apply input language change live (no restart needed)
  useEffect(() => {
    const ws = pubWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && sessionIdRef.current) {
      try {
        ws.send(
          JSON.stringify({
            type: 'SET_SOURCE_LANGUAGE',
            sessionId: sessionIdRef.current,
            sourceLang,
            token: tokenRef.current,
          })
        );
      } catch {}
    }
  }, [sourceLang]);

  // Apply output language change live + retro-translate history cards without translation
  useEffect(() => {
    if (activeSessionId) {
      liveSession.changeLanguage(targetLang);
    }
    const missing = historyCards
      .filter((s) => (s.arabic || s.text) && !s.translations?.[targetLang])
      .slice(-12);
    if (missing.length === 0) return;

    let cancelled = false;
    setRetroBusy(true);
    (async () => {
      await Promise.all(
        missing.map(async (seg) => {
          const sourceText = (seg.arabic || seg.text || '').trim();
          if (!sourceText) return;
          try {
            const res = await translateLiveText(serverUrl, {
              text: sourceText,
              sourceLang: 'auto',
              targetLang,
              refine: false,
            });
            if (!cancelled && res.translation) {
              setHistoryCards((prev) =>
                prev.map((c) =>
                  c.key === seg.key
                    ? { ...c, translations: { ...(c.translations || {}), [targetLang]: res.translation } }
                    : c
                )
              );
            }
          } catch {}
        })
      );
      if (!cancelled) setRetroBusy(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [targetLang, activeSessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle Android background auto-stop after 20s (OS kills mic without foreground service)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (Platform.OS !== 'android') return;
      if (state === 'background' && phaseRef.current === 'listening') {
        backgroundTimerRef.current = setTimeout(() => {
          if (phaseRef.current === 'listening') {
            stopInternal('idle');
          }
        }, 20000);
      } else if (state === 'active' && backgroundTimerRef.current) {
        clearTimeout(backgroundTimerRef.current);
        backgroundTimerRef.current = null;
      }
    });
    return () => sub.remove();
  }, [stopInternal]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopInternal('idle');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addManualCard = useCallback((card: { original: string; translation: string; targetLang: string; reference?: TranscriptSegment['reference'] }) => {
    setHistoryCards((prev) => [
      ...prev,
      {
        key: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        arabic: card.original,
        text: card.translation,
        translations: { [card.targetLang]: card.translation },
        reference: card.reference || null,
        order: Date.now(),
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const clearCards = useCallback(() => {
    setHistoryCards([]);
    setDetectedLang(null);
  }, []);

  // Chronological stream (#1, #2, #3...) matching public/join.html
  const allCards = [...historyCards, ...liveSession.segments];

  return {
    phase,
    errorMsg,
    errorCode,
    usingFallback,
    retroBusy,
    detectedLang,
    cards: allCards,
    liveText: liveSession.liveText,
    liveOriginalText: liveSession.liveOriginalText,
    connectionState: liveSession.connectionState,
    start,
    stop,
    addManualCard,
    clearCards,
  };
}
