export type MadhhabCode = 'general' | 'hanafi' | 'shafii' | 'maliki' | 'hanbali';
export type PrayerMethodCode = 'MWL' | 'ISNA' | 'UmmAlQura' | 'Karachi' | 'Egyptian' | 'Turkey';
export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface PrayerCityPreset {
  id: string;
  name: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface PrayerSettings {
  cityName: string;
  latitude: number;
  longitude: number;
  method: PrayerMethodCode;
  asrMadhhab: 'standard' | 'hanafi';
  notificationsEnabled: boolean;
  preAlertMinutes: 0 | 10 | 15;
  alerts: Record<PrayerKey, boolean>;
  homeLatitude?: number;
  homeLongitude?: number;
  timezone?: string;
  countryCode?: string;
}

export interface ComputedPrayerDay {
  date: Date;
  fajr: Date;
  sunrise: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
  midnight: Date;
  lastThirdStart: Date;
  qiblaDegrees: number;
  nextPrayer: PrayerKey | 'sunrise' | 'none';
  nextPrayerTime: Date | null;
  countdownText: string;
  hijriDateText: string;
}

export interface EntitlementLimits {
  scholarPerDay: number;
  debaterPerDay: number;
  halalScanPerDay: number;
  personalMinutesPerMonth: number;
  dawahSimulatorEnabled: boolean;
  showAds: boolean;
}

export interface AppliedCouponSummary {
  code: string;
  affiliateId?: string | null;
  affiliateName?: string;
  discountPercent: number;
  originalPrice?: number;
  discountAmount?: number;
  finalPrice?: number;
  appliedAt?: number;
}

export interface CouponPlanPricing {
  originalPrice: number;
  discountPercent: number;
  discountAmount: number;
  finalPrice: number;
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  affiliateId?: string;
  affiliateName?: string;
  discountPercent?: number;
  commissionPercent?: number;
  pricingByPlan?: Record<string, CouponPlanPricing>;
  selectedPlanPricing?: CouponPlanPricing;
  error?: string | null;
}

export interface Entitlement {
  deviceId: string;
  tier: 'free' | 'pro';
  plan: string;
  isPro: boolean;
  showAds: boolean;
  expiresAt: number | null;
  appliedCoupon?: AppliedCouponSummary | null;
  limits: EntitlementLimits;
  usage: {
    scholarToday: number;
    debaterToday: number;
    halalScanToday: number;
    personalMinutesMonth: number;
  };
  remaining: {
    scholarToday: number;
    debaterToday: number;
    halalScanToday: number;
    personalMinutesMonth: number;
  };
  plans?: Array<{
    id: string;
    name: string;
    priceLabel: string;
    savings: string | null;
  }>;
}

export interface HalalNativeAd {
  id: string;
  sponsor: string;
  tag: string;
  headline: string;
  body: string;
  cta: string;
  url: string;
  placements: string[];
}

export interface LibraryShelfItem {
  id: string;
  type: 'quran' | 'hadith' | 'book';
  tier?: number;
  tierLabel?: string;
  title: string;
  arabicTitle?: string;
  subtitle: string;
  badge: string;
  chapterCount?: number;
}

export interface LibraryShelf {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  icon: string;
  items: LibraryShelfItem[];
}

export interface LearningTrack {
  id: string;
  title: string;
  subtitle: string;
  targetType: 'book' | 'hadith' | 'quran';
  targetId: string;
  steps: number;
}

export interface SurahSummary {
  number: number;
  nameAr: string;
  nameEn: string;
  localizedName: string;
  revelation: string;
  localizedRevelation?: string;
  ayahCount: number;
}

export interface QuranAyahItem {
  surah: number;
  ayah: number;
  ar: string;
  en: string;
  translation: string;
}

export interface HadithEntry {
  book: string;
  number: number;
  title?: string | null;
  grade: string;
  refLabel: string;
  ar: string;
  en: string;
  translated?: string;
}

export interface CuratedChapter {
  id: string;
  category?: string;
  title: string;
  arabic?: string;
  body: string;
  reference?: string;
  madhhabNotes?: Record<string, string>;
}

export interface CuratedBook {
  id: string;
  shelf: string;
  order: number;
  title: string;
  subtitle: string;
  badge: string;
  supportsMadhhab?: boolean;
  chapters: CuratedChapter[];
}

export interface LibrarySearchResult {
  type: 'quran' | 'hadith' | 'classical';
  refLabel: string;
  surah?: number;
  ayah?: number;
  book?: string;
  number?: number;
  ar?: string;
  en: string;
  grade?: string;
  source: string;
}

export interface AiCitation {
  type?: string;
  label: string;
  snippet?: string;
  note?: string;
  source?: string;
}

export interface ScholarMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: AiCitation[];
  escalateToImam?: boolean;
  disclaimer?: string;
  provider?: string;
}

export interface DebaterMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'seeker' | 'debate' | 'dawah_practice';
  keyTakeaways?: string[];
  suggestedFollowUps?: string[];
  citations?: AiCitation[];
  coachFeedback?: {
    strengths?: string;
    improve?: string;
    suggestedProof?: string;
  } | null;
  provider?: string;
}

export interface HalalScanResult {
  status: 'HALAL' | 'DOUBTFUL' | 'HARAM' | 'NEUTRAL' | 'UNKNOWN';
  category?: string;
  productName: string;
  extractedText?: string;
  summary: string;
  flaggedIngredients: Array<{ name: string; status: string; reason: string }>;
  safeHighlights: string[];
  sources?: Array<{ type: string; label: string; snippet: string }>;
  madhhab?: string;
  provider?: string;
}

export interface ResearchResult {
  title: string;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  classicalSources: Array<{ label: string; snippet: string; type?: string }>;
  webSources: Array<{ title: string; snippet: string; url?: string }>;
  studyQuestions: string[];
  followUpTopics: string[];
  provider?: string;
}

export interface KhutbahDigest {
  title: string;
  summaryBullets: string[];
  keyScriptures: string[];
  weeklyActions: string[];
  familyDiscussionQuestions: string[];
  reflectionDua: string;
  provider?: string;
}
