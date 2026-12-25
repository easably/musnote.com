/**
 * Singing pitch trainer: Listen / Sing against a melody on MusnotePitchGraph.
 */
(function () {
  const canvas = document.getElementById('pitch-graph');
  const drop = document.getElementById('pitch-drop');
  const input = document.getElementById('pitch-file');
  const statusEl = document.getElementById('status');
  const melodyNowEl = document.getElementById('melody-now');
  const savedFileEl = document.getElementById('saved-file');
  const sessionEl = document.getElementById('session-label');
  const resultEl = document.getElementById('session-result');
  const btnListen = document.getElementById('btn-listen');
  const btnSing = document.getElementById('btn-sing');
  const btnStop = document.getElementById('btn-stop');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnPick = document.getElementById('btn-pick');
  const tabDemo = document.getElementById('tab-demo');
  const tabFile = document.getElementById('tab-file');
  const tabEasy = document.getElementById('tab-easy');
  const tabPro = document.getElementById('tab-pro');
  const demoPane = document.getElementById('demo-pane');
  const filePane = document.getElementById('file-pane');
  const easyGroupsEl = document.getElementById('easy-groups');
  const proGroupsEl = document.getElementById('pro-groups');
  const savedFileNameEl = document.getElementById('saved-file-name');
  const savedFileMetaEl = document.getElementById('saved-file-meta');
  const busyOverlayEl = document.getElementById('melody-busy');
  const busyTextEl = document.getElementById('melody-busy-text');
  const trainerStage = document.getElementById('trainer-stage');
  const voicePicksEl = document.getElementById('voice-picks');
  const voiceMetaEl = document.getElementById('voice-meta');
  const btnShiftDown = document.getElementById('btn-shift-down');
  const btnShiftUp = document.getElementById('btn-shift-up');
  const instrumentPicksEl = document.getElementById('instrument-picks');
  const accuracyInputs = document.querySelectorAll('input[name="accuracy"]');
  const lengthInputs = document.querySelectorAll('input[name="length"]');
  if (!canvas || !drop || !input || !sessionEl || !resultEl || !melodyNowEl || !savedFileEl || !tabEasy || !tabPro || !easyGroupsEl || !proGroupsEl || !savedFileNameEl || !savedFileMetaEl || !voicePicksEl || !voiceMetaEl || !btnShiftDown || !btnShiftUp || !instrumentPicksEl || !window.MusnotePitchGraph || !window.MusnotePitchTrainer || !window.MusnoteMidiShift || !window.MusnoteNotePlayer) return;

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
  const STORE_KEY = 'musnote.pitchTrainer.session';
  const Core = MusnotePitchTrainer;
  const Shift = MusnoteMidiShift;
  const firstDemo = Core.DEMOS[0];
  const DEFAULT_VOICE = 'tenor';
  const DEFAULT_INSTRUMENT = 'piano';

  let tolCents = 100;
  let graph = MusnotePitchGraph.mount(canvas, {
    tolCents,
    emptyHint: 'Load a melody, then Listen or Sing.',
  });

  let sourceNotes = [];
  let notes = [];
  let phrases = [];
  let phrase = 0;
  let wholeSong = true;
  let melodyName = firstDemo.name;
  let monitor = null;
  let voiceFrames = [];
  let noteStates = {};
  let mode = null;
  let originWall = 0;
  let originPos = 0;
  let raf = 0;
  let audioCtx = null;
  let player = null;
  let dragDepth = 0;
  let loadingMelody = false;
  let loadedFrom = 'demo';
  let openTab = 'demo';
  let demoId = firstDemo.id;
  let demoLevel = firstDemo.level || 'easy';
  let voiceId = DEFAULT_VOICE;
  let shiftSteps = 0;
  let instrument = DEFAULT_INSTRUMENT;
  let savedFile = null;

  function setStatus(kind, message) {
    if (!message) {
      statusEl.className = 'tool-status';
      statusEl.textContent = '';
      return;
    }
    statusEl.className = 'tool-status is-visible ' + kind;
    statusEl.textContent = message;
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

  function normalizeNotes(list) {
    return (list || []).map((n) => ({
      midi: n.midi | 0,
      start: Number(n.start) || 0,
      end: Math.max((Number(n.start) || 0) + 0.04, Number(n.end) || 0),
      velocity: n.velocity == null ? 0.8 : Number(n.velocity),
    }));
  }

  function paintMelodyNow() {
    melodyNowEl.replaceChildren();
    if (loadingMelody) {
      melodyNowEl.textContent = 'Reading notes…';
      return;
    }
    if (!notes.length) {
      melodyNowEl.textContent = 'No melody';
      return;
    }
    const nameEl = document.createElement('strong');
    nameEl.className = 'melody-now-name';
    nameEl.textContent = melodyName;
    const metaEl = document.createElement('span');
    metaEl.className = 'melody-now-meta';
    const demoSound = Core.demoById(demoId).sound;
    const soundBit = loadedFrom === 'demo' && demoSound ? ' · sing on “' + demoSound + '”' : '';
    const voiceBit = ' · ' + voiceLabel();
    metaEl.textContent = soundBit + voiceBit + ' · ' + notes.length + ' notes';
    melodyNowEl.append(nameEl, metaEl);
  }

  function showPane(pane, on) {
    pane.classList.toggle('is-inactive', !on);
    pane.setAttribute('aria-hidden', on ? 'false' : 'true');
    pane.inert = !on;
  }

  function readStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      const fileNotes = data.file && Array.isArray(data.file.notes) ? normalizeNotes(data.file.notes) : [];
      const file = fileNotes.length
        ? { name: String(data.file.name || 'melody'), notes: fileNotes }
        : null;
      const storedDemo = Core.demoById(data.demoId);
      return {
        file,
        loadedFrom: data.loadedFrom === 'file' && file ? 'file' : 'demo',
        demoId: storedDemo.id,
        demoLevel: storedDemo.level || 'easy',
        voiceId: storedVoiceId(data.voiceId),
        shiftSteps: Shift.clampShift(data.shiftSteps),
        instrument: storedInstrument(data.instrument),
      };
    } catch (_) {
      return null;
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        loadedFrom: loadedFrom === 'file' ? 'file' : 'demo',
        demoId: demoId || firstDemo.id,
        file: savedFile ? { name: savedFile.name, notes: normalizeNotes(savedFile.notes) } : null,
        voiceId,
        shiftSteps,
        instrument,
      }));
    } catch (_) {}
  }

  function paintMelodyPicker() {
    const onFile = openTab === 'file';
    tabDemo.setAttribute('aria-selected', onFile ? 'false' : 'true');
    tabFile.setAttribute('aria-selected', onFile ? 'true' : 'false');
    showPane(demoPane, !onFile);
    showPane(filePane, onFile);
    tabDemo.disabled = loadingMelody;
    tabFile.disabled = loadingMelody;
    tabEasy.setAttribute('aria-selected', demoLevel === 'pro' ? 'false' : 'true');
    tabPro.setAttribute('aria-selected', demoLevel === 'pro' ? 'true' : 'false');
    showPane(easyGroupsEl, demoLevel !== 'pro');
    showPane(proGroupsEl, demoLevel === 'pro');
    tabEasy.disabled = loadingMelody;
    tabPro.disabled = loadingMelody;
    demoPane.querySelectorAll('.melody-demo').forEach((btn) => {
      btn.classList.toggle('is-on', loadedFrom === 'demo' && btn.dataset.id === demoId);
      btn.disabled = loadingMelody;
    });
    if (savedFile) {
      savedFileEl.hidden = false;
      savedFileNameEl.textContent = savedFile.name;
      savedFileMetaEl.textContent = savedFile.notes.length + ' notes';
    } else {
      savedFileEl.hidden = true;
      savedFileNameEl.textContent = '';
      savedFileMetaEl.textContent = '';
    }
    paintVoiceBar();
    paintInstrumentPicks();
    paintMelodyNow();
    btnPick.disabled = loadingMelody;
    drop.classList.toggle('is-busy', loadingMelody);
    drop.setAttribute('aria-busy', loadingMelody ? 'true' : 'false');
  }

  function setButtons() {
    const locked = loadingMelody || !!mode;
    btnListen.disabled = locked || !notes.length;
    btnSing.disabled = locked || !notes.length;
    btnStop.disabled = !mode;
    btnPrev.hidden = wholeSong;
    btnNext.hidden = wholeSong;
    btnPrev.disabled = locked || wholeSong || phrase <= 0;
    btnNext.disabled = locked || wholeSong || phrase >= phrases.length - 1;
    if (!notes.length) sessionEl.textContent = 'No melody';
    else if (wholeSong) sessionEl.textContent = 'Whole song';
    else sessionEl.textContent = 'Phrase ' + (phrase + 1) + ' of ' + phrases.length;
    paintMelodyPicker();
  }

  function clearResult() {
    resultEl.hidden = true;
    resultEl.textContent = '';
    resultEl.classList.remove('is-short');
  }

  function scrollTrainerIfNeeded() {
    if (!trainerStage) return;
    const rect = trainerStage.getBoundingClientRect();
    if (rect.top < 72 || rect.bottom > window.innerHeight) {
      trainerStage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function storedVoiceId(id) {
    if (id === 'original' || id === 'custom') return id;
    return Shift.voiceById(id) ? id : DEFAULT_VOICE;
  }

  function fittedShift() {
    const voice = Shift.voiceById(voiceId);
    return voice ? Shift.fitShift(sourceNotes, voice) : 0;
  }

  function voiceLabel() {
    const voice = Shift.voiceById(voiceId);
    if (voice && shiftSteps === Shift.fitShift(sourceNotes, voice)) return voice.name;
    if (voiceId === 'original' && shiftSteps === 0) return 'Original';
    if (!shiftSteps) return 'Original';
    return (shiftSteps > 0 ? 'Higher ' : 'Lower ') + Math.abs(shiftSteps);
  }

  function shiftText() {
    if (!shiftSteps) return 'as written';
    return Math.abs(shiftSteps) + (Math.abs(shiftSteps) === 1 ? ' step ' : ' steps ') + (shiftSteps < 0 ? 'lower' : 'higher');
  }

  function applyShift() {
    notes = Shift.shiftNotes(sourceNotes, shiftSteps).map((n, i) => ({
      id: i,
      midi: n.midi,
      start: n.start,
      end: n.end,
      velocity: n.velocity,
    }));
    phrases = Core.phrasesFromNotes(notes);
  }

  function paintVoiceBar() {
    const locked = loadingMelody || !!mode;
    voicePicksEl.querySelectorAll('button').forEach((btn) => {
      const id = btn.dataset.voice;
      const voice = Shift.voiceById(id);
      const on = id === 'original'
        ? voiceId === 'original' && shiftSteps === 0
        : id === voiceId && voice && shiftSteps === Shift.fitShift(sourceNotes, voice);
      btn.classList.toggle('is-on', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.disabled = locked;
    });
    btnShiftDown.disabled = locked || shiftSteps <= -Shift.SHIFT_LIMIT;
    btnShiftUp.disabled = locked || shiftSteps >= Shift.SHIFT_LIMIT;
    voiceMetaEl.textContent = voiceLabel() + ' · ' + shiftText();
  }

  function fillVoicePicks() {
    const original = document.createElement('button');
    original.type = 'button';
    original.className = 'trainer-pick';
    original.dataset.voice = 'original';
    original.setAttribute('aria-pressed', 'false');
    original.textContent = 'Original';
    original.addEventListener('click', () => chooseVoice('original'));
    voicePicksEl.appendChild(original);
    Shift.VOICES.forEach((voice) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'trainer-pick';
      btn.dataset.voice = voice.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = voice.name;
      btn.addEventListener('click', () => chooseVoice(voice.id));
      voicePicksEl.appendChild(btn);
    });
  }

  function chooseVoice(id) {
    if (loadingMelody || mode) return;
    voiceId = storedVoiceId(id);
    shiftSteps = voiceId === 'original' ? 0 : fittedShift();
    stopSession(true);
    applyShift();
    phrase = 0;
    noteStates = {};
    clearResult();
    graph.resetRange();
    saveStore();
    setButtons();
  }

  function voiceIdAfterNudge() {
    const current = Shift.voiceById(voiceId);
    if (current && shiftSteps === Shift.fitShift(sourceNotes, current)) return current.id;
    if (shiftSteps === 0) return 'original';
    const match = Shift.VOICES.find((voice) => Shift.fitShift(sourceNotes, voice) === shiftSteps);
    return match ? match.id : 'custom';
  }

  function nudgeShift(delta) {
    if (loadingMelody || mode) return;
    shiftSteps = Shift.clampShift(shiftSteps + delta);
    voiceId = voiceIdAfterNudge();
    stopSession(true);
    applyShift();
    phrase = 0;
    noteStates = {};
    clearResult();
    graph.resetRange();
    saveStore();
    setButtons();
  }

  function loadNotes(list, name) {
    stopSession(true);
    sourceNotes = normalizeNotes(list);
    if (Shift.voiceById(voiceId)) shiftSteps = fittedShift();
    else if (voiceId === 'original') shiftSteps = 0;
    applyShift();
    phrase = 0;
    melodyName = name || 'melody';
    voiceFrames = [];
    noteStates = {};
    clearResult();
    graph.resetRange();
    setButtons();
    setStatus('ok', notes.length ? 'Melody ready — Listen first, then Sing.' : 'No notes in this file.');
  }

  function setMelodyLoading(on, message) {
    loadingMelody = !!on;
    if (busyOverlayEl) busyOverlayEl.hidden = !loadingMelody;
    if (busyTextEl && message) busyTextEl.textContent = message;
    if (loadingMelody) {
      stopSession(true);
      setStatus('info', message || 'Reading notes…');
    }
    setButtons();
  }

  function chooseDemo(id, scrollAfter) {
    if (loadingMelody) return;
    const demo = Core.demoById(id);
    openTab = 'demo';
    loadedFrom = 'demo';
    demoId = demo.id;
    demoLevel = demo.level || 'easy';
    loadNotes(demo.notes, demo.name);
    saveStore();
    if (scrollAfter) scrollTrainerIfNeeded();
  }

  function openSavedFileTab(scrollAfter) {
    if (loadingMelody) return;
    openTab = 'file';
    if (savedFile && savedFile.notes.length) {
      loadedFrom = 'file';
      loadNotes(savedFile.notes, savedFile.name);
      saveStore();
      if (scrollAfter) scrollTrainerIfNeeded();
      return;
    }
    setButtons();
  }

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function ensurePlayer() {
    if (player) return player;
    player = MusnoteNotePlayer.create({
      getCtx: ensureAudio,
      midiToFrequency: MusnotePitch.midiToFrequency,
      instrument,
    });
    return player;
  }

  function stopPlayback() {
    if (player) player.stop();
  }

  function scheduleNotes(t0, tEnd) {
    const next = ensurePlayer();
    next.setInstrument(instrument);
    next.schedule(notes, t0, tEnd);
  }

  function storedInstrument(id) {
    return id === 'tones' ? 'tones' : DEFAULT_INSTRUMENT;
  }

  function paintInstrumentPicks() {
    const locked = loadingMelody || !!mode;
    instrumentPicksEl.querySelectorAll('button').forEach((btn) => {
      const on = btn.dataset.instrument === instrument;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.disabled = locked;
    });
  }

  function chooseInstrument(id) {
    if (loadingMelody || mode) return;
    instrument = storedInstrument(id);
    ensurePlayer().setInstrument(instrument);
    if (instrument === 'piano') ensurePlayer().loadPiano();
    saveStore();
    paintInstrumentPicks();
  }

  async function startMic() {
    if (monitor) return;
    monitor = new MusnotePitch.LivePitchMonitor((frame) => {
      const tNow = now();
      if (!frame || frame.midi == null) {
        if (mode === 'sing') voiceFrames.push({ time: tNow, midi: null, conf: frame && frame.conf != null ? frame.conf : 0 });
        return;
      }
      if (mode === 'sing') {
        voiceFrames.push({ time: tNow, midi: frame.midi, conf: frame.conf == null ? 1 : frame.conf });
      }
    });
    await monitor.start();
  }

  function stopMic() {
    if (monitor) monitor.stop();
    monitor = null;
  }

  async function startSession(nextMode) {
    if (loadingMelody || !notes.length) return;
    stopSession(true);
    const [a, b] = sessionSpan();
    const t0 = Math.max(0, a - 1.2);
    mode = nextMode;
    originPos = t0;
    originWall = performance.now();
    voiceFrames = [];
    noteStates = {};
    clearResult();
    graph.resetRange();
    setButtons();
    let pianoFallback = false;
    try {
      if (nextMode === 'sing') await startMic();
      if (mode !== nextMode) return;
      if (instrument === 'piano') {
        setStatus('info', 'Loading piano…');
        const ok = await ensurePlayer().loadPiano();
        if (mode !== nextMode) return;
        if (!ok) {
          instrument = 'tones';
          ensurePlayer().setInstrument('tones');
          paintInstrumentPicks();
          pianoFallback = true;
        }
      }
    } catch (err) {
      mode = null;
      setButtons();
      setStatus('error', err.message || 'Microphone permission denied.');
      return;
    }
    originWall = performance.now();
    scheduleNotes(t0, b + 0.4);
    setButtons();
    if (pianoFallback) {
      setStatus('info', nextMode === 'listen'
        ? 'Piano samples did not load. Listening with tones.'
        : 'Piano samples did not load. Singing with tones.');
    } else {
      setStatus('info', nextMode === 'listen' ? 'Listening to the melody…' : 'Sing the notes. Headphones help.');
    }
  }

  function showResult(result) {
    resultEl.hidden = false;
    if (!result.enough) {
      resultEl.textContent = 'Not enough singing';
      resultEl.classList.add('is-short');
      return;
    }
    resultEl.classList.remove('is-short');
    resultEl.textContent = Math.round(result.hitFraction * 100) + '% on pitch';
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
    if (result.enough) {
      setStatus('ok', (wholeSong ? 'Song' : 'Phrase') + ' scored. Listen again or Sing once more.');
    } else {
      setStatus('info', 'Not enough singing in this ' + sessionNoun() + '. Sing more of the notes, then try again.');
    }
  }

  function stopSession(silent) {
    const was = mode;
    mode = null;
    stopPlayback();
    if (was === 'sing') stopMic();
    setButtons();
    if (!silent && was === 'sing') finishSing();
    if (!silent && was === 'listen') setStatus('ok', 'Now Sing the same ' + sessionNoun() + '.');
  }

  function tick() {
    const t = now();
    const [, b] = sessionSpan();
    if (mode && t >= b + 0.4) stopSession(false);
    graph.sync({
      notes: loadingMelody ? [] : notes,
      frames: loadingMelody ? [] : voiceFrames,
      noteStates: loadingMelody ? {} : noteStates,
      playhead: loadingMelody ? 0 : t,
    });
    raf = requestAnimationFrame(tick);
  }

  function waitFrame() {
    return new Promise((resolve) => requestAnimationFrame(resolve));
  }

  async function readMidiFile(file) {
    const buf = await file.arrayBuffer();
    const parsed = MusnoteMidi.parseMidi(buf);
    return { notes: parsed.notes, name: file.name.replace(MIDI_EXT, '') };
  }

  async function convertAudio(file) {
    const form = new FormData();
    form.append('file', file, file.name || 'audio.wav');
    let res;
    try {
      res = await fetch(API + '/v1/piano-notes', { method: 'POST', body: form });
    } catch (_) {
      throw new Error('Note service is unavailable right now.');
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok || !data || !Array.isArray(data.notes)) {
      throw new Error((data && data.detail) || 'Could not read notes from this audio.');
    }
    return {
      notes: data.notes,
      name: file.name.replace(AUDIO_EXT, ''),
      clipped: !!data.clipped,
    };
  }

  async function takeFile(file) {
    if (!file || loadingMelody) return;
    if (file.size > 100 * 1024 * 1024) {
      setStatus('error', 'File is larger than 100 MB.');
      return;
    }
    const midi = MIDI_EXT.test(file.name) || /midi/i.test(file.type);
    const audio = AUDIO_EXT.test(file.name) || /^audio\//.test(file.type);
    if (!midi && !audio) {
      setStatus('error', 'Drop a MIDI file or an audio file.');
      return;
    }
    openTab = 'file';
    setButtons();
    const waitText = midi ? 'Reading MIDI…' : 'Reading notes from your audio…';
    setMelodyLoading(true, waitText);
    await waitFrame();
    try {
      const result = midi ? await readMidiFile(file) : await convertAudio(file);
      const loaded = normalizeNotes(result.notes);
      if (!loaded.length) {
        setMelodyLoading(false);
        setStatus('error', 'No notes in this file.');
        return;
      }
      savedFile = { name: result.name || 'melody', notes: loaded };
      loadedFrom = 'file';
      openTab = 'file';
      loadNotes(savedFile.notes, savedFile.name);
      saveStore();
      setMelodyLoading(false);
      if (result.clipped) setStatus('info', 'Showing the first notes. The MIDI file is cut off too.');
      scrollTrainerIfNeeded();
    } catch (err) {
      setMelodyLoading(false);
      setStatus('error', err.message || String(err));
    }
  }

  function fillLevelGroups(host, level) {
    const demoGroups = [];
    Core.DEMOS.forEach((demo) => {
      if (demo.level !== level) return;
      let group = demoGroups.find((row) => row.name === demo.group);
      if (!group) {
        group = { name: demo.group, demos: [] };
        demoGroups.push(group);
      }
      group.demos.push(demo);
    });
    demoGroups.forEach((group) => {
      const wrap = document.createElement('div');
      wrap.className = 'melody-demo-group';
      const label = document.createElement('p');
      label.className = 'melody-demo-group-label';
      label.textContent = group.name;
      const row = document.createElement('div');
      row.className = 'melody-demos';
      group.demos.forEach((demo) => {
        const item = document.createElement('div');
        item.className = 'melody-demo-item';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'melody-demo';
        btn.dataset.id = demo.id;
        btn.textContent = demo.name;
        btn.addEventListener('click', () => chooseDemo(demo.id, true));
        const sound = document.createElement('span');
        sound.className = 'melody-demo-sound';
        sound.textContent = 'Sing on “' + demo.sound + '”';
        item.append(btn, sound);
        row.appendChild(item);
      });
      wrap.append(label, row);
      host.appendChild(wrap);
    });
  }

  function fillDemoGroups() {
    fillLevelGroups(easyGroupsEl, 'easy');
    fillLevelGroups(proGroupsEl, 'pro');
  }

  function chooseLevel(level) {
    if (loadingMelody) return;
    const current = Core.demoById(demoId);
    if (current.level === level && loadedFrom === 'demo') {
      demoLevel = level;
      setButtons();
      return;
    }
    chooseDemo(Core.firstDemoForLevel(level).id, false);
  }

  fillDemoGroups();
  fillVoicePicks();

  btnPick.addEventListener('click', () => {
    if (!loadingMelody) input.click();
  });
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

  tabDemo.addEventListener('click', () => chooseDemo(demoId, false));
  tabFile.addEventListener('click', () => openSavedFileTab(false));
  tabEasy.addEventListener('click', () => chooseLevel('easy'));
  tabPro.addEventListener('click', () => chooseLevel('pro'));
  btnShiftDown.addEventListener('click', () => nudgeShift(-1));
  btnShiftUp.addEventListener('click', () => nudgeShift(1));
  instrumentPicksEl.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => chooseInstrument(btn.dataset.instrument));
  });
  btnListen.addEventListener('click', () => startSession('listen'));
  btnSing.addEventListener('click', () => startSession('sing'));
  btnStop.addEventListener('click', () => stopSession(false));
  btnPrev.addEventListener('click', () => {
    if (phrase > 0) {
      phrase -= 1;
      noteStates = {};
      clearResult();
      setButtons();
    }
  });
  btnNext.addEventListener('click', () => {
    if (phrase < phrases.length - 1) {
      phrase += 1;
      noteStates = {};
      clearResult();
      setButtons();
    }
  });
  lengthInputs.forEach((el) => {
    el.addEventListener('change', () => {
      if (!el.checked) return;
      stopSession(true);
      wholeSong = el.value === 'whole';
      noteStates = {};
      clearResult();
      setButtons();
      setStatus('ok', wholeSong ? 'Whole song — Listen, then Sing.' : 'By phrase — Listen, then Sing.');
    });
  });
  accuracyInputs.forEach((el) => {
    el.addEventListener('change', () => {
      if (!el.checked) return;
      tolCents = Number(el.value) || 100;
      graph.setTolerance(tolCents);
      noteStates = {};
      clearResult();
    });
  });

  const stored = readStore();
  if (stored) {
    savedFile = stored.file;
    demoId = stored.demoId;
    demoLevel = stored.demoLevel || 'easy';
    voiceId = stored.voiceId || DEFAULT_VOICE;
    shiftSteps = stored.shiftSteps;
    instrument = storedInstrument(stored.instrument);
    if (stored.loadedFrom === 'file' && savedFile) {
      openTab = 'file';
      loadedFrom = 'file';
      loadNotes(savedFile.notes, savedFile.name);
    } else {
      chooseDemo(demoId, false);
    }
  } else {
    chooseDemo(firstDemo.id, false);
  }
  paintInstrumentPicks();
  ensurePlayer().loadPiano();
  raf = requestAnimationFrame(tick);
})();
