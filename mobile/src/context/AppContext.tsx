import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  addRecentMosque,
  getOrCreateClientId,
  loadCachedEntitlement,
  loadFavorites,
  loadMadhhab,
  loadPrayerSettings,
  loadPreferences,
  loadRecentMosques,
  loadRecentReads,
  loadSavedKhutbahs,
  persistFavorites,
  persistRecentReads,
  persistSavedKhutbahs,
  saveCachedEntitlement,
  saveMadhhab,
  savePrayerSettings,
  savePreferences,
} from '../services/storage';
import {
  activateSubscriptionPlan,
  downgradeSubscriptionToFree,
  fetchEntitlement,
} from '../services/api';
import { DEFAULT_PRAYER_SETTINGS } from '../utils/prayerTimes';
import { CURRENT_ONBOARDING_VERSION } from '../utils/prefsMigration';
import { clampFontPx } from '../utils/textMetrics';
import type {
  FavoriteItem,
  RecentMosque,
  RecentRead,
  SavedKhutbah,
  TranscriptSegment,
  UserPreferences,
} from '../types/session';
import type { Entitlement, MadhhabCode, PrayerSettings } from '../types/superapp';

const FALLBACK_ENTITLEMENT: Entitlement = {
  deviceId: 'local',
  tier: 'free',
  plan: 'free',
  isPro: false,
  showAds: true,
  expiresAt: null,
  limits: {
    scholarPerDay: 5,
    debaterPerDay: 5,
    halalScanPerDay: 3,
    personalMinutesPerMonth: 999999,
    dawahSimulatorEnabled: true,
    showAds: true,
  },
  usage: {
    scholarToday: 0,
    debaterToday: 0,
    halalScanToday: 0,
    personalMinutesMonth: 0,
  },
  remaining: {
    scholarToday: 5,
    debaterToday: 5,
    halalScanToday: 3,
    personalMinutesMonth: 999999,
  },
};

export interface OnboardingPayload {
  language: string;
  prayerSettings: Partial<PrayerSettings>;
  madhhab: MadhhabCode;
  readingInterests: string[];
}

interface AppContextValue {
  isReady: boolean;
  deviceId: string;
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  prayerSettings: PrayerSettings;
  updatePrayerSettings: (patch: Partial<PrayerSettings>) => Promise<void>;
  madhhab: MadhhabCode;
  updateMadhhab: (m: MadhhabCode) => Promise<void>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<void>;
  resetOnboarding: () => Promise<void>;
  entitlement: Entitlement;
  setEntitlementLocal: (ent: Entitlement) => void;
  refreshEntitlement: () => Promise<void>;
  activatePro: (plan?: string, couponCode?: string) => Promise<Entitlement>;
  switchToFree: () => Promise<Entitlement>;
  recentMosques: RecentMosque[];
  recordRecentMosque: (mosque: { id: string; mosqueName: string; serverUrl: string }) => Promise<void>;
  recentReads: RecentRead[];
  recordRecentRead: (item: Omit<RecentRead, 'openedAt'>) => Promise<void>;
  favorites: FavoriteItem[];
  toggleFavorite: (item: Omit<FavoriteItem, 'addedAt'>) => Promise<void>;
  isFavorite: (key: string) => boolean;
  savedKhutbahs: SavedKhutbah[];
  saveKhutbah: (payload: {
    sessionId: string;
    mosqueName: string;
    language: string;
    segments: TranscriptSegment[];
  }) => Promise<SavedKhutbah>;
  deleteSavedKhutbah: (id: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [deviceId, setDeviceId] = useState('local');
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings>(DEFAULT_PRAYER_SETTINGS);
  const [madhhab, setMadhhab] = useState<MadhhabCode>('general');
  const [entitlement, setEntitlement] = useState<Entitlement>(FALLBACK_ENTITLEMENT);
  const [recentMosques, setRecentMosques] = useState<RecentMosque[]>([]);
  const [recentReads, setRecentReads] = useState<RecentRead[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [savedKhutbahs, setSavedKhutbahs] = useState<SavedKhutbah[]>([]);

  const prefsRef = useRef<UserPreferences>(DEFAULT_PREFERENCES);
  const prayerRef = useRef<PrayerSettings>(DEFAULT_PRAYER_SETTINGS);
  prefsRef.current = preferences;
  prayerRef.current = prayerSettings;

  useEffect(() => {
    let mounted = true;
    Promise.all([
      loadPreferences(),
      loadRecentMosques(),
      loadRecentReads(),
      loadFavorites(),
      loadSavedKhutbahs(),
      loadPrayerSettings(),
      loadMadhhab(),
      loadCachedEntitlement(),
      getOrCreateClientId(),
    ]).then(([prefs, recents, reads, favs, saved, pSettings, mCode, cachedEnt, cid]) => {
      if (!mounted) return;
      prefsRef.current = prefs;
      prayerRef.current = pSettings;
      setPreferences(prefs);
      setRecentMosques(recents);
      setRecentReads(reads);
      setFavorites(favs);
      setSavedKhutbahs(saved);
      setPrayerSettings(pSettings);
      setMadhhab(mCode);
      setDeviceId(cid);
      if (cachedEnt) setEntitlement(cachedEnt);
      setIsReady(true);

      fetchEntitlement(prefs.serverUrl, cid)
        .then((ent) => {
          if (!mounted) return;
          setEntitlement(ent);
          saveCachedEntitlement(ent);
        })
        .catch(() => {});
    });
    return () => {
      mounted = false;
    };
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<UserPreferences>) => {
    const merged: UserPreferences = {
      ...prefsRef.current,
      ...patch,
      fontSizePx: patch.fontSizePx !== undefined ? clampFontPx(patch.fontSizePx, prefsRef.current.fontSizePx) : prefsRef.current.fontSizePx,
    };
    prefsRef.current = merged;
    setPreferences(merged);
    await savePreferences(merged);
  }, []);

  const updatePrayerSettings = useCallback(async (patch: Partial<PrayerSettings>) => {
    const prev = prayerRef.current;
    const next: PrayerSettings = {
      ...prev,
      ...patch,
      alerts: patch.alerts ? { ...prev.alerts, ...patch.alerts } : prev.alerts,
    };
    prayerRef.current = next;
    setPrayerSettings(next);
    await savePrayerSettings(next);
  }, []);

  const updateMadhhab = useCallback(async (m: MadhhabCode) => {
    setMadhhab(m);
    await saveMadhhab(m);
  }, []);

  const completeOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      const nextPrefs: UserPreferences = {
        ...prefsRef.current,
        language: payload.language,
        uiLanguage: payload.language,
        liveOutputLang: payload.language,
        readingInterests: payload.readingInterests,
        onboardingVersion: CURRENT_ONBOARDING_VERSION,
      };
      prefsRef.current = nextPrefs;
      setPreferences(nextPrefs);

      const nextPrayer: PrayerSettings = {
        ...prayerRef.current,
        ...payload.prayerSettings,
        asrMadhhab: payload.madhhab === 'hanafi' ? 'hanafi' : 'standard',
      };
      prayerRef.current = nextPrayer;
      setPrayerSettings(nextPrayer);

      setMadhhab(payload.madhhab);

      await Promise.all([
        savePreferences(nextPrefs),
        savePrayerSettings(nextPrayer),
        saveMadhhab(payload.madhhab),
      ]);
    },
    []
  );

