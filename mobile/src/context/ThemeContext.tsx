import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { DARK_PALETTE, LIGHT_PALETTE, type Palette } from '../constants/palettes';
import { useApp } from './AppContext';
import { getTextMetrics, type TextMetrics } from '../utils/textMetrics';

interface ThemeContextValue {
  scheme: 'light' | 'dark';
  isDark: boolean;
  colors: Palette;
  metrics: TextMetrics;
}

const ThemeContext = createContext<ThemeContextValue>({
  scheme: 'dark',
  isDark: true,
  colors: DARK_PALETTE,
  metrics: getTextMetrics(17),
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { preferences } = useApp();
  const systemScheme = useColorScheme();
  const scheme: 'light' | 'dark' =
    preferences.themeMode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : preferences.themeMode;
  const colors = scheme === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
  const metrics = useMemo(() => getTextMetrics(preferences.fontSizePx), [preferences.fontSizePx]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      scheme,
      isDark: scheme === 'dark',
      colors,
      metrics,
    }),
    [scheme, colors, metrics]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function useThemedStyles<T>(factory: (colors: Palette) => T): T {
  const { colors } = useTheme();
  return useMemo(() => factory(colors), [colors, factory]);
}
