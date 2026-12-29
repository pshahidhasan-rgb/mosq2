/**
 * Affiliate & Coupon Discount Service
 *
 * Persists affiliates, redemptions (with exact pricing & commission snapshots),
 * and payout history atomically in data/affiliates.json (git-ignored).
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DEFAULT_AFFILIATES_FILE = path.join(DEFAULT_DATA_DIR, 'affiliates.json');

const PLAN_PRICES = Object.freeze({
  monthly: 4.99,
  annual: 39.99,
  lifetime: 79.99
});

const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://187.52.124.4.sslip.io').replace(/\/+$/, '');
const CODE_REGEX = /^[A-Z0-9_-]{3,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function roundMoney(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function clampNumber(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function normalizeCode(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function normalizeEmail(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

function maskDeviceId(deviceId) {
  const s = String(deviceId || 'anonymous');
  if (s.length <= 8) return s.slice(0, 2) + '••••';
  return s.slice(0, 4) + '••••' + s.slice(-4);
}

function hashPassword(password) {
  if (!password || typeof password !== 'string') return null;
  const trimmed = password.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(trimmed, salt, 32).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, pwObj) {
  if (!password || typeof password !== 'string' || !pwObj || !pwObj.salt || !pwObj.hash) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password.trim(), pwObj.salt, 32);
    const expected = Buffer.from(pwObj.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

function csvEscape(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function computePricingForDiscount(discountPercent) {
  const pct = clampNumber(discountPercent, 0, 50, 10);
  const pricingByPlan = {};
  for (const [planId, basePrice] of Object.entries(PLAN_PRICES)) {
    const discountAmount = roundMoney(basePrice * (pct / 100));
    const finalPrice = roundMoney(Math.max(0, basePrice - discountAmount));
    pricingByPlan[planId] = {
      originalPrice: basePrice,
      discountPercent: pct,
      discountAmount,
      finalPrice
    };
  }
  return pricingByPlan;
}

class AffiliateService {
  constructor(options = {}) {
    this.dataFile = options.dataFile || DEFAULT_AFFILIATES_FILE;
    this.dataDir = path.dirname(this.dataFile);
    this.state = {
      affiliates: [],
      redemptions: [],
      payouts: []
    };
    this._loadFromDisk();
  }

  _loadFromDisk() {
    try {
      if (!fs.existsSync(this.dataFile)) return;
      const parsed = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        this.state.affiliates = Array.isArray(parsed.affiliates) ? parsed.affiliates : [];
        this.state.redemptions = Array.isArray(parsed.redemptions) ? parsed.redemptions : [];
        this.state.payouts = Array.isArray(parsed.payouts) ? parsed.payouts : [];
      }
    } catch (_) {
      // Keep clean default state if file is unreadable
    }
  }

  _saveToDisk() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    const tmpFile = `${this.dataFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.dataFile);
  }

  _findById(id) {
    return this.state.affiliates.find((a) => a.id === id) || null;
  }

  _findByCode(code) {
    const norm = normalizeCode(code);
    if (!norm) return null;
    return this.state.affiliates.find((a) => a.code === norm) || null;
  }

  _findByEmail(email) {
    const norm = normalizeEmail(email);
    if (!norm) return null;
    return this.state.affiliates.find((a) => a.email && a.email === norm) || null;
  }

  suggestUniqueCode(name = 'NOOR') {
    const base = String(name || 'NOOR')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 12) || 'NOOR';
    let candidate = `${base}10`;
    if (candidate.length < 3) candidate = 'NOOR10';
    let suffix = 2;
    while (this._findByCode(candidate)) {
      candidate = `${base.slice(0, 10)}${suffix}10`;
      suffix += 1;
      if (suffix > 999) {
        candidate = `NP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        break;
      }
    }
    return candidate;
  }

  isCodeAvailable(rawCode) {
    const code = normalizeCode(rawCode);
    if (!CODE_REGEX.test(code)) {
      return { valid: false, available: false, code, error: 'Code must be 3–24 letters, numbers, hyphens, or underscores.' };
    }
    const taken = Boolean(this._findByCode(code));
    return { valid: true, available: !taken, code, error: taken ? 'This coupon code is already taken.' : null };
  }

  _computeAffiliateStats(affiliate) {
    const rows = this.state.redemptions.filter((r) => r.affiliateId === affiliate.id);
    let grossRevenue = 0;
    let totalDiscountGiven = 0;
    let netRevenue = 0;
    let totalCommission = 0;
    let unpaidCommission = 0;
    let paidCommission = 0;
    let lastRedemptionAt = null;

    for (const r of rows) {
      grossRevenue += Number(r.originalPrice || 0);
      totalDiscountGiven += Number(r.discountAmount || 0);
      netRevenue += Number(r.finalPrice || 0);
      const comm = Number(r.commissionAmount || 0);
      totalCommission += comm;
      if (r.payoutStatus === 'paid') {
        paidCommission += comm;
      } else {
        unpaidCommission += comm;
      }
      if (!lastRedemptionAt || r.createdAt > lastRedemptionAt) {
        lastRedemptionAt = r.createdAt;
      }
    }

    return {
      redemptionCount: rows.length,
      grossRevenue: roundMoney(grossRevenue),
      totalDiscountGiven: roundMoney(totalDiscountGiven),
      netRevenue: roundMoney(netRevenue),
      totalCommission: roundMoney(totalCommission),
      unpaidCommission: roundMoney(unpaidCommission),
      paidCommission: roundMoney(paidCommission),
      lastRedemptionAt
    };
  }

  _sanitizeAffiliate(affiliate, includeStats = false) {
    if (!affiliate) return null;
    const base = {
      id: affiliate.id,
      name: affiliate.name,
      email: affiliate.email || '',
      channel: affiliate.channel || '',
      code: affiliate.code,
      discountPercent: affiliate.discountPercent,
      commissionPercent: affiliate.commissionPercent,
      status: affiliate.status,
      source: affiliate.source || 'admin',
      notes: affiliate.notes || '',
      hasPortalPassword: Boolean(affiliate.passwordAuth && affiliate.passwordAuth.hash),
      createdAt: affiliate.createdAt,
      updatedAt: affiliate.updatedAt
    };
    if (includeStats) {
      return { ...base, ...this._computeAffiliateStats(affiliate) };
    }
    return base;
  }

  // ── ADMIN CRUD ──────────────────────────────────────────────

  createAffiliate({ name, email = '', channel = '', code = '', discountPercent = 10, commissionPercent = 20, password = '', notes = '', source = 'admin' } = {}) {
    const cleanName = String(name || '').trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new Error('Affiliate name must be between 2 and 80 characters.');
    }

    const cleanEmail = normalizeEmail(email);
    if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (cleanEmail && this._findByEmail(cleanEmail)) {
      throw new Error('An affiliate with this email already exists.');
    }

    let finalCode = code ? normalizeCode(code) : this.suggestUniqueCode(cleanName);
    if (!CODE_REGEX.test(finalCode)) {
      throw new Error('Coupon code must be 3–24 characters (A–Z, 0–9, _ or -).');
    }
    if (this._findByCode(finalCode)) {
      throw new Error(`Coupon code "${finalCode}" is already assigned to another affiliate.`);
    }

    let passwordAuth = null;
    if (password && String(password).trim()) {
      passwordAuth = hashPassword(String(password));
    }

    const now = Date.now();
    const record = {
      id: `aff_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      email: cleanEmail,
      channel: String(channel || '').trim().slice(0, 120),
      code: finalCode,
      discountPercent: clampNumber(discountPercent, 1, 50, 10),
      commissionPercent: clampNumber(commissionPercent, 0, 60, 20),
      status: 'active',
      source: source === 'self_signup' ? 'self_signup' : 'admin',
      notes: String(notes || '').trim().slice(0, 400),
      passwordAuth,
      createdAt: now,
      updatedAt: now
    };

    this.state.affiliates.unshift(record);
    this._saveToDisk();
    return this._sanitizeAffiliate(record, true);
  }

  updateAffiliate(id, patch = {}) {
    const aff = this._findById(id);
    if (!aff) {
      throw new Error('Affiliate not found.');
    }

    if (patch.name !== undefined) {
      const cleanName = String(patch.name || '').trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        throw new Error('Affiliate name must be between 2 and 80 characters.');
      }
      aff.name = cleanName;
    }

    if (patch.email !== undefined) {
      const cleanEmail = normalizeEmail(patch.email);
      if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
        throw new Error('Please enter a valid email address.');
      }
      if (cleanEmail) {
        const existing = this._findByEmail(cleanEmail);
        if (existing && existing.id !== aff.id) {
          throw new Error('Another affiliate is already using this email.');
        }
      }
      aff.email = cleanEmail;
    }

    if (patch.channel !== undefined) {
      aff.channel = String(patch.channel || '').trim().slice(0, 120);
    }

    if (patch.code !== undefined) {
      const nextCode = normalizeCode(patch.code);
      if (!CODE_REGEX.test(nextCode)) {
        throw new Error('Coupon code must be 3–24 characters (A–Z, 0–9, _ or -).');
      }
      const existing = this._findByCode(nextCode);
      if (existing && existing.id !== aff.id) {
        throw new Error(`Coupon code "${nextCode}" is already taken.`);
      }
      aff.code = nextCode;
    }

    if (patch.discountPercent !== undefined) {
      aff.discountPercent = clampNumber(patch.discountPercent, 1, 50, aff.discountPercent);
    }

    if (patch.commissionPercent !== undefined) {
      aff.commissionPercent = clampNumber(patch.commissionPercent, 0, 60, aff.commissionPercent);
    }

    if (patch.status !== undefined) {
      if (patch.status !== 'active' && patch.status !== 'paused') {
        throw new Error('Status must be "active" or "paused".');
      }
      aff.status = patch.status;
    }

    if (patch.notes !== undefined) {
      aff.notes = String(patch.notes || '').trim().slice(0, 400);
    }

    if (patch.password !== undefined && String(patch.password).trim() !== '') {
      aff.passwordAuth = hashPassword(String(patch.password));
    }

    aff.updatedAt = Date.now();
    this._saveToDisk();
    return this._sanitizeAffiliate(aff, true);
  }

  deleteAffiliate(id) {
    const idx = this.state.affiliates.findIndex((a) => a.id === id);
    if (idx === -1) {
      throw new Error('Affiliate not found.');
    }
    const [removed] = this.state.affiliates.splice(idx, 1);
    // Preserve historical redemptions for accounting integrity; flag affiliate as deleted
    for (const r of this.state.redemptions) {
      if (r.affiliateId === removed.id) {
        r.affiliateDeleted = true;
      }
    }
    this._saveToDisk();
    return this._sanitizeAffiliate(removed, false);
  }

  listAffiliatesWithStats() {
    return this.state.affiliates.map((a) => this._sanitizeAffiliate(a, true));
  }

  getAdminDashboard({ affiliateId = '', code = '', search = '', limit = 250 } = {}) {
    const affiliates = this.listAffiliatesWithStats();

    let totalRedemptions = 0;
    let grossRevenue = 0;
    let totalDiscountGiven = 0;
    let netRevenue = 0;
    let totalCommission = 0;
    let unpaidCommission = 0;
    let paidCommission = 0;

    for (const r of this.state.redemptions) {
      totalRedemptions += 1;
      grossRevenue += Number(r.originalPrice || 0);
      totalDiscountGiven += Number(r.discountAmount || 0);
      netRevenue += Number(r.finalPrice || 0);
      const comm = Number(r.commissionAmount || 0);
      totalCommission += comm;
      if (r.payoutStatus === 'paid') {
        paidCommission += comm;
      } else {
        unpaidCommission += comm;
      }
    }

    const filterAffId = String(affiliateId || '').trim();
    const filterCode = normalizeCode(code);
    const q = String(search || '').trim().toLowerCase();

    const filteredRedemptions = this.state.redemptions
      .filter((r) => {
        if (filterAffId && r.affiliateId !== filterAffId) return false;
        if (filterCode && r.couponCode !== filterCode) return false;
        if (q) {
          const hay = `${r.couponCode} ${r.affiliateName} ${r.affiliateEmail || ''} ${r.deviceId} ${r.plan} ${r.payoutStatus}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, Math.max(1, Math.min(1000, Number(limit) || 250)));

    const payouts = [...this.state.payouts].sort((a, b) => b.paidAt - a.paidAt).slice(0, 100);

    return {
      summary: {
        totalAffiliates: affiliates.length,
        activeAffiliates: affiliates.filter((a) => a.status === 'active').length,
        pausedAffiliates: affiliates.filter((a) => a.status === 'paused').length,
        totalRedemptions,
        grossRevenue: roundMoney(grossRevenue),
        totalDiscountGiven: roundMoney(totalDiscountGiven),
        netRevenue: roundMoney(netRevenue),
        totalCommission: roundMoney(totalCommission),
        unpaidCommission: roundMoney(unpaidCommission),
        paidCommission: roundMoney(paidCommission)
      },
      affiliates,
      redemptions: filteredRedemptions,
      payouts
    };
  }

  markAffiliateCommissionsPaid(affiliateId, { note = '' } = {}) {
    const aff = this._findById(affiliateId);
    if (!aff) {
      throw new Error('Affiliate not found.');
    }

    const now = Date.now();
    let paidAmount = 0;
    let count = 0;

    for (const r of this.state.redemptions) {
      if (r.affiliateId === aff.id && r.payoutStatus !== 'paid') {
        r.payoutStatus = 'paid';
        r.paidAt = now;
        paidAmount += Number(r.commissionAmount || 0);
        count += 1;
      }
    }

    if (count === 0) {
      return {
        affiliate: this._sanitizeAffiliate(aff, true),
        payout: null,
        message: 'No unpaid commissions for this affiliate.'
      };
    }

    const payout = {
      id: `pay_${crypto.randomBytes(6).toString('hex')}`,
      affiliateId: aff.id,
      affiliateName: aff.name,
      couponCode: aff.code,
      amount: roundMoney(paidAmount),
      redemptionCount: count,
      note: String(note || '').trim().slice(0, 240),
      paidAt: now
    };
    this.state.payouts.unshift(payout);
    aff.updatedAt = now;
    this._saveToDisk();

    return {
      affiliate: this._sanitizeAffiliate(aff, true),
      payout,
      message: `Marked ${count} redemption(s) ($${payout.amount.toFixed(2)}) as paid.`
    };
  }

  exportRedemptionsCsv({ affiliateId = '', code = '' } = {}) {
    const filterAffId = String(affiliateId || '').trim();
    const filterCode = normalizeCode(code);

    const rows = this.state.redemptions
      .filter((r) => {
        if (filterAffId && r.affiliateId !== filterAffId) return false;
        if (filterCode && r.couponCode !== filterCode) return false;
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt);

    const header = [
      'Date',
      'Redemption ID',
      'Coupon Code',
      'Affiliate Name',
      'Affiliate Email',
      'Subscriber Device ID',
      'Plan',
      'Original Price',
      'Discount %',
      'Discount Amount',
      'Final Price',
      'Commission %',
      'Commission Amount',
      'Payout Status'
    ].join(',');

    const lines = rows.map((r) => [
      new Date(r.createdAt).toISOString(),
      r.id,
      r.couponCode,
      r.affiliateName,
      r.affiliateEmail || '',
      r.deviceId,
      r.plan,
      Number(r.originalPrice || 0).toFixed(2),
      r.discountPercent,
      Number(r.discountAmount || 0).toFixed(2),
      Number(r.finalPrice || 0).toFixed(2),
      r.commissionPercent,
      Number(r.commissionAmount || 0).toFixed(2),
      r.payoutStatus
    ].map(csvEscape).join(','));

    return [header, ...lines].join('\n') + '\n';
  }

  // ── SELF-SERVICE PARTNER AUTH & PORTAL ──────────────────────

  signupAffiliate({ name, email, channel = '', password, code = '' } = {}) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error('A valid email address is required to create your partner account.');
    }
    if (!password || String(password).trim().length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    return this.createAffiliate({
      name,
      email: cleanEmail,
      channel,
      code,
      discountPercent: 10,
      commissionPercent: 20,
      password,
      source: 'self_signup'
    });
  }

  authenticateAffiliate({ identifier, password } = {}) {
    const rawId = String(identifier || '').trim();
    if (!rawId || !password) {
      return null;
    }
    let aff = null;
    if (rawId.includes('@')) {
      aff = this._findByEmail(rawId);
    } else {
      aff = this._findByCode(rawId);
    }
    if (!aff || !aff.passwordAuth) return null;
    if (!verifyPassword(String(password), aff.passwordAuth)) return null;
    return this._sanitizeAffiliate(aff, true);
  }

  getPartnerDashboard(affiliateId) {
    const aff = this._findById(affiliateId);
    if (!aff) return null;
    const stats = this._computeAffiliateStats(aff);
    const redemptions = this.state.redemptions
      .filter((r) => r.affiliateId === aff.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 200)
      .map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        couponCode: r.couponCode,
        deviceLabel: maskDeviceId(r.deviceId),
        plan: r.plan,
        originalPrice: r.originalPrice,
        discountPercent: r.discountPercent,
        discountAmount: r.discountAmount,
        finalPrice: r.finalPrice,
        commissionPercent: r.commissionPercent,
        commissionAmount: r.commissionAmount,
        payoutStatus: r.payoutStatus
      }));

    const payouts = this.state.payouts
      .filter((p) => p.affiliateId === aff.id)
      .sort((a, b) => b.paidAt - a.paidAt)
      .slice(0, 50);

    return {
      affiliate: this._sanitizeAffiliate(aff, false),
      stats,
      shareLinks: {
        appPaywallLink: `noorpath://paywall?code=${encodeURIComponent(aff.code)}`,
        webJoinLink: `${PUBLIC_BASE_URL}/join?code=${encodeURIComponent(aff.code)}`,
        promoMessage: `Get ${aff.discountPercent}% OFF NoorPath Pro (Live Khutbah translation, AI Scholar, Prayer Times & Ad-Free Library)! Use my code ${aff.code} at checkout inside the NoorPath app.`
      },
      redemptions,
      payouts
    };
  }

  // ── MOBILE COUPON VALIDATION & REDEMPTION ───────────────────

  validateCoupon(rawCode, plan = 'annual') {
    const code = normalizeCode(rawCode);
    if (!code) {
      return { valid: false, code: '', error: 'Please enter a coupon code.' };
    }
    if (!CODE_REGEX.test(code)) {
      return { valid: false, code, error: 'Invalid coupon code format.' };
    }
    const aff = this._findByCode(code);
    if (!aff) {
      return { valid: false, code, error: `Coupon code "${code}" was not found.` };
    }
    if (aff.status !== 'active') {
      return { valid: false, code, error: `Coupon code "${code}" is currently paused.` };
    }

    const chosenPlan = Object.prototype.hasOwnProperty.call(PLAN_PRICES, plan) ? plan : 'annual';
    const pricingByPlan = computePricingForDiscount(aff.discountPercent);
    return {
      valid: true,
      code: aff.code,
      affiliateId: aff.id,
      affiliateName: aff.name,
      discountPercent: aff.discountPercent,
      commissionPercent: aff.commissionPercent,
      pricingByPlan,
      selectedPlanPricing: pricingByPlan[chosenPlan],
      error: null
    };
  }

  recordRedemption({ code, deviceId, plan = 'annual' } = {}) {
    const chosenPlan = Object.prototype.hasOwnProperty.call(PLAN_PRICES, plan) ? plan : 'annual';
    const check = this.validateCoupon(code, chosenPlan);
    if (!check.valid) {
      throw new Error(check.error || 'Invalid coupon code.');
    }

    const cleanDevice = String(deviceId || 'anonymous').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'anonymous';
    const now = Date.now();

    // Double-tap deduplication: identical (deviceId, code, plan) within 60 seconds returns existing entry
    const recentDup = this.state.redemptions.find(
      (r) => r.deviceId === cleanDevice && r.couponCode === check.code && r.plan === chosenPlan && (now - r.createdAt) < 60 * 1000
    );
    if (recentDup) {
      return { redemption: recentDup, deduplicated: true, coupon: check };
    }

    const aff = this._findById(check.affiliateId);
    const pricing = check.selectedPlanPricing;
    const commissionAmount = roundMoney(pricing.finalPrice * (aff.commissionPercent / 100));

    const redemption = {
      id: `red_${crypto.randomBytes(6).toString('hex')}`,
      affiliateId: aff.id,
      affiliateName: aff.name,
      affiliateEmail: aff.email || '',
      couponCode: aff.code,
      deviceId: cleanDevice,
      plan: chosenPlan,
      originalPrice: pricing.originalPrice,
      discountPercent: pricing.discountPercent,
      discountAmount: pricing.discountAmount,
      finalPrice: pricing.finalPrice,
      commissionPercent: aff.commissionPercent,
      commissionAmount,
      payoutStatus: 'unpaid',
      paidAt: null,
      createdAt: now
    };

    this.state.redemptions.unshift(redemption);
    this._saveToDisk();

    return { redemption, deduplicated: false, coupon: check };
  }
}

module.exports = {
  AffiliateService,
  PLAN_PRICES,
  normalizeCode,
  computePricingForDiscount
};
