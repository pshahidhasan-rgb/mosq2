import { CURRENT_ONBOARDING_VERSION } from './prefsMigration';

export function getInitialRoute(prefs: { onboardingVersion?: number }): '/onboarding' | '/(tabs)/prayer' {
  const version = typeof prefs?.onboardingVersion === 'number' ? prefs.onboardingVersion : 0;
  return version >= CURRENT_ONBOARDING_VERSION ? '/(tabs)/prayer' : '/onboarding';
}
