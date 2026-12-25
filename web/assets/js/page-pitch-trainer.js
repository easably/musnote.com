/**
 * Singing pitch trainer: Listen / Sing against a melody on MusnotePitchGraph.
 */
(function () {
  const canvas = document.getElementById('pitch-graph');
  const drop = document.getElementById('pitch-drop');
  const input = document.getElementById('pitch-file');
  const statusEl = document.getElementById('status');
  const liveNoteEl = document.getElementById('live-note');
  const targetNoteEl = document.getElementById('target-note');
  const hitStateEl = document.getElementById('hit-state');
  const hitScoreEl = document.getElementById('hit-score');
  const fileNameEl = document.getElementById('pitch-file-name');
  const sessionEl = document.getElementById('session-label');
  const resultEl = document.getElementById('trainer-result');
  const btnListen = document.getElementById('btn-listen');
  const btnSing = document.getElementById('btn-sing');
  const btnStop = document.getElementById('btn-stop');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnPick = document.getElementById('btn-pick');
  const btnPractice = document.getElementById('btn-practice');
  const accuracyInputs = document.querySelectorAll('input[name="accuracy"]');
  const lengthInputs = document.querySelectorAll('input[name="length"]');
  if (!canvas || !drop || !input || !sessionEl || !window.MusnotePitchGraph || !window.MusnotePitchTrainer) return;

  const host = location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1';
  const fromQuery = new URLSearchParams(location.search).get('api');
  const API = (
    fromQuery ||
    window.MUSNOTE_NOTES_API ||
    (local ? 'http://127.0.0.1:8095' : 'https://api.musnote.com')
  ).replace(/\/$/, '');

  const AUDIO_EXT = /\.(wav|mp3|m4a|ogg|flac|webm|aac)$/i;
  const MIDI_EXT = /\.(mid|midi)$/i;
  const Core = MusnotePitchTrainer;

  let tolCents = 100;
  let graph = MusnotePitchGraph.mount(canvas, {
    tolCents,
    emptyHint: 'Load a melody, then Listen or Sing.',
  });

  let notes = [];
  let phrases = [];
  let phrase = 0;
  let wholeSong = true;
  let fileBase = 'practice';
  let monitor = null;
  let sungMidi = null;
  let sungLabel = '—';
  let voiceFrames = [];
  let noteStates = {};
  let mode = null;
  let originWall = 0;
  let originPos = 0;
  let raf = 0;
  let oscillators = [];
  let audioCtx = null;
  let dragDepth = 0;
  let lastResult = null;

  function setStatus(kind, message) {
    if (!message) {
      statusEl.className = 'tool-status';
      statusEl.textContent = '';
      return;
    }
    statusEl.className = 'tool-status is-visible ' + kind;
    statusEl.textContent = message;
  }

  function midiName(midi) {
    if (midi == null || !window.MusnotePitch) return '—';
    return MusnotePitch.midiToNoteName(midi).label;
  }

  function sessionSpan() {
    if (wholeSong) return Core.wholeSpan(notes);
    return phrases[phrase] || [0, 0];
  }

  function sessionNoun() {
    return wholeSong ? 'song' : 'phrase';
  }

  function now() {
    if (!mode) return sessionSpan()[0];
    return originPos + (performance.now() - originWall) / 1000;
  }

  function setButtons() {
    const busy = !!mode;
    btnListen.disabled = busy || !notes.length;
    btnSing.disabled = busy || !notes.length;
    btnStop.disabled = !busy;
    btnPrev.hidden = wholeSong;
    btnNext.hidden = wholeSong;
    btnPrev.disabled = busy || wholeSong || phrase <= 0;
    btnNext.disabled = busy || wholeSong || phrase >= phrases.length - 1;
    if (!notes.length) sessionEl.textContent = 'No melody';
    else if (wholeSong) sessionEl.textContent = 'Whole song';
    else sessionEl.textContent = 'Phrase ' + (phrase + 1) + ' of ' + phrases.length;
  }

  function loadNotes(list, name) {
    stopSession(true);
    notes = (list || []).map((n, i) => ({
      id: i,
      midi: n.midi | 0,
      start: Number(n.start) || 0,
      end: Math.max((Number(n.start) || 0) + 0.04, Number(n.end) || 0),
      velocity: n.velocity == null ? 0.8 : Number(n.velocity),
    }));
    phrases = Core.phrasesFromNotes(notes);
    phrase = 0;
    fileBase = name || 'melody';
    voiceFrames = [];
    noteStates = {};
    lastResult = null;
    resultEl.hidden = true;
    fileNameEl.hidden = !notes.length;
    fileNameEl.textContent = notes.length ? (fileBase + ' · ' + notes.length + ' notes') : '';
    graph.resetRange();
    setButtons();
    setStatus('ok', notes.length ? 'Melody ready — Listen first, then Sing.' : 'No notes in this file.');
  }

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function stopOscillators() {
    oscillators.forEach((v) => {
      try { v.stop(); } catch (_) {}
    });
    oscillators = [];
  }

  function scheduleNotes(t0, tEnd) {
    stopOscillators();
    const ctx = ensureAudio();
    notes.forEach((n) => {
      if (n.end <= t0 || n.start >= tEnd) return;
      const startAt = Math.max(n.start, t0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = MusnotePitch.midiToFrequency(n.midi);
      gain.gain.value = 0.07;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const when = ctx.currentTime + (startAt - t0);
      osc.start(when);
      osc.stop(when + Math.max(0.05, Math.min(n.end, tEnd) - startAt));
      oscillators.push(osc);
    });
  }

  async function startMic() {
    if (monitor) return;
    monitor = new MusnotePitch.LivePitchMonitor((frame) => {
      const tNow = now();
      if (!frame || frame.midi == null) {
        sungMidi = null;
        sungLabel = '—';
        if (mode === 'sing') voiceFrames.push({ time: tNow, midi: null, conf: frame && frame.conf != null ? frame.conf : 0 });
        return;
      }
      sungMidi = frame.midi;
      sungLabel = frame.note ? frame.note.label : midiName(frame.midi);
      if (mode === 'sing') {
        voiceFrames.push({ time: tNow, midi: frame.midi, conf: frame.conf == null ? 1 : frame.conf });
      }
    });
    await monitor.start();
  }

  function stopMic() {
    if (monitor) monitor.stop();
    monitor = null;
    sungMidi = null;
    sungLabel = '—';
  }

  async function startSession(nextMode) {
    if (!notes.length) return;
    stopSession(true);
    const [a, b] = sessionSpan();
    const t0 = Math.max(0, a - 1.2);
    mode = nextMode;
    originPos = t0;
    originWall = performance.now();
    voiceFrames = [];
    noteStates = {};
    lastResult = null;
    resultEl.hidden = true;
    graph.resetRange();
    try {
      if (nextMode === 'sing') await startMic();
    } catch (err) {
      mode = null;
      setButtons();
      setStatus('error', err.message || 'Microphone permission denied.');
      return;
    }
    scheduleNotes(t0, b + 0.4);
    setButtons();
    setStatus('info', nextMode === 'listen' ? 'Listening to the melody…' : 'Sing the notes. Headphones help.');
  }

  function showResult(result) {
    lastResult = result;
    resultEl.hidden = false;
    if (!result.enough) {
      resultEl.innerHTML = '<p class="trainer-score-lead">Not enough singing in this ' + sessionNoun() + '. Sing more of the notes, then try again.</p>';
      return;
    }
    const pct = Math.round(result.hitFraction * 100);
    resultEl.innerHTML = '<p class="trainer-score-lead"><strong>' + pct + '%</strong> of the ' + sessionNoun() + ' stayed within ±' + tolCents + ' cents of the note.</p>';
  }

  function finishSing() {
    const [a, b] = sessionSpan();
    const result = Core.evaluate(notes, voiceFrames, { start: a, end: b, tolCents });
    const states = {};
    result.notes.forEach((row) => {
      if (notes[row.index] && notes[row.index].end > a && notes[row.index].start < b) {
        states[row.index] = row.state;
      }
    });
    noteStates = states;
    showResult(result);
    hitScoreEl.textContent = result.enough ? Math.round(result.hitFraction * 100) + '%' : '—';
    if (result.enough) {
      setStatus('ok', (wholeSong ? 'Song' : 'Phrase') + ' scored. Listen again or Sing once more.');
    } else {
      setStatus('info', 'Not enough singing in this ' + sessionNoun() + '. Sing more of the notes, then try again.');
    }
  }

  function stopSession(silent) {
    const was = mode;
    mode = null;
    stopOscillators();
    if (was === 'sing') stopMic();
    setButtons();
    if (!silent && was === 'sing') finishSing();
    if (!silent && was === 'listen') setStatus('ok', 'Now Sing the same ' + sessionNoun() + '.');
  }

  function renderHud() {
    const t = now();
    const target = Core.targetAt(notes, t);
    liveNoteEl.textContent = sungLabel;
    targetNoteEl.textContent = target ? midiName(target.midi) : '—';
    if (mode !== 'sing' || sungMidi == null) {
      hitStateEl.textContent = mode === 'listen' ? 'Listen' : '—';
    } else if (!target) {
      hitStateEl.textContent = 'Rest';
    } else if (Math.abs(sungMidi - target.midi) * 100 <= tolCents) {
      hitStateEl.textContent = 'Hit';
    } else {
      hitStateEl.textContent = sungMidi > target.midi ? 'High' : 'Low';
    }
    if (!lastResult) hitScoreEl.textContent = '—';
  }

  function tick() {
    const t = now();
    const [, b] = sessionSpan();
    if (mode && t >= b + 0.4) stopSession(false);
    graph.sync({
      notes,
      frames: voiceFrames,
      noteStates,
      playhead: t,
    });
    renderHud();
    raf = requestAnimationFrame(tick);
  }

  async function readMidiFile(file) {
    const buf = await file.arrayBuffer();
    const parsed = MusnoteMidi.parseMidi(buf);
    loadNotes(parsed.notes, file.name.replace(MIDI_EXT, ''));
  }

  async function convertAudio(file) {
    setStatus('info', 'Converting audio to MIDI…');
    const form = new FormData();
    form.append('file', file, file.name || 'audio.wav');
    let res;
    try {
      res = await fetch(API + '/v1/piano-notes', { method: 'POST', body: form });
    } catch (_) {
      setStatus('error', 'Note service is unavailable right now.');
      return;
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok || !data || !Array.isArray(data.notes)) {
      setStatus('error', (data && data.detail) || 'Could not read notes from this audio.');
      return;
    }
    loadNotes(data.notes, file.name.replace(AUDIO_EXT, ''));
    if (data.clipped) setStatus('info', 'Showing the first notes. The MIDI file is cut off too.');
  }

  async function takeFile(file) {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      setStatus('error', 'File is larger than 100 MB.');
      return;
    }
    try {
      if (MIDI_EXT.test(file.name) || /midi/i.test(file.type)) {
        await readMidiFile(file);
        return;
      }
      if (AUDIO_EXT.test(file.name) || /^audio\//.test(file.type)) {
        await convertAudio(file);
        return;
      }
      setStatus('error', 'Drop a MIDI file or an audio file.');
    } catch (err) {
      setStatus('error', err.message || String(err));
    }
  }

  btnPick.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    takeFile(input.files && input.files[0]);
    input.value = '';
  });
  drop.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; drop.classList.add('is-drag'); });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); });
  drop.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) drop.classList.remove('is-drag');
  });
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    drop.classList.remove('is-drag');
    takeFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
  });

  btnListen.addEventListener('click', () => startSession('listen'));
  btnSing.addEventListener('click', () => startSession('sing'));
  btnStop.addEventListener('click', () => stopSession(false));
  btnPrev.addEventListener('click', () => {
    if (phrase > 0) {
      phrase -= 1;
      noteStates = {};
      lastResult = null;
      resultEl.hidden = true;
      setButtons();
    }
  });
  btnNext.addEventListener('click', () => {
    if (phrase < phrases.length - 1) {
      phrase += 1;
      noteStates = {};
      lastResult = null;
      resultEl.hidden = true;
      setButtons();
    }
  });
  btnPractice.addEventListener('click', () => loadNotes(Core.PRACTICE, 'practice scale'));
  lengthInputs.forEach((el) => {
    el.addEventListener('change', () => {
      if (!el.checked) return;
      stopSession(true);
      wholeSong = el.value === 'whole';
      noteStates = {};
      lastResult = null;
      resultEl.hidden = true;
      setButtons();
      setStatus('ok', wholeSong ? 'Whole song — Listen, then Sing.' : 'By phrase — Listen, then Sing.');
    });
  });
  accuracyInputs.forEach((el) => {
    el.addEventListener('change', () => {
      if (!el.checked) return;
      tolCents = Number(el.value) || 100;
      graph.setTolerance(tolCents);
    });
  });

  loadNotes(Core.PRACTICE, 'practice scale');
  raf = requestAnimationFrame(tick);
})();
