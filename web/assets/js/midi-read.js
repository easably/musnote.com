/* Read a Standard MIDI File into timed notes. No UI. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MusnoteMidi = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function u16(b, i) {
    return (b[i] << 8) | b[i + 1];
  }
  function u32(b, i) {
    return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  }

  function readVarLen(bytes, i) {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const x = bytes[i++];
      n = (n << 7) | (x & 0x7f);
      if ((x & 0x80) === 0) return [n, i];
    }
    return [n, i];
  }

  function parseMidi(buffer) {
    const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (b.length < 14 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'MThd') {
      throw new Error('Not a MIDI file');
    }
    const headerLen = u32(b, 4);
    const format = u16(b, 8);
    const ntrks = u16(b, 10);
    const division = u16(b, 12);
    if (division & 0x8000) throw new Error('SMPTE MIDI timing is not supported');
    const tpq = division || 480;
    let p = 8 + headerLen;

    const tempos = [{ tick: 0, us: 500000 }];
    const raw = [];

    for (let t = 0; t < ntrks && p + 8 <= b.length; t++) {
      if (String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]) !== 'MTrk') break;
      const len = u32(b, p + 4);
      p += 8;
      const end = Math.min(b.length, p + len);
      let tick = 0;
      let running = 0;
      while (p < end) {
        const dv = readVarLen(b, p);
        tick += dv[0];
        p = dv[1];
        if (p >= end) break;
        let status = b[p];
        if (status < 0x80) {
          status = running;
        } else {
          p++;
          if (status < 0xf0) running = status;
        }
        if (status === 0xff) {
          const type = b[p++];
          const ml = readVarLen(b, p);
          p = ml[1];
          if (type === 0x51 && ml[0] === 3) {
            tempos.push({ tick, us: (b[p] << 16) | (b[p + 1] << 8) | b[p + 2] });
          }
          p += ml[0];
          if (type === 0x2f) break;
          continue;
        }
        if (status === 0xf0 || status === 0xf7) {
          const ml = readVarLen(b, p);
          p = ml[1] + ml[0];
          continue;
        }
        const kind = status & 0xf0;
        const ch = status & 0x0f;
        const a = b[p++];
        const two = kind !== 0xc0 && kind !== 0xd0;
        const c = two ? b[p++] : 0;
        if (kind === 0x90 && c > 0) raw.push({ tick, on: true, midi: a, vel: c / 127, ch });
        else if (kind === 0x80 || (kind === 0x90 && c === 0)) raw.push({ tick, on: false, midi: a, vel: 0, ch });
      }
      p = end;
    }

    tempos.sort((a, c) => a.tick - c.tick);
    function tickToSec(tick) {
      let sec = 0;
      let prev = 0;
      let us = 500000;
      for (let i = 0; i < tempos.length; i++) {
        const next = tempos[i];
        if (next.tick >= tick) break;
        sec += ((next.tick - prev) * us) / (tpq * 1e6);
        prev = next.tick;
        us = next.us;
      }
      sec += ((tick - prev) * us) / (tpq * 1e6);
      return sec;
    }

    const held = {};
    const notes = [];
    raw.sort((a, c) => a.tick - c.tick || (a.on ? 1 : 0) - (c.on ? 1 : 0));
    raw.forEach((ev) => {
      const key = ev.ch + ':' + ev.midi;
      if (ev.on) {
        held[key] = { start: tickToSec(ev.tick), velocity: ev.vel };
      } else if (held[key]) {
        const start = held[key].start;
        const end = Math.max(start + 0.04, tickToSec(ev.tick));
        notes.push({ midi: ev.midi, start, end, velocity: held[key].velocity });
        delete held[key];
      }
    });
    Object.keys(held).forEach((key) => {
      const midi = Number(key.split(':')[1]);
      notes.push({ midi, start: held[key].start, end: held[key].start + 0.25, velocity: held[key].velocity });
    });
    notes.sort((a, c) => a.start - c.start || a.midi - c.midi);
    const duration = notes.reduce((m, n) => Math.max(m, n.end), 0);
    return { notes, duration, format };
  }

  return { parseMidi };
});
