import { Platform } from 'react-native';
import { normalizeServerUrl } from '../utils/qrParser';

export interface GeoPlaceResult {
  name: string;
  admin1?: string;
  country?: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface GpsResult {
  status: 'granted' | 'denied' | 'blocked' | 'error';
  coords?: { latitude: number; longitude: number };
}

export async function requestGpsLocation(): Promise<GpsResult> {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              status: 'granted',
              coords: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
            }),
          (err) => resolve({ status: err.code === 1 ? 'denied' : 'error' }),
          { timeout: 10000 }
        );
      });
    }
    return { status: 'error' };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Location = require('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      return { status: perm.canAskAgain === false ? 'blocked' : 'denied' };
    }
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 12000)),
    ]);
    if (pos && pos.coords) {
      return {
        status: 'granted',
        coords: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
      };
    }
    const last = await Location.getLastKnownPositionAsync();
    if (last && last.coords) {
      return {
        status: 'granted',
        coords: { latitude: last.coords.latitude, longitude: last.coords.longitude },
      };
    }
    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

export async function fetchGeoSearch(
  serverUrl: string,
  query: string,
  lang = 'en'
): Promise<GeoPlaceResult[]> {
  const base = normalizeServerUrl(serverUrl);
  const url = `${base}/api/geo/search?q=${encodeURIComponent(query.trim())}&lang=${encodeURIComponent(lang)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.results) ? data.results : [];
}

export async function fetchGeoReverse(
  serverUrl: string,
  latitude: number,
  longitude: number,
  lang = 'en'
): Promise<GeoPlaceResult> {
  const base = normalizeServerUrl(serverUrl);
  const url = `${base}/api/geo/reverse?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&lang=${encodeURIComponent(lang)}`;
  try {
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data && data.place && data.place.name) {
        return data.place;
      }
    }
  } catch {}
  return {
    name: `Lat ${latitude.toFixed(2)}, Lng ${longitude.toFixed(2)}`,
    latitude,
    longitude,
  };
}
