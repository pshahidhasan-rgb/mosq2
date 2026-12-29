/**
 * NoorPath — Cryptographic Authentication & Scoped Session/Trial Token Service
 * Uses HMAC-SHA256 signed tokens with constant-time verification (zero external deps).
 *
 * Roles:
 *  - 'admin':   Full Master Admin access to all mosque sessions, archives, editing, sharing, and controls.
 *  - 'session': Strictly scoped to ONE shared mosque sessionId unlocked with that session's share password;
 *               carries a password fingerprint so changing/disabling the password revokes tokens immediately.
 *  - 'trial':   Strictly scoped to ONE single temporary sessionId; expires automatically
 *               and cannot view/modify any other session or archive.
 */

const crypto = require('crypto');

const ADMIN_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;   // 7 days
const SESSION_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (immediately revocable on password change/disable)
const TRIAL_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;        // 2 hours max
const AFFILIATE_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getAdminPin() {
  return (process.env.ADMIN_PIN || 'mosq2026').trim();
}

function getSigningSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
    return process.env.AUTH_SECRET.trim();
  }
  // Keep legacy salt string unchanged so existing Imam sessions remain valid on deploy
  return crypto
    .createHash('sha256')
    .update(`mishkah-ai-auth-secret-v1:${getAdminPin()}`)
    .digest('hex');
}

function base64UrlEncode(str) {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signPayload(payloadObj) {
  const payloadStr = base64UrlEncode(JSON.stringify(payloadObj));
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadStr)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${payloadStr}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const trimmed = token.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return null;

  const payloadStr = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadStr)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadStr));
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    if (payload.role !== 'admin' && payload.role !== 'trial' && payload.role !== 'session' && payload.role !== 'affiliate') return null;
    if ((payload.role === 'trial' || payload.role === 'session') && (!payload.sessionId || typeof payload.sessionId !== 'string')) {
      return null;
    }
    if (payload.role === 'session' && (!payload.fp || typeof payload.fp !== 'string')) {
      return null;
    }
    if (payload.role === 'affiliate' && (!payload.affiliateId || typeof payload.affiliateId !== 'string')) {
      return null;
    }
    return payload;
  } catch (_) {
    return null;
  }
}

function verifyAdminPin(pin) {
  if (!pin || typeof pin !== 'string') return false;
  const a = Buffer.from(pin.trim(), 'utf8');
  const b = Buffer.from(getAdminPin(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function issueAdminToken() {
  const now = Date.now();
  return signPayload({
    role: 'admin',
    iat: now,
    exp: now + ADMIN_TOKEN_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  });
}

function hashSessionPassword(password) {
  if (!password || typeof password !== 'string') {
    throw new Error('Password is required');
  }
  const trimmed = password.trim();
  if (trimmed.length < 4 || trimmed.length > 128) {
    throw new Error('Password must be between 4 and 128 characters');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(trimmed, salt, 32).toString('hex');
  const fingerprint = crypto
    .createHash('sha256')
    .update(`${salt}:${hash}`)
    .digest('hex')
    .slice(0, 12);
  return { salt, hash, fingerprint };
}

function verifySessionPassword(password, shareSecret) {
  if (!password || typeof password !== 'string' || !shareSecret || !shareSecret.salt || !shareSecret.hash) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password.trim(), shareSecret.salt, 32);
    const expected = Buffer.from(shareSecret.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

function issueSessionToken(sessionId, fingerprint) {
  const now = Date.now();
  return signPayload({
    role: 'session',
    sessionId,
    fp: fingerprint,
    iat: now,
    exp: now + SESSION_TOKEN_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  });
}

function issueTrialToken(sessionId) {
  const now = Date.now();
  return signPayload({
    role: 'trial',
    sessionId,
    iat: now,
    exp: now + TRIAL_TOKEN_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  });
}

function issueAffiliateToken(affiliateId) {
  const now = Date.now();
  return signPayload({
    role: 'affiliate',
    affiliateId,
    iat: now,
    exp: now + AFFILIATE_TOKEN_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  });
}

function extractTokenFromRequest(req) {
  if (!req) return null;
  const authHeader = req.headers && req.headers.authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  if (req.body && typeof req.body.token === 'string' && req.body.token.trim()) {
    return req.body.token.trim();
  }
  return null;
}

function authenticateRequest(req) {
  const token = extractTokenFromRequest(req);
  return verifyToken(token);
}

function canControlSession(auth, targetSessionId, canonicalSessionId) {
  if (!auth) return false;
  if (auth.role === 'admin') return true;
  if (auth.role === 'trial' || auth.role === 'session') {
    if (!targetSessionId && !canonicalSessionId) return false;
    return auth.sessionId === targetSessionId || (canonicalSessionId && auth.sessionId === canonicalSessionId);
  }
  return false;
}

module.exports = {
  ADMIN_TOKEN_TTL_MS,
  SESSION_TOKEN_TTL_MS,
  TRIAL_TOKEN_TTL_MS,
  AFFILIATE_TOKEN_TTL_MS,
  getAdminPin,
  verifyAdminPin,
  hashSessionPassword,
  verifySessionPassword,
  issueAdminToken,
  issueSessionToken,
  issueTrialToken,
  issueAffiliateToken,
  verifyToken,
  extractTokenFromRequest,
  authenticateRequest,
  canControlSession
};
