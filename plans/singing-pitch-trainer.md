# Singing pitch trainer

New voice-tool page. Pitch detector stays “what note am I singing”. This page is “hit the notes”.

## Product

1. Open `/tools/pitch-trainer`. One panel, no numbered sections.
2. Top of the panel: **Settings**. **Instrument** is **Piano** or **Tones**. Piano is the default. Then **Fit to your voice**.
3. Next: **Melody**. Two sources, **Your file** first, then **Warmup demos**. First visit with no saved song selects **Lip-trill five-note**.
4. **Warmup demos** says these are vocal warmups for pitch training. Nested tabs: **Easy warmups** and **For professionals**. Each level has three groups. Each warmup names the sound to sing (`brrr`, `mmm`, `ng`, `mah`, `nay`, `gee`, `ya`, `ah`). Switching **Your file** and **Warmup demos** keeps the same pane height.
5. **Your file**: drop MIDI or audio. MIDI is read in the browser. Audio goes to the MusNote note service; the drop zone shows a wait until notes come back. Listen / Sing stay off during that wait.
6. **Fit to your voice**: Original keeps the written notes. Bass, Baritone, Tenor, Alto, Mezzo, Soprano move the whole melody so its centre sits near that voice, same ranges as the vocal trainer demo. Default is **Tenor**. Lower / Higher nudge by one step, up to an octave. The shared shift lives in `midi-shift.js`; this page is the first user.
7. The loaded name sits above the graph: `Lip-trill five-note · sing on “brrr” · Tenor · 9 notes` or the file name and note count.
8. A processed file stays in this browser (`localStorage` key `musnote.pitchTrainer.session`): file name, notes, last source, last demo, voice, shift, instrument. Switching to a warmup does not erase the file. **Your file** puts the song back without another upload. A new file replaces the record only after a successful read. Reload restores the last source. Raw audio is not stored.
9. Listen, then Sing. Listen plays the chosen instrument. Piano uses the hosted Salamander samples in `assets/audio/piano/`. The live line is the voice. Bars are the target notes.
10. Default is **Whole song** and **Easy ±100¢**. Switch to **By phrase** to walk the melody in stretches split by a pause longer than 1.2 seconds. Whole song plays and scores from the first note to the last. Phrase navigation sits on the right of the Listen / Sing row.
11. After the take: “82% on pitch” or “Not enough singing” sits next to “Whole song” or “Phrase N of M”. Each bar turns green / yellow / red / grey. Live note names are on the graph, not in extra plaques.

The graph is the reusable `MusnotePitchGraph` from the pitch-detector ship. Height is counted in the browser (YIN). Audio → MIDI still goes to the MusNote note service.

## SEO (US English)

One phrase in title and h1: **singing pitch trainer**.

Nearby, not in the title: vocal pitch trainer, pitch matching, sing on pitch.

Do not title the page: pitch trainer (US Google reads that as ear training), karaoke, speech detector, pitch detector.

`/tools/pitch-detector` keeps the detector phrase.

Voice tools stay English-only, same as the other `/tools/` pages.
