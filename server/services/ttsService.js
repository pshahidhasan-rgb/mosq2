/**
 * Real-Time Studio Neural Text-to-Speech (TTS) Service
 *
 * 3-Tier Bulletproof MP3 Cascade (All 11 NoorPath Languages — $0 Primary):
 *  Tier 1 (Primary):  Microsoft Edge Studio Neural Voices (msedge-tts v2, $0, zero API key)
 *                     Native human male/female neural voices for ALL 11 languages including
 *                     Urdu (ur-PK-AsadNeural), Bengali (bn-BD-PradeepNeural), Uzbek (uz-UZ-SardorNeural),
 *                     Somali (so-SO-MuuseNeural), Arabic (ar-SA-HamedNeural), Turkish (tr-TR-AhmetNeural),
 *                     English (en-US-AndrewMultilingualNeural), French, Chinese, & Indonesian.
 *  Tier 2 (Backup):   Cartesia Sonic-3 (for Cartesia-supported languages: en, ar, tr, fr, zh, bn, id)
 *  Tier 3 (Safety):   Google TTS MP3 (universal never-silent MP3 safety net across all 11 languages)
 *
 * Every tier outputs compact standard MP3 playable natively on iOS Safari, Android Chrome, and Desktop.
 */

'use strict';

let MsEdgeTTS = null;
let OUTPUT_FORMAT = null;
try {
  const edgeMod = require('msedge-tts');
  MsEdgeTTS = edgeMod.MsEdgeTTS;
  OUTPUT_FORMAT = edgeMod.OUTPUT_FORMAT;
} catch (_) {}

// Primary + backup Microsoft Neural studio voices for ALL 11 NoorPath languages
const EDGE_VOICE_MAP = {
  en: ['en-US-AndrewMultilingualNeural', 'en-US-BrianNeural'],
  ar: ['ar-SA-HamedNeural', 'ar-EG-ShakirNeural'],
  ur: ['ur-PK-AsadNeural', 'ur-IN-SalmanNeural'],
  bn: ['bn-BD-PradeepNeural', 'bn-IN-BashkarNeural'],
  tr: ['tr-TR-AhmetNeural', 'tr-TR-EmelNeural'],
  uz: ['uz-UZ-SardorNeural', 'uz-UZ-MadinaNeural'],
  fr: ['fr-FR-HenriNeural', 'fr-FR-RemyMultilingualNeural'],
  zh: ['zh-CN-YunxiNeural', 'zh-CN-YunjianNeural'],
  'zh-TW': ['zh-TW-HsiaoChenNeural', 'zh-CN-YunxiNeural'],
  id: ['id-ID-ArdiNeural', 'id-ID-GadisNeural'],
  so: ['so-SO-MuuseNeural', 'so-SO-UbaxNeural']
};

// Cartesia Sonic-3 supported voices/languages (skips ur/uz/so which Sonic-3 rejects with 400)
const CARTESIA_VOICE_MAP = {
  en: '79a125e8-cd45-4c13-8a67-188112f4dd22',
  fr: 'ab7c61f5-3610-45dd-a450-911145632266',
  zh: 'e90c6678-f0d3-4767-9183-7d06d5228469',
  'zh-TW': 'e90c6678-f0d3-4767-9183-7d06d5228469',
  tr: '134e1837-dd87-4b77-aa9f-7e8c07e05fc8',
  ar: '79a125e8-cd45-4c13-8a67-188112f4dd22',
  bn: '79a125e8-cd45-4c13-8a67-188112f4dd22',
  id: '79a125e8-cd45-4c13-8a67-188112f4dd22'
};

const CARTESIA_SUPPORTED_LANGS = {
  en: 'en',
  fr: 'fr',
  zh: 'zh',
  'zh-TW': 'zh',
  tr: 'tr',
  ar: 'ar',
  bn: 'bn',
  id: 'id'
};

const GOOGLE_TTS_LANG_MAP = {
  en: 'en',
  ar: 'ar',
  ur: 'ur',
  bn: 'bn',
  tr: 'tr',
  uz: 'uz',
  fr: 'fr',
  zh: 'zh-CN',
  'zh-TW': 'zh-TW',
  id: 'id',
  so: 'so'
};

