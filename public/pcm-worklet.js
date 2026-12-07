// Off-main-thread PCM AudioWorklet capture (~100ms chunks) for crisp 16kHz mosque speech capture
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetFrames = Math.max(256, Math.round(sampleRate * 0.1)); // ~100ms per chunk
    this._buffer = new Float32Array(this._targetFrames);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs && inputs[0] && inputs[0][0];
    if (!input || input.length === 0) return true;

    let readPos = 0;
    while (readPos < input.length) {
      const remaining = this._targetFrames - this._offset;
      const toCopy = Math.min(remaining, input.length - readPos);
      this._buffer.set(input.subarray(readPos, readPos + toCopy), this._offset);
      this._offset += toCopy;
      readPos += toCopy;

      if (this._offset >= this._targetFrames) {
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < this._buffer.length; i++) {
          const v = this._buffer[i];
          const abs = v < 0 ? -v : v;
          if (abs > peak) peak = abs;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / this._buffer.length);
        const chunk = this._buffer;
        this._buffer = new Float32Array(this._targetFrames);
        this._offset = 0;
        this.port.postMessage(
          { samples: chunk, rms, peak, sampleRate },
          [chunk.buffer]
        );
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
