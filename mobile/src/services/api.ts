import { normalizeServerUrl } from '../utils/qrParser';
import type {
  AiExplainResponse,
  CommentaryResponse,
  PublicSession,
  ScriptureReference,
} from '../types/session';

export interface ServerStatusResponse {
  status: string;
  providers?: {
    scriptureDetector?: {
      quranCount?: number;
      sahihaynCount?: number;
      sunanCount?: number;
      hadithCount?: number;
      ready?: boolean;
    };
    mixrouteAiConfigured?: boolean;
    qafAdapterConfigured?: boolean;
  };
}

export interface SessionFeedResponse {
  sessionId?: string;
  status?: 'active' | 'paused' | 'ended';
  mosqueName?: string;
  serverTime?: number;
  transcripts?: Array<{
    seq?: number | null;
    timestamp?: string | number | null;
    arabic?: string;
    originalFull?: string;
    text?: string;
    translatedFull?: string;
    translations?: Record<string, string>;
    reference?: ScriptureReference | null;
  }>;
  recentReferences?: Array<{
    seq?: number | null;
    timestamp?: string | number | null;
    reference?: ScriptureReference;
  }>;
}

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: init?.signal || controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function buildWsUrl(serverUrl: string, sessionId: string, lang: string): string {
  const base = normalizeServerUrl(serverUrl);
  const wsBase = base.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/ws?session=${encodeURIComponent(sessionId)}&role=attendee&lang=${encodeURIComponent(lang)}`;
}

export async function fetchServerStatus(serverUrl: string): Promise<ServerStatusResponse> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson<ServerStatusResponse>(`${base}/api/status`, undefined, 8000);
}

export async function fetchPublicSessions(serverUrl: string): Promise<PublicSession[]> {
  const base = normalizeServerUrl(serverUrl);
  const data = await fetchJson<{ sessions?: PublicSession[] }>(`${base}/api/sessions/public`);
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function fetchSessionInfo(
  serverUrl: string,
  sessionId: string
): Promise<{ id: string; mosqueName: string; status: 'active' | 'paused' | 'ended'; primaryLanguage?: string }> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson(`${base}/api/session/${encodeURIComponent(sessionId)}`);
}

export async function fetchSessionFeed(
  serverUrl: string,
  sessionId: string,
  since?: number | null
): Promise<SessionFeedResponse> {
  const base = normalizeServerUrl(serverUrl);
  const query = since ? `?since=${encodeURIComponent(String(since))}` : '';
  return fetchJson<SessionFeedResponse>(
    `${base}/api/session/${encodeURIComponent(sessionId)}/feed${query}`
  );
}

export async function requestBackfill(
  serverUrl: string,
  sessionId: string,
  lang: string
): Promise<{ success: boolean; transcripts?: SessionFeedResponse['transcripts'] }> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson(
    `${base}/api/session/${encodeURIComponent(sessionId)}/backfill`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang }),
    },
    20000
  );
}

export async function sendPresencePing(
  serverUrl: string,
  sessionId: string,
  payload: { clientId: string; role?: string; deviceType?: string; language: string }
): Promise<void> {
  const base = normalizeServerUrl(serverUrl);
  await fetch(`${base}/api/session/${encodeURIComponent(sessionId)}/ping`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: 'attendee',
      deviceType: 'phone',
      ...payload,
    }),
  });
}

export async function fetchScriptureCommentary(
  serverUrl: string,
  payload: {
    kind: 'quran' | 'hadith';
    surah?: number;
    ayah?: number;
    ayahEnd?: number | null;
    book?: string;
    bookTitle?: string | null;
    number?: string | number;
    grade?: string;
    canonicalArabic?: string;
    canonicalEnglish?: string;
    cardText?: string;
    language: string;
  }
): Promise<CommentaryResponse> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson<CommentaryResponse>(
    `${base}/api/scripture/explain`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    20000
  );
}

export async function fetchAiExplanation(
  serverUrl: string,
  payload: {
    text?: string;
    selectedText?: string;
    contextArabic?: string;
    referenceLabel?: string;
    referenceKind?: string;
    existingCommentary?: string;
    language: string;
  }
): Promise<AiExplainResponse> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson<AiExplainResponse>(
    `${base}/api/scripture/ai-explain`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    22000
  );
}

export async function fetchTtsAudioBuffer(
  serverUrl: string,
  text: string,
  language: string,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.slice(0, 600), language }),
    signal,
  });
  if (!res.ok) {
    throw new Error(`TTS HTTP ${res.status}`);
  }
  return res.arrayBuffer();
}
