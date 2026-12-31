import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useApp } from '../src/context/AppContext';
import { useTheme } from '../src/context/ThemeContext';
import { getInitialRoute } from '../src/utils/initialRoute';

export default function EntryScreen() {
  const { isReady, preferences } = useApp();
  const { colors } = useTheme();

  if (!isReady) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.emerald} />
      </View>
    );
  }

  return <Redirect href={getInitialRoute(preferences)} />;
}
