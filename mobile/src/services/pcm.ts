/**
 * Pure PCM Conversion & Framing Utilities (zero React Native imports — Node unit-testable)
 * Produces exact 16 kHz mono signed 16-bit LE PCM frames (1600 samples = 3200 bytes = 100 ms)
 * matching public/pcm-worklet.js and Soniox real-time WebSocket requirements.
 */

export const TARGET_SAMPLE_RATE = 16000;
export const DEFAULT_FRAME_SAMPLES = 1600; // 100 ms at 16 kHz

/**
 * Converts an incoming PCM ArrayBuffer (float32 or int16, mono or interleaved multichannel)
 * into a mono Float32Array in [-1, 1].
 */
export function toMonoFloat32(
  buffer: ArrayBuffer,
  encoding: 'int16' | 'float32',
  channels = 1
): Float32Array {
  const ch = Math.max(1, Math.floor(channels || 1));
  if (encoding === 'float32') {
    const view = new Float32Array(buffer);
    const frameCount = Math.floor(view.length / ch);
    const out = new Float32Array(frameCount);
    for (let i = 0; i < frameCount; i++) {
      let sum = 0;
      for (let c = 0; c < ch; c++) {
        sum += view[i * ch + c];
      }
      const v = sum / ch;
      out[i] = v < -1 ? -1 : v > 1 ? 1 : v;
    }
    return out;
  }

  // int16 little-endian
  const byteLen = buffer.byteLength - (buffer.byteLength % 2);
  const view = new Int16Array(buffer, 0, byteLen / 2);
  const frameCount = Math.floor(view.length / ch);
  const out = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let c = 0; c < ch; c++) {
      sum += view[i * ch + c] / 32768;
    }
    const v = sum / ch;
    out[i] = v < -1 ? -1 : v > 1 ? 1 : v;
  }
  return out;
}

/**
 * Resamples mono Float32Array to 16 kHz using averaging when downsampling
 * (prevents high-frequency aliasing on 44.1/48 kHz phone microphones).
 */
export function resampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  const rate = Number(inputRate);
  if (!Number.isFinite(rate) || rate <= 0 || rate === TARGET_SAMPLE_RATE || input.length === 0) {
    return input;
  }
  const ratio = rate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);

  if (ratio > 1) {
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += input[j];
      }
      out[i] = sum / (end - start);
    }
  } else {
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const a = input[idx];
      const b = input[Math.min(idx + 1, input.length - 1)];
      out[i] = a + (b - a) * frac;
    }
  }
  return out;
}

/** Converts mono Float32Array [-1, 1] to Int16Array (signed 16-bit LE PCM). */
export function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = input[i] < -1 ? -1 : input[i] > 1 ? 1 : input[i];
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/** Convenience: raw AudioStreamBuffer -> 16 kHz mono Int16Array. */
export function convertBufferTo16kInt16(
  buffer: ArrayBuffer,
  sampleRate: number,
  channels: number,
  encoding: 'int16' | 'float32'
): Int16Array {
  const mono = toMonoFloat32(buffer, encoding, channels);
  const resampled = resampleTo16k(mono, sampleRate);
  return floatToInt16(resampled);
}

/** Collects arbitrary-size Int16 samples into exact fixed-size frames (default 1600 = 100 ms). */
export class FrameAccumulator {
  private readonly frameSamples: number;
  private buffer: Int16Array;
  private offset = 0;

  constructor(frameSamples = DEFAULT_FRAME_SAMPLES) {
    this.frameSamples = Math.max(160, Math.floor(frameSamples));
    this.buffer = new Int16Array(this.frameSamples);
  }

  push(samples: Int16Array): Int16Array[] {
    const frames: Int16Array[] = [];
    let readPos = 0;
    while (readPos < samples.length) {
      const remaining = this.frameSamples - this.offset;
      const toCopy = Math.min(remaining, samples.length - readPos);
      this.buffer.set(samples.subarray(readPos, readPos + toCopy), this.offset);
      this.offset += toCopy;
      readPos += toCopy;
      if (this.offset >= this.frameSamples) {
        frames.push(this.buffer);
        this.buffer = new Int16Array(this.frameSamples);
        this.offset = 0;
      }
    }
    return frames;
  }

  flush(): Int16Array | null {
    if (this.offset === 0) return null;
    const tail = this.buffer.slice(0, this.offset);
    this.buffer = new Int16Array(this.frameSamples);
    this.offset = 0;
    return tail;
  }

  reset(): void {
    this.buffer = new Int16Array(this.frameSamples);
    this.offset = 0;
  }
}
