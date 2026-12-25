const assert = require('assert');
const Trainer = require('./pitch-trainer-core.js');

const notes = [
  { midi: 60, start: 0, end: 1 },
  { midi: 62, start: 1.1, end: 2 },
  { midi: 64, start: 4, end: 5 },
];

const phrases = Trainer.phrasesFromNotes(notes);
assert.strictEqual(phrases.length, 2);
assert.deepStrictEqual(phrases[0], [0, 2]);
assert.deepStrictEqual(phrases[1], [4, 5]);
assert.deepStrictEqual(Trainer.wholeSpan(notes), [0, 5]);
assert.deepStrictEqual(Trainer.wholeSpan([]), [0, 0]);
assert.deepStrictEqual(Trainer.wholeSpan([{ midi: 64, start: 4, end: 5 }, { midi: 60, start: 0.5, end: 1 }]), [0.5, 5]);

assert.strictEqual(Trainer.targetAt(notes, 0.02), null);
assert.strictEqual(Trainer.targetAt(notes, 0.5).midi, 60);
assert.strictEqual(Trainer.noteAt(notes, 1.05), null);

const frames = [];
for (let t = 0.1; t < 0.9; t += 0.02) {
  frames.push({ time: t, midi: 60.1, conf: 0.9 });
}
const scored = Trainer.evaluate(notes.slice(0, 1), frames, { start: 0, end: 1, tolCents: 50 });
assert.ok(scored.expected >= 20);
assert.ok(scored.hitFraction > 0.9);
assert.strictEqual(scored.notes[0].state, 'ok');

const silent = Trainer.evaluate(notes.slice(0, 1), [], { start: 0, end: 1 });
assert.strictEqual(silent.notes[0].state, 'none');
assert.strictEqual(silent.enough, false);

assert.ok(Trainer.PRACTICE.length >= 8);
console.log('pitch-trainer-core ok');
