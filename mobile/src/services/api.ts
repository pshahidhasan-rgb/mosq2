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

// ═══════════════════════════════════════════════════════════
// SUPER-APP API HELPERS (Library, AI Scholar, Debater, Halal, Paywall)
// ═══════════════════════════════════════════════════════════

import type {
  AiCitation,
  CouponValidationResult,
  CuratedBook,
  Entitlement,
  HadithEntry,
  HalalNativeAd,
  HalalScanResult,
  KhutbahDigest,
  LearningTrack,
  LibrarySearchResult,
  LibraryShelf,
  MadhhabCode,
  QuranAyahItem,
  ResearchResult,
  SurahSummary,
} from '../types/superapp';

export interface ApiQuotaError extends Error {
  quotaExceeded?: boolean;
  proRequired?: boolean;
  entitlement?: Entitlement;
}

async function postAiJson<T>(url: string, body: unknown, timeoutMs = 24000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err: ApiQuotaError = new Error(data.error || `HTTP ${res.status}`);
      err.quotaExceeded = Boolean(data.quotaExceeded);
      err.proRequired = Boolean(data.proRequired);
      err.entitlement = data.entitlement;
      throw err;
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLibraryCatalog(
  serverUrl: string,
  lang = 'en'
): Promise<{ learningTracks: LearningTrack[]; shelves: LibraryShelf[] }> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson(`${base}/api/library/catalog?lang=${encodeURIComponent(lang)}`);
}

export async function fetchQuranSurahs(serverUrl: string, lang = 'en'): Promise<SurahSummary[]> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetchJson<{ surahs: SurahSummary[] }>(
    `${base}/api/library/quran/surahs?lang=${encodeURIComponent(lang)}`
  );
  return res.surahs || [];
}

export async function fetchSurahDetail(
  serverUrl: string,
  num: number,
  lang = 'en',
  page = 1,
  pageSize = 40
): Promise<{
  surah: SurahSummary;
  page: number;
  totalAyahs: number;
  hasMore: boolean;
  ayahs: QuranAyahItem[];
}> {
  const base = normalizeServerUrl(serverUrl);
  return fetchJson(
    `${base}/api/library/quran/surah/${num}?lang=${encodeURIComponent(lang)}&page=${page}&pageSize=${pageSize}`,
    undefined,
    20000
  );
}

export async function fetchHadithCollection(
  serverUrl: string,
  bookId: string,
  options: { page?: number; pageSize?: number; q?: string; lang?: string } = {}
): Promise<{
  collection: { id: string; title: string; arabicTitle: string; subtitle: string; count: number; tier: number };
  page: number;
  total: number;
  hasMore: boolean;
  items: HadithEntry[];
}> {
  const base = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    page: String(options.page || 1),
    pageSize: String(options.pageSize || 20),
    lang: options.lang || 'en',
  });
  if (options.q) params.set('q', options.q);
  return fetchJson(`${base}/api/library/hadith/book/${encodeURIComponent(bookId)}?${params.toString()}`);
}

export async function fetchCuratedBook(serverUrl: string, bookId: string, lang = 'en'): Promise<CuratedBook> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetchJson<{ book: CuratedBook }>(
    `${base}/api/library/book/${encodeURIComponent(bookId)}?lang=${encodeURIComponent(lang)}`,
    undefined,
    22000
  );
  return res.book;
}

export async function searchIslamicLibrary(
  serverUrl: string,
  query: string,
  genre = 'all',
  limit = 16
): Promise<LibrarySearchResult[]> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetchJson<{ results: LibrarySearchResult[] }>(
    `${base}/api/library/search`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, genre, limit }),
    },
    16000
  );
  return res.results || [];
}

export async function fetchEntitlement(serverUrl: string, deviceId: string): Promise<Entitlement> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetchJson<{ entitlement: Entitlement }>(
    `${base}/api/mobile/entitlement?deviceId=${encodeURIComponent(deviceId)}`
  );
  return res.entitlement;
}

export async function validateCouponCode(
  serverUrl: string,
  code: string,
  plan = 'annual'
): Promise<CouponValidationResult> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/mobile/coupon/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: code.trim(), plan }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.valid) {
    return {
      valid: false,
      code: data.code || code.trim().toUpperCase(),
      error: data.error || 'Invalid or inactive coupon code.',
    };
  }
  return data as CouponValidationResult;
}

