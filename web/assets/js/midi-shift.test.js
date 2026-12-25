const assert = require('assert');
const Shift = require('./midi-shift.js');

assert.strictEqual(Shift.VOICES.length, 6);
assert.strictEqual(Shift.voiceById('tenor').name, 'Tenor');
assert.strictEqual(Shift.voiceById('missing'), null);

const song = [
  { midi: 60, start: 0, end: 1 },
  { midi: 67, start: 1, end: 2 },
];
assert.deepStrictEqual(Shift.songRange(song), [60, 67]);
assert.deepStrictEqual(Shift.songRange([]), [0, 0]);

const tenor = Shift.voiceById('tenor');
const baritone = Shift.voiceById('baritone');
assert.strictEqual(Shift.fitShift(song, tenor), -3);
assert.strictEqual(Shift.fitShift(song, baritone), -6);
assert.strictEqual(Shift.fitShift(song, null), 0);
assert.strictEqual(Shift.clampShift(20), 12);
assert.strictEqual(Shift.clampShift(-20), -12);
assert.strictEqual(Shift.clampShift('nope'), 0);

const moved = Shift.shiftNotes(song, -3);
assert.strictEqual(moved[0].midi, 57);
assert.strictEqual(moved[1].midi, 64);
assert.strictEqual(moved[0].start, 0);
assert.strictEqual(Shift.shiftNotes([{ midi: 60, start: 0, end: 1, velocity: 0.5 }], -3)[0].velocity, 0.5);
assert.strictEqual(Shift.shiftNotes([{ midi: 2, start: 0, end: 1 }], -12)[0].midi, 0);
console.log('midi-shift ok');
