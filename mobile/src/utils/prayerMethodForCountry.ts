export type PrayerMethodId = 'MWL' | 'ISNA' | 'UmmAlQura' | 'Karachi' | 'Egyptian' | 'Turkey';

export function suggestPrayerMethodForCountry(countryCode?: string | null): PrayerMethodId {
  const cc = String(countryCode || '').trim().toUpperCase();
  if (['SA', 'AE', 'QA', 'KW', 'BH', 'OM', 'YE'].includes(cc)) return 'UmmAlQura';
  if (['EG', 'SD', 'LY', 'SY', 'LB', 'JO'].includes(cc)) return 'Egyptian';
  if (['PK', 'IN', 'BD', 'AF', 'LK', 'NP'].includes(cc)) return 'Karachi';
  if (cc === 'TR') return 'Turkey';
  if (['US', 'CA'].includes(cc)) return 'ISNA';
  return 'MWL';
}
