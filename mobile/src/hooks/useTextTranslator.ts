import { useCallback, useEffect, useRef, useState } from 'react';
import { translateLiveText } from '../services/liveApi';
import type { ScriptureReference } from '../types/session';

export interface LiveTextResult {
  translation: string;
  detectedLang: string | null;
  quality: 'fast' | 'refined';
  reference: ScriptureReference | null;
}

export function useTextTranslator({
  serverUrl,
  sourceLang,
  targetLang,
}: {
  serverUrl: string;
  sourceLang: string;
  targetLang: string;
}) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<LiveTextResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState('');

  const reqIdRef = useRef(0);
  const fastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const clearTimers = () => {
    if (fastTimerRef.current) clearTimeout(fastTimerRef.current);
    if (refineTimerRef.current) clearTimeout(refineTimerRef.current);
    fastTimerRef.current = null;
    refineTimerRef.current = null;
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch {}
      abortRef.current = null;
    }
  };

  useEffect(() => {
    clearTimers();
    const clean = text.trim();
    if (!clean) {
      setResult(null);
      setLoading(false);
      setRefining(false);
      setError('');
      return;
    }

    const myId = ++reqIdRef.current;
    setError('');
    setLoading(true);
    setRefining(false);

    fastTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await translateLiveText(serverUrl, {
          text: clean.slice(0, 1500),
          sourceLang,
          targetLang,
          refine: false,
          signal: controller.signal,
        });
        if (myId !== reqIdRef.current) return;
        setResult({
          translation: res.translation,
          detectedLang: res.detectedLang || null,
          quality: res.quality || 'fast',
          reference: res.reference || null,
        });
        setLoading(false);
      } catch (err) {
        if (myId !== reqIdRef.current) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setLoading(false);
        setError('Could not translate right now.');
      }
    }, 250);

    if (clean.length >= 4 && sourceLang !== targetLang) {
      refineTimerRef.current = setTimeout(async () => {
        if (myId !== reqIdRef.current) return;
        setRefining(true);
        try {
          const res = await translateLiveText(serverUrl, {
            text: clean.slice(0, 1500),
            sourceLang,
            targetLang,
            refine: true,
          });
          if (myId !== reqIdRef.current) return;
          setResult({
            translation: res.translation,
            detectedLang: res.detectedLang || null,
            quality: res.quality || 'refined',
            reference: res.reference || null,
          });
        } catch {
          // Keep fast result silently
        } finally {
          if (myId === reqIdRef.current) setRefining(false);
        }
      }, 900);
    }

    return clearTimers;
  }, [serverUrl, sourceLang, targetLang, text]);

  const clear = useCallback(() => {
    clearTimers();
    reqIdRef.current += 1;
    setText('');
    setResult(null);
    setLoading(false);
    setRefining(false);
    setError('');
  }, []);

  return {
    text,
    setText,
    result,
    loading,
    refining,
    error,
    clear,
  };
}
