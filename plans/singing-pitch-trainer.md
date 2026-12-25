# Singing pitch trainer

New voice-tool page. Pitch detector stays “what note am I singing”. This page is “hit the notes”.

## Product

1. Open `/tools/pitch-trainer`.
2. A short practice melody is already on the graph. Or drop MIDI / audio.
3. Listen, then Sing. The live line is the voice. Bars are the target notes.
4. Default is **Whole song** and **Easy ±100¢**. Switch to **By phrase** to walk the melody in stretches split by a pause longer than 1.2 seconds. Whole song plays and scores from the first note to the last. Phrase navigation sits on the right of the Listen / Sing row.
5. After the take: “82% on pitch” or “Not enough singing” sits next to “Whole song” or “Phrase N of M”. Each bar turns green / yellow / red / grey. Live note names are on the graph, not in extra plaques.

The graph is the reusable `MusnotePitchGraph` from the pitch-detector ship. Height is counted in the browser (YIN). Audio → MIDI still goes to the MusNote note service.

## SEO (US English)

One phrase in title and h1: **singing pitch trainer**.

Nearby, not in the title: vocal pitch trainer, pitch matching, sing on pitch.

Do not title the page: pitch trainer (US Google reads that as ear training), karaoke, speech detector, pitch detector.

`/tools/pitch-detector` keeps the detector phrase.

Voice tools stay English-only, same as the other `/tools/` pages.
