import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../src/context/AppContext';
import { COLORS } from '../src/constants/theme';
import { parseQrTarget } from '../src/utils/qrParser';

function DeepLinkListener() {
  const router = useRouter();
  const { preferences } = useApp();

  useEffect(() => {
    const handleIncomingUrl = (url?: string | null) => {
      if (!url) return;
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

    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    return () => sub.remove();
  }, [preferences.language, preferences.serverUrl, router]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="light" />
        <DeepLinkListener />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: COLORS.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="session/[id]" />
          <Stack.Screen name="saved/[id]" />
          <Stack.Screen name="scan" />
          <Stack.Screen name="saved" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="paywall" />
          <Stack.Screen name="library/quran" />
          <Stack.Screen name="library/surah/[num]" />
          <Stack.Screen name="library/hadith/[book]" />
          <Stack.Screen name="library/book/[id]" />
          <Stack.Screen name="tools/halal-scanner" />
          <Stack.Screen name="tools/zakat" />
          <Stack.Screen name="tools/hifz-coach" />
          <Stack.Screen name="tools/personal-translator" />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}
