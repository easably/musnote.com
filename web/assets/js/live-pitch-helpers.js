/**
 * Live pitch helpers for octave finder + pitch detector pages.
 * Exposes: window.MusnotePitch (LivePitchMonitor, analyzeBufferRange, playPitched, …)
 */
(function (global) {
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const CONF_FLOOR = 0.75;

  function frequencyToMidi(freq) {
    return 69 + 12 * Math.log2(freq / 440);
  }

  function midiToNoteName(midi) {
    const rounded = Math.round(midi);
    const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
    const octave = Math.floor(rounded / 12) - 1;
    return { midi: rounded, name, octave, label: `${name}${octave}` };
  }

  function midiToFrequency(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function downsample(buf, sampleRate, targetRate) {
    if (sampleRate <= targetRate * 1.25) return { samples: buf, sampleRate };
    const factor = Math.max(1, Math.round(sampleRate / targetRate));
    const n = Math.floor(buf.length / factor);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = 0; k < factor; k++) sum += buf[i * factor + k];
      out[i] = sum / factor;
    }
    return { samples: out, sampleRate: sampleRate / factor };
  }

  /** YIN pitch estimate. Returns { midi, freq, confidence }. */
  function yinPitch(float32Array, sampleRate, opts) {
    const minHz = (opts && opts.minHz) || 65;
    const maxHz = (opts && opts.maxHz) || 850;
    const minConf = opts && opts.minConf != null ? opts.minConf : CONF_FLOOR;
    const prepared = downsample(float32Array, sampleRate, 8000);
    const buf = prepared.samples;
    const rate = prepared.sampleRate;
    const size = buf.length;
    const win = Math.min(512, Math.floor(size / 2));
    const minLag = Math.max(2, Math.floor(rate / maxHz));
    const maxLag = Math.min(size - win - 1, Math.ceil(rate / minHz));
    if (win < 64 || maxLag <= minLag) return { midi: null, freq: null, confidence: 0 };

    const center = Math.floor(size / 2);
    const base = Math.round(center - (win + maxLag) / 2);
    if (base < 0 || base + win + maxLag >= size) return { midi: null, freq: null, confidence: 0 };

    let energy = 0;
    for (let k = 0; k < win; k++) energy += buf[base + k] * buf[base + k];
    if (Math.sqrt(energy / win) < 0.01) return { midi: null, freq: null, confidence: 0 };

    const diff = new Float64Array(maxLag + 2);
    diff[0] = 1;
    let cum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let k = 0; k < win; k++) {
        const d = buf[base + k] - buf[base + k + tau];
        sum += d * d;
      }
      cum += sum;
      diff[tau] = cum > 0 ? (sum * tau) / cum : 1;
    }

    let chosen = -1;
    let best = minLag;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (diff[tau] < diff[best]) best = tau;
      if (diff[tau] < 0.15) {
        while (tau + 1 <= maxLag && diff[tau + 1] < diff[tau]) tau++;
        chosen = tau;
        break;
      }
    }
    if (chosen < 0) chosen = best;
    const confidence = Math.max(0, Math.min(1, 1 - diff[chosen]));
    if (confidence < minConf) return { midi: null, freq: null, confidence };

    const a = diff[chosen - 1];
    const b = diff[chosen];
    const c = diff[chosen + 1] || b;
    const denom = a - 2 * b + c;
    const corr = denom !== 0 ? 0.5 * (a - c) / denom : 0;
    const freq = rate / (chosen + Math.max(-0.5, Math.min(0.5, corr)));
    if (freq < minHz || freq > maxHz) return { midi: null, freq: null, confidence };
    return { midi: frequencyToMidi(freq), freq, confidence };
  }

  /** Pitch estimate (Hz) or null. */
  function detectPitch(float32Array, sampleRate, opts) {
    const result = yinPitch(float32Array, sampleRate, opts);
    return result.freq;
  }

  class LivePitchMonitor {
    constructor(onFrame) {
      this.onFrame = onFrame;
      this._running = false;
      this._raf = null;
      this._ctx = null;
      this._stream = null;
      this._analyser = null;
      this._data = null;
    }

    async start() {
      if (this._running) return;
      this._stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      this._ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this._ctx.state === 'suspended') await this._ctx.resume();
      const source = this._ctx.createMediaStreamSource(this._stream);
      this._analyser = this._ctx.createAnalyser();
      this._analyser.fftSize = 8192;
      source.connect(this._analyser);
      this._data = new Float32Array(this._analyser.fftSize);
      this._running = true;
      const tick = () => {
        if (!this._running) return;
        this._analyser.getFloatTimeDomainData(this._data);
        const result = yinPitch(this._data, this._ctx.sampleRate);
        if (this.onFrame) {
          if (result.midi != null) {
            this.onFrame({
              freq: result.freq,
              midi: result.midi,
              note: midiToNoteName(result.midi),
              conf: result.confidence,
            });
          } else {
            this.onFrame({ freq: null, midi: null, note: null, conf: result.confidence });
          }
        }
        this._raf = requestAnimationFrame(tick);
      };
      tick();
    }

    stop() {
      this._running = false;
      if (this._raf) cancelAnimationFrame(this._raf);
      if (this._stream) this._stream.getTracks().forEach((t) => t.stop());
      if (this._ctx) this._ctx.close().catch(() => {});
      this._stream = null;
      this._ctx = null;
    }
  }

  /**
   * Sample pitches from an AudioBuffer (offline-ish walk).
   * Returns { minMidi, maxMidi, medianMidi, samples }.
   */
  function analyzeBufferRange(audioBuffer, { hop = 2048, frame = 4096 } = {}) {
    const channel = audioBuffer.getChannelData(0);
    const rate = audioBuffer.sampleRate;
    const midis = [];
    for (let i = 0; i + frame < channel.length; i += hop) {
      const slice = channel.subarray(i, i + frame);
      const result = yinPitch(slice, rate);
      if (result.midi != null && result.midi > 36 && result.midi < 96) midis.push(result.midi);
    }
    if (!midis.length) return null;
    midis.sort((a, b) => a - b);
    const minMidi = midis[Math.floor(midis.length * 0.1)];
    const maxMidi = midis[Math.floor(midis.length * 0.9)];
    const medianMidi = midis[Math.floor(midis.length * 0.5)];
    return { minMidi, maxMidi, medianMidi, samples: midis.length };
  }

  /** Play buffer pitched by semitoneDelta (via playbackRate ≈ 2^(n/12)). */
  async function playPitched(audioBuffer, semitoneDelta) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Math.pow(2, semitoneDelta / 12);
    source.connect(ctx.destination);
    source.start(0);
    return {
      ctx,
      source,
      stop() {
        try {
          source.stop();
        } catch (_) {}
        ctx.close().catch(() => {});
      },
    };
  }

  global.MusnotePitch = {
    NOTE_NAMES,
    CONF_FLOOR,
    frequencyToMidi,
    midiToNoteName,
    midiToFrequency,
    yinPitch,
    detectPitch,
    LivePitchMonitor,
    analyzeBufferRange,
    playPitched,
  };
})(window);
