import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SERVER_URL } from '../constants/theme';
import { DEFAULT_PRAYER_SETTINGS } from '../utils/prayerTimes';
import { migratePreferences } from '../utils/prefsMigration';
import { FONT_PX_DEFAULT } from '../utils/textMetrics';
import type { FavoriteItem, RecentMosque, RecentRead, SavedAiChat, SavedKhutbah, UserPreferences } from '../types/session';
import type { Entitlement, MadhhabCode, PrayerSettings } from '../types/superapp';

const KEYS = {
  PREFS: 'noorpath_mobile_prefs_v1',
  RECENT_MOSQUES: 'noorpath_mobile_recent_mosques_v1',
  SAVED_KHUTBAHS: 'noorpath_mobile_saved_khutbahs_v1',
  RECENT_READS: 'noorpath_mobile_recent_reads_v1',
  FAVORITES: 'noorpath_mobile_favorites_v1',
  AI_HISTORY_PREFIX: 'noorpath_ai_history_v1_',
  CLIENT_ID: 'noorpath_mobile_client_id_v1',
  PRAYER_SETTINGS: 'noorpath_mobile_prayer_settings_v1',
  MADHHAB: 'noorpath_mobile_madhhab_v1',
  ENTITLEMENT: 'noorpath_mobile_entitlement_v1',
  HIFZ_PROGRESS: 'noorpath_mobile_hifz_v1',
} as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'en',
  uiLanguage: 'en',
  fontSizePx: FONT_PX_DEFAULT,
  themeMode: 'dark',
  showArabic: true,
  keepAwake: true,
  serverUrl: DEFAULT_SERVER_URL,
  onboardingVersion: 0,
  readingInterests: [],
  liveInputLang: 'auto',
  liveOutputLang: 'en',
};

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.PREFS);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    return migratePreferences(parsed, DEFAULT_PREFERENCES) as UserPreferences;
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

export async function loadPrayerSettings(): Promise<PrayerSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.PRAYER_SETTINGS);
    if (!raw) return DEFAULT_PRAYER_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PRAYER_SETTINGS,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
      alerts: {
        ...DEFAULT_PRAYER_SETTINGS.alerts,
        ...(parsed?.alerts && typeof parsed.alerts === 'object' ? parsed.alerts : {}),
      },
    };
  } catch {
    return DEFAULT_PRAYER_SETTINGS;
  }
}

export async function savePrayerSettings(settings: PrayerSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.PRAYER_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export async function loadMadhhab(): Promise<MadhhabCode> {
  try {
    const val = await AsyncStorage.getItem(KEYS.MADHHAB);
    if (val && ['general', 'hanafi', 'shafii', 'maliki', 'hanbali'].includes(val)) {
      return val as MadhhabCode;
    }
  } catch {}
  return 'general';
}

export async function saveMadhhab(code: MadhhabCode): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.MADHHAB, code);
  } catch {}
}

export async function loadCachedEntitlement(): Promise<Entitlement | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.ENTITLEMENT);
    return raw ? (JSON.parse(raw) as Entitlement) : null;
  } catch {
    return null;
  }
}

export async function saveCachedEntitlement(ent: Entitlement): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.ENTITLEMENT, JSON.stringify(ent));
  } catch {}
}

export async function loadHifzMastered(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.HIFZ_PROGRESS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveHifzMastered(keys: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.HIFZ_PROGRESS, JSON.stringify(keys));
  } catch {}
}

export async function loadRecentReads(): Promise<RecentRead[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.RECENT_READS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function persistRecentReads(items: RecentRead[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.RECENT_READS, JSON.stringify(items.slice(0, 8)));
  } catch {}
}

export async function loadFavorites(): Promise<FavoriteItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.FAVORITES);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function persistFavorites(items: FavoriteItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.FAVORITES, JSON.stringify(items.slice(0, 200)));
  } catch {}
}

export async function loadAiHistory(tool: 'mufti' | 'debater' | 'research'): Promise<SavedAiChat[]> {
  try {
    const raw = await AsyncStorage.getItem(`${KEYS.AI_HISTORY_PREFIX}${tool}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveAiHistory(tool: 'mufti' | 'debater' | 'research', chats: SavedAiChat[]): Promise<void> {
  try {
    await AsyncStorage.setItem(`${KEYS.AI_HISTORY_PREFIX}${tool}`, JSON.stringify(chats.slice(0, 25)));
  } catch {}
}
