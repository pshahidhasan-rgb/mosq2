import type { ScriptureReference } from '../types/session';
import { normalizeServerUrl } from '../utils/qrParser';

export interface StartPersonalLiveResponse {
  success: boolean;
  sessionId: string;
  token: string;
  wsPath: string;
  sourceLang: string;
  targetLang: string;
  demo?: boolean;
  sonioxConfigured?: boolean;
}

export interface TranslateTextResponse {
  success: boolean;
  translation: string;
  detectedLang?: string | null;
  quality: 'fast' | 'refined';
  reference?: ScriptureReference | null;
}

export async function startPersonalLive(
  serverUrl: string,
  payload: {
    deviceId: string;
    sourceLang: string;
    targetLang: string;
    demo?: boolean;
  }
): Promise<StartPersonalLiveResponse> {
  const base = normalizeServerUrl(serverUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${base}/api/mobile/live/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || `Could not start live translation (${res.status})`);
    }
    return data as StartPersonalLiveResponse;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendPersonalTrialHeartbeat(
  serverUrl: string,
  sessionId: string,
  token: string
): Promise<void> {
  const base = normalizeServerUrl(serverUrl);
  await fetch(`${base}/api/session/${encodeURIComponent(sessionId)}/trial-heartbeat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ token }),
  }).catch(() => {});
}

export async function closePersonalLive(
  serverUrl: string,
  sessionId: string,
  token: string
): Promise<void> {
  if (!sessionId) return;
  const base = normalizeServerUrl(serverUrl);
  await fetch(`${base}/api/session/${encodeURIComponent(sessionId)}/trial-close`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ token }),
  }).catch(() => {});
}

export async function translateLiveText(
  serverUrl: string,
  payload: {
    text: string;
    sourceLang: string;
    targetLang: string;
    refine?: boolean;
    signal?: AbortSignal;
  }
): Promise<TranslateTextResponse> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/translate/text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: payload.text,
      sourceLang: payload.sourceLang,
      targetLang: payload.targetLang,
      refine: Boolean(payload.refine),
    }),
    signal: payload.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Translation failed');
  }
  return data as TranslateTextResponse;
}
