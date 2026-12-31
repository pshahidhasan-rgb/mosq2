import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildWsUrl,
  fetchSessionFeed,
  fetchSessionInfo,
  requestBackfill,
  sendPresencePing,
} from '../services/api';
import { getOrCreateClientId } from '../services/storage';
import type { ScriptureReference, SessionStatus, TranscriptSegment } from '../types/session';
import {
  normForCompare,
  pickSegmentText,
  segKeyFromData,
  sortSegments,
} from '../utils/segmentHelpers';

interface UseLiveSessionOptions {
  sessionId: string;
  serverUrl: string;
  language: string;
  onSessionResolved?: (info: { id: string; mosqueName: string }) => void;
}

export function useLiveSession({
  sessionId,
  serverUrl,
  language,
  onSessionResolved,
}: UseLiveSessionOptions) {
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [liveText, setLiveText] = useState('');
  const [liveOriginalText, setLiveOriginalText] = useState('');
  const [status, setStatus] = useState<SessionStatus>('active');
  const [mosqueName, setMosqueName] = useState('Live Mosque');
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'reconnecting'>(
    'connecting'
  );
  const [notFound, setNotFound] = useState(false);

  const segmentsMapRef = useRef<Map<string, TranscriptSegment>>(new Map());
  const keyAliasRef = useRef<Map<string, string>>(new Map());
  const orderCounterRef = useRef(0);
  const lastSonioxCommitAtRef = useRef(0);
  const lastWsMessageAtRef = useRef(0);
  const lastSyncTimeRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const languageRef = useRef(language);
  const clientIdRef = useRef<string>('');
  const resolvedOnceRef = useRef(false);

  languageRef.current = language;

  const syncSegmentsState = useCallback(() => {
    setSegments(sortSegments(Array.from(segmentsMapRef.current.values())));
  }, []);

  const clearSessionState = useCallback(() => {
    segmentsMapRef.current.clear();
    keyAliasRef.current.clear();
    orderCounterRef.current = 0;
    setSegments([]);
    setLiveText('');
    setLiveOriginalText('');
  }, []);

  const applyReferenceUpdate = useCallback(
    (payload: { seq?: number | null; timestamp?: string | number | null; reference?: ScriptureReference | null }) => {
      if (!payload?.reference) return;
      const rawKey = segKeyFromData(payload);
      if (!rawKey) return;
      const canonical = keyAliasRef.current.get(rawKey) || rawKey;
      const existing = segmentsMapRef.current.get(canonical);
      if (!existing) return;
      segmentsMapRef.current.set(canonical, {
        ...existing,
        reference: payload.reference,
      });
      syncSegmentsState();
    },
    [syncSegmentsState]
  );

  const commitSentence = useCallback(
    (data: {
      seq?: number | null;
      timestamp?: string | number | null;
      arabic?: string;
      originalFull?: string;
      text?: string;
      translatedFull?: string;
      translations?: Record<string, string>;
      reference?: ScriptureReference | null;
      lang?: string;
      isFinal?: boolean;
    }) => {
      const seqKey = data.seq !== undefined && data.seq !== null ? `seq_${data.seq}` : null;
      const tsKey =
        data.timestamp !== undefined && data.timestamp !== null
          ? `ts_${String(data.timestamp).replace(/[^a-zA-Z0-9]/g, '')}`
          : null;
      const canonical =
        (seqKey && keyAliasRef.current.get(seqKey)) ||
        (tsKey && keyAliasRef.current.get(tsKey)) ||
        seqKey ||
        tsKey ||
        `loc_${++orderCounterRef.current}`;

      if (seqKey && tsKey && seqKey !== tsKey) {
        keyAliasRef.current.set(tsKey, canonical);
        keyAliasRef.current.set(seqKey, canonical);
      }

      const existing = segmentsMapRef.current.get(canonical);
      const langCode = data.lang || languageRef.current;
      const mergedTranslations: Record<string, string> = {
        ...(existing?.translations || {}),
        ...(data.translations || {}),
      };
      if (data.translatedFull) {
        mergedTranslations[langCode] = data.translatedFull;
      }

      const nextSeg: TranscriptSegment = {
        key: canonical,
        seq: data.seq ?? existing?.seq ?? null,
        timestamp: data.timestamp ?? existing?.timestamp ?? null,
        arabic: data.originalFull || data.arabic || existing?.arabic || '',
        text: data.text || existing?.text || '',
        translations: mergedTranslations,
        reference: data.reference || existing?.reference || null,
        order: existing?.order ?? ++orderCounterRef.current,
      };

      segmentsMapRef.current.set(canonical, nextSeg);
      if (data.isFinal || data.seq) {
        lastSonioxCommitAtRef.current = Date.now();
        setLiveText('');
        setLiveOriginalText('');
      }
      syncSegmentsState();
    },
    [syncSegmentsState]
  );

  const applyTranscriptBatch = useCallback(
    (items: NonNullable<Awaited<ReturnType<typeof fetchSessionFeed>>['transcripts']>) => {
      let changed = false;
      for (const item of items) {
        const rawKey = segKeyFromData(item);
        const key = (rawKey && keyAliasRef.current.get(rawKey)) || rawKey;
        if (key && segmentsMapRef.current.has(key)) {
          const cur = segmentsMapRef.current.get(key)!;
          const mergedTranslations = { ...cur.translations, ...(item.translations || {}) };
          const updated: TranscriptSegment = {
            ...cur,
            translations: mergedTranslations,
            arabic: item.originalFull || item.arabic || cur.arabic,
            reference: item.reference || cur.reference,
          };
          segmentsMapRef.current.set(key, updated);
          changed = true;
        } else {
          const seqKey = item.seq !== undefined && item.seq !== null ? `seq_${item.seq}` : null;
          const tsKey =
            item.timestamp !== undefined && item.timestamp !== null
              ? `ts_${String(item.timestamp).replace(/[^a-zA-Z0-9]/g, '')}`
              : null;
          const canonical = seqKey || tsKey || `loc_${++orderCounterRef.current}`;
          if (seqKey && tsKey && seqKey !== tsKey) {
            keyAliasRef.current.set(tsKey, canonical);
            keyAliasRef.current.set(seqKey, canonical);
          }
          segmentsMapRef.current.set(canonical, {
            key: canonical,
            seq: item.seq ?? null,
            timestamp: item.timestamp ?? null,
            arabic: item.originalFull || item.arabic || '',
            text: item.text || '',
            translations: item.translations || {},
            reference: item.reference || null,
            order: ++orderCounterRef.current,
          });
          changed = true;
        }
      }
      if (changed) {
        syncSegmentsState();
      }
    },
    [syncSegmentsState]
  );

  // Initial load & presence setup
  useEffect(() => {
    if (!sessionId) {
      clearSessionState();
      setNotFound(false);
      setConnectionState('connecting');
      return;
    }
    let active = true;
    clearSessionState();
    setNotFound(false);
    resolvedOnceRef.current = false;

    (async () => {
      clientIdRef.current = await getOrCreateClientId();
      try {
        const info = await fetchSessionInfo(serverUrl, sessionId);
        if (!active) return;
        setMosqueName(info.mosqueName || 'Live Mosque');
        setStatus(info.status || 'active');
        if (!resolvedOnceRef.current) {
          resolvedOnceRef.current = true;
          onSessionResolved?.({ id: info.id || sessionId, mosqueName: info.mosqueName || 'Live Mosque' });
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof Error && err.message.includes('404')) {
          setNotFound(true);
        }
      }

      try {
        const feed = await fetchSessionFeed(serverUrl, sessionId);
        if (!active) return;
        if (feed.mosqueName) setMosqueName(feed.mosqueName);
        if (feed.status) setStatus(feed.status);
        if (feed.serverTime) lastSyncTimeRef.current = feed.serverTime;
        if (Array.isArray(feed.transcripts) && feed.transcripts.length > 0) {
          applyTranscriptBatch(feed.transcripts);
        }
        if (Array.isArray(feed.recentReferences)) {
          for (const ref of feed.recentReferences) {
            applyReferenceUpdate(ref);
          }
        }
      } catch {
        // Feed will retry in interval
      }
    })();

    return () => {
      active = false;
    };
  }, [applyReferenceUpdate, applyTranscriptBatch, clearSessionState, onSessionResolved, serverUrl, sessionId]);

  // WebSocket + Heartbeat + Fallback Poll
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (cancelled) return;
      setConnectionState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      const wsUrl = buildWsUrl(serverUrl, sessionId, languageRef.current);
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) return;
        lastWsMessageAtRef.current = Date.now();
        setConnectionState('connected');
        socket.send(
          JSON.stringify({
            type: 'JOIN_ROOM',
            sessionId,
            role: 'attendee',
            language: languageRef.current,
            clientId: clientIdRef.current || 'mob_attendee',
            deviceType: 'phone',
          })
        );
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        lastWsMessageAtRef.current = Date.now();
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === 'JOINED_SUCCESS') {
            if (data.session?.mosqueName) setMosqueName(data.session.mosqueName);
            if (data.session?.status) setStatus(data.session.status);
          } else if (data.type === 'SESSION_STATUS') {
            if (data.status) setStatus(data.status);
            if (data.mosqueName) setMosqueName(data.mosqueName);
          } else if (data.type === 'SESSION_CLEAR_TEXT') {
            clearSessionState();
          } else if (data.type === 'SESSION_DELETED' || data.type === 'SESSION_NOT_FOUND') {
            clearSessionState();
            setStatus('ended');
          } else if (data.type === 'SESSION_HISTORY_BACKFILL') {
            if (data.lang && data.lang !== languageRef.current) return;
            if (Array.isArray(data.transcripts)) {
              applyTranscriptBatch(data.transcripts);
            }
          } else if (data.type === 'STREAMING_TOKEN') {
            if (data.lang && data.lang !== languageRef.current) return;
            if (data.isFinal) {
              commitSentence({
                ...data,
                translatedFull: data.translatedFull || liveText,
                originalFull: data.originalFull || data.arabic || liveOriginalText,
              });
              return;
            }
            if (data.isReplacement) {
              setLiveText(data.translatedFull || data.translatedChunk || '');
              setLiveOriginalText(data.originalFull || data.originalChunk || '');
            } else {
              setLiveText((prev) => prev + (data.translatedChunk || ''));
              setLiveOriginalText((prev) => prev + (data.originalChunk || ''));
            }
          } else if (data.type === 'LIVE_SUBTITLE') {
            const rawKey = segKeyFromData(data);
            const key = (rawKey && keyAliasRef.current.get(rawKey)) || rawKey;
            if (!key || !segmentsMapRef.current.has(key)) {
              let isRecentEcho = false;
              if (!data.seq && Date.now() - lastSonioxCommitAtRef.current < 7000) {
                const normOrig = normForCompare(data.arabic || '');
                const normTr = normForCompare(pickSegmentText(data, languageRef.current));
                const recent = Array.from(segmentsMapRef.current.values()).slice(-4);
                isRecentEcho = recent.some((s) => {
                  const sOrig = normForCompare(s.arabic);
                  const sTr = normForCompare(pickSegmentText(s, languageRef.current));
                  return Boolean(
                    (normOrig && sOrig && (normOrig === sOrig || (normOrig.length >= 8 && (sOrig.includes(normOrig) || normOrig.includes(sOrig))))) ||
                      (normTr && sTr && (normTr === sTr || (normTr.length >= 8 && (sTr.includes(normTr) || normTr.includes(sTr)))))
                  );
                });
              }
              if (!isRecentEcho) {
                commitSentence(data);
              }
            } else if (data.reference) {
              applyReferenceUpdate(data);
            }
          } else if (data.type === 'REFERENCE_DETECTED') {
            applyReferenceUpdate(data);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        setConnectionState('reconnecting');
        reconnectTimer = setTimeout(connect, 2500);
      };

      socket.onerror = () => {
        // onclose handles reconnect
      };
    };

    connect();

    heartbeatTimer = setInterval(async () => {
      if (cancelled) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'HEARTBEAT',
              language: languageRef.current,
              clientId: clientIdRef.current || 'mob_attendee',
              deviceType: 'phone',
            })
          );
        } catch {
          // Ignore send error
        }
      }
      sendPresencePing(serverUrl, sessionId, {
        clientId: clientIdRef.current || 'mob_attendee',
        language: languageRef.current,
      }).catch(() => {});
    }, 15000);

    const pollTimer = setInterval(async () => {
      if (cancelled) return;
      const ws = wsRef.current;
      const wsDegraded =
        !ws || ws.readyState !== WebSocket.OPEN || Date.now() - lastWsMessageAtRef.current > 4500;
      if (!wsDegraded) return;
      try {
        const feed = await fetchSessionFeed(serverUrl, sessionId, lastSyncTimeRef.current);
        if (cancelled) return;
        if (feed.status) setStatus(feed.status);
        if (feed.mosqueName) setMosqueName(feed.mosqueName);
        if (feed.serverTime) lastSyncTimeRef.current = feed.serverTime;
        if (Array.isArray(feed.transcripts) && feed.transcripts.length > 0) {
          applyTranscriptBatch(feed.transcripts);
        }
        if (Array.isArray(feed.recentReferences)) {
          for (const ref of feed.recentReferences) {
            applyReferenceUpdate(ref);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      clearInterval(pollTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore close error
        }
        wsRef.current = null;
      }
    };
  }, [applyReferenceUpdate, applyTranscriptBatch, clearSessionState, serverUrl, sessionId]);

  const changeLanguage = useCallback(
    async (newLang: string) => {
      setLiveText('');
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'CHANGE_LANGUAGE',
              sessionId,
              language: newLang,
            })
          );
        } catch {
          // Ignore WS send failure; HTTP backfill below handles it
        }
      }
      try {
        const res = await requestBackfill(serverUrl, sessionId, newLang);
        if (Array.isArray(res.transcripts)) {
          applyTranscriptBatch(res.transcripts);
        }
      } catch {
        // Backfill best-effort
      }
    },
    [applyTranscriptBatch, serverUrl, sessionId]
  );

  return {
    segments,
    liveText,
    liveOriginalText,
    status,
    mosqueName,
    connectionState,
    notFound,
    changeLanguage,
  };
}