  const resetOnboarding = useCallback(async () => {
    await updatePreferences({ onboardingVersion: 0 });
  }, [updatePreferences]);

  const setEntitlementLocal = useCallback((ent: Entitlement) => {
    setEntitlement(ent);
    saveCachedEntitlement(ent);
  }, []);

  const refreshEntitlement = useCallback(async () => {
    try {
      const ent = await fetchEntitlement(prefsRef.current.serverUrl, deviceId);
      setEntitlement(ent);
      saveCachedEntitlement(ent);
    } catch {}
  }, [deviceId]);

  const activatePro = useCallback(
    async (plan = 'annual', couponCode?: string) => {
      const ent = await activateSubscriptionPlan(prefsRef.current.serverUrl, deviceId, plan, couponCode);
      setEntitlement(ent);
      saveCachedEntitlement(ent);
      return ent;
    },
    [deviceId]
  );

  const switchToFree = useCallback(async () => {
    const ent = await downgradeSubscriptionToFree(prefsRef.current.serverUrl, deviceId);
    setEntitlement(ent);
    saveCachedEntitlement(ent);
    return ent;
  }, [deviceId]);

  const recordRecentMosque = useCallback(
    async (mosque: { id: string; mosqueName: string; serverUrl: string }) => {
      const next = await addRecentMosque({
        ...mosque,
        lastJoinedAt: Date.now(),
      });
      setRecentMosques(next);
    },
    []
  );

  const recordRecentRead = useCallback(async (item: Omit<RecentRead, 'openedAt'>) => {
    const entry: RecentRead = { ...item, openedAt: Date.now() };
    setRecentReads((prev) => {
      const next = [entry, ...prev.filter((r) => r.key !== item.key)].slice(0, 8);
      persistRecentReads(next);
      return next;
    });
  }, []);

  const toggleFavorite = useCallback(async (item: Omit<FavoriteItem, 'addedAt'>) => {
    setFavorites((prev) => {
      const exists = prev.some((f) => f.key === item.key);
      const next = exists
        ? prev.filter((f) => f.key !== item.key)
        : [{ ...item, addedAt: Date.now() }, ...prev];
      persistFavorites(next);
      return next;
    });
  }, []);

  const isFavorite = useCallback(
    (key: string) => favorites.some((f) => f.key === key),
    [favorites]
  );

  const saveKhutbah = useCallback(
    async (payload: {
      sessionId: string;
      mosqueName: string;
      language: string;
      segments: TranscriptSegment[];
    }): Promise<SavedKhutbah> => {
      const entry: SavedKhutbah = {
        id: `khutbah_${payload.sessionId}_${Date.now()}`,
        sessionId: payload.sessionId,
        mosqueName: payload.mosqueName || 'Live Mosque',
        language: payload.language,
        savedAt: Date.now(),
        segments: payload.segments,
      };
      setSavedKhutbahs((prev) => {
        const next = [entry, ...prev].slice(0, 50);
        persistSavedKhutbahs(next);
        return next;
      });
      return entry;
    },
    []
  );

  const deleteSavedKhutbah = useCallback(async (id: string) => {
    setSavedKhutbahs((prev) => {
      const next = prev.filter((item) => item.id !== id);
      persistSavedKhutbahs(next);
      return next;
    });
  }, []);

  return (
    <AppContext.Provider
      value={{
        isReady,
        deviceId,
        preferences,
        updatePreferences,
        prayerSettings,
        updatePrayerSettings,
        madhhab,
        updateMadhhab,
        completeOnboarding,
        resetOnboarding,
        entitlement,
        setEntitlementLocal,
        refreshEntitlement,
        activatePro,
        switchToFree,
        recentMosques,
        recordRecentMosque,
        recentReads,
        recordRecentRead,
        favorites,
        toggleFavorite,
        isFavorite,
        savedKhutbahs,
        saveKhutbah,
        deleteSavedKhutbah,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
