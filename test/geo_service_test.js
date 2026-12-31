'use strict';

const assert = require('assert');
const { GeoService, USER_AGENT } = require('../server/services/geoService');

async function run() {
  let calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, ua: opts && opts.headers && opts.headers['User-Agent'] });
    if (url.includes('geocoding-api.open-meteo.com')) {
      return {
        ok: true,
        json: async () => ({
          results: [
            {
              name: 'Dhaka',
              admin1: 'Dhaka Division',
              country: 'Bangladesh',
              country_code: 'bd',
              latitude: 23.7104,
              longitude: 90.4074,
              timezone: 'Asia/Dhaka',
            },
          ],
        }),
      };
    }
    if (url.includes('nominatim.openstreetmap.org/reverse')) {
      return {
        ok: true,
        json: async () => ({
          address: {
            city: 'Dhaka',
            state: 'Dhaka Division',
            country: 'Bangladesh',
            country_code: 'bd',
          },
        }),
      };
    }
    return { ok: false, json: async () => null };
  };

  const geo = new GeoService({ fetchImpl: fakeFetch, nominatimGapMs: 0 });

  // Validation
  await assert.rejects(() => geo.searchPlaces('a'), /between 2 and 80/);
  await assert.rejects(() => geo.reverseGeocode(120, 90), /Latitude/);
  await assert.rejects(() => geo.reverseGeocode(23, 200), /Longitude/);

  // Primary forward search + UA check
  const res1 = await geo.searchPlaces('Dhaka', 'en');
  assert.strictEqual(res1.cached, false);
  assert.strictEqual(res1.results.length, 1);
  assert.strictEqual(res1.results[0].name, 'Dhaka');
  assert.strictEqual(res1.results[0].countryCode, 'BD');
  assert.strictEqual(res1.results[0].timezone, 'Asia/Dhaka');
  assert.ok(calls[0].ua.includes('shahidhasanpollob@gmail.com'), 'Expected contact email in User-Agent');

  // Cached repeat
  const countBefore = calls.length;
  const res2 = await geo.searchPlaces('Dhaka', 'en');
  assert.strictEqual(res2.cached, true);
  assert.strictEqual(calls.length, countBefore, 'Second query should hit LRU cache');

  // Reverse geocode
  const rev = await geo.reverseGeocode(23.7104, 90.4074, 'en');
  assert.strictEqual(rev.name, 'Dhaka');
  assert.strictEqual(rev.countryCode, 'BD');
  assert.ok(USER_AGENT.includes('shahidhasanpollob@gmail.com'));

  // Fallback to Nominatim when Open-Meteo returns empty
  const geoFallback = new GeoService({
    nominatimGapMs: 0,
    fetchImpl: async (url) => {
      if (url.includes('open-meteo')) return { ok: true, json: async () => ({ results: [] }) };
      if (url.includes('nominatim.openstreetmap.org/search')) {
        return {
          ok: true,
          json: async () => [
            {
              lat: '21.3891',
              lon: '39.8579',
              address: { city: 'Makkah', state: 'Makkah Province', country: 'Saudi Arabia', country_code: 'sa' },
            },
          ],
        };
      }
      return { ok: false };
    },
  });
  const fb = await geoFallback.searchPlaces('Makkah', 'en');
  assert.strictEqual(fb.results.length, 1);
  assert.strictEqual(fb.results[0].countryCode, 'SA');

  console.log('ALL GEO SERVICE TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