export async function activateSubscriptionPlan(
  serverUrl: string,
  deviceId: string,
  plan: string,
  couponCode?: string
): Promise<Entitlement> {
  const base = normalizeServerUrl(serverUrl);
  const res = await postAiJson<{ entitlement: Entitlement }>(
    `${base}/api/mobile/subscription/activate`,
    {
      deviceId,
      plan,
      ...(couponCode ? { couponCode: couponCode.trim().toUpperCase() } : {}),
    },
    10000
  );
  return res.entitlement;
}

export async function downgradeSubscriptionToFree(serverUrl: string, deviceId: string): Promise<Entitlement> {
  const base = normalizeServerUrl(serverUrl);
  const res = await postAiJson<{ entitlement: Entitlement }>(
    `${base}/api/mobile/subscription/downgrade`,
    { deviceId },
    10000
  );
  return res.entitlement;
}

export async function fetchHalalAds(serverUrl: string, placement = 'library'): Promise<HalalNativeAd[]> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetchJson<{ ads: HalalNativeAd[] }>(
    `${base}/api/mobile/halal-ads?placement=${encodeURIComponent(placement)}`,
    undefined,
    8000
  );
  return res.ads || [];
}

export async function postAiScholar(
  serverUrl: string,
  payload: {
    deviceId: string;
    question: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    madhhab: MadhhabCode;
    language: string;
  }
): Promise<{
  answer: string;
  citations: AiCitation[];
  escalateToImam: boolean;
  disclaimer: string;
  provider?: string;
  entitlement?: Entitlement;
}> {
  const base = normalizeServerUrl(serverUrl);
  return postAiJson(`${base}/api/ai/scholar`, payload, 26000);
}

export async function postAiDebater(
  serverUrl: string,
  payload: {
    deviceId: string;
    message: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    mode: 'seeker' | 'debate' | 'dawah_practice';
    worldview: string;
    topic?: string;
    language: string;
  }
): Promise<{
  reply: string;
  keyTakeaways: string[];
  suggestedFollowUps: string[];
  citations: AiCitation[];
  coachFeedback?: { strengths?: string; improve?: string; suggestedProof?: string } | null;
  provider?: string;
  entitlement?: Entitlement;
}> {
  const base = normalizeServerUrl(serverUrl);
  return postAiJson(`${base}/api/ai/debater`, payload, 26000);
}

export async function postHalalScan(
  serverUrl: string,
  payload: {
    deviceId: string;
    imageBase64?: string;
    mimeType?: string;
    ingredientsText?: string;
    barcode?: string;
    userQuery?: string;
    enableWebSearch?: boolean;
    madhhab: MadhhabCode;
    language: string;
  }
): Promise<HalalScanResult & { entitlement?: Entitlement }> {
  const base = normalizeServerUrl(serverUrl);
  return postAiJson(`${base}/api/ai/halal-scan`, payload, 30000);
}

export async function postAiResearch(
  serverUrl: string,
  payload: {
    query: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    focus?: string;
    madhhab: MadhhabCode;
    language: string;
  }
): Promise<ResearchResult> {
  const base = normalizeServerUrl(serverUrl);
  return postAiJson(`${base}/api/ai/research`, payload, 30000);
}

export async function fetchInviteQr(
  serverUrl: string,
  code?: string
): Promise<{ inviteUrl: string; dataUrl: string }> {
  const base = normalizeServerUrl(serverUrl);
  const q = code ? `?code=${encodeURIComponent(code)}` : '';
  return fetchJson(`${base}/api/invite/qr${q}`, undefined, 10000);
}

export async function postKhutbahDigest(
  serverUrl: string,
  payload: {
    mosqueName: string;
    transcripts: Array<{
      arabic?: string;
      text?: string;
      translations?: Record<string, string>;
      reference?: ScriptureReference | null;
    }>;
    language: string;
  }
): Promise<KhutbahDigest> {
  const base = normalizeServerUrl(serverUrl);
  const res = await postAiJson<{ digest: KhutbahDigest }>(`${base}/api/ai/khutbah-digest`, payload, 26000);
  return res.digest;
}

export async function postPersonalTranscribeClip(
  serverUrl: string,
  payload: {
    deviceId: string;
    audioBase64?: string;
    mimeType?: string;
    textOverride?: string;
    sourceLang: string;
    targetLang: string;
    durationMinutes?: number;
  }
): Promise<{
  transcript: string;
  translation: string;
  reference: ScriptureReference | null;
  requiresGeminiKey?: boolean;
  sttProvider?: string;
  entitlement?: Entitlement;
}> {
  const base = normalizeServerUrl(serverUrl);
  return postAiJson(`${base}/api/mobile/transcribe-clip`, payload, 28000);
}
