const assert = require('assert');
const Player = require('./note-player.js');

assert.strictEqual(Player.PIANO_ROOTS.length, 30);
assert.strictEqual(Player.nearestPianoRoot(60).file, 'C4.mp3');
assert.strictEqual(Player.nearestPianoRoot(61).file, 'C4.mp3');
assert.strictEqual(Player.nearestPianoRoot(62).file, 'Ds4.mp3');
assert.strictEqual(Player.nearestPianoRoot(21).file, 'A0.mp3');
assert.strictEqual(Player.nearestPianoRoot(108).file, 'C8.mp3');
assert.ok(Math.abs(Player.pianoRate(62, 63) - Math.pow(2, -1 / 12)) < 1e-12);
assert.strictEqual(Player.pianoRate(60, 60), 1);
console.log('note-player ok');
