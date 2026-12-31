import {
  CalculationMethod,
  Coordinates,
  Madhab,
  PrayerTimes,
  Qibla,
  SunnahTimes,
} from 'adhan';
import type {
  ComputedPrayerDay,
  PrayerCityPreset,
  PrayerKey,
  PrayerMethodCode,
  PrayerSettings,
} from '../types/superapp';

export const PRAYER_CITY_PRESETS: PrayerCityPreset[] = [
  { id: 'london', name: 'London', country: 'UK', latitude: 51.5074, longitude: -0.1278 },
  { id: 'makkah', name: 'Makkah', country: 'Saudi Arabia', latitude: 21.4225, longitude: 39.8262 },
  { id: 'madinah', name: 'Madinah', country: 'Saudi Arabia', latitude: 24.4672, longitude: 39.6112 },
  { id: 'newyork', name: 'New York', country: 'USA', latitude: 40.7128, longitude: -74.006 },
  { id: 'toronto', name: 'Toronto', country: 'Canada', latitude: 43.6532, longitude: -79.3832 },
  { id: 'chicago', name: 'Chicago', country: 'USA', latitude: 41.8781, longitude: -87.6298 },
  { id: 'dhaka', name: 'Dhaka', country: 'Bangladesh', latitude: 23.8103, longitude: 90.4125 },
  { id: 'karachi', name: 'Karachi', country: 'Pakistan', latitude: 24.8607, longitude: 67.0011 },
  { id: 'istanbul', name: 'Istanbul', country: 'Türkiye', latitude: 41.0082, longitude: 28.9784 },
  { id: 'cairo', name: 'Cairo', country: 'Egypt', latitude: 30.0444, longitude: 31.2357 },
  { id: 'dubai', name: 'Dubai', country: 'UAE', latitude: 25.2048, longitude: 55.2708 },
  { id: 'kualalumpur', name: 'Kuala Lumpur', country: 'Malaysia', latitude: 3.139, longitude: 101.6869 },
  { id: 'jakarta', name: 'Jakarta', country: 'Indonesia', latitude: -6.2088, longitude: 106.8456 },
  { id: 'paris', name: 'Paris', country: 'France', latitude: 48.8566, longitude: 2.3522 },
  { id: 'tashkent', name: 'Tashkent', country: 'Uzbekistan', latitude: 41.2995, longitude: 69.2401 },
  { id: 'lahore', name: 'Lahore', country: 'Pakistan', latitude: 31.5497, longitude: 74.3436 },
  { id: 'islamabad', name: 'Islamabad', country: 'Pakistan', latitude: 33.6844, longitude: 73.0479 },
  { id: 'chattogram', name: 'Chattogram', country: 'Bangladesh', latitude: 22.3569, longitude: 91.7832 },
  { id: 'sylhet', name: 'Sylhet', country: 'Bangladesh', latitude: 24.8949, longitude: 91.8687 },
  { id: 'riyadh', name: 'Riyadh', country: 'Saudi Arabia', latitude: 24.7136, longitude: 46.6753 },
  { id: 'jeddah', name: 'Jeddah', country: 'Saudi Arabia', latitude: 21.4858, longitude: 39.1925 },
  { id: 'doha', name: 'Doha', country: 'Qatar', latitude: 25.2854, longitude: 51.531 },
  { id: 'ankara', name: 'Ankara', country: 'Türkiye', latitude: 39.9334, longitude: 32.8597 },
  { id: 'mogadishu', name: 'Mogadishu', country: 'Somalia', latitude: 2.0469, longitude: 45.3182 },
  { id: 'berlin', name: 'Berlin', country: 'Germany', latitude: 52.52, longitude: 13.405 },
  { id: 'amsterdam', name: 'Amsterdam', country: 'Netherlands', latitude: 52.3676, longitude: 4.9041 },
  { id: 'sydney', name: 'Sydney', country: 'Australia', latitude: -33.8688, longitude: 151.2093 },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', latitude: 1.3521, longitude: 103.8198 },
  { id: 'mumbai', name: 'Mumbai', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { id: 'delhi', name: 'New Delhi', country: 'India', latitude: 28.6139, longitude: 77.209 },
  { id: 'beijing', name: 'Beijing', country: 'China', latitude: 39.9042, longitude: 116.4074 },
  { id: 'losangeles', name: 'Los Angeles', country: 'USA', latitude: 34.0522, longitude: -118.2437 },
  { id: 'houston', name: 'Houston', country: 'USA', latitude: 29.7604, longitude: -95.3698 },
];

export const DEFAULT_PRAYER_SETTINGS: PrayerSettings = {
  cityName: 'London, UK',
  latitude: 51.5074,
  longitude: -0.1278,
  method: 'MWL',
  asrMadhhab: 'standard',
  notificationsEnabled: false,
  preAlertMinutes: 10,
  alerts: {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  },
};

export const PRAYER_LABELS: Record<PrayerKey | 'sunrise' | 'none', string> = {
  fajr: 'Fajr',
  sunrise: 'Sunrise',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
  none: 'Fajr',
};

function getParams(method: PrayerMethodCode, asrMadhhab: 'standard' | 'hanafi') {
  let params;
  switch (method) {
    case 'ISNA':
      params = CalculationMethod.NorthAmerica();
      break;
    case 'UmmAlQura':
      params = CalculationMethod.UmmAlQura();
      break;
    case 'Karachi':
      params = CalculationMethod.Karachi();
      break;
    case 'Egyptian':
      params = CalculationMethod.Egyptian();
      break;
    case 'Turkey':
      params = CalculationMethod.Turkey();
      break;
    case 'MWL':
    default:
      params = CalculationMethod.MuslimWorldLeague();
      break;
  }
  params.madhab = asrMadhhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  return params;
}

export function formatTimeShort(date: Date | null, timeZone?: string): string {
  if (!date || Number.isNaN(date.getTime())) return '--:--';
  try {
    if (timeZone) {
      return new Intl.DateTimeFormat([], {
        hour: '2-digit',
        minute: '2-digit',
        timeZone,
      }).format(date);
    }
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

export function formatCountdown(target: Date | null, now: Date = new Date()): string {
  if (!target) return '--:--';
  const diffSec = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function getCompassCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

export function formatHijriDate(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computePrayerDay(settings: PrayerSettings, now: Date = new Date()): ComputedPrayerDay {
  const coords = new Coordinates(settings.latitude, settings.longitude);
  const params = getParams(settings.method, settings.asrMadhhab);
  const pt = new PrayerTimes(coords, now, params);
  const sunnah = new SunnahTimes(pt);
  const qiblaDegrees = Qibla(coords);

  let nextPrayer = pt.nextPrayer(now);
  let nextPrayerTime: Date | null = null;
  if (nextPrayer === 'none') {
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowPt = new PrayerTimes(coords, tomorrow, params);
    nextPrayer = 'fajr';
    nextPrayerTime = tomorrowPt.fajr;
  } else {
    nextPrayerTime = pt.timeForPrayer(nextPrayer);
  }

  return {
    date: now,
    fajr: pt.fajr,
    sunrise: pt.sunrise,
    dhuhr: pt.dhuhr,
    asr: pt.asr,
    maghrib: pt.maghrib,
    isha: pt.isha,
    midnight: sunnah.middleOfTheNight,
    lastThirdStart: sunnah.lastThirdOfTheNight,
    qiblaDegrees,
    nextPrayer,
    nextPrayerTime,
    countdownText: formatCountdown(nextPrayerTime, now),
    hijriDateText: formatHijriDate(now),
  };
}
