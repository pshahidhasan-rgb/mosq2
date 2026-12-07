/**
 * Lightweight Per-Session Latency & Audio-Gap Telemetry
 * Tracks bounded rolling ring buffers (zero memory leak) for:
 *  - PCM chunk inter-arrival gaps (warns > 300ms)
 *  - PCM arrival -> first Soniox token latency
 *  - PCM arrival -> card commit latency
 *  - Commit -> WebSocket broadcast send duration
 *  - Client-reported delivery p95 (TV & mobile) and Admin late/dropped audio frame telemetry
 */

const MAX_SAMPLES = 120;
const PCM_GAP_WARN_MS = 300;
const GAP_LOG_THROTTLE_MS = 5000;

function pushBounded(arr, val) {
  if (typeof val !== 'number' || !isFinite(val) || val < 0) return;
  arr.push(val);
  if (arr.length > MAX_SAMPLES) arr.shift();
}

function percentile(arr, p) {
  if (!arr || arr.length === 0) return null;
  const sorted = arr.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

class LatencyMetricsTracker {
  constructor() {
    this.sessions = new Map();
    this._minuteTimer = setInterval(() => this.logMinuteSummaries(), 60000);
    if (typeof this._minuteTimer.unref === 'function') {
      this._minuteTimer.unref();
    }
  }

  _get(sid) {
    if (!sid) return null;
    let s = this.sessions.get(sid);
    if (!s) {
      s = {
        lastPcmAt: 0,
        lastSpeechPcmAt: 0,
        awaitingFirstToken: false,
        lastGapLogAt: 0,
        pcmGapWarnings: 0,
        pcmGapMs: [],
        pcmToFirstTokenMs: [],
        pcmToCommitMs: [],
        commitToWsSendMs: [],
        clientP95ByRole: { tv: null, attendee: null },
        adminAudio: { lateFrames: 0, tabHidden: false, sampleRate: null, usingWorklet: null },
        activeInMinute: false,
        updatedAt: Date.now()
      };
      this.sessions.set(sid, s);
    }
    return s;
  }

  recordPcmChunk(sid, isVoice = true) {
    const s = this._get(sid);
    if (!s) return;
    const now = Date.now();
    if (s.lastPcmAt > 0) {
      const gap = now - s.lastPcmAt;
      // Ignore normal long silence gaps (> 5s); track active streaming cadence gaps
      if (gap < 5000) {
        pushBounded(s.pcmGapMs, gap);
        if (gap > PCM_GAP_WARN_MS) {
          s.pcmGapWarnings++;
          if (now - s.lastGapLogAt >= GAP_LOG_THROTTLE_MS) {
            s.lastGapLogAt = now;
            console.warn(`[Latency][${sid}] Audio PCM gap ${gap}ms (> ${PCM_GAP_WARN_MS}ms; total warnings=${s.pcmGapWarnings})`);
          }
        }
      }
    }
    s.lastPcmAt = now;
    if (isVoice) {
      if (!s.awaitingFirstToken) {
        s.lastSpeechPcmAt = now;
        s.awaitingFirstToken = true;
      }
    }
    s.activeInMinute = true;
    s.updatedAt = now;
  }

  recordFirstToken(sid, ts = Date.now()) {
    const s = this._get(sid);
    if (!s) return;
    if (s.awaitingFirstToken && s.lastSpeechPcmAt > 0) {
      const delta = ts - s.lastSpeechPcmAt;
      if (delta >= 0 && delta < 30000) {
        pushBounded(s.pcmToFirstTokenMs, delta);
      }
      s.awaitingFirstToken = false;
    }
    s.activeInMinute = true;
    s.updatedAt = ts;
  }

  recordCommit(sid, ts = Date.now()) {
    const s = this._get(sid);
    if (!s) return;
    if (s.lastSpeechPcmAt > 0) {
      const delta = ts - s.lastSpeechPcmAt;
      if (delta >= 0 && delta < 60000) {
        pushBounded(s.pcmToCommitMs, delta);
      }
    }
    // Reset anchor for next utterance
    s.awaitingFirstToken = false;
    s.lastSpeechPcmAt = 0;
    s.activeInMinute = true;
    s.updatedAt = ts;
  }

  recordWsSend(sid, durationMs) {
    const s = this._get(sid);
    if (!s) return;
    pushBounded(s.commitToWsSendMs, durationMs);
    s.activeInMinute = true;
    s.updatedAt = Date.now();
  }

  recordClientHeartbeat(sid, role, latencyP95Ms) {
    const s = this._get(sid);
    if (!s) return;
    if (typeof latencyP95Ms === 'number' && isFinite(latencyP95Ms) && latencyP95Ms >= 0 && latencyP95Ms < 60000) {
      if (role === 'tv') s.clientP95ByRole.tv = Math.round(latencyP95Ms);
      else if (role === 'attendee') s.clientP95ByRole.attendee = Math.round(latencyP95Ms);
    }
    s.updatedAt = Date.now();
  }

  recordAdminHeartbeat(sid, { lateFrames, tabHidden, sampleRate, usingWorklet } = {}) {
    const s = this._get(sid);
    if (!s) return;
    if (typeof lateFrames === 'number' && isFinite(lateFrames)) s.adminAudio.lateFrames = lateFrames;
    if (typeof tabHidden === 'boolean') s.adminAudio.tabHidden = tabHidden;
    if (typeof sampleRate === 'number') s.adminAudio.sampleRate = sampleRate;
    if (typeof usingWorklet === 'boolean') s.adminAudio.usingWorklet = usingWorklet;
    s.updatedAt = Date.now();
  }

  getSessionSummary(sid) {
    const s = this.sessions.get(sid);
    if (!s) return null;
    return {
      pcmGapMs: { p50: percentile(s.pcmGapMs, 50), p95: percentile(s.pcmGapMs, 95), warningsOver300ms: s.pcmGapWarnings },
      pcmToFirstTokenMs: { p50: percentile(s.pcmToFirstTokenMs, 50), p95: percentile(s.pcmToFirstTokenMs, 95), samples: s.pcmToFirstTokenMs.length },
      pcmToCommitMs: { p50: percentile(s.pcmToCommitMs, 50), p95: percentile(s.pcmToCommitMs, 95), samples: s.pcmToCommitMs.length },
      commitToWsSendMs: { p50: percentile(s.commitToWsSendMs, 50), p95: percentile(s.commitToWsSendMs, 95), samples: s.commitToWsSendMs.length },
      clientDeliveryP95Ms: { ...s.clientP95ByRole },
      adminAudio: { ...s.adminAudio },
      updatedAt: new Date(s.updatedAt).toISOString()
    };
  }

  getSummary() {
    const out = {};
    for (const sid of this.sessions.keys()) {
      out[sid] = this.getSessionSummary(sid);
    }
    return out;
  }

  logMinuteSummaries() {
    for (const [sid, s] of this.sessions.entries()) {
      if (!s.activeInMinute) continue;
      s.activeInMinute = false;
      const sum = this.getSessionSummary(sid);
      console.log(
        `[Latency][${sid}] pcmGap p50/p95=${sum.pcmGapMs.p50}/${sum.pcmGapMs.p95}ms (warns=${sum.pcmGapMs.warningsOver300ms}) | ` +
        `firstTok p50/p95=${sum.pcmToFirstTokenMs.p50}/${sum.pcmToFirstTokenMs.p95}ms | ` +
        `commit p50/p95=${sum.pcmToCommitMs.p50}/${sum.pcmToCommitMs.p95}ms | ` +
        `wsSend p95=${sum.commitToWsSendMs.p95}ms | clientP95(tv=${sum.clientDeliveryP95Ms.tv},mob=${sum.clientDeliveryP95Ms.attendee})ms`
      );
    }
  }

  clearSession(sid) {
    this.sessions.delete(sid);
  }
}

module.exports = new LatencyMetricsTracker();
