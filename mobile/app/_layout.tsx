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
          <Stack.Screen name="session/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="saved/[id]" options={{ headerShown: false }} />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}
