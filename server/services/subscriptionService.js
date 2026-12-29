/**
 * Subscription Entitlements, Daily Free Quotas & Ethical Halal Native Ads Service
 *
 * Persists lightweight device/account entitlements in data/mobile_accounts.json (git-ignored).
 * Designed to plug cleanly into RevenueCat / Apple StoreKit / Google Play Billing receipt checks
 * while providing an immediate working preview mode for Free (with Halal ads) vs Pro (Ad-Free + Unlimited).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'mobile_accounts.json');

const PLAN_PRICES = Object.freeze({
  monthly: 4.99,
  annual: 39.99,
  lifetime: 79.99
});

const FREE_LIMITS = {
  scholarPerDay: 5,
  debaterPerDay: 5,
  halalScanPerDay: 3,
  personalMinutesPerMonth: 15,
  dawahSimulatorEnabled: false,
  showAds: true
};

const PRO_LIMITS = {
  scholarPerDay: -1, // unlimited
  debaterPerDay: -1,
  halalScanPerDay: -1,
  personalMinutesPerMonth: 300,
  dawahSimulatorEnabled: true,
  showAds: false
};

const HALAL_NATIVE_ADS = [
  {
    id: 'ad_quran_academy',
    sponsor: 'Al-Noor Quran Academy',
    tag: 'Sponsored • Halal Education',
    headline: '1-on-1 Live Tajweed & Hifz Classes for Kids & Adults',
    body: 'Learn with certified Ijazah teachers on your schedule. Free trial lesson included.',
    cta: 'Explore Classes',
    url: 'https://noorpath.ai',
    placements: ['home', 'library', 'hadith', 'book']
  },
  {
    id: 'ad_islamic_books',
    sponsor: 'Darussalam Books',
    tag: 'Sponsored • Islamic Literature',
    headline: 'Build Your Home Islamic Library — Verified Editions',
    body: 'Authentic translations of Riyadh as-Salihin, Tafsir Ibn Kathir, and Seerah collections.',
    cta: 'Browse Books',
    url: 'https://noorpath.ai',
    placements: ['library', 'hadith', 'book']
  },
  {
    id: 'ad_noorpath_pro',
    sponsor: 'NoorPath Pro',
    tag: 'Upgrade • Ad-Free Experience',
    headline: 'Go Ad-Free & Unlock Unlimited AI Scholar, Debate & Voice Translation',
    body: 'Support independent, privacy-first Islamic tech with zero tracking or inappropriate ads.',
    cta: 'View Pro Plans',
    url: 'noorpath://paywall',
    placements: ['home', 'library', 'hadith', 'book', 'ai']
  },
  {
    id: 'ad_umrah_partner',
    sponsor: 'Barakah Umrah Travels',
    tag: 'Sponsored • Halal Travel',
    headline: 'Guided Family Umrah Packages Near Masjid al-Haram',
    body: 'Trusted scholars, direct flights, and walking-distance hotels for peace of mind.',
    cta: 'Learn More',
    url: 'https://noorpath.ai',
    placements: ['home', 'library', 'hadith']
  }
];

function todayKey() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD UTC
}

function monthKey() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM UTC
}

function sanitizeDeviceId(raw) {
  const id = String(raw || 'anonymous').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return id.slice(0, 80) || 'anonymous';
}

class SubscriptionService {
  constructor() {
    this.accounts = new Map();
    this._loadFromDisk();
  }

  _loadFromDisk() {
    try {
      if (!fs.existsSync(ACCOUNTS_FILE)) return;
      const parsed = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [key, val] of Object.entries(parsed)) {
          if (val && typeof val === 'object') {
            this.accounts.set(key, val);
          }
        }
      }
    } catch (_) {
      // Ignore corrupt cache
    }
  }

  _saveToDisk() {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const obj = {};
      for (const [key, val] of this.accounts.entries()) {
        obj[key] = val;
      }
      fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (_) {
      // Non-fatal
    }
  }

  _getOrCreateAccount(deviceId) {
    const id = sanitizeDeviceId(deviceId);
    let acc = this.accounts.get(id);
    const today = todayKey();
    const month = monthKey();

    if (!acc) {
      acc = {
        deviceId: id,
        tier: 'free',
        plan: 'free',
        expiresAt: null,
        usageDate: today,
        usageMonth: month,
        daily: { scholar: 0, debater: 0, halalScan: 0 },
        monthly: { personalMinutes: 0 },
        updatedAt: Date.now()
      };
      this.accounts.set(id, acc);
    }

    // Auto-expire timed subscriptions
    if (acc.tier === 'pro' && acc.expiresAt && Date.now() > acc.expiresAt) {
      acc.tier = 'free';
      acc.plan = 'free';
      acc.expiresAt = null;
    }

    // Auto-reset daily/monthly windows
    if (acc.usageDate !== today) {
      acc.usageDate = today;
      acc.daily = { scholar: 0, debater: 0, halalScan: 0 };
    }
    if (acc.usageMonth !== month) {
      acc.usageMonth = month;
      acc.monthly = { personalMinutes: 0 };
    }

    return acc;
  }

  _serialize(acc) {
    const isPro = acc.tier === 'pro';
    const limits = isPro ? PRO_LIMITS : FREE_LIMITS;
    return {
      deviceId: acc.deviceId,
      tier: acc.tier,
      plan: acc.plan,
      isPro,
      showAds: limits.showAds,
      expiresAt: acc.expiresAt,
      appliedCoupon: acc.appliedCoupon || null,
      limits,
      usage: {
        scholarToday: acc.daily.scholar || 0,
        debaterToday: acc.daily.debater || 0,
        halalScanToday: acc.daily.halalScan || 0,
        personalMinutesMonth: Number((acc.monthly.personalMinutes || 0).toFixed(2))
      },
      remaining: {
        scholarToday: limits.scholarPerDay < 0 ? -1 : Math.max(0, limits.scholarPerDay - (acc.daily.scholar || 0)),
        debaterToday: limits.debaterPerDay < 0 ? -1 : Math.max(0, limits.debaterPerDay - (acc.daily.debater || 0)),
        halalScanToday: limits.halalScanPerDay < 0 ? -1 : Math.max(0, limits.halalScanPerDay - (acc.daily.halalScan || 0)),
        personalMinutesMonth: Math.max(0, Number((limits.personalMinutesPerMonth - (acc.monthly.personalMinutes || 0)).toFixed(2)))
      },
      plans: [
        { id: 'monthly', name: 'NoorPath Pro Monthly', price: PLAN_PRICES.monthly, priceLabel: '$4.99 / mo', savings: null },
        { id: 'annual', name: 'NoorPath Pro Annual', price: PLAN_PRICES.annual, priceLabel: '$39.99 / yr', savings: 'Save 33%' },
        { id: 'lifetime', name: 'Ummah Lifetime Supporter', price: PLAN_PRICES.lifetime, priceLabel: '$79.99 once', savings: 'Best Forever' }
      ]
    };
  }

  getEntitlement(deviceId) {
    const acc = this._getOrCreateAccount(deviceId);
    return this._serialize(acc);
  }

  consumeQuota(deviceId, featureKey, amount = 1) {
    const acc = this._getOrCreateAccount(deviceId);
    const isPro = acc.tier === 'pro';
    const limits = isPro ? PRO_LIMITS : FREE_LIMITS;

    if (featureKey === 'scholar') {
      if (limits.scholarPerDay >= 0 && (acc.daily.scholar || 0) >= limits.scholarPerDay) {
        return {
          allowed: false,
          upgradeReason: 'You reached today’s 5 free AI Scholar questions. Upgrade to NoorPath Pro for unlimited cited research.',
          entitlement: this._serialize(acc)
        };
      }
      acc.daily.scholar = (acc.daily.scholar || 0) + amount;
    } else if (featureKey === 'debater') {
      if (limits.debaterPerDay >= 0 && (acc.daily.debater || 0) >= limits.debaterPerDay) {
        return {
          allowed: false,
          upgradeReason: 'You reached today’s 5 free dialogue turns. Upgrade to NoorPath Pro for unlimited debates & Dawah practice.',
          entitlement: this._serialize(acc)
        };
      }
      acc.daily.debater = (acc.daily.debater || 0) + amount;
    } else if (featureKey === 'halalScan') {
      if (limits.halalScanPerDay >= 0 && (acc.daily.halalScan || 0) >= limits.halalScanPerDay) {
        return {
          allowed: false,
          upgradeReason: 'You reached today’s 3 free AI Halal scans. Upgrade to NoorPath Pro for unlimited camera label scanning.',
          entitlement: this._serialize(acc)
        };
      }
      acc.daily.halalScan = (acc.daily.halalScan || 0) + amount;
    } else if (featureKey === 'personalMinutes') {
      if ((acc.monthly.personalMinutes || 0) + amount > limits.personalMinutesPerMonth) {
        return {
          allowed: false,
          upgradeReason: `Monthly personal mic translation limit reached (${limits.personalMinutesPerMonth} min). Upgrade to NoorPath Pro for 300 mins/month.`,
          entitlement: this._serialize(acc)
        };
      }
      acc.monthly.personalMinutes = (acc.monthly.personalMinutes || 0) + amount;
    }

    acc.updatedAt = Date.now();
    this._saveToDisk();
    return { allowed: true, upgradeReason: null, entitlement: this._serialize(acc) };
  }

  activatePlan(deviceId, { plan = 'annual', coupon = null } = {}) {
    const acc = this._getOrCreateAccount(deviceId);
    const validPlans = new Set(['monthly', 'annual', 'lifetime', 'preview_trial']);
    const chosenPlan = validPlans.has(plan) ? plan : 'annual';
    acc.tier = 'pro';
    acc.plan = chosenPlan;
    if (chosenPlan === 'lifetime') {
      acc.expiresAt = null;
    } else if (chosenPlan === 'monthly') {
      acc.expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    } else if (chosenPlan === 'annual') {
      acc.expiresAt = Date.now() + 365 * 24 * 60 * 60 * 1000;
    } else {
      acc.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
    }
    if (coupon && coupon.code) {
      acc.appliedCoupon = {
        code: coupon.code,
        affiliateId: coupon.affiliateId || null,
        affiliateName: coupon.affiliateName || '',
        discountPercent: coupon.discountPercent || 10,
        originalPrice: coupon.originalPrice,
        discountAmount: coupon.discountAmount,
        finalPrice: coupon.finalPrice,
        appliedAt: Date.now()
      };
    } else {
      acc.appliedCoupon = null;
    }
    acc.updatedAt = Date.now();
    this._saveToDisk();
    return this._serialize(acc);
  }

  downgradeToFree(deviceId) {
    const acc = this._getOrCreateAccount(deviceId);
    acc.tier = 'free';
    acc.plan = 'free';
    acc.expiresAt = null;
    acc.appliedCoupon = null;
    acc.updatedAt = Date.now();
    this._saveToDisk();
    return this._serialize(acc);
  }

  getHalalNativeAds(placement = 'library') {
    const matching = HALAL_NATIVE_ADS.filter((ad) => ad.placements.includes(placement));
    return matching.length > 0 ? matching : HALAL_NATIVE_ADS;
  }
}

module.exports = { SubscriptionService, FREE_LIMITS, PRO_LIMITS, HALAL_NATIVE_ADS, PLAN_PRICES };
