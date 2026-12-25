const assert = require('assert');
const Graph = require('./pitch-graph.js');

const narrow = Graph.layoutForSize(360, 280, { hasNotes: false });
const wide = Graph.layoutForSize(960, 380, { hasNotes: true });
assert.ok(narrow.windowSec < wide.windowSec);
assert.ok(narrow.left < wide.left);
assert.ok(wide.historySec < wide.windowSec * 0.4);
assert.ok(narrow.historySec > narrow.windowSec * 0.7);

const empty = Graph.rangeFor({});
assert.strictEqual(empty.lo, 48);
assert.strictEqual(empty.hi, 72);

const song = Graph.rangeFor({ notes: [{ midi: 60 }, { midi: 64 }] });
assert.ok(song.lo <= 57);
assert.ok(song.hi >= 67);
assert.ok(song.hi - song.lo >= 12);

assert.strictEqual(Graph.noteName(60), 'C4');
assert.strictEqual(Graph.noteName(69), 'A4');

console.log('pitch-graph ok');
