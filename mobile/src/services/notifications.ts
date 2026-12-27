import { Platform } from 'react-native';
import type { PrayerKey, PrayerSettings } from '../types/superapp';
import { computePrayerDay, PRAYER_LABELS } from '../utils/prayerTimes';

const SALAH_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export async function requestAndSchedulePrayerAlerts(
  settings: PrayerSettings
): Promise<{ ok: boolean; scheduledCount: number; message: string }> {
  if (Platform.OS === 'web') {
    return {
      ok: true,
      scheduledCount: 0,
      message: 'Prayer alert preferences saved! Native Adhan push notifications trigger on iPhone & Android.',
    };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Notifications = require('expo-notifications');

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return {
        ok: false,
        scheduledCount: 0,
        message: 'Notification permission was denied. Enable notifications in phone Settings for Adhan alerts.',
      };
    }

    await Notifications.cancelAllScheduledNotificationsAsync();

    if (!settings.notificationsEnabled) {
      return { ok: true, scheduledCount: 0, message: 'Prayer alerts paused.' };
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('noorpath-prayer', {
        name: 'Prayer Times & Adhan Alerts',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
      });
    }

    const now = new Date();
    let count = 0;

    for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
      const targetDay = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
      const day = computePrayerDay(settings, targetDay);
      for (const key of SALAH_KEYS) {
        if (!settings.alerts[key]) continue;
        const prayerDate = day[key];
        if (prayerDate.getTime() > now.getTime() + 15000) {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: `${PRAYER_LABELS[key]} Time • ${settings.cityName}`,
              body: `It is now time for ${PRAYER_LABELS[key]} prayer.`,
              sound: 'default',
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: prayerDate,
              channelId: Platform.OS === 'android' ? 'noorpath-prayer' : undefined,
            },
          });
          count += 1;
        }
        if (settings.preAlertMinutes > 0) {
          const warnDate = new Date(prayerDate.getTime() - settings.preAlertMinutes * 60 * 1000);
          if (warnDate.getTime() > now.getTime() + 15000) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: `${PRAYER_LABELS[key]} in ${settings.preAlertMinutes} minutes`,
                body: `Prepare for ${PRAYER_LABELS[key]} prayer (${settings.cityName}).`,
                sound: 'default',
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: warnDate,
                channelId: Platform.OS === 'android' ? 'noorpath-prayer' : undefined,
              },
            });
            count += 1;
          }
        }
      }
    }

    return {
      ok: true,
      scheduledCount: count,
      message: `Scheduled ${count} upcoming prayer alert${count === 1 ? '' : 's'} privately on your device.`,
    };
  } catch {
    return {
      ok: false,
      scheduledCount: 0,
      message: 'Could not schedule notifications on this device.',
    };
  }
}
