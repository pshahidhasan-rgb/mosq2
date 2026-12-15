import { useCallback, useEffect, useRef, useState } from 'react';
import { KhutbahAudioController } from '../services/ttsPlayer';
import type { TranscriptSegment } from '../types/session';
import { pickSegmentText } from '../utils/segmentHelpers';

interface UseKhutbahAudioOptions {
  segments: TranscriptSegment[];
  language: string;
  serverUrl: string;
}

export function useKhutbahAudio({ segments, language, serverUrl }: UseKhutbahAudioOptions) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const controllerRef = useRef<KhutbahAudioController | null>(null);
  const queueRunIdRef = useRef(0);
  const segmentsRef = useRef(segments);
  const languageRef = useRef(language);
  const serverUrlRef = useRef(serverUrl);
  const isPlayingRef = useRef(isPlaying);

  segmentsRef.current = segments;
  languageRef.current = language;
  serverUrlRef.current = serverUrl;
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    const ctrl = new KhutbahAudioController((snap) => {
      setIsPlaying(snap.isPlaying);
      setIsLoading(snap.isLoading);
      setSpeakingKey(snap.activeKey);
    });
    controllerRef.current = ctrl;
    return () => {
      queueRunIdRef.current += 1;
      ctrl.stop();
    };
  }, []);

  const stop = useCallback(() => {
    queueRunIdRef.current += 1;
    controllerRef.current?.stop();
    setIsPlaying(false);
    setIsLoading(false);
    setSpeakingKey(null);
  }, []);

  // If language switches while playing, stop & cleanly restart from the active/selected card in the new language
  useEffect(() => {
    if (!isPlayingRef.current) return;
    const resumeKey = speakingKey || selectedKey;
    stop();
    if (resumeKey) {
      const idx = segmentsRef.current.findIndex((s) => s.key === resumeKey);
      if (idx >= 0) {
        // Trigger restart on next tick after controller reset
        setTimeout(() => {
          playFromIndex(idx);
        }, 60);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const playSingle = useCallback(
    async (segmentKey: string) => {
      const seg = segmentsRef.current.find((s) => s.key === segmentKey);
      if (!seg) return;
      const text = pickSegmentText(seg, languageRef.current);
      if (!text) return;

      const runId = ++queueRunIdRef.current;
      const outcome = await controllerRef.current?.playClip(
        serverUrlRef.current,
        text,
        languageRef.current,
        segmentKey
      );
      if (runId === queueRunIdRef.current && outcome !== 'cancelled') {
        stop();
      }
    },
    [stop]
  );

  const playFromIndex = useCallback(
    async (startIdx: number) => {
      if (!controllerRef.current) return;
      const runId = ++queueRunIdRef.current;
      let idx = Math.max(0, startIdx);

      while (runId === queueRunIdRef.current) {
        const list = segmentsRef.current;
        if (idx >= list.length) {
          // Wait briefly in case live cards arrive; finish cleanly if user stops
          await new Promise((r) => setTimeout(r, 900));
          if (runId !== queueRunIdRef.current) break;
          if (idx >= segmentsRef.current.length) {
            // Re-check once more, then stop cleanly if no new card yet (live sermon finished / paused)
            await new Promise((r) => setTimeout(r, 900));
            if (runId !== queueRunIdRef.current || idx >= segmentsRef.current.length) {
              if (runId === queueRunIdRef.current) {
                stop();
              }
              break;
            }
          }
          continue;
        }

        const seg = list[idx];
        const text = pickSegmentText(seg, languageRef.current);
        if (!text) {
          idx += 1;
          continue;
        }

        const outcome = await controllerRef.current.playClip(
          serverUrlRef.current,
          text,
          languageRef.current,
          seg.key
        );

        if (runId !== queueRunIdRef.current || outcome === 'cancelled') {
          break;
        }
        if (outcome === 'error') {
          stop();
          break;
        }
        idx += 1;
      }
    },
    [stop]
  );

  const togglePlayAll = useCallback(() => {
    if (isPlaying) {
      stop();
      return;
    }
    const list = segmentsRef.current;
    if (list.length === 0) return;

    let startIdx = 0;
    if (selectedKey) {
      const found = list.findIndex((s) => s.key === selectedKey);
      if (found >= 0) startIdx = found;
    }
    playFromIndex(startIdx);
  }, [isPlaying, playFromIndex, selectedKey, stop]);

  const selectCard = useCallback((key: string) => {
    setSelectedKey((prev) => (prev === key ? null : key));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedKey(null);
  }, []);

  const selectedCardNumber = selectedKey
    ? (() => {
        const idx = segments.findIndex((s) => s.key === selectedKey);
        return idx >= 0 ? idx + 1 : null;
      })()
    : null;

  const currentCardNumber = speakingKey
    ? (() => {
        const idx = segments.findIndex((s) => s.key === speakingKey);
        return idx >= 0 ? idx + 1 : null;
      })()
    : null;

  return {
    selectedKey,
    speakingKey,
    isPlaying,
    isLoading,
    selectedCardNumber,
    currentCardNumber,
    selectCard,
    clearSelection,
    togglePlayAll,
    playSingle,
    stop,
  };
}
