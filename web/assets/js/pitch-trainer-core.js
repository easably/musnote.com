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

  const PRACTICE = notesInOrder([60, 62, 64, 65, 67, 65, 64, 62, 60], 0.4, 0.7, 0.1);

  const EASY_PHRASE_NOTES = notesInOrder([60, 62, 64, 67, 64], 0.4, 0.7, 0.12).concat(
    notesInOrder([67, 65, 64, 62, 60], 5.7, 0.7, 0.12)
  );

  const LEAP_PHRASE_NOTES = notesInOrder([60, 67, 64, 72, 69], 0.4, 0.55, 0.12).concat(
    notesInOrder([65, 72, 67, 62, 60], 5.0, 0.55, 0.12)
  );

  const DEMOS = [
    { id: 'lip-trill', level: 'easy', group: 'Closed sounds', name: 'Lip-trill five-note', sound: 'brrr', notes: PRACTICE },
    { id: 'hum-thirds', level: 'easy', group: 'Closed sounds', name: 'Humming thirds', sound: 'mmm', notes: notesInOrder([60, 64, 62, 65, 64, 67, 64, 60], 0.4, 0.72, 0.12) },
    { id: 'ng-siren', level: 'easy', group: 'Closed sounds', name: 'NG slide to the fifth', sound: 'ng', notes: notesInOrder([60, 61, 62, 63, 64, 65, 66, 67, 66, 65, 64, 63, 62, 61, 60], 0.4, 0.28, 0.04) },
    { id: 'mah-five', level: 'easy', group: 'Open vowels', name: 'Five-note on mah', sound: 'mah', notes: notesInOrder([60, 62, 64, 65, 67, 65, 64, 62, 60], 0.4, 0.68, 0.1) },
    { id: 'oo-octave', level: 'easy', group: 'Open vowels', name: 'Octave arpeggio', sound: 'oo', notes: notesInOrder([60, 64, 67, 72, 67, 64, 60, 64, 67, 72], 0.4, 0.7, 0.12) },
    { id: 'easy-phrase', level: 'easy', group: 'First phrase', name: 'Easy two-phrase tune', sound: 'ah', notes: EASY_PHRASE_NOTES },
    { id: 'gee-run', level: 'pro', group: 'Agility', name: 'Fast chromatic run', sound: 'gee', notes: notesInOrder([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60], 0.35, 0.22, 0.04) },
    { id: 'ya-staccato', level: 'pro', group: 'Agility', name: 'Staccato leaps', sound: 'ya', notes: notesInOrder([60, 67, 64, 72, 65, 69, 62, 67, 60], 0.4, 0.22, 0.2) },
    { id: 'nay-arpeggio', level: 'pro', group: 'Range and leaps', name: 'Octave-and-a-half arpeggio', sound: 'nay', notes: notesInOrder([60, 64, 67, 72, 76, 79, 76, 72, 67, 64, 60], 0.4, 0.48, 0.08) },
    { id: 'gee-octaves', level: 'pro', group: 'Range and leaps', name: 'Octaves through the break', sound: 'gee', notes: notesInOrder([60, 72, 62, 74, 64, 76, 65, 77, 67, 79, 60], 0.4, 0.5, 0.14) },
    { id: 'ah-messa', level: 'pro', group: 'Control', name: 'Held notes, swell and fade', sound: 'ah', notes: notesInOrder([60, 67, 72], 0.5, 2.4, 0.45) },
    { id: 'leap-phrase', level: 'pro', group: 'Control', name: 'Leap phrase', sound: 'ah', notes: LEAP_PHRASE_NOTES },
  ];

  function demoById(id) {
    return DEMOS.find((demo) => demo.id === id) || DEMOS[0];
  }

  function firstDemoForLevel(level) {
    return DEMOS.find((demo) => demo.level === level) || DEMOS[0];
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
    firstDemoForLevel,
  };
});
