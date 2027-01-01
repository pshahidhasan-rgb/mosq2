import type { FontSizePreset, ThemeMode } from '../constants/theme';

export type { ThemeMode };

export type SessionStatus = 'active' | 'paused' | 'ended';

export interface PublicSession {
  id: string;
  mosqueName: string;
  status: SessionStatus;
  isLive: boolean;
  primaryLanguage: string;
  activeListeners: number;
  createdAt?: string | number;
}

export interface ScriptureReference {
  refId?: string;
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
  reference?: string;
  labels?: Record<string, string>;
}

export interface TranscriptSegment {
  key: string;
  seq?: number | null;
  timestamp?: string | number | null;
  arabic?: string;
  text?: string;
  translations: Record<string, string>;
  reference?: ScriptureReference | null;
  order: number;
}

export interface CommentaryResponse {
  success?: boolean;
  sourceType?: 'authentic_book' | 'ai_fallback' | string;
  sourceBook?: string;
  explanation?: string;
}

export interface AiExplainResponse {
  success?: boolean;
  aiAvailable?: boolean;
  explanation?: string;
}

export interface RecentMosque {
  id: string;
  mosqueName: string;
  serverUrl: string;
  lastJoinedAt: number;
}

export interface SavedKhutbah {
  id: string;
  sessionId: string;
  mosqueName: string;
  language: string;
  savedAt: number;
  segments: TranscriptSegment[];
}

export interface RecentRead {
  key: string;
  type: 'quran' | 'hadith' | 'book';
  id: string;
  title: string;
  subtitle?: string;
  openedAt: number;
}

export interface FavoriteItem {
  key: string;
  type: 'quran' | 'hadith' | 'book';
  id: string;
  title: string;
  subtitle?: string;
  arabicTitle?: string;
  addedAt: number;
}

export interface SavedAiChat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Array<Record<string, any>>;
}

export interface UserPreferences {
  language: string;
  uiLanguage: string;
  fontSizePx: number;
  /** @deprecated kept only for migration from pre-1.2 storage */
  fontSize?: FontSizePreset;
  themeMode: ThemeMode;
  showArabic: boolean;
  keepAwake: boolean;
  serverUrl: string;
  onboardingVersion: number;
  readingInterests: string[];
  liveInputLang: string;
  liveOutputLang: string;
}

export interface ParsedQrTarget {
  sessionId: string;
  language?: string;
  serverBaseUrl: string;
}
