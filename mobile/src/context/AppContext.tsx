import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  addRecentMosque,
  loadPreferences,
  loadRecentMosques,
  loadSavedKhutbahs,
  persistSavedKhutbahs,
  savePreferences,
} from '../services/storage';
import type { RecentMosque, SavedKhutbah, TranscriptSegment, UserPreferences } from '../types/session';

interface AppContextValue {
  isReady: boolean;
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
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
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [recentMosques, setRecentMosques] = useState<RecentMosque[]>([]);
  const [savedKhutbahs, setSavedKhutbahs] = useState<SavedKhutbah[]>([]);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadPreferences(), loadRecentMosques(), loadSavedKhutbahs()]).then(
      ([prefs, recents, saved]) => {
        if (!mounted) return;
        setPreferences(prefs);
        setRecentMosques(recents);
        setSavedKhutbahs(saved);
        setIsReady(true);
      }
    );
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
        preferences,
        updatePreferences,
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
