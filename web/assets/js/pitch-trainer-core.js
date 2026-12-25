/* Phrase split + hit scoring for the singing pitch trainer. No UI. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MusnotePitchTrainer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const HOP = 0.02;
  const MATCH_WINDOW = 0.055;
  const CONF_FLOOR = 0.75;

  function phrasesFromNotes(notes, gap) {
    const wait = gap == null ? 1.2 : gap;
    const out = [];
    let cur = null;
    (notes || []).forEach((n) => {
      if (!cur || n.start - cur[1] > wait) {
        cur = [n.start, n.end];
        out.push(cur);
      } else {
        cur[1] = Math.max(cur[1], n.end);
      }
    });
    return out;
  }

  function wholeSpan(notes) {
    const list = notes || [];
    if (!list.length) return [0, 0];
    let start = list[0].start;
    let end = list[0].end;
    list.forEach((n) => {
      if (n.start < start) start = n.start;
      if (n.end > end) end = n.end;
    });
    return [start, end];
  }

  function noteAt(notes, t) {
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (notes[mid].end <= t) lo = mid + 1;
      else hi = mid;
    }
    const n = notes[lo];
    return n && t >= n.start && t < n.end ? n : null;
  }

  function targetAt(notes, t) {
    const n = noteAt(notes, t);
    if (!n) return null;
    const margin = Math.min(0.06, (n.end - n.start) / 4);
    return t >= n.start + margin && t < n.end - margin ? n : null;
  }

  function nearestFrame(frames, t, maxDist) {
    const limit = maxDist == null ? MATCH_WINDOW : maxDist;
    let best = null;
    let bestDist = limit + 1;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (!f || f.midi == null || (f.conf != null && f.conf < CONF_FLOOR)) continue;
      const dist = Math.abs(f.time - t);
      if (dist < bestDist) {
        best = f;
        bestDist = dist;
      }
    }
    return best && bestDist <= limit ? best : null;
  }

  function noteState(rec) {
    if (!rec || !rec.expected || rec.compared / rec.expected < 0.3) return 'none';
    const hit = rec.matched / rec.compared;
    if (hit >= 0.6) return 'ok';
    if (hit >= 0.3) return 'near';
    return 'miss';
  }

  function evaluate(notes, frames, options) {
    const opts = options || {};
    const start = opts.start == null ? 0 : opts.start;
    const end = opts.end == null ? Infinity : opts.end;
    const tol = opts.tolCents == null ? 50 : opts.tolCents;
    const hop = opts.hop == null ? HOP : opts.hop;
    const list = notes || [];
    const voiced = frames || [];
    let expected = 0;
    let compared = 0;
    let matched = 0;
    const perNote = list.map(() => ({ expected: 0, compared: 0, matched: 0 }));

    for (let t = Math.ceil(start / hop) * hop; t < end; t += hop) {
      const target = targetAt(list, t);
      if (!target) continue;
      expected += 1;
      const idx = list.indexOf(target);
      if (idx >= 0) perNote[idx].expected += 1;
      const own = nearestFrame(voiced, t);
      if (!own) continue;
      compared += 1;
      const hit = Math.abs(own.midi - target.midi) * 100 <= tol;
      if (hit) matched += 1;
      if (idx >= 0) {
        perNote[idx].compared += 1;
        if (hit) perNote[idx].matched += 1;
      }
    }

    const coverage = expected ? compared / expected : 0;
    return {
      expected,
      compared,
      matched,
      coverage,
      hitFraction: expected ? matched / expected : 0,
      enough: expected >= 20 && coverage >= 0.6,
      notes: perNote.map((rec, i) => ({ index: i, ...rec, state: noteState(rec) })),
    };
  }

  function notesInOrder(midis, t0, hold, gap) {
    const out = [];
    let t = t0;
    (midis || []).forEach((midi) => {
      const start = Math.round(t * 1000) / 1000;
      const end = Math.round((t + hold) * 1000) / 1000;
      out.push({ midi: midi | 0, start, end });
      t += hold + gap;
    });
    return out;
  }

  const PRACTICE = [
    { midi: 60, start: 0.4, end: 1.1 },
    { midi: 62, start: 1.2, end: 1.9 },
    { midi: 64, start: 2.0, end: 2.7 },
    { midi: 65, start: 2.8, end: 3.5 },
    { midi: 67, start: 3.6, end: 4.6 },
    { midi: 65, start: 5.0, end: 5.7 },
    { midi: 64, start: 5.8, end: 6.5 },
    { midi: 62, start: 6.6, end: 7.3 },
    { midi: 60, start: 7.4, end: 8.4 },
  ];

  const CLIMB_MIDIS = [];
  for (let midi = 60; midi <= 84; midi++) CLIMB_MIDIS.push(midi);
  for (let midi = 83; midi >= 60; midi--) CLIMB_MIDIS.push(midi);

  const TWO_PHRASE_NOTES = notesInOrder([60, 64, 67, 72], 0.4, 0.62, 0.14).concat(
    notesInOrder([72, 67, 64, 60], 4.6, 0.62, 0.14)
  );

  const DEMOS = [
    { id: 'major', group: 'Scales', name: 'Major scale', notes: PRACTICE },
    { id: 'minor', group: 'Scales', name: 'Minor scale', notes: notesInOrder([60, 62, 63, 65, 67, 68, 70, 72, 70, 68, 67, 65, 63, 62, 60], 0.4, 0.7, 0.1) },
    { id: 'chromatic', group: 'Scales', name: 'Chromatic scale', notes: notesInOrder([60, 61, 62, 63, 64, 65, 66, 67, 66, 65, 64, 63, 62, 61, 60], 0.4, 0.42, 0.08) },
    { id: 'pentatonic', group: 'Scales', name: 'Major pentatonic', notes: notesInOrder([60, 62, 64, 67, 69, 67, 64, 62, 60], 0.4, 0.7, 0.1) },
    { id: 'five-note', group: 'Patterns', name: 'Five-note warmup', notes: notesInOrder([60, 62, 64, 65, 67, 65, 64, 62, 60], 0.4, 0.7, 0.1) },
    { id: 'thirds', group: 'Patterns', name: 'Thirds', notes: notesInOrder([60, 64, 62, 65, 64, 67, 65, 69, 67, 71, 69, 72, 67, 64, 60], 0.4, 0.55, 0.1) },
    { id: 'neighbor', group: 'Patterns', name: 'Neighbor tones', notes: notesInOrder([60, 62, 60, 62, 64, 62, 64, 65, 64, 65, 67, 65, 64, 62, 60], 0.4, 0.38, 0.08) },
    { id: 'arpeggio', group: 'Arpeggios', name: 'Major arpeggio', notes: notesInOrder([60, 64, 67, 72, 76, 72, 67, 64, 60], 0.4, 0.7, 0.1) },
    { id: 'minor-arpeggio', group: 'Arpeggios', name: 'Minor arpeggio', notes: notesInOrder([60, 63, 67, 72, 75, 72, 67, 63, 60], 0.4, 0.7, 0.1) },
    { id: 'octaves', group: 'Jumps and range', name: 'Octave jumps', notes: notesInOrder([60, 72, 62, 74, 64, 76, 65, 77, 67, 79, 67, 60], 0.4, 0.62, 0.16) },
    { id: 'fifths', group: 'Jumps and range', name: 'Fifth jumps', notes: notesInOrder([60, 67, 62, 69, 64, 71, 65, 72, 67, 60], 0.4, 0.62, 0.16) },
    { id: 'climb', group: 'Jumps and range', name: 'Two-octave climb', notes: notesInOrder(CLIMB_MIDIS, 0.4, 0.42, 0.08) },
    { id: 'two-phrase', group: 'Phrases', name: 'Two-phrase tune', notes: TWO_PHRASE_NOTES },
  ];

  function demoById(id) {
    return DEMOS.find((demo) => demo.id === id) || DEMOS[0];
  }

  return {
    HOP,
    MATCH_WINDOW,
    CONF_FLOOR,
    phrasesFromNotes,
    wholeSpan,
    noteAt,
    targetAt,
    nearestFrame,
    noteState,
    evaluate,
    PRACTICE,
    DEMOS,
    demoById,
  };
});
