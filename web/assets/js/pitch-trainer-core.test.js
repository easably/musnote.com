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
assert.ok(Array.isArray(Trainer.DEMOS) && Trainer.DEMOS.length >= 12);
assert.strictEqual(Trainer.DEMOS[0].notes, Trainer.PRACTICE);
assert.strictEqual(Trainer.demoById('missing').id, 'major');

const demoIds = new Set();
const demoGroups = new Set();
Trainer.DEMOS.forEach((demo) => {
  assert.ok(demo.id && demo.name && demo.group);
  assert.ok(!demoIds.has(demo.id));
  demoIds.add(demo.id);
  demoGroups.add(demo.group);
  assert.ok(demo.notes.length >= 8);
  demo.notes.forEach((n, i) => {
    assert.ok(n.end > n.start);
    if (i) assert.ok(n.start >= demo.notes[i - 1].start);
  });
});
assert.ok(demoGroups.size >= 4);

const twoPhrase = Trainer.demoById('two-phrase');
assert.ok(Trainer.phrasesFromNotes(twoPhrase.notes).length >= 2);
console.log('pitch-trainer-core ok');
