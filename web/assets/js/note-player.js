/* Play timed notes as piano samples or plain tones. No UI.
 * Piano files are Salamander Grand Piano MP3s under /assets/audio/piano/.
 * Each request uses the nearest sampled key, then shifts playback rate.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MusnoteNotePlayer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SAMPLE_BASE = '/assets/audio/piano/';
  const PIANO_ROOTS = [
    { midi: 21, file: 'A0.mp3' },
    { midi: 24, file: 'C1.mp3' },
    { midi: 27, file: 'Ds1.mp3' },
    { midi: 30, file: 'Fs1.mp3' },
    { midi: 33, file: 'A1.mp3' },
    { midi: 36, file: 'C2.mp3' },
    { midi: 39, file: 'Ds2.mp3' },
    { midi: 42, file: 'Fs2.mp3' },
    { midi: 45, file: 'A2.mp3' },
    { midi: 48, file: 'C3.mp3' },
    { midi: 51, file: 'Ds3.mp3' },
    { midi: 54, file: 'Fs3.mp3' },
    { midi: 57, file: 'A3.mp3' },
    { midi: 60, file: 'C4.mp3' },
    { midi: 63, file: 'Ds4.mp3' },
    { midi: 66, file: 'Fs4.mp3' },
    { midi: 69, file: 'A4.mp3' },
    { midi: 72, file: 'C5.mp3' },
    { midi: 75, file: 'Ds5.mp3' },
    { midi: 78, file: 'Fs5.mp3' },
    { midi: 81, file: 'A5.mp3' },
    { midi: 84, file: 'C6.mp3' },
    { midi: 87, file: 'Ds6.mp3' },
    { midi: 90, file: 'Fs6.mp3' },
    { midi: 93, file: 'A6.mp3' },
    { midi: 96, file: 'C7.mp3' },
    { midi: 99, file: 'Ds7.mp3' },
    { midi: 102, file: 'Fs7.mp3' },
    { midi: 105, file: 'A7.mp3' },
    { midi: 108, file: 'C8.mp3' },
  ];

  function nearestPianoRoot(midi) {
    const n = midi | 0;
    let best = PIANO_ROOTS[0];
    PIANO_ROOTS.forEach((root) => {
      if (Math.abs(root.midi - n) < Math.abs(best.midi - n)) best = root;
    });
    return best;
  }

  function pianoRate(midi, rootMidi) {
    return Math.pow(2, ((midi | 0) - rootMidi) / 12);
  }

  function create(opts) {
    const getCtx = opts.getCtx;
    const midiToFrequency = opts.midiToFrequency;
    const sampleBase = opts.sampleBase || SAMPLE_BASE;
    let instrument = opts.instrument === 'tones' ? 'tones' : 'piano';
    let voices = [];
    let buffers = {};
    let loadPromise = null;
    let pianoReady = false;
    let pianoFailed = false;

    function stop() {
      voices.forEach((voice) => {
        try { voice.stop(); } catch (_) {}
      });
      voices = [];
    }

    function loadPiano() {
      if (pianoReady) return Promise.resolve(true);
      if (loadPromise) return loadPromise;
      const ctx = getCtx();
      pianoFailed = false;
      loadPromise = Promise.all(PIANO_ROOTS.map((root) => (
        fetch(sampleBase + root.file)
          .then((res) => {
            if (!res.ok) throw new Error('piano sample missing');
            return res.arrayBuffer();
          })
          .then((raw) => ctx.decodeAudioData(raw.slice(0)))
          .then((buffer) => {
            buffers[root.file] = buffer;
          })
      ))).then(() => {
        pianoReady = true;
        return true;
      }).catch(() => {
        pianoFailed = true;
        pianoReady = false;
        buffers = {};
        loadPromise = null;
        return false;
      });
      return loadPromise;
    }

    function playTone(ctx, midi, when, dur) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = midiToFrequency(midi);
      gain.gain.value = 0.07;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(when);
      osc.stop(when + dur);
      voices.push(osc);
    }

    function playPiano(ctx, midi, when, dur) {
      const rootNote = nearestPianoRoot(midi);
      const buffer = buffers[rootNote.file];
      if (!buffer) {
        playTone(ctx, midi, when, dur);
        return;
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buffer;
      src.playbackRate.value = pianoRate(midi, rootNote.midi);
      gain.gain.setValueAtTime(0.85, when);
      gain.gain.setValueAtTime(0.85, when + Math.max(0.04, dur - 0.06));
      gain.gain.linearRampToValueAtTime(0.0001, when + dur + 0.08);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(when);
      src.stop(when + dur + 0.1);
      voices.push(src);
    }

    function schedule(notes, t0, tEnd) {
      stop();
      const ctx = getCtx();
      const usePiano = instrument === 'piano' && pianoReady;
      (notes || []).forEach((n) => {
        if (n.end <= t0 || n.start >= tEnd) return;
        const startAt = Math.max(n.start, t0);
        const dur = Math.max(0.05, Math.min(n.end, tEnd) - startAt);
        const when = ctx.currentTime + (startAt - t0);
        if (usePiano) playPiano(ctx, n.midi, when, dur);
        else playTone(ctx, n.midi, when, dur);
      });
    }

    return {
      setInstrument(id) {
        instrument = id === 'tones' ? 'tones' : 'piano';
      },
      instrument() {
        return instrument;
      },
      loadPiano,
      pianoReady() {
        return pianoReady;
      },
      pianoFailed() {
        return pianoFailed;
      },
      schedule,
      stop,
    };
  }

  return {
    SAMPLE_BASE,
    PIANO_ROOTS,
    nearestPianoRoot,
    pianoRate,
    create,
  };
});
