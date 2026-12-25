/* Shift timed MIDI notes to a singing voice. No UI.
 * Same fit as the vocal trainer demo: move the song so its centre
 * sits near the centre of Bass / Baritone / Tenor / Alto / Mezzo / Soprano.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MusnoteMidiShift = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VOICES = [
    { id: 'bass', name: 'Bass', lo: 40, hi: 64 },
    { id: 'baritone', name: 'Baritone', lo: 45, hi: 69 },
    { id: 'tenor', name: 'Tenor', lo: 48, hi: 72 },
    { id: 'alto', name: 'Alto', lo: 53, hi: 77 },
    { id: 'mezzo', name: 'Mezzo', lo: 57, hi: 81 },
    { id: 'soprano', name: 'Soprano', lo: 60, hi: 84 },
  ];
  const SHIFT_LIMIT = 12;

  function voiceById(id) {
    return VOICES.find((voice) => voice.id === id) || null;
  }

  function songRange(notes) {
    const list = notes || [];
    if (!list.length) return [0, 0];
    let lo = list[0].midi;
    let hi = list[0].midi;
    list.forEach((n) => {
      if (n.midi < lo) lo = n.midi;
      if (n.midi > hi) hi = n.midi;
    });
    return [lo, hi];
  }

  function clampShift(steps) {
    const n = Math.round(Number(steps) || 0);
    return Math.max(-SHIFT_LIMIT, Math.min(SHIFT_LIMIT, n));
  }

  function fitShift(notes, voice) {
    if (!voice || !(notes && notes.length)) return 0;
    const [lo, hi] = songRange(notes);
    const voiceMid = (voice.lo + voice.hi) / 2;
    const songMid = (lo + hi) / 2;
    return clampShift(voiceMid - songMid);
  }

  function shiftNotes(notes, steps) {
    const k = clampShift(steps);
    return (notes || []).map((n) => ({
      ...n,
      midi: Math.max(0, Math.min(127, (n.midi | 0) + k)),
    }));
  }

  return {
    VOICES,
    SHIFT_LIMIT,
    voiceById,
    songRange,
    clampShift,
    fitShift,
    shiftNotes,
  };
});
