/**
 * NoorPath Affiliate & 10% Coupon Discount System — Comprehensive Verification Suite
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { AffiliateService } = require('../server/services/affiliateService');
const authService = require('../server/services/authService');

const PORT = 3491;
const BASE = `http://127.0.0.1:${PORT}`;

async function reqJson(urlPath, { method = 'GET', body = null, token = null } = {}) {
  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  return { status: res.status, text, json };
}

async function runUnitTests() {
  const tmpFile = path.join(os.tmpdir(), `noorpath-aff-unit-${Date.now()}.json`);
  try {
    const svc = new AffiliateService({ dataFile: tmpFile });
    const aff = svc.createAffiliate({ name: 'Shaykh Bilal', email: 'bilal@example.com', code: 'bilal10' });
    assert.strictEqual(aff.code, 'BILAL10');
    assert.strictEqual(aff.discountPercent, 10);
    assert.strictEqual(aff.commissionPercent, 20);

    // Duplicate code rejected
    assert.throws(() => svc.createAffiliate({ name: 'Other', code: 'BILAL10' }), /already assigned/i);

    // Validation & 10% math across all 3 plans
    const v = svc.validateCoupon('bilal10', 'annual');
    assert.strictEqual(v.valid, true);
    assert.strictEqual(v.pricingByPlan.monthly.finalPrice, 4.49);
    assert.strictEqual(v.pricingByPlan.annual.finalPrice, 35.99);
    assert.strictEqual(v.pricingByPlan.lifetime.finalPrice, 71.99);

    // Redemption + double-tap dedup
    const r1 = svc.recordRedemption({ code: 'BILAL10', deviceId: 'dev_test_001', plan: 'annual' });
    assert.strictEqual(r1.deduplicated, false);
    assert.strictEqual(r1.redemption.commissionAmount, 7.2); // 20% of 35.99 = 7.198 -> 7.20
    const r2 = svc.recordRedemption({ code: 'BILAL10', deviceId: 'dev_test_001', plan: 'annual' });
    assert.strictEqual(r2.deduplicated, true);

    // Reload from disk to verify atomic persistence
    const svc2 = new AffiliateService({ dataFile: tmpFile });
    const dash = svc2.getAdminDashboard();
    assert.strictEqual(dash.summary.totalAffiliates, 1);
    assert.strictEqual(dash.summary.totalRedemptions, 1);
    assert.strictEqual(dash.summary.unpaidCommission, 7.2);

    // Mark paid
    const paid = svc2.markAffiliateCommissionsPaid(aff.id, { note: 'Wise #123' });
    assert.strictEqual(paid.payout.amount, 7.2);
    assert.strictEqual(svc2.getAdminDashboard().summary.paidCommission, 7.2);
    assert.strictEqual(svc2.getAdminDashboard().summary.unpaidCommission, 0);

    // Pause blocks redemption
    svc2.updateAffiliate(aff.id, { status: 'paused' });
    assert.strictEqual(svc2.validateCoupon('BILAL10').valid, false);

    // CSV export
    const csv = svc2.exportRedemptionsCsv();
    assert(csv.includes('BILAL10') && csv.includes('dev_test_001') && csv.includes('paid'));

    console.log('  PASS: AffiliateService unit tests (CRUD, 10% math, dedup, reload, mark-paid, pause, CSV)');
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE}/api/status`);
      if (res.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not start in time');
}

async function runHttpTests() {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    await waitForServer();

    // /api/status flag
    const statusRes = await reqJson('/api/status');
    assert.strictEqual(statusRes.json.providers.affiliateSystem, true);

    // Vanity route & HTML pages
    const affPage = await fetch(`${BASE}/affiliate`);
    assert.strictEqual(affPage.status, 200);
    const affHtml = await affPage.text();
    assert(affHtml.includes('NoorPath Partner Portal'));

    const adminPage = await fetch(`${BASE}/admin.html`);
    const adminHtml = await adminPage.text();
    assert(adminHtml.includes('btn-nav-affiliates') && adminHtml.includes('affiliates-admin.js'));

    // Unauthenticated admin routes blocked
    assert.strictEqual((await reqJson('/api/admin/affiliates/dashboard')).status, 401);

    // Master Admin login
    const adminToken = authService.issueAdminToken();
    const codeTag = `TST${Math.floor(100 + Math.random() * 899)}`;

    // 1. Admin creates affiliate
    const createRes = await reqJson('/api/admin/affiliates', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Ustadh Tariq', email: `${codeTag.toLowerCase()}@example.com`, code: codeTag, channel: '@tariq' }
    });
    assert.strictEqual(createRes.status, 201);
    const affId = createRes.json.affiliate.id;
    assert.strictEqual(createRes.json.affiliate.code, codeTag);

    // 2. Self-service signup
    const suCode = `SU${Math.floor(100 + Math.random() * 899)}`;
    const suRes = await reqJson('/api/affiliate/signup', {
      method: 'POST',
      body: {
        name: 'Sister Amina',
        email: `${suCode.toLowerCase()}@example.com`,
        code: suCode,
        password: 'password123'
      }
    });
    assert.strictEqual(suRes.status, 201);
    const partnerToken = suRes.json.token;
    assert(partnerToken);

    // Strict isolation: affiliate token gets 403 on admin endpoints & sessions
    assert.strictEqual((await reqJson('/api/admin/affiliates/dashboard', { token: partnerToken })).status, 403);
    assert.strictEqual((await reqJson('/api/sessions', { token: partnerToken })).status, 403);

    // Partner login by code works
    const loginRes = await reqJson('/api/affiliate/login', {
      method: 'POST',
      body: { identifier: suCode, password: 'password123' }
    });
    assert.strictEqual(loginRes.status, 200);
    assert.strictEqual(loginRes.json.dashboard.affiliate.code, suCode);

    // 3. Mobile coupon validation + Pro activation with coupon
    const valRes = await reqJson('/api/mobile/coupon/validate', {
      method: 'POST',
      body: { code: codeTag.toLowerCase(), plan: 'annual' }
    });
    assert.strictEqual(valRes.status, 200);
    assert.strictEqual(valRes.json.selectedPlanPricing.finalPrice, 35.99);

    const invalidAct = await reqJson('/api/mobile/subscription/activate', {
      method: 'POST',
      body: { deviceId: 'dev_bad_coupon', plan: 'annual', couponCode: 'NOPE999' }
    });
    assert.strictEqual(invalidAct.status, 400);

    const actRes = await reqJson('/api/mobile/subscription/activate', {
      method: 'POST',
      body: { deviceId: `dev_e2e_${codeTag}`, plan: 'annual', couponCode: codeTag }
    });
    assert.strictEqual(actRes.status, 200);
    assert.strictEqual(actRes.json.entitlement.isPro, true);
    assert.strictEqual(actRes.json.entitlement.appliedCoupon.code, codeTag);
    assert.strictEqual(actRes.json.redemption.finalPrice, 35.99);

    // 4. Verify Admin Dashboard tracks it + CSV export works
    const dashRes = await reqJson(`/api/admin/affiliates/dashboard?affiliateId=${encodeURIComponent(affId)}`, { token: adminToken });
    assert.strictEqual(dashRes.status, 200);
    assert(dashRes.json.redemptions.some((r) => r.couponCode === codeTag && r.deviceId === `dev_e2e_${codeTag}`));

    const csvRes = await reqJson(`/api/admin/affiliates/export.csv?affiliateId=${encodeURIComponent(affId)}`, { token: adminToken });
    assert.strictEqual(csvRes.status, 200);
    assert(csvRes.text.includes(codeTag));

    // Cleanup created test affiliates
    await reqJson(`/api/admin/affiliates/${encodeURIComponent(affId)}`, { method: 'DELETE', token: adminToken });
    await reqJson(`/api/admin/affiliates/${encodeURIComponent(suRes.json.dashboard.affiliate.id)}`, { method: 'DELETE', token: adminToken });

    console.log('  PASS: Affiliate HTTP E2E tests (admin CRUD, partner signup/login, 403 isolation, mobile coupon validation/activation, CSV)');
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
  }
}

(async () => {
  console.log('\n=== NoorPath Affiliate & 10% Coupon System Verification ===');
  await runUnitTests();
  await runHttpTests();
  console.log('=== ALL AFFILIATE SYSTEM TESTS PASSED ===\n');
})();