function sanitizeForTts(text) {
  return String(text || '')
    // Strip control chars and pictographic emojis that can break SSML or read awkwardly
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXmlForEdge(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function splitIntoChunks(text, maxLen = 175) {
  const clean = sanitizeForTts(text);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitAt = -1;
    const slice = remaining.slice(0, maxLen);
    for (const sep of ['. ', '۔ ', '؟ ', '! ', '? ', '。', '، ', ', ', ' ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx > maxLen * 0.4) {
        splitAt = idx + sep.length;
        break;
      }
    }
    if (splitAt <= 0) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.filter(Boolean);
}

class TTSService {
  constructor(apiKey) {
    const isPlaceholder = (k) => !k || k.includes('your_') || k.includes('placeholder') || k.trim() === '';
    const keyVal = apiKey || process.env.CARTESIA_API_KEY || '';
    this.apiKey = isPlaceholder(keyVal) ? '' : keyVal.trim();
    this._cartesiaQueue = Promise.resolve();
    this._edgeActive = 0;
    this._edgeMaxConcurrency = 4;
    this._edgeWaiters = [];
  }

  _acquireEdgeSlot() {
    if (this._edgeActive < this._edgeMaxConcurrency) {
      this._edgeActive++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this._edgeWaiters.push(resolve));
  }

  _releaseEdgeSlot() {
    this._edgeActive = Math.max(0, this._edgeActive - 1);
    if (this._edgeWaiters.length > 0 && this._edgeActive < this._edgeMaxConcurrency) {
      this._edgeActive++;
      const next = this._edgeWaiters.shift();
      next();
    }
  }

  async _synthesizeEdgeVoice(text, voiceName, timeoutMs = 7500) {
    if (!MsEdgeTTS || !OUTPUT_FORMAT) return null;
    await this._acquireEdgeSlot();
    const tts = new MsEdgeTTS();
    let timer = null;
    try {
      const resultBuf = await new Promise((resolve, reject) => {
        let done = false;
        const finish = (err, buf) => {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          if (err) reject(err);
          else resolve(buf);
        };

        timer = setTimeout(() => {
          finish(new Error(`Edge TTS timeout (${timeoutMs}ms)`));
        }, timeoutMs);

        tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
          .then(() => {
            if (done) return;
            const { audioStream } = tts.toStream(escapeXmlForEdge(text));
            const chunks = [];
            audioStream.on('data', (chunk) => chunks.push(chunk));
            audioStream.on('end', () => {
              const out = Buffer.concat(chunks);
              if (out.length < 256) {
                finish(new Error('Edge TTS returned empty audio'));
              } else {
                finish(null, out);
              }
            });
            audioStream.on('error', (err) => finish(err));
          })
          .catch((err) => finish(err));
      });
      return resultBuf;
    } catch (err) {
      console.warn(`[TTS Edge] ${voiceName} failed: ${err.message}`);
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      try { tts.close(); } catch (_) {}
      this._releaseEdgeSlot();
    }
  }

  async generateEdgeMp3(text, language = 'en') {
    if (!MsEdgeTTS || !text) return null;
    const voices = EDGE_VOICE_MAP[language] || EDGE_VOICE_MAP.en;
    for (let i = 0; i < voices.length; i++) {
      const buf = await this._synthesizeEdgeVoice(text, voices[i], 7500);
      if (buf && buf.length >= 256) {
        return { buffer: buf, provider: 'edge-neural', voice: voices[i] };
      }
    }
    return null;
  }

  generateCartesiaMp3(text, language = 'en') {
    const cartesiaLang = CARTESIA_SUPPORTED_LANGS[language];
    if (!this.apiKey || !cartesiaLang || !text) return Promise.resolve(null);

    const run = async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;
      try {
        const voiceId = CARTESIA_VOICE_MAP[language] || CARTESIA_VOICE_MAP.en;
        const response = await fetch('https://api.cartesia.ai/tts/bytes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': this.apiKey,
            'Cartesia-Version': '2025-04-16'
          },
          body: JSON.stringify({
            model_id: 'sonic-3',
            transcript: text,
            language: cartesiaLang,
            voice: { mode: 'id', id: voiceId },
            output_format: {
              container: 'mp3',
              sample_rate: 44100,
              bit_rate: 128000
            }
          }),
          signal: controller ? controller.signal : undefined
        });
        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          console.warn(`[TTS Cartesia] status ${response.status}: ${errText.slice(0, 120)}`);
          return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        const buf = Buffer.from(arrayBuffer);
        return buf.length >= 256 ? { buffer: buf, provider: 'cartesia-sonic3', voice: voiceId } : null;
      } catch (err) {
        console.warn(`[TTS Cartesia] failed: ${err.message}`);
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    const next = this._cartesiaQueue.then(run, run);
    this._cartesiaQueue = next.catch(() => null);
    return next;
  }

  async generateGoogleMp3(text, language = 'en') {
    const tl = GOOGLE_TTS_LANG_MAP[language] || 'en';
    const chunks = splitIntoChunks(text, 175);
    if (chunks.length === 0) return null;

    const buffers = [];
    for (const chunk of chunks) {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
      try {
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`;
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
            'Referer': 'https://translate.google.com/'
          },
          signal: controller ? controller.signal : undefined
        });
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        const b = Buffer.from(ab);
        if (b.length < 128) return null;
        buffers.push(b);
      } catch (_) {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    const merged = Buffer.concat(buffers);
    return merged.length >= 256 ? { buffer: merged, provider: 'google-tts', voice: tl } : null;
  }

  /**
   * Main MP3 Synthesis Pipeline for Mobile Attendees (`POST /api/tts`).
   * Runs Tier 1 (Microsoft Edge Studio Neural) -> Tier 2 (Cartesia Sonic-3) -> Tier 3 (Google MP3).
   * Returns { buffer, provider, voice } or null.
   */
  async generateMp3WithMeta(text, language = 'en') {
    const cleanText = sanitizeForTts(text).slice(0, 600);
    if (!cleanText) return null;

    // Tier 1: Microsoft Edge Studio Neural Voices (ALL 11 languages, $0, human quality)
    const edgeRes = await this.generateEdgeMp3(cleanText, language);
    if (edgeRes) return edgeRes;

    // Tier 2: Cartesia Sonic-3 (supported languages backup)
    const cartesiaRes = await this.generateCartesiaMp3(cleanText, language);
    if (cartesiaRes) return cartesiaRes;

    // Tier 3: Google TTS MP3 (universal never-silent safety net across all 11 languages)
    const googleRes = await this.generateGoogleMp3(cleanText, language);
    if (googleRes) return googleRes;

    return null;
  }

  /**
   * Backward-compatible Buffer-only helper.
   */
  async generateMp3Buffer(text, language = 'en') {
    const res = await this.generateMp3WithMeta(text, language);
    return res ? res.buffer : null;
  }

  /**
   * Generates low-latency audio buffer for autonomous pipeline compatibility.
   */
  async generateSpeech(text, language = 'en') {
    if (!text || text.trim().length === 0) return null;

    if (this.apiKey && CARTESIA_SUPPORTED_LANGS[language]) {
      try {
        const voiceId = CARTESIA_VOICE_MAP[language] || CARTESIA_VOICE_MAP.en;
        const response = await fetch('https://api.cartesia.ai/tts/bytes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': this.apiKey,
            'Cartesia-Version': '2025-04-16'
          },
          body: JSON.stringify({
            model_id: 'sonic-3',
            transcript: text,
            language: CARTESIA_SUPPORTED_LANGS[language],
            voice: { mode: 'id', id: voiceId },
            output_format: {
              container: 'wav',
              sample_rate: 24000,
              encoding: 'pcm_f32le'
            }
          })
        });

        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          return {
            audioBase64: buffer.toString('base64'),
            format: 'audio/wav',
            durationMs: Math.round((buffer.length / (24000 * 4)) * 1000)
          };
        }
      } catch (err) {
        console.warn(`[TTS] Cartesia speech generation failed: ${err.message}`);
      }
    }

    return this.generateSyntheticAudioBuffer(text, language);
  }

  generateSyntheticAudioBuffer(text, language) {
    const sampleRate = 16000;
    const durationSeconds = Math.max(0.6, Math.min(text.length * 0.05, 3.0));
    const numSamples = Math.floor(sampleRate * durationSeconds);
    const dataSize = numSamples * 2;
    const headerSize = 44;
    const totalSize = headerSize + dataSize;
    const buffer = Buffer.alloc(totalSize);

    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(totalSize - 8, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataSize, 40);

    const freq = language === 'ar' ? 440 : 520;
    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      const envelope = Math.exp(-3 * (t / durationSeconds));
      const sample = Math.sin(2 * Math.PI * freq * t) * envelope * 0.25 * 32767;
      buffer.writeInt16LE(Math.round(sample), 44 + i * 2);
    }

    return {
      audioBase64: buffer.toString('base64'),
      format: 'audio/wav',
      durationMs: Math.round(durationSeconds * 1000),
      isSynthetic: true
    };
  }
}

module.exports = {
  TTSService,
  EDGE_VOICE_MAP,
  CARTESIA_VOICE_MAP
};
