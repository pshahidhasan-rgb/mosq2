/**
 * Mosque Khutbah Session Manager
 * Coordinates live sessions, connected clients, attendees, and broadcast distribution
 */

const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const EventEmitter = require('events');

const isVercel = !!process.env.VERCEL;
const DATA_DIR = isVercel ? '/tmp' : path.join(__dirname, '../data');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

// Ensure data directory exists
try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (err) {
  console.warn('[Session] Notice on data directory creation:', err.message);
}

class SessionManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.sessions = new Map();
    this.sessionShareSecrets = new Map(); // Private: sessionId -> { salt, hash, fingerprint, updatedAt } (NEVER exposed on session objects)
    this.subscribers = new Map(); // sessionId -> Set of { ws, role, language, clientId, authRole, authFp }
    const isRunningUnderTest = process.env.NODE_ENV === 'test' || Boolean(require.main && /[\\/]test[\\/]/.test(require.main.filename || ''));
    this.sessionsFilePath = options.sessionsFile || SESSIONS_FILE;
    this.persistSessionsEnabled = options.persistSessions !== undefined ? Boolean(options.persistSessions) : !isRunningUnderTest;
    this.history = this.loadHistory();
    this.loadPersistedSessions();
  }

  loadPersistedSessions() {
    if (!this.persistSessionsEnabled) return;
    try {
      if (!fs.existsSync(this.sessionsFilePath)) return;
      const raw = fs.readFileSync(this.sessionsFilePath, 'utf8');
      const items = JSON.parse(raw);
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item || !item.id || item.isTemporary) continue;
        const primaryLang = item.primaryLanguage || 'en';
        const hasValidSecret = Boolean(
          item.shareEnabled &&
          item.shareSecret &&
          item.shareSecret.salt &&
          item.shareSecret.hash &&
          item.shareSecret.fingerprint
        );
        const session = {
          id: item.id,
          mosqueName: item.mosqueName || 'Masjid Al-Noor',
          primaryLanguage: primaryLang,
          isTemporary: false,
          trialLastSeenAt: null,
          shareEnabled: hasValidSecret,
          shareUpdatedAt: hasValidSecret ? (item.shareUpdatedAt || item.shareSecret.updatedAt || null) : null,
          tvLanguage: item.tvLanguage || primaryLang,
          tvScreenMode: item.tvScreenMode || 'split',
          tvTextAlign: item.tvTextAlign || 'center',
          sourceLanguage: item.sourceLanguage || 'auto',
          tvFontSize: item.tvFontSize || 'medium',
          tvCapacity: Number(item.tvCapacity) || 12,
          tvAudioEnabled: Boolean(item.tvAudioEnabled),
          tvShowQr: item.tvShowQr !== undefined ? Boolean(item.tvShowQr) : true,
          status: 'idle',
          publisherActive: false,
          publisherLeaseUntil: 0,
          publisherGeneration: 1,
          startedAt: null,
          endedAt: null,
          transcripts: [],
          detectedAyahs: [],
          hostUrl: item.hostUrl || null,
          joinUrl: item.joinUrl || `http://localhost:3000/join.html?session=${item.id}`,
          qrCodeDataUrl: item.qrCodeDataUrl || '',
          languages: ['en', 'bn', 'ur', 'fr', 'zh', 'tr'],
          activatedLanguages: new Set([item.tvLanguage || primaryLang]),
          createdAt: item.createdAt || new Date().toISOString()
        };
        this.sessions.set(session.id, session);
        this.subscribers.set(session.id, new Set());
        if (hasValidSecret) {
          this.sessionShareSecrets.set(session.id, {
            salt: item.shareSecret.salt,
            hash: item.shareSecret.hash,
            fingerprint: item.shareSecret.fingerprint,
            updatedAt: item.shareSecret.updatedAt || session.shareUpdatedAt || new Date().toISOString()
          });
        }
      }
      if (this.sessions.size > 0) {
        console.log(`[Session] Restored ${this.sessions.size} persisted mosque session(s) from disk.`);
      }
    } catch (err) {
      console.warn('[Session] Failed to load persisted sessions:', err.message);
    }
  }

  savePersistedSessions() {
    if (!this.persistSessionsEnabled) return;
    try {
      const payload = [];
      for (const session of this.sessions.values()) {
        if (session.isTemporary) continue;
        const secret = this.sessionShareSecrets.get(session.id) || null;
        payload.push({
          id: session.id,
          mosqueName: session.mosqueName,
          primaryLanguage: session.primaryLanguage,
          tvLanguage: session.tvLanguage,
          tvScreenMode: session.tvScreenMode,
          tvTextAlign: session.tvTextAlign,
          sourceLanguage: session.sourceLanguage,
          tvFontSize: session.tvFontSize,
          tvCapacity: session.tvCapacity,
          tvAudioEnabled: session.tvAudioEnabled,
          tvShowQr: session.tvShowQr,
          hostUrl: session.hostUrl || null,
          joinUrl: session.joinUrl,
          qrCodeDataUrl: session.qrCodeDataUrl || '',
          createdAt: session.createdAt,
          shareEnabled: Boolean(session.shareEnabled && secret),
          shareUpdatedAt: session.shareUpdatedAt || null,
          shareSecret: secret
        });
      }
      fs.writeFileSync(this.sessionsFilePath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      console.error('[Session] Failed to save persisted sessions:', err.message);
    }
  }

  loadHistory() {
    try {
      if (fs.existsSync(HISTORY_FILE)) {
        const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
        return JSON.parse(raw);
      }
    } catch (err) {
      console.warn('[Session] Failed to read history file:', err.message);
    }
    return [];
  }

  saveHistory() {
    try {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(this.history, null, 2), 'utf8');
    } catch (err) {
      console.error('[Session] Failed to save history:', err.message);
    }
  }

  /**
   * Creates or gets a live khutbah session
   */
  async createSession({
    sessionId = 'default-khutbah',
    mosqueName = 'Masjid Al-Noor',
    primaryLanguage = 'en',
    hostUrl = 'http://localhost:3000',
    isTemporary = false
  } = {}) {
    if (this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId);
    }

    const joinUrl = `${hostUrl}/join.html?session=${sessionId}`;
    const qrCodeDataUrl = await QRCode.toDataURL(joinUrl, {
      margin: 1,
      width: 280,
      color: { dark: '#064e3b', light: '#ffffff' }
    });

    const session = {
      id: sessionId,
      mosqueName,
      primaryLanguage,
      isTemporary: Boolean(isTemporary),
      trialLastSeenAt: isTemporary ? Date.now() : null,
      shareEnabled: false,
      shareUpdatedAt: null,
      tvLanguage: primaryLanguage || 'en', // Display TV target language
      tvScreenMode: 'split', // 'split' | 'translation-only'
      tvTextAlign: 'center', // 'left' | 'center' | 'right'
      sourceLanguage: 'auto', // Spoken input speech language
      tvFontSize: 'medium', // 'small' | 'medium' | 'large' | 'xlarge'
      tvCapacity: 12, // 3X previous capacity (was 4, now 12 lines)
      tvAudioEnabled: false, // Default: OFF (Admin controlled)
      tvShowQr: true, // Default: ON (Admin controlled)
      status: 'idle', // idle, active, paused, ended
      publisherActive: false, // True only when authorized admin microphone is actively on
      publisherLeaseUntil: 0, // Expiry timestamp for publisher lease (ms)
      publisherGeneration: 1, // Monotonic generation ID for publisher runs
      startedAt: null,
      endedAt: null,
      transcripts: [],
      detectedAyahs: [],
      joinUrl,
      qrCodeDataUrl,
      languages: ['en', 'bn', 'ur', 'fr', 'zh', 'tr'],
      activatedLanguages: new Set([primaryLanguage || 'en']),
      createdAt: new Date().toISOString()
    };

    this.sessions.set(sessionId, session);
    this.subscribers.set(sessionId, new Set());
    if (!session.isTemporary) {
      this.savePersistedSessions();
    }
    return session;
  }

  updateSessionDetails(sessionId, { mosqueName, primaryLanguage } = {}) {
    const session = this.getSession(sessionId);
    if (!session || session.isTemporary) return null;

    if (typeof mosqueName === 'string' && mosqueName.trim()) {
      session.mosqueName = mosqueName.trim().slice(0, 80);
    }
    if (typeof primaryLanguage === 'string' && primaryLanguage.trim()) {
      const nextLang = primaryLanguage.trim();
      session.primaryLanguage = nextLang;
      session.tvLanguage = nextLang;
      this.activateLanguage(session.id, nextLang);
    }

    this.savePersistedSessions();
    this.broadcastToSession(session.id, {
      type: 'TV_SETTINGS_UPDATE',
      mosqueName: session.mosqueName,
      tvFontSize: session.tvFontSize,
      tvCapacity: session.tvCapacity,
      tvAudioEnabled: session.tvAudioEnabled,
      tvShowQr: session.tvShowQr !== undefined ? session.tvShowQr : true,
      tvTargetLang: session.tvLanguage,
      tvScreenMode: session.tvScreenMode || 'split',
      tvTextAlign: session.tvTextAlign || 'center',
      sourceLanguage: session.sourceLanguage || 'auto'
    });
    return session;
  }

  setSessionSharePassword(sessionId, secretObj) {
    const session = this.getSession(sessionId);
    if (!session || session.isTemporary) return null;
    if (!secretObj || !secretObj.salt || !secretObj.hash || !secretObj.fingerprint) return null;

    const nowIso = new Date().toISOString();
    this.sessionShareSecrets.set(session.id, {
      salt: secretObj.salt,
      hash: secretObj.hash,
      fingerprint: secretObj.fingerprint,
      updatedAt: nowIso
    });
    session.shareEnabled = true;
    session.shareUpdatedAt = nowIso;
    this.savePersistedSessions();
    this.kickRevokedSharedSubscribers(session.id, secretObj.fingerprint);
    return session;
  }

  disableSessionSharing(sessionId) {
    const session = this.getSession(sessionId);
    if (!session || session.isTemporary) return null;
    this.sessionShareSecrets.delete(session.id);
    session.shareEnabled = false;
    session.shareUpdatedAt = null;
    this.savePersistedSessions();
    this.kickRevokedSharedSubscribers(session.id, null);
    return session;
  }

  getSessionShareSecret(sessionId) {
    const session = this.getSession(sessionId);
    if (!session || session.isTemporary) return null;
    return this.sessionShareSecrets.get(session.id) || null;
  }

  kickRevokedSharedSubscribers(sessionId, activeFingerprint) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs) return;
    for (const sub of Array.from(subs)) {
      if (sub.authRole === 'session' && (!activeFingerprint || sub.authFp !== activeFingerprint)) {
        try {
          if (sub.ws && sub.ws.readyState === 1) {
            sub.ws.send(JSON.stringify({
              type: 'AUTH_REQUIRED',
              reason: 'share_revoked',
              error: 'Session access was revoked or password was updated by the admin.'
            }));
          }
        } catch (_) {}
        try {
          if (sub.ws) sub.ws.close(4001, 'Share access revoked');
        } catch (_) {}
        subs.delete(sub);
      }
    }
  }

  getSession(sessionId) {
    if (!sessionId) return null;
    if (this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId);
    }
    // Prefix / base slug match support: e.g. 'myo-youth' matches 'myo-youth-8f3a9e'
    for (const [key, sess] of this.sessions.entries()) {
      if (key.startsWith(sessionId) || sessionId.startsWith(key)) {
        return sess;
      }
    }
    return null;
  }

  getCanonicalId(sessionId) {
    if (!sessionId) return null;
    const session = this.getSession(sessionId);
    return session ? session.id : sessionId;
  }

  /**
   * Set the publisher/microphone authorization state on the session
   */
  setPublisherState(sessionId, active, leaseDurationMs = 10000) {
    const session = this.getSession(sessionId);
    if (!session) return null;
    const wasActive = Boolean(session.publisherActive);
    session.publisherActive = Boolean(active);
    if (session.publisherActive) {
      session.publisherLeaseUntil = Date.now() + Math.max(10, leaseDurationMs);
    } else {
      session.publisherLeaseUntil = 0;
      session.publisherGeneration = (session.publisherGeneration || 0) + 1;
    }
    if (wasActive !== session.publisherActive) {
      this.emit('publisher_state_changed', {
        sessionId: session.id,
        active: session.publisherActive,
        generation: session.publisherGeneration
      });
    }
    return session;
  }

  /**
   * Touch/renew the publisher lease while the microphone is streaming
   */
  touchPublisherLease(sessionId, leaseDurationMs = 10000) {
    const session = this.getSession(sessionId);
    if (!session) return false;
    if (session.publisherActive && session.status === 'active') {
      session.publisherLeaseUntil = Date.now() + Math.max(10, leaseDurationMs);
      return true;
    }
    return false;
  }

  /**
   * Returns true only if the publisher is explicitly authorized, session is active, and lease has not expired.
   */
  isPublisherActive(sessionId) {
    const session = this.getSession(sessionId);
    if (!session) return false;
    if (session.status !== 'active') return false;
    if (!session.publisherActive) return false;
    if (Date.now() > (session.publisherLeaseUntil || 0)) {
      session.publisherActive = false;
      session.publisherLeaseUntil = 0;
      session.publisherGeneration = (session.publisherGeneration || 0) + 1;
      this.emit('publisher_state_changed', {
        sessionId: session.id,
        active: false,
        generation: session.publisherGeneration
      });
      return false;
    }
    return true;
  }


  async updateHostUrl(sessionId, hostUrl) {
    const session = this.getSession(sessionId);
    if (!session || !hostUrl) return session;
    if (session.hostUrl !== hostUrl) {
      session.hostUrl = hostUrl;
      session.joinUrl = `${hostUrl}/join.html?session=${sessionId}`;
      try {
        session.qrCodeDataUrl = await QRCode.toDataURL(session.joinUrl, {
          margin: 1,
          width: 280,
          color: { dark: '#064e3b', light: '#ffffff' }
        });
      } catch (err) {
        console.warn('[Session] QR code refresh failed:', err.message);
      }
    }
    return session;
  }

  updateTvSettings(sessionId, { fontSize, capacity, audioEnabled, showQr, tvTargetLang, tvScreenMode, tvTextAlign, sourceLanguage } = {}) {
    const session = this.getSession(sessionId);
    if (!session) return null;
    if (fontSize !== undefined && fontSize !== null) {
      session.tvFontSize = fontSize;
    }
    if (capacity !== undefined && capacity !== null) {
      session.tvCapacity = Number(capacity);
    }
    if (audioEnabled !== undefined && audioEnabled !== null) {
      session.tvAudioEnabled = Boolean(audioEnabled);
    }
    if (showQr !== undefined && showQr !== null) {
      session.tvShowQr = Boolean(showQr);
    }
    if (tvTargetLang !== undefined && tvTargetLang !== null) {
      session.tvLanguage = tvTargetLang;
      session.primaryLanguage = tvTargetLang;
      this.activateLanguage(session.id, tvTargetLang);

      // Atomically synchronize all connected TV subscribers' language on the server
      const actualId = this.getCanonicalId(sessionId);
      const subs = this.subscribers.get(actualId);
      if (subs) {
        for (const sub of subs) {
          if (sub.role === 'tv') {
            sub.language = tvTargetLang;
          }
        }
      }
    }
    if (tvScreenMode !== undefined && tvScreenMode !== null) {
      session.tvScreenMode = tvScreenMode;
    }
    if (tvTextAlign === 'left' || tvTextAlign === 'center' || tvTextAlign === 'right') {
      session.tvTextAlign = tvTextAlign;
    }
    if (sourceLanguage !== undefined && sourceLanguage !== null) {
      session.sourceLanguage = sourceLanguage;
    }
    this.broadcastToSession(sessionId, {
      type: 'TV_SETTINGS_UPDATE',
      mosqueName: session.mosqueName,
      tvFontSize: session.tvFontSize,
      tvCapacity: session.tvCapacity,
      tvAudioEnabled: session.tvAudioEnabled,
      tvShowQr: session.tvShowQr !== undefined ? session.tvShowQr : true,
      tvTargetLang: session.tvLanguage,
      tvScreenMode: session.tvScreenMode || 'split',
      tvTextAlign: session.tvTextAlign || 'center',
      sourceLanguage: session.sourceLanguage || 'auto'
    });
    if (!session.isTemporary) {
      this.savePersistedSessions();
    }
    return session;
  }

  clearSessionText(sessionId) {
    const session = this.getSession(sessionId);
    if (!session) return null;
    if (session.transcripts && session.transcripts.length > 0) {
      this.archiveSessionRun(session.id);
    }
    session.transcripts = [];
    session.detectedAyahs = [];
    this.broadcastToSession(session.id, {
      type: 'SESSION_CLEAR_TEXT',
      sessionId: session.id
    });
    return session;
  }

  deleteSession(sessionId) {
    const session = this.getSession(sessionId);
    if (!session) return false;
    const actualId = session.id;

    session.publisherActive = false;
    session.publisherLeaseUntil = 0;
    session.publisherGeneration = (session.publisherGeneration || 0) + 1;
    this.emit('publisher_state_changed', {
      sessionId: actualId,
      active: false,
      generation: session.publisherGeneration
    });

    this.broadcastToSession(actualId, {
      type: 'SESSION_DELETED',
      sessionId: actualId
    });

    this.subscribers.delete(actualId);
    if (this.httpClients) this.httpClients.delete(actualId);
    this.sessionShareSecrets.delete(actualId);
    this.sessions.delete(actualId);

    if (!session.isTemporary) {
      this.history = this.history.filter(h => h.sessionId !== actualId && h.id !== actualId);
      this.saveHistory();
      this.savePersistedSessions();
    }

    this.emit('session_deleted', { sessionId: actualId, isTemporary: Boolean(session.isTemporary) });

    return true;
  }

  touchTrialSession(sessionId) {
    const session = this.getSession(sessionId);
    if (!session || !session.isTemporary) return null;
    session.trialLastSeenAt = Date.now();
    return session;
  }

  hasActiveAdminSubscriber(sessionId) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs) return false;
    for (const sub of subs) {
      if (sub.role === 'admin' && sub.ws && sub.ws.readyState === 1) {
        return true;
      }
    }
    return false;
  }

  getAllActiveSessions({ includeTemporary = false } = {}) {
    return Array.from(this.sessions.values())
      .filter(session => includeTemporary || !session.isTemporary)
      .map(session => {
        const stats = this.getSessionStats(session.id);
        const historyRuns = this.getSessionHistory(session.id);
        return {
          ...session,
          stats,
          historyCount: historyRuns.length
        };
      });
  }

  startSession(sessionId) {
    const session = this.getSession(sessionId);
    if (!session) return null;

    // Reset publisher authorization state until mic is actively streaming
    session.publisherActive = false;
    session.publisherLeaseUntil = 0;
    session.publisherGeneration = (session.publisherGeneration || 0) + 1;

    // If there were already transcripts from an earlier run on a different day, archive them first
    if (session.transcripts && session.transcripts.length > 0) {
      this.archiveSessionRun(session.id);
      session.transcripts = [];
      session.detectedAyahs = [];
    }

    session.status = 'active';
    session.startedAt = new Date().toISOString();
    session.endedAt = null;
    this.broadcastToSession(sessionId, {
      type: 'SESSION_STATUS',
      status: 'active',
      mosqueName: session.mosqueName,
      startedAt: session.startedAt
    });
    this.emit('session_started', { sessionId: session.id });
    return session;
  }

  pauseSession(sessionId) {
    const session = this.getSession(sessionId);
    if (!session) return null;
    session.status = 'paused';
    session.publisherActive = false;
    session.publisherLeaseUntil = 0;
    session.publisherGeneration = (session.publisherGeneration || 0) + 1;
    this.emit('publisher_state_changed', {
      sessionId: session.id,
      active: false,
      generation: session.publisherGeneration
    });
    this.broadcastToSession(sessionId, {
      type: 'SESSION_STATUS',
      status: 'paused',
      mosqueName: session.mosqueName
    });
    this.emit('session_paused', { sessionId: session.id });
    return session;
  }

  endSession(sessionId) {
    const session = this.getSession(sessionId);
    if (!session) return null;
    session.status = 'ended';
    session.endedAt = new Date().toISOString();
    session.publisherActive = false;
    session.publisherLeaseUntil = 0;
    session.publisherGeneration = (session.publisherGeneration || 0) + 1;
    this.emit('publisher_state_changed', {
      sessionId: session.id,
      active: false,
      generation: session.publisherGeneration
    });

    let archiveRecord = null;
    if (session.transcripts && session.transcripts.length > 0) {
      archiveRecord = this.archiveSessionRun(sessionId);
    }

    this.broadcastToSession(sessionId, {
      type: 'SESSION_STATUS',
      status: 'ended',
      mosqueName: session.mosqueName,
      summary: archiveRecord
    });

    this.emit('session_ended', { sessionId: session.id });
    return session;
  }

  /**
   * Archives a completed khutbah run for a session with date, time, display TV translations, and attendance
   */
  archiveSessionRun(sessionId) {
    const session = this.getSession(sessionId);
    if (!session || session.isTemporary || !session.transcripts || session.transcripts.length === 0) {
      return null;
    }

    const now = new Date();
    const started = session.startedAt ? new Date(session.startedAt) : now;
    const durationSeconds = Math.max(0, Math.round((now - started) / 1000));
    const mins = Math.floor(durationSeconds / 60);
    const secs = durationSeconds % 60;
    const durationDisplay = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

    const dateDisplay = started.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
    const timeDisplay = started.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit'
    });

    const stats = this.getSessionStats(session.id);
    const tvLang = session.tvLanguage || session.primaryLanguage || 'en';

    // Format transcripts: original speech + translation tailored to the display TV language
    const formattedTranscripts = session.transcripts.map(t => {
      const orig = t.arabic || t.original || '';
      let trans = '';
      if (t.translations && typeof t.translations === 'object') {
        trans = t.translations[tvLang] || t.translations.en || Object.values(t.translations)[0] || '';
      } else if (typeof t.translated === 'string') {
        trans = t.translated;
      } else if (typeof t.translation === 'string') {
        trans = t.translation;
      }
      return {
        original: orig,
        translation: trans,
        reference: t.reference || null,
        timestamp: t.timestamp || new Date().toISOString()
      };
    });

    const runId = `hist_${session.id}_${Date.now()}`;
    const archiveRecord = {
      id: runId,
      sessionId: session.id,
      mosqueName: session.mosqueName,
      startedAt: started.toISOString(),
      endedAt: now.toISOString(),
      dateDisplay,
      timeDisplay,
      durationSeconds,
      durationDisplay,
      totalTranscripts: formattedTranscripts.length,
      totalAyahsDetected: (session.detectedAyahs && session.detectedAyahs.length) || 0,
      totalAttendance: stats.totalBrowsers || (stats.phoneAttendees + stats.computerDisplays) || stats.totalAttendees || 0,
      attendance: {
        total: stats.totalBrowsers || (stats.phoneAttendees + stats.computerDisplays) || stats.totalAttendees || 0,
        phoneAttendees: stats.phoneAttendees || 0,
        computerDisplays: stats.computerDisplays || 0
      },
      phoneAttendees: stats.phoneAttendees || 0,
      computerDisplays: stats.computerDisplays || 0,
      tvLanguage: tvLang,
      transcripts: formattedTranscripts,
      createdAt: now.toISOString()
    };

    this.history.unshift(archiveRecord);
    this.saveHistory();

    return archiveRecord;
  }

  getSessionHistory(sessionId) {
    if (!sessionId) return [];
    const session = this.getSession(sessionId);
    const actualId = session ? session.id : sessionId;
    return this.history.filter(h => h.sessionId === actualId || h.sessionId === sessionId || h.id === sessionId);
  }

  deleteHistoryRecord(historyId) {
    if (!historyId) return false;
    const initialLen = this.history.length;
    this.history = this.history.filter(h => h.id !== historyId);
    if (this.history.length !== initialLen) {
      this.saveHistory();
      return true;
    }
    return false;
  }

  /**
   * Sticky language activation: once a language is selected (by TV or attendee),
   * it remains in the session's active translation pool until the session concludes.
   */
  activateLanguage(sessionId, lang) {
    if (!lang || typeof lang !== 'string') return false;
    const session = this.getSession(sessionId);
    if (!session) return false;

    if (!session.activatedLanguages) {
      session.activatedLanguages = new Set([session.tvLanguage || session.primaryLanguage || 'en']);
    }

    const wasPresent = session.activatedLanguages.has(lang);
    session.activatedLanguages.add(lang);

    if (!wasPresent) {
      console.log(`[Session ${session.id}] Sticky activation for language "${lang}". Active pool: ${Array.from(session.activatedLanguages).join(', ')}`);
      this.notifyStatsUpdate(session.id);
      this.emit('language_activated', { sessionId: session.id, language: lang });
      return true;
    }
    return false;
  }

  /**
   * Adds a WebSocket connection to the session room
   */
  addSubscriber(sessionId, ws, { role = 'attendee', language = 'en', clientId = '', deviceType = null, authRole = null, authFp = null } = {}) {
    const actualId = this.getCanonicalId(sessionId);
    if (!this.subscribers.has(actualId)) {
      this.subscribers.set(actualId, new Set());
    }
    const subs = this.subscribers.get(actualId);
    const resolvedDevice = deviceType || (role === 'tv' ? 'computer' : 'phone');

    // In-place update if this socket connection is already registered
    let subscriber = null;
    for (const sub of subs) {
      if (sub.ws === ws) {
        subscriber = sub;
        break;
      }
    }

    if (subscriber) {
      subscriber.role = role;
      subscriber.language = language;
      if (clientId) subscriber.clientId = clientId;
      subscriber.deviceType = resolvedDevice;
      subscriber.authRole = authRole || subscriber.authRole || null;
      subscriber.authFp = authFp || subscriber.authFp || null;
      subscriber.lastPing = Date.now();
    } else {
      subscriber = { ws, role, language, clientId, deviceType: resolvedDevice, authRole: authRole || null, authFp: authFp || null, lastPing: Date.now() };
      subs.add(subscriber);
    }

    if (role === 'tv' && language) {
      const session = this.getSession(actualId);
      if (session && !session.tvLanguage) session.tvLanguage = language;
    }

    if (language && role !== 'admin') {
      this.activateLanguage(actualId, language);
    }

    // Update attendee counts
    this.notifyStatsUpdate(actualId);

    return subscriber;
  }

  touchSubscriber(sessionId, ws, { deviceType = null, language = null, clientId = null } = {}) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs) return;
    for (const sub of subs) {
      if (sub.ws === ws) {
        sub.lastPing = Date.now();
        if (deviceType) sub.deviceType = deviceType;
        if (language) {
          sub.language = language;
          if (sub.role !== 'admin') {
            this.activateLanguage(actualId, language);
          }
        }
        if (clientId) sub.clientId = clientId;
        break;
      }
    }
  }

  recordHttpPing(sessionId, { clientId, role = 'attendee', deviceType = 'phone', language = 'en' }) {
    const actualId = this.getCanonicalId(sessionId);
    if (!this.httpClients) this.httpClients = new Map();
    if (!this.httpClients.has(actualId)) {
      this.httpClients.set(actualId, new Map());
    }
    const sessionMap = this.httpClients.get(actualId);
    sessionMap.set(clientId, {
      role,
      deviceType: deviceType || 'phone',
      language: language || 'en',
      lastSeen: Date.now()
    });
    if (role === 'tv' && language) {
      const session = this.getSession(actualId);
      if (session && !session.tvLanguage) session.tvLanguage = language;
    }
    if (language && role !== 'admin') {
      this.activateLanguage(actualId, language);
    }
    this.notifyStatsUpdate(actualId);
  }

  getActiveHttpClients(sessionId) {
    const actualId = this.getCanonicalId(sessionId);
    if (!this.httpClients || !this.httpClients.has(actualId)) return new Map();
    const sessionMap = this.httpClients.get(actualId);
    const now = Date.now();
    const active = new Map();
    for (const [cid, info] of sessionMap.entries()) {
      if (now - info.lastSeen < 25000) {
        active.set(cid, info);
      } else {
        sessionMap.delete(cid);
      }
    }
    return active;
  }

  removeSubscriber(sessionId, ws) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs) return;

    for (const sub of subs) {
      if (sub.ws === ws) {
        subs.delete(sub);
        break;
      }
    }

    this.notifyStatsUpdate(actualId);
  }

  updateSubscriberLanguage(sessionId, ws, newLanguage) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs) return;
    for (const sub of subs) {
      if (sub.ws === ws) {
        sub.language = newLanguage;
        if (sub.role !== 'admin') {
          this.activateLanguage(actualId, newLanguage);
        }
        break;
      }
    }
    this.notifyStatsUpdate(actualId);
  }

  getSessionStats(sessionId) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId) || new Set();
    let phoneAttendees = 0;
    let computerDisplays = 0;
    let totalAttendees = 0;
    let tvDisplays = 0;
    const languageCounts = {};
    const seenClientKeys = new Set();

    for (const sub of subs) {
      // Exclude admin pulpit console from viewer counts
      if (sub.role === 'admin') continue;

      const clientKey = sub.clientId || sub.ws;
      if (clientKey && seenClientKeys.has(clientKey)) continue;
      if (clientKey) seenClientKeys.add(clientKey);

      if (sub.role === 'tv') {
        tvDisplays++;
        computerDisplays++;
      } else {
        totalAttendees++;
        if (sub.deviceType === 'phone') {
          phoneAttendees++;
        } else {
          computerDisplays++;
        }
      }

      if (sub.language) {
        languageCounts[sub.language] = (languageCounts[sub.language] || 0) + 1;
      }
    }

    // Also factor in any HTTP-polling clients not connected to WebSocket
    const activeHttp = this.getActiveHttpClients(actualId);
    for (const [cid, info] of activeHttp.entries()) {
      if (info.role === 'admin') continue;
      if (seenClientKeys.has(cid)) continue;
      seenClientKeys.add(cid);

      if (info.role === 'tv') {
        tvDisplays++;
        computerDisplays++;
      } else {
        totalAttendees++;
        if (info.deviceType === 'phone') {
          phoneAttendees++;
        } else {
          computerDisplays++;
        }
      }
      if (info.language) {
        languageCounts[info.language] = (languageCounts[info.language] || 0) + 1;
      }
    }

    return {
      phoneAttendees,
      computerDisplays,
      totalAttendees,
      tvDisplays,
      totalTVDisplays: computerDisplays,
      totalBrowsers: phoneAttendees + computerDisplays,
      languageCounts
    };
  }

  /**
   * Computes the list of distinct languages actively needed by current live attendees and display TV.
   * Unlike historical/sticky activated languages, this reflects LIVE presence so unused paid streams close ($0 cost).
   */
  getLiveRequiredLanguages(sessionId) {
    const actualId = this.getCanonicalId(sessionId);
    const session = this.getSession(actualId);
    const languages = new Set();
    if (session) {
      const tvLang = session.tvLanguage || session.primaryLanguage || 'en';
      languages.add(tvLang);
    } else {
      languages.add('en');
    }

    const subs = this.subscribers.get(actualId) || new Set();
    for (const sub of subs) {
      if (sub.role !== 'admin' && sub.language && sub.ws && sub.ws.readyState === 1 /* OPEN */) {
        languages.add(sub.language);
      }
    }

    const activeHttp = this.getActiveHttpClients(actualId);
    const now = Date.now();
    for (const [_, info] of activeHttp.entries()) {
      if (info.role !== 'admin' && info.language && (now - info.lastSeen < 15000)) {
        languages.add(info.language);
      }
    }

    return Array.from(languages);
  }

  getRequiredLanguages(sessionId) {
    return this.getLiveRequiredLanguages(sessionId);
  }

  notifyStatsUpdate(sessionId) {
    const actualId = this.getCanonicalId(sessionId);
    const stats = this.getSessionStats(actualId);
    this.broadcastToSession(actualId, {
      type: 'STATS_UPDATE',
      stats
    });
    this.broadcastToSession(actualId, {
      type: 'SESSION_STATS',
      stats
    });

    const liveLanguages = this.getLiveRequiredLanguages(actualId);

    // Notify language demand changed (only live active listeners)
    this.emit('languages_demand_changed', {
      sessionId: actualId,
      languages: liveLanguages
    });

    this.emit('languages_updated', {
      sessionId: actualId,
      languages: liveLanguages
    });
  }

  /**
   * Relays live streaming tokens (word-by-word) to the TV and matching attendees.
   * Pre-serializes JSON once per (role, language) outside the subscriber loop to eliminate
   * per-listener stringify overhead, and NEVER drops isFinal tokens for slow clients.
   */
  broadcastStreamingToken(sessionId, {
    lang,
    translatedChunk = '',
    originalChunk = '',
    originalFull = '',
    translatedFull = '',
    isReplacement = false,
    isFinal = false,
    seq = 0,
    timestamp = new Date().toISOString(),
    t = Date.now()
  }) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs || subs.size === 0) return;

    const PARTIAL_BACKPRESSURE_BYTES = 64 * 1024;
    let clientPayloadStr = null;
    let adminPayloadStr = null;

    for (const sub of subs) {
      if (sub.ws.readyState !== 1 /* OPEN */) continue;
      // Never drop finalized cards; only drop provisional partials if a client's send buffer is backed up (>64KB)
      if (!isFinal && sub.ws.bufferedAmount > PARTIAL_BACKPRESSURE_BYTES) continue;

      if (sub.role === 'tv' || sub.role === 'attendee') {
        const subLang = sub.language || 'en';
        if (subLang !== lang) continue;
        if (clientPayloadStr === null) {
          clientPayloadStr = JSON.stringify({
            type: 'STREAMING_TOKEN',
            lang,
            translatedChunk:  translatedChunk  || '',
            originalChunk:    originalChunk    || '',
            originalFull:     originalFull     || '',
            translatedFull:   translatedFull   || '',
            isReplacement:    Boolean(isReplacement),
            isFinal:          Boolean(isFinal),
            seq,
            timestamp,
            t
          });
        }
        try { sub.ws.send(clientPayloadStr); } catch (_) {}
      } else if (sub.role === 'admin') {
        if (adminPayloadStr === null) {
          adminPayloadStr = JSON.stringify({
            type: 'STREAMING_TOKEN',
            lang,
            translatedChunk:  translatedChunk  || '',
            originalChunk:    originalChunk    || '',
            originalFull:     originalFull     || '',
            translatedFull:   translatedFull   || '',
            isReplacement:    Boolean(isReplacement),
            isFinal:          Boolean(isFinal),
            seq,
            timestamp,
            t
          });
        }
        try { sub.ws.send(adminPayloadStr); } catch (_) {}
      }
    }
  }

  /**
   * Broadcasts a payload to all or specific roles in the session
   */
  broadcastToSession(sessionId, payload, roleFilter = null) {
    const actualId = this.getCanonicalId(sessionId);
    const subs = this.subscribers.get(actualId);
    if (!subs) return;

    const message = JSON.stringify(payload);
    for (const sub of subs) {
      if (roleFilter && sub.role !== roleFilter) continue;
      if (sub.ws.readyState === 1 /* OPEN */) {
        sub.ws.send(message);
      }
    }
  }

  /**
   * Attaches an asynchronously verified Quran/Hadith reference to an already-broadcast transcript
   * and broadcasts a lightweight REFERENCE_DETECTED patch to all clients in the session.
   */
  attachScriptureReference(sessionId, { seq = null, timestamp = null, reference = null } = {}) {
    if (!sessionId || !reference) return null;
    const actualId = this.getCanonicalId(sessionId);
    const session = this.getSession(actualId);
    if (!session || !Array.isArray(session.transcripts)) return null;

    let entry = null;
    if (seq !== null && seq !== undefined) {
      entry = session.transcripts.find(t => t.seq === seq);
    }
    if (!entry && timestamp) {
      entry = session.transcripts.find(t => t.timestamp === timestamp);
    }
    if (!entry) return null;

    // Avoid redundant re-broadcasts if exact same reference is already attached
    if (entry.reference && entry.reference.refId && entry.reference.refId === reference.refId) {
      return entry;
    }

    entry.reference = reference;
    if (!Array.isArray(session.detectedAyahs)) session.detectedAyahs = [];
    session.detectedAyahs.push({
      refId: reference.refId,
      kind: reference.kind,
      reference: reference.labels ? reference.labels.en : '',
      labels: reference.labels || {},
      seq: entry.seq || null,
      timestamp: entry.timestamp || new Date().toISOString()
    });
    if (session.detectedAyahs.length > 100) {
      session.detectedAyahs.shift();
    }

    this.broadcastToSession(actualId, {
      type: 'REFERENCE_DETECTED',
      sessionId: actualId,
      seq: entry.seq || null,
      timestamp: entry.timestamp || null,
      reference
    });

    return entry;
  }

  /**
   * Broadcasts translated speech and audio to attendees tailored to their selected language
   */
  broadcastTranslations(sessionId, {
    arabicText,
    translations,
    ayahData,
    reference = null,
    audioByLanguage = {},
    seq = null,
    timestamp = new Date().toISOString()
  }) {
    const actualId = this.getCanonicalId(sessionId);
    const session = this.getSession(actualId);
    let storedEntry = null;
    if (session) {
      storedEntry = {
        ...(seq ? { seq } : {}),
        arabic: arabicText,
        translations,
        ayah: ayahData || null,
        reference: reference || null,
        timestamp
      };
      session.transcripts.push(storedEntry);
      if (ayahData) {
        session.detectedAyahs.push({
          reference: ayahData.reference,
          arabicUthmani: ayahData.arabicUthmani,
          timestamp
        });
      }
    }

    const subs = this.subscribers.get(actualId);
    if (!subs) return storedEntry;

    for (const sub of subs) {
      if (sub.ws.readyState !== 1) continue;

      const isArabicTarget = (l) => (l === 'ar' || l === 'ur');
      const isCorruptTrans = (str, l) => {
        if (!str || typeof str !== 'string' || !str.trim()) return true;
        if (str.startsWith(`[${l.toUpperCase()}]`)) return true;
        if (!isArabicTarget(l) && /[\u0600-\u06FF]/.test(str)) return true;
        return false;
      };

      const pickCleanTranslation = (l) => {
        if (!translations || typeof translations !== 'object') return isArabicTarget(l) ? (arabicText || '') : '';
        const direct = translations[l];
        if (direct && !isCorruptTrans(direct, l)) return direct;
        const en = translations.en;
        if (en && !isCorruptTrans(en, l)) return en;
        return isArabicTarget(l) ? (arabicText || '') : (translations.en || '');
      };

      if (sub.role === 'tv') {
        // TV display gets Arabic + full multi-language translations map so client can display any selected language
        const tvLang = sub.language || (session ? session.primaryLanguage : 'en');
        sub.ws.send(JSON.stringify({
          type: 'LIVE_SUBTITLE',
          ...(seq ? { seq } : {}),
          arabic: arabicText,
          translations,
          translated: pickCleanTranslation(tvLang),
          language: tvLang,
          ayah: ayahData || null,
          timestamp
        }));
      } else if (sub.role === 'attendee') {
        // Attendee receives their chosen language + audio buffer
        const attendeeLang = sub.language || 'en';
        const translatedText = pickCleanTranslation(attendeeLang);
        const audio = audioByLanguage[attendeeLang] || null;

        sub.ws.send(JSON.stringify({
          type: 'LIVE_SUBTITLE',
          ...(seq ? { seq } : {}),
          arabic: arabicText,
          translations,
          translated: translatedText,
          language: attendeeLang,
          ayah: ayahData ? {
            ...ayahData,
            translation: ayahData.translations[attendeeLang] || ayahData.translations.en
          } : null,
          audio,
          timestamp
        }));
      } else if (sub.role === 'admin') {
        // Admin gets the full packet with ayah detection details
        sub.ws.send(JSON.stringify({
          type: 'ADMIN_TRANSCRIPT',
          ...(seq ? { seq } : {}),
          arabic: arabicText,
          translations,
          ayah: ayahData || null,
          timestamp
        }));
      }
    }
    return storedEntry;
  }
}

module.exports = {
  SessionManager
};
