/**
 * Pitch detector page: mic + MIDI around the reusable MusnotePitchGraph.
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
  const btnMicStart = document.getElementById('btn-mic-start');
  const btnMicStop = document.getElementById('btn-mic-stop');
  const btnPlay = document.getElementById('btn-play');
  const btnStopPlay = document.getElementById('btn-stop-play');
  const btnPick = document.getElementById('btn-pick');
  const btnMidi = document.getElementById('btn-download-midi');
  const btnClear = document.getElementById('btn-clear');
  const svg = document.getElementById('notes-kb');
  if (!canvas || !drop || !input || !window.MusnotePitchGraph) return;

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
  const HIT_CENTS = 50;
  const CONF_FLOOR = (window.MusnotePitch && MusnotePitch.CONF_FLOOR) || 0.75;

  const graph = MusnotePitchGraph.mount(canvas, {
    tolCents: HIT_CENTS,
    emptyHint: 'Start the mic and sing. Your pitch draws a line across the notes.',
  });

  let notes = [];
  let duration = 0;
  let fileBase = 'melody';
  let monitor = null;
  let sungMidi = null;
  let sungLabel = '—';
  let voiceFrames = [];
  let playing = false;
  let position = 0;
  let originWall = 0;
  let originPos = 0;
  let micClock0 = 0;
  let raf = 0;
  let kb = null;
  let kbKey = '';
  let hitCount = 0;
  let scoredCount = 0;
  let melodyOscillators = [];
  let audioCtx = null;
  let dragDepth = 0;
  let noteStates = {};

  function setStatus(kind, message) {
    if (!message) {
      statusEl.className = 'tool-status';
      statusEl.textContent = '';
      return;
    }
    statusEl.className = 'tool-status is-visible ' + kind;
    statusEl.textContent = message;
  }

  function melodyPos() {
    if (!playing) return position;
    return originPos + (performance.now() - originWall) / 1000;
  }

  function graphTime() {
    if (playing) return melodyPos();
    if (monitor && micClock0) {
      const elapsed = (performance.now() - micClock0) / 1000;
      return notes.length ? position + elapsed : elapsed;
    }
    return notes.length ? position : 0;
  }

  function midiName(midi) {
    if (midi == null || !window.MusnotePitch) return '—';
    return MusnotePitch.midiToNoteName(midi).label;
  }

  function targetAt(t) {
    const active = notes.filter((n) => n.start <= t && t < n.end);
    if (!active.length) return null;
    active.sort((a, b) => b.midi - a.midi);
    return active[0];
  }

  function isHit(sung, target) {
    if (sung == null || !target) return false;
    return Math.abs(sung - target.midi) * 100 <= HIT_CENTS;
  }

  function keyboardMidis() {
    if (notes.length) return notes.map((n) => n.midi);
    return [48, 60, 72];
  }

  function buildKeyboard() {
    if (!svg || typeof MN === 'undefined' || !window.FallingNotes) return;
    const midis = keyboardMidis();
    const key = midis.slice().sort((a, b) => a - b).join(',');
    if (kb && key === kbKey) return;
    kbKey = key;
    const r = FallingNotes.rangeForMidis(midis, { pad: 3, minWhites: 10, maxWhites: 24 });
    kb = MN.keyboard(svg, { start: r.start, whites: r.whites, H: 120, labels: true });
  }

  function paintKeys(targetMidi) {
    if (!kb) return;
    kb.clear();
    if (targetMidi != null && kb.keys[targetMidi]) kb.keys[targetMidi].rect.classList.add('hl-r');
    const sung = sungMidi == null ? null : Math.round(sungMidi);
    if (sung != null && kb.keys[sung]) {
      const hit = targetMidi != null && isHit(sungMidi, { midi: targetMidi });
      kb.keys[sung].rect.classList.add(hit ? 'hl-t' : 'hl-f');
    }
  }

  function scoreFinishedNotes(t) {
    notes.forEach((n, i) => {
      if (noteStates[i] || t <= n.end + 0.12) return;
      const sung = voiceFrames.filter((f) => f.midi != null && f.conf >= CONF_FLOOR && f.time >= n.start && f.time < n.end);
      if (!sung.length) {
        noteStates[i] = 'none';
        return;
      }
      const hits = sung.filter((f) => Math.abs(f.midi - n.midi) * 100 <= HIT_CENTS).length;
      const ratio = hits / sung.length;
      noteStates[i] = ratio >= 0.6 ? 'ok' : ratio >= 0.3 ? 'near' : 'miss';
    });
  }

  function draw() {
    const t = graphTime();
    if (playing) scoreFinishedNotes(t);
    graph.sync({
      notes,
      frames: voiceFrames,
      noteStates,
      playhead: t,
    });
  }

  function renderHud() {
    const t = playing || notes.length ? melodyPos() : graphTime();
    const target = notes.length && playing ? targetAt(melodyPos()) : null;
    liveNoteEl.textContent = sungLabel;
    targetNoteEl.textContent = target ? midiName(target.midi) : '—';
    if (!notes.length) {
      hitStateEl.textContent = sungMidi == null ? '—' : 'Live';
      hitScoreEl.textContent = '—';
    } else if (!playing) {
      hitStateEl.textContent = sungMidi == null ? '—' : 'Live';
      hitScoreEl.textContent = scoredCount ? Math.round((hitCount / scoredCount) * 100) + '%' : '—';
    } else if (sungMidi == null) {
      hitStateEl.textContent = '—';
    } else if (!target) {
      hitStateEl.textContent = 'Rest';
    } else if (isHit(sungMidi, target)) {
      hitStateEl.textContent = 'Hit';
    } else {
      hitStateEl.textContent = sungMidi > target.midi ? 'High' : 'Low';
    }
    if (playing && scoredCount) {
      hitScoreEl.textContent = Math.round((hitCount / scoredCount) * 100) + '%';
    } else if (!notes.length) {
      hitScoreEl.textContent = '—';
    }
    paintKeys(target ? target.midi : (sungMidi == null ? null : Math.round(sungMidi)));
  }

  function tick() {
    const t = graphTime();
    if (playing && duration && melodyPos() >= duration) haltPlay();
    const keepFrom = t - 10;
    voiceFrames = voiceFrames.filter((p) => p.time > keepFrom);
    draw();
    renderHud();
    raf = requestAnimationFrame(tick);
  }

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function stopMelodyOscillators() {
    melodyOscillators.forEach((v) => {
      try { v.stop(); } catch (_) {}
    });
    melodyOscillators = [];
  }

  function scheduleFrom(t0) {
    stopMelodyOscillators();
    const ctx = ensureAudio();
    notes.forEach((n) => {
      if (n.end <= t0) return;
      const startAt = Math.max(n.start, t0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = MusnotePitch.midiToFrequency(n.midi);
      const vol = 0.04 + (n.velocity || 0.7) * 0.06;
      gain.gain.value = vol;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const when = ctx.currentTime + (startAt - t0);
      osc.start(when);
      osc.stop(when + Math.max(0.05, n.end - startAt));
      melodyOscillators.push(osc);
    });
  }

  function startPlay() {
    if (!notes.length) return;
    if (position >= duration) position = 0;
    playing = true;
    originWall = performance.now();
    originPos = position;
    voiceFrames = [];
    noteStates = {};
    hitCount = 0;
    scoredCount = 0;
    btnPlay.disabled = true;
    btnStopPlay.disabled = false;
    scheduleFrom(position);
  }

  function haltPlay() {
    const t = melodyPos();
    playing = false;
    position = Math.min(duration, t);
    stopMelodyOscillators();
    btnPlay.disabled = !notes.length;
    btnStopPlay.disabled = true;
    if (monitor) micClock0 = performance.now();
    voiceFrames = [];
  }

  function loadNotes(list, name) {
    notes = (list || []).map((n) => ({
      midi: n.midi | 0,
      start: Number(n.start) || 0,
      end: Math.max((Number(n.start) || 0) + 0.04, Number(n.end) || 0),
      velocity: n.velocity == null ? 0.8 : Number(n.velocity),
    }));
    duration = notes.reduce((m, n) => Math.max(m, n.end), 0);
    fileBase = name || 'melody';
    position = 0;
    hitCount = 0;
    scoredCount = 0;
    noteStates = {};
    voiceFrames = [];
    haltPlay();
    btnMidi.disabled = !notes.length;
    btnClear.disabled = !notes.length;
    btnPlay.disabled = !notes.length;
    fileNameEl.hidden = !notes.length;
    fileNameEl.textContent = notes.length ? (fileBase + ' · ' + notes.length + ' notes') : '';
    kbKey = '';
    buildKeyboard();
    graph.resetRange();
    setStatus('ok', notes.length ? 'Melody loaded — start the mic, then play and sing along.' : 'No notes in this file.');
  }

  function clearMelody() {
    haltPlay();
    notes = [];
    duration = 0;
    position = 0;
    hitCount = 0;
    scoredCount = 0;
    noteStates = {};
    voiceFrames = [];
    btnMidi.disabled = true;
    btnClear.disabled = true;
    btnPlay.disabled = true;
    fileNameEl.hidden = true;
    kbKey = '';
    buildKeyboard();
    graph.resetRange();
    setStatus('', '');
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

  btnMicStart.addEventListener('click', async () => {
    try {
      voiceFrames = [];
      micClock0 = performance.now();
      graph.resetRange();
      monitor = new MusnotePitch.LivePitchMonitor((frame) => {
        const tNow = graphTime();
        if (!frame || frame.midi == null) {
          sungMidi = null;
          sungLabel = '—';
          voiceFrames.push({ time: tNow, midi: null, conf: frame && frame.conf != null ? frame.conf : 0 });
          return;
        }
        sungMidi = frame.midi;
        sungLabel = frame.note ? frame.note.label : midiName(frame.midi);
        voiceFrames.push({ time: tNow, midi: frame.midi, conf: frame.conf == null ? 1 : frame.conf });
        if (notes.length && playing) {
          const target = targetAt(melodyPos());
          if (target) {
            scoredCount += 1;
            if (isHit(sungMidi, target)) hitCount += 1;
          }
        }
      });
      await monitor.start();
      btnMicStart.disabled = true;
      btnMicStop.disabled = false;
      setStatus('info', notes.length ? 'Mic on — play the melody and sing.' : 'Mic on — sing and watch the graph.');
    } catch (err) {
      monitor = null;
      micClock0 = 0;
      setStatus('error', err.message || 'Microphone permission denied.');
    }
  });

  btnMicStop.addEventListener('click', () => {
    if (monitor) monitor.stop();
    monitor = null;
    micClock0 = 0;
    sungMidi = null;
    sungLabel = '—';
    btnMicStart.disabled = false;
    btnMicStop.disabled = true;
  });

  btnPlay.addEventListener('click', startPlay);
  btnStopPlay.addEventListener('click', () => {
    haltPlay();
    position = 0;
  });
  btnClear.addEventListener('click', clearMelody);
  btnMidi.addEventListener('click', () => {
    if (!notes.length || !window.MusnoteExport) return;
    const bytes = MusnoteExport.encodeMidi(notes);
    const blob = new Blob([bytes], { type: 'audio/midi' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = MusnoteExport.downloadName(fileBase, 'mid');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  buildKeyboard();
  raf = requestAnimationFrame(tick);
})();
