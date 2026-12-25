const assert = require('assert');
const MusnoteExport = require('./notes-export.js');
const MusnoteMidi = require('./midi-read.js');

const src = [
  { midi: 60, start: 0, end: 0.5, velocity: 0.8 },
  { midi: 64, start: 0.5, end: 1.2, velocity: 0.7 },
];
const bytes = MusnoteExport.encodeMidi(src);
const parsed = MusnoteMidi.parseMidi(bytes);
assert.strictEqual(parsed.notes.length, 2);
assert.strictEqual(parsed.notes[0].midi, 60);
assert.strictEqual(parsed.notes[1].midi, 64);
assert.ok(Math.abs(parsed.notes[0].end - 0.5) < 0.03);
assert.ok(Math.abs(parsed.notes[1].start - 0.5) < 0.03);
assert.ok(parsed.duration > 1);

console.log('midi-read ok');
