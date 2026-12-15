import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SERVER_URL } from '../constants/theme';
import type { RecentMosque, SavedKhutbah, UserPreferences } from '../types/session';

const KEYS = {
  PREFS: 'mishkah_mobile_prefs_v1',
  RECENT_MOSQUES: 'mishkah_mobile_recent_mosques_v1',
  SAVED_KHUTBAHS: 'mishkah_mobile_saved_khutbahs_v1',
  CLIENT_ID: 'mishkah_mobile_client_id_v1',
} as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'en',
  fontSize: 'M',
  showArabic: true,
  keepAwake: true,
  serverUrl: DEFAULT_SERVER_URL,
};

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.PREFS);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFERENCES,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.PREFS, JSON.stringify(prefs));
  } catch {
    // Ignore storage write errors on constrained environments
  }
}

export async function loadRecentMosques(): Promise<RecentMosque[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.RECENT_MOSQUES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addRecentMosque(mosque: RecentMosque): Promise<RecentMosque[]> {
  const existing = await loadRecentMosques();
  const filtered = existing.filter((m) => m.id !== mosque.id);
  const next = [mosque, ...filtered].slice(0, 10);
  try {
    await AsyncStorage.setItem(KEYS.RECENT_MOSQUES, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export async function loadSavedKhutbahs(): Promise<SavedKhutbah[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.SAVED_KHUTBAHS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function persistSavedKhutbahs(items: SavedKhutbah[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SAVED_KHUTBAHS, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export async function getOrCreateClientId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(KEYS.CLIENT_ID);
    if (existing) return existing;
    const fresh = `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    await AsyncStorage.setItem(KEYS.CLIENT_ID, fresh);
    return fresh;
  } catch {
    return `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
}
