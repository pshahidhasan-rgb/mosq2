/**
 * Free Key-Less Geocoding & Reverse-Geocoding Proxy Service
 *
 * - Forward search: Open-Meteo Geocoding API (primary, returns IANA timezone) -> Nominatim (fallback)
 * - Reverse geocode: Nominatim (primary, 1 req/s polite throttle) -> BigDataCloud (fallback)
 * - Contact UA: NoorPath/1.2 (contact: shahidhasanpollob@gmail.com)
 * - In-memory LRU cache (500 entries, 24h TTL)
 */

'use strict';

const CONTACT_EMAIL = process.env.GEO_CONTACT_EMAIL || 'shahidhasanpollob@gmail.com';
const USER_AGENT = `NoorPath/1.2 (contact: ${CONTACT_EMAIL})`;
const CACHE_MAX = 500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 4500;

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = UPSTREAM_TIMEOUT_MS, fetchImpl = fetch) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, {
      ...options,
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

class GeoService {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl || fetch;
    this.cache = new Map(); // key -> { ts, value }
    this.lastNominatimAt = 0;
    this.nominatimGapMs = options.nominatimGapMs ?? 1050;
  }

  _cacheGet(key) {
    const hit = this.cache.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.ts > CACHE_TTL_MS) {
      this.cache.delete(key);
      return undefined;
    }
    // Refresh LRU position
    this.cache.delete(key);
    this.cache.set(key, hit);
    return hit.value;
  }

  _cacheSet(key, value) {
    this.cache.set(key, { ts: Date.now(), value });
    while (this.cache.size > CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
  }

  async _throttleNominatim() {
    const wait = this.nominatimGapMs - (Date.now() - this.lastNominatimAt);
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    this.lastNominatimAt = Date.now();
  }

  _normalizeLang(lang) {
    const raw = String(lang || 'en').trim().toLowerCase();
    if (raw === 'zh-tw') return 'zh';
    if (/^[a-z]{2}$/.test(raw)) return raw;
    return 'en';
  }

  async searchPlaces(query, lang = 'en') {
    const cleanQ = String(query || '').trim();
    if (cleanQ.length < 2 || cleanQ.length > 80) {
      throw new Error('Search query must be between 2 and 80 characters.');
    }
    const cleanLang = this._normalizeLang(lang);
    const cacheKey = `search|${cleanLang}|${cleanQ.toLowerCase()}`;
    const cached = this._cacheGet(cacheKey);
    if (cached !== undefined) return { results: cached, cached: true };

    let results = [];

    // 1. Primary: Open-Meteo Geocoding API (free, no key, includes IANA timezone)
    const omUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQ)}&count=8&language=${encodeURIComponent(cleanLang)}&format=json`;
    const omData = await fetchJsonWithTimeout(omUrl, { headers: { 'User-Agent': USER_AGENT } }, UPSTREAM_TIMEOUT_MS, this.fetchImpl);
    if (omData && Array.isArray(omData.results) && omData.results.length > 0) {
      results = omData.results
        .filter((r) => r && Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude)))
        .slice(0, 8)
        .map((r) => ({
          name: String(r.name || '').trim(),
          admin1: String(r.admin1 || '').trim(),
          country: String(r.country || '').trim(),
          countryCode: String(r.country_code || '').trim().toUpperCase(),
          latitude: Number(r.latitude),
          longitude: Number(r.longitude),
          timezone: String(r.timezone || '').trim() || undefined
        }));
    }

    // 2. Fallback: Nominatim (OpenStreetMap)
    if (results.length === 0) {
      await this._throttleNominatim();
      const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(cleanQ)}&limit=8&addressdetails=1&accept-language=${encodeURIComponent(cleanLang)}`;
      const nomData = await fetchJsonWithTimeout(nomUrl, { headers: { 'User-Agent': USER_AGENT } }, UPSTREAM_TIMEOUT_MS, this.fetchImpl);
      if (Array.isArray(nomData) && nomData.length > 0) {
        results = nomData
          .filter((r) => r && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)))
          .slice(0, 8)
          .map((r) => {
            const addr = r.address || {};
            const name = addr.city || addr.town || addr.village || addr.municipality || addr.county || String(r.name || '').trim() || String(r.display_name || '').split(',')[0].trim();
            return {
              name,
              admin1: String(addr.state || addr.region || '').trim(),
              country: String(addr.country || '').trim(),
              countryCode: String(addr.country_code || '').trim().toUpperCase(),
              latitude: Number(r.lat),
              longitude: Number(r.lon),
              timezone: undefined
            };
          });
      }
    }

    if (results.length > 0) {
      this._cacheSet(cacheKey, results);
    }
    return { results, cached: false };
  }

  async reverseGeocode(lat, lon, lang = 'en') {
    const latitude = Number(lat);
    const longitude = Number(lon);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new Error('Latitude must be between -90 and 90.');
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new Error('Longitude must be between -180 and 180.');
    }
    const cleanLang = this._normalizeLang(lang);
    const cacheKey = `rev|${cleanLang}|${latitude.toFixed(3)}|${longitude.toFixed(3)}`;
    const cached = this._cacheGet(cacheKey);
    if (cached !== undefined) return { ...cached, cached: true };

    let place = null;

    // 1. Primary: Nominatim reverse
    await this._throttleNominatim();
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&accept-language=${encodeURIComponent(cleanLang)}`;
    const nomData = await fetchJsonWithTimeout(nomUrl, { headers: { 'User-Agent': USER_AGENT } }, UPSTREAM_TIMEOUT_MS, this.fetchImpl);
    if (nomData && nomData.address) {
      const addr = nomData.address;
      const name = addr.city || addr.town || addr.village || addr.municipality || addr.suburb || addr.county || addr.state || '';
      if (name || addr.country) {
        place = {
          name: String(name || addr.country || '').trim(),
          admin1: String(addr.state || addr.region || '').trim(),
          country: String(addr.country || '').trim(),
          countryCode: String(addr.country_code || '').trim().toUpperCase(),
          latitude,
          longitude,
          timezone: undefined
        };
      }
    }

    // 2. Fallback: BigDataCloud free client reverse geocoder
    if (!place) {
      const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&localityLanguage=${encodeURIComponent(cleanLang)}`;
      const bdcData = await fetchJsonWithTimeout(bdcUrl, { headers: { 'User-Agent': USER_AGENT } }, UPSTREAM_TIMEOUT_MS, this.fetchImpl);
      if (bdcData && (bdcData.city || bdcData.locality || bdcData.countryName)) {
        place = {
          name: String(bdcData.city || bdcData.locality || bdcData.principalSubdivision || bdcData.countryName || '').trim(),
          admin1: String(bdcData.principalSubdivision || '').trim(),
          country: String(bdcData.countryName || '').trim(),
          countryCode: String(bdcData.countryCode || '').trim().toUpperCase(),
          latitude,
          longitude,
          timezone: undefined
        };
      }
    }

    if (!place) {
      place = {
        name: `Lat ${latitude.toFixed(2)}, Lng ${longitude.toFixed(2)}`,
        admin1: '',
        country: '',
        countryCode: '',
        latitude,
        longitude,
        timezone: undefined
      };
    } else {
      this._cacheSet(cacheKey, place);
    }

    return { ...place, cached: false };
  }
}

module.exports = { GeoService, USER_AGENT };
