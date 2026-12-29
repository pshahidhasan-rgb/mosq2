import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  addRecentMosque,
  getOrCreateClientId,
  loadCachedEntitlement,
  loadMadhhab,
  loadPrayerSettings,
  loadPreferences,
  loadRecentMosques,
  loadSavedKhutbahs,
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
import type { RecentMosque, SavedKhutbah, TranscriptSegment, UserPreferences } from '../types/session';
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
    personalMinutesPerMonth: 15,
    dawahSimulatorEnabled: false,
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
    personalMinutesMonth: 15,
  },
};

interface AppContextValue {
  isReady: boolean;
  deviceId: string;
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  prayerSettings: PrayerSettings;
  updatePrayerSettings: (patch: Partial<PrayerSettings>) => Promise<void>;
  madhhab: MadhhabCode;
  updateMadhhab: (m: MadhhabCode) => Promise<void>;
  entitlement: Entitlement;
  setEntitlementLocal: (ent: Entitlement) => void;
  refreshEntitlement: () => Promise<void>;
  activatePro: (plan?: string, couponCode?: string) => Promise<Entitlement>;
  switchToFree: () => Promise<Entitlement>;
  recentMosques: RecentMosque[];
  recordRecentMosque: (mosque: { id: string; mosqueName: string; serverUrl: string }) => Promise<void>;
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
  const [savedKhutbahs, setSavedKhutbahs] = useState<SavedKhutbah[]>([]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      loadPreferences(),
      loadRecentMosques(),
      loadSavedKhutbahs(),
      loadPrayerSettings(),
      loadMadhhab(),
      loadCachedEntitlement(),
      getOrCreateClientId(),
    ]).then(([prefs, recents, saved, pSettings, mCode, cachedEnt, cid]) => {
      if (!mounted) return;
      setPreferences(prefs);
      setRecentMosques(recents);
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
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  const updatePrayerSettings = useCallback(async (patch: Partial<PrayerSettings>) => {
    setPrayerSettings((prev) => {
      const next: PrayerSettings = {
        ...prev,
        ...patch,
        alerts: patch.alerts ? { ...prev.alerts, ...patch.alerts } : prev.alerts,
      };
      savePrayerSettings(next);
      return next;
    });
  }, []);

  const updateMadhhab = useCallback(async (m: MadhhabCode) => {
    setMadhhab(m);
    await saveMadhhab(m);
  }, []);

  const setEntitlementLocal = useCallback((ent: Entitlement) => {
    setEntitlement(ent);
    saveCachedEntitlement(ent);
  }, []);

  const refreshEntitlement = useCallback(async () => {
    try {
      const ent = await fetchEntitlement(preferences.serverUrl, deviceId);
      setEntitlement(ent);
      saveCachedEntitlement(ent);
    } catch {}
  }, [deviceId, preferences.serverUrl]);

  const activatePro = useCallback(
    async (plan = 'annual', couponCode?: string) => {
      const ent = await activateSubscriptionPlan(preferences.serverUrl, deviceId, plan, couponCode);
      setEntitlement(ent);
      saveCachedEntitlement(ent);
      return ent;
    },
    [deviceId, preferences.serverUrl]
  );

  const switchToFree = useCallback(async () => {
    const ent = await downgradeSubscriptionToFree(preferences.serverUrl, deviceId);
    setEntitlement(ent);
    saveCachedEntitlement(ent);
    return ent;
  }, [deviceId, preferences.serverUrl]);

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
        entitlement,
        setEntitlementLocal,
        refreshEntitlement,
        activatePro,
        switchToFree,
        recentMosques,
        recordRecentMosque,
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
