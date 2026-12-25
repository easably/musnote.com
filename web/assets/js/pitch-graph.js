/* Reusable pitch graph: time on X, note on Y. No microphone, no page chrome.
 * Other pages mount a canvas and push notes + voice frames.
 *
 *   const graph = MusnotePitchGraph.mount(canvas, { tolCents: 50 });
 *   graph.setNotes([{ midi: 60, start: 0, end: 0.5 }]);
 *   graph.setFrames([{ time: 0.1, midi: 60.1, conf: 0.9 }]); // voiceFrames: time + midi + confidence
 *   graph.setPlayhead(0.2);
 *   graph.setNoteStates({ 0: 'ok' });
 *   graph.sync({ notes, frames, playhead, noteStates });
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MusnotePitchGraph = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  /* Fallbacks only if the page did not load pitch-graph.css / tokens. */
  const FALLBACK = {
    paper: '#ffffff',
    ink: '#0f1f1a',
    muted: '#6b7c75',
    grid: '#f6faf8',
    gridC: '#dce6e1',
    voice: '#0e9f6e',
    future: '#f6faf8',
    futureLine: '#c3d1cb',
    now: '#d5f5e9',
    nowLine: '#0e9f6e',
    ok: '#a7f3d0',
    okLine: '#10b981',
    near: '#fde68a',
    nearLine: '#f59e0b',
    miss: '#f8d4d2',
    missLine: '#c23b3b',
    none: '#f6faf8',
    noneLine: '#c3d1cb',
    dotRing: '#ffffff',
    font: 'Outfit, "Segoe UI", sans-serif',
  };

  function cssVar(style, name, fallback) {
    const value = style.getPropertyValue(name).trim();
    return value || fallback;
  }

  function readTheme(canvas) {
    if (typeof getComputedStyle !== 'function') return FALLBACK;
    const host = (canvas.parentElement) || canvas;
    const style = getComputedStyle(host);
    return {
      paper: cssVar(style, '--pg-paper', FALLBACK.paper),
      ink: cssVar(style, '--pg-ink', FALLBACK.ink),
      muted: cssVar(style, '--pg-muted', FALLBACK.muted),
      grid: cssVar(style, '--pg-grid', FALLBACK.grid),
      gridC: cssVar(style, '--pg-grid-c', FALLBACK.gridC),
      voice: cssVar(style, '--pg-voice', FALLBACK.voice),
      future: cssVar(style, '--pg-future', FALLBACK.future),
      futureLine: cssVar(style, '--pg-future-line', FALLBACK.futureLine),
      now: cssVar(style, '--pg-now', FALLBACK.now),
      nowLine: cssVar(style, '--pg-now-line', FALLBACK.nowLine),
      ok: cssVar(style, '--pg-ok', FALLBACK.ok),
      okLine: cssVar(style, '--pg-ok-line', FALLBACK.okLine),
      near: cssVar(style, '--pg-near', FALLBACK.near),
      nearLine: cssVar(style, '--pg-near-line', FALLBACK.nearLine),
      miss: cssVar(style, '--pg-miss', FALLBACK.miss),
      missLine: cssVar(style, '--pg-miss-line', FALLBACK.missLine),
      none: cssVar(style, '--pg-none', FALLBACK.none),
      noneLine: cssVar(style, '--pg-none-line', FALLBACK.noneLine),
      dotRing: cssVar(style, '--pg-dot-ring', FALLBACK.dotRing),
      font: cssVar(style, '--pg-font', FALLBACK.font),
    };
  }

  function noteName(midi) {
    const rounded = Math.round(midi);
    return NOTE_NAMES[((rounded % 12) + 12) % 12] + (Math.floor(rounded / 12) - 1);
  }

  function layoutForSize(width, height, opts) {
    const w = Math.max(1, width || 1);
    const h = Math.max(1, height || 1);
    const hasNotes = !!(opts && opts.hasNotes);
    const left = w < 420 ? 32 : 42;
    const right = 8;
    const top = 12;
    const bottom = 12;
    let windowSec;
    if (w < 480) windowSec = 4.5;
    else if (w < 900) windowSec = 6;
    else windowSec = 8;
    const historyRatio = hasNotes ? 0.3 : 0.82;
    return {
      width: w,
      height: h,
      left,
      right,
      top,
      bottom,
      plotW: Math.max(1, w - left - right),
      plotH: Math.max(1, h - top - bottom),
      windowSec,
      historySec: windowSec * historyRatio,
    };
  }

  function rangeFor(opts) {
    const notes = (opts && opts.notes) || [];
    const frames = (opts && opts.frames) || [];
    const pad = opts && opts.pad != null ? opts.pad : 3;
    const minSpan = opts && opts.minSpan != null ? opts.minSpan : 12;
    const confFloor = opts && opts.confFloor != null ? opts.confFloor : 0.75;
    const midis = [];
    notes.forEach((n) => {
      if (n && n.midi != null) midis.push(Number(n.midi));
    });
    frames.forEach((f) => {
      if (f && f.midi != null && (f.conf == null || f.conf >= confFloor)) midis.push(Number(f.midi));
    });
    let lo;
    let hi;
    if (!midis.length) {
      lo = 48;
      hi = 72;
    } else {
      lo = Math.min.apply(null, midis) - pad;
      hi = Math.max.apply(null, midis) + pad;
    }
    if (hi - lo < minSpan) {
      const c = (hi + lo) / 2;
      lo = c - minSpan / 2;
      hi = c + minSpan / 2;
    }
    lo = Math.max(24, Math.floor(lo));
    hi = Math.min(96, Math.ceil(hi));
    if (hi - lo < minSpan) hi = Math.min(96, lo + minSpan);
    return { lo, hi };
  }

  function fitCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || canvas.clientWidth || 960);
    const cssH = Math.max(1, rect.height || canvas.clientHeight || 320);
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const pixelW = Math.round(cssW * dpr);
    const pixelH = Math.round(cssH * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g, w: cssW, h: cssH };
  }

  function roundRect(g, x, y, w, h, r) {
    const width = Math.max(1, w);
    const radius = Math.min(r, width / 2, h / 2);
    if (g.roundRect) {
      g.beginPath();
      g.roundRect(x, y, width, h, radius);
      return;
    }
    g.beginPath();
    g.rect(x, y, width, h);
  }

  function normalizeNotes(list) {
    return (list || []).map((n, i) => ({
      id: n.id == null ? i : n.id,
      midi: Number(n.midi),
      start: Number(n.start) || 0,
      end: Math.max((Number(n.start) || 0) + 0.04, Number(n.end) || 0),
    }));
  }

  function mount(canvas, options) {
    if (!canvas) throw new Error('MusnotePitchGraph.mount needs a canvas');
    const opts = options || {};
    let tolCents = opts.tolCents == null ? 50 : Number(opts.tolCents);
    const confFloor = opts.confFloor == null ? 0.75 : Number(opts.confFloor);
    let notes = [];
    let frames = [];
    let playhead = 0;
    let noteStates = {};
    let lockedRange = null;
    let observer = null;

    function currentRange() {
      const voiced = frames.some((f) => f && f.midi != null && (f.conf == null || f.conf >= confFloor));
      const next = rangeFor({ notes, frames, pad: 3, minSpan: 12, confFloor });
      if (!notes.length && !voiced) return next;
      if (!lockedRange) {
        lockedRange = next;
        return lockedRange;
      }
      lockedRange = {
        lo: Math.min(lockedRange.lo, next.lo),
        hi: Math.max(lockedRange.hi, next.hi),
      };
      return lockedRange;
    }

    function draw() {
      const { g, w, h } = fitCanvas(canvas);
      const theme = readTheme(canvas);
      const layout = layoutForSize(w, h, { hasNotes: notes.length > 0 });
      const range = currentRange();
      const t = playhead;
      const t0 = t - layout.historySec;
      const t1 = t0 + layout.windowSec;
      const X = (time) => layout.left + ((time - t0) / layout.windowSec) * layout.plotW;
      const Y = (midi) => layout.top + layout.plotH - ((midi - range.lo) / (range.hi - range.lo)) * layout.plotH;
      const semi = layout.plotH / Math.max(1, range.hi - range.lo);

      g.fillStyle = theme.paper;
      g.fillRect(0, 0, w, h);

      g.font = '600 10px ' + theme.font;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      for (let m = Math.ceil(range.lo); m <= range.hi; m++) {
        const y = Y(m);
        const isC = ((m % 12) + 12) % 12 === 0;
        g.strokeStyle = isC ? theme.gridC : theme.grid;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(layout.left, y);
        g.lineTo(w - layout.right, y);
        g.stroke();
        if (semi >= 11 || isC || m % 2 === 0) {
          g.fillStyle = isC ? theme.ink : theme.muted;
          g.fillText(noteName(m), layout.left - 6, y);
        }
      }

      const barH = Math.max(4, semi * 2 * tolCents / 100);
      notes.forEach((n, i) => {
        if (n.end < t0 || n.start > t1) return;
        const x1 = X(n.start);
        const x2 = X(n.end);
        const yc = Y(n.midi);
        let fill = theme.future;
        let line = theme.futureLine;
        const st = noteStates[i] || noteStates[n.id];
        if (n.start <= t && t < n.end) {
          fill = theme.now;
          line = theme.nowLine;
        } else if (st && theme[st]) {
          fill = theme[st];
          line = theme[st + 'Line'] || line;
        }
        roundRect(g, x1, yc - barH / 2, x2 - x1, barH, 6);
        g.fillStyle = fill;
        g.fill();
        g.lineWidth = 1.2;
        g.strokeStyle = line;
        g.stroke();
      });

      g.strokeStyle = theme.voice;
      g.lineWidth = w < 420 ? 2.4 : 3;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      let prev = null;
      frames.forEach((f) => {
        if (f.time < t0 - 0.1 || f.time > t1) return;
        if (f.midi == null || (f.conf != null && f.conf < confFloor)) {
          prev = null;
          return;
        }
        const x = X(f.time);
        const y = Y(f.midi);
        if (prev != null && f.time - prev < 0.12) g.lineTo(x, y);
        else g.moveTo(x, y);
        prev = f.time;
      });
      g.stroke();

      const nowX = X(t);
      g.strokeStyle = theme.ink;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(nowX, layout.top - 4);
      g.lineTo(nowX, h - layout.bottom);
      g.stroke();

      const sounding = notes.find((n) => n.start <= t && t < n.end);
      if (sounding) {
        g.strokeStyle = theme.ink;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(nowX, Y(sounding.midi), 9, 0, Math.PI * 2);
        g.stroke();
      }

      const last = frames[frames.length - 1];
      if (last && last.midi != null && (last.conf == null || last.conf >= confFloor) && t - last.time < 0.25) {
        const y = Math.max(layout.top, Math.min(layout.top + layout.plotH, Y(last.midi)));
        g.fillStyle = theme.dotRing;
        g.beginPath();
        g.arc(nowX, y, 9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = theme.voice;
        g.beginPath();
        g.arc(nowX, y, 6.5, 0, Math.PI * 2);
        g.fill();
      }

      if (!notes.length && !frames.length && opts.emptyHint) {
        g.fillStyle = theme.muted;
        g.font = '600 13px ' + theme.font;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        wrapHint(g, opts.emptyHint, w / 2, h / 2, Math.min(280, w - 48));
      }
    }

    function wrapHint(g, text, cx, cy, maxW) {
      const words = String(text).split(/\s+/);
      const lines = [];
      let line = '';
      words.forEach((word) => {
        const next = line ? line + ' ' + word : word;
        if (g.measureText(next).width > maxW && line) {
          lines.push(line);
          line = word;
        } else line = next;
      });
      if (line) lines.push(line);
      const start = cy - ((lines.length - 1) * 18) / 2;
      lines.forEach((ln, i) => g.fillText(ln, cx, start + i * 18));
    }

    function onResize() {
      draw();
    }

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(canvas);
      if (canvas.parentElement) observer.observe(canvas.parentElement);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', onResize);
    }

    canvas.musnotePitchGraph = null;
    const api = {
      setNotes(list) {
        notes = normalizeNotes(list);
        lockedRange = null;
        draw();
      },
      setFrames(list) {
        frames = list || [];
        draw();
      },
      setPlayhead(time) {
        playhead = Number(time) || 0;
        draw();
      },
      setNoteStates(map) {
        noteStates = map || {};
        draw();
      },
      sync(state) {
        const next = state || {};
        if (next.notes) {
          const normalized = normalizeNotes(next.notes);
          const changed = normalized.length !== notes.length
            || normalized.some((n, i) => n.midi !== notes[i].midi || n.start !== notes[i].start || n.end !== notes[i].end);
          notes = normalized;
          if (changed) lockedRange = null;
        }
        if (next.frames) frames = next.frames;
        if (next.playhead != null) playhead = Number(next.playhead) || 0;
        if (next.noteStates) noteStates = next.noteStates;
        draw();
      },
      resetRange() {
        lockedRange = null;
      },
      setTolerance(cents) {
        tolCents = cents == null ? 50 : Number(cents);
        draw();
      },
      draw,
      destroy() {
        if (observer) observer.disconnect();
        else if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
        if (canvas.musnotePitchGraph === api) canvas.musnotePitchGraph = null;
      },
    };
    canvas.musnotePitchGraph = api;
    draw();
    return api;
  }

  return { mount, layoutForSize, rangeFor, noteName };
});
