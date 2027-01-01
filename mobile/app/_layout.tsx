import React, { useEffect, useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../src/context/AppContext';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { I18nProvider } from '../src/i18n/I18nContext';
import { CURRENT_ONBOARDING_VERSION } from '../src/utils/prefsMigration';
import { parseQrTarget } from '../src/utils/qrParser';

function DeepLinkListener() {
  const router = useRouter();
  const { isReady, preferences } = useApp();
  const pendingUrlRef = useRef<string | null>(null);

  const dispatchUrl = (url: string) => {
    if (url.startsWith('noorpath://paywall') || url.startsWith('mishkah://paywall')) {
      let code = '';
      try {
        const parsed = new URL(url);
        code = (parsed.searchParams.get('code') || '').trim().toUpperCase();
      } catch {}
      router.push({
        pathname: '/paywall',
        params: code ? { code } : undefined,
      });
      return;
    }
    const target = parseQrTarget(url, preferences.serverUrl);
    if (!target) return;
    router.push({
      pathname: '/session/[id]',
      params: {
        id: target.sessionId,
        lang: target.language || preferences.language,
        host: target.serverBaseUrl,
      },
    });
  };

  useEffect(() => {
    const handleIncomingUrl = (url?: string | null) => {
      if (!url) return;
      if (!isReady || preferences.onboardingVersion < CURRENT_ONBOARDING_VERSION) {
        pendingUrlRef.current = url;
        return;
      }
      dispatchUrl(url);
    };

    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, preferences.onboardingVersion, preferences.language, preferences.serverUrl]);

  useEffect(() => {
    if (isReady && preferences.onboardingVersion >= CURRENT_ONBOARDING_VERSION && pendingUrlRef.current) {
      const queued = pendingUrlRef.current;
      pendingUrlRef.current = null;
      dispatchUrl(queued);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, preferences.onboardingVersion]);

  return null;
}

function ThemedStack() {
  const { colors, isDark } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <DeepLinkListener />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="live-mosques" />
        <Stack.Screen name="session/[id]" />
        <Stack.Screen name="saved" />
        <Stack.Screen name="saved/translations" />
        <Stack.Screen name="saved/favorites" />
        <Stack.Screen name="saved/[id]" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="scan" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="paywall" />
        <Stack.Screen name="library/quran" />
        <Stack.Screen name="library/tafsir" />
        <Stack.Screen name="library/category/[id]" />
        <Stack.Screen name="library/surah/[num]" />
        <Stack.Screen name="library/hadith/[book]" />
        <Stack.Screen name="library/book/[id]" />
        <Stack.Screen name="ai/mufti" />
        <Stack.Screen name="ai/debater" />
        <Stack.Screen name="ai/research" />
        <Stack.Screen name="tools/halal-scanner" />
        <Stack.Screen name="tools/zakat" />
        <Stack.Screen name="tools/hifz-coach" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <ThemeProvider>
          <I18nProvider>
            <ThemedStack />
          </I18nProvider>
        </ThemeProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
