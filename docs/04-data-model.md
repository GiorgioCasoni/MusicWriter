# 4. Data model

The exact definition is in the code: [`src/core/model/schema.ts`](../src/core/model/schema.ts) (structure) and [`src/core/model/invariants.ts`](../src/core/model/invariants.ts) (rules). This chapter explains what things mean and how the main algorithms work. If the two ever disagree, the code wins and this document needs fixing.

`examples/` has two valid documents, also used as test data.

## 4.1 Conventions that avoid the most likely mistakes

Libraries number strings in **opposite** ways. In our model string 1 is always the highest, and per-string arrays start from it. Conversions happen only in the adapters.

| Source | String 1 | String arrays | Frets |
|---|---|---|---|
| **Our model** | high | from high to low | absolute |
| VexFlow `TabNote` (`str`) | high | – | absolute |
| VexFlow `FretDiagram` (`frets`) | – | **from low to high** | absolute |
| alphaTab `Note.string` | **low** | `tuning` from high to low | absolute |
| chords-db (`frets`) | – | **from low to high** | **relative to `baseFret`**: fret + baseFret − 1, except 0 and −1 |

Other conventions:

- **Written and sounding pitch.** `Note.pitch` is what you read on the staff. Sounding pitch = written pitch + `instrument.writtenToSounding.semitones`. Guitar and bass: −12. Clarinet in B♭: −2 semitones, −1 step.
- **Strings and frets.** For every note of a fretted instrument: `soundingMidi(pitch) === tuning[string-1] + capo + fret`. `checkDocument` verifies it. Whoever changes one side updates the other too, in the same command.
- **Capo.** Frets are counted from the capo, so the highest fret you can write is `frets − capo`, and the capo is always on the neck (`capo < frets`). `checkDocument` checks both.
- **Enharmonic spelling.** When a pitch comes from a fret, its name comes from the key: first the notes of the scale, then sharps in sharp or neutral keys, flats in flat keys.
- **Key.** `MeasureInfo.key` is at concert pitch. For transposing instruments the key signature shown is derived from `writtenToSounding`.
- **Durations.** Exact fractions of a whole note. Never floating-point numbers, and never comparisons with a tolerance.
- **The `treble8vb` clef.** It changes only the sign that is drawn; the sound always depends on `writtenToSounding`.

## 4.2 Structure

```
MusicDocument
├─ meta, page
├─ instruments[]            instruments in use, with their tuning
├─ shapes[]                 chord shapes used in the document, one per shape, referenced by shapeId
└─ blocks[]
   ├─ score                 measures[] (time, key, repeats…)
   │   ├─ parts[]           an instrument and its view (staff | tab | staff+tab)
   │   │   └─ measures[] → rows[] → voices[] → events[] → notes[]
   │   ├─ groups[]          braces and brackets between parts
   │   └─ spans[]           slurs, hairpins, hammer-ons, slides…
   ├─ lyrics                sections[] → lines[] → chords[] (anchored to a character)
   ├─ diagrams              items[] → shape
   ├─ progression           measures[] → chords[]
   ├─ text
   └─ pageBreak
```

Staff and tablature are **not** two copies: a part has a single content and `view` decides how to show it. The two views cannot drift apart.

A chord shape is stored once in `shapes[]`; diagrams, chord symbols and progressions point to it with `shapeId`, and two identical shapes become one. So correcting a diagram corrects it everywhere. A shape nothing uses any more is removed by `repairDocument`.

Two-staff parts (piano) show their brace by themselves; `groups` is for joining different parts.

## 4.3 Rules that always hold

1. Every voice fills its measure exactly. Voice 1 uses notes and rests; the others may use `space`.
2. All the parts have the same number of measures as the block.
3. `id`s are unique in the document and never change while an element is edited. Copying generates new ids and rewrites the internal references.
4. `spans` connect events of the same part, forward in time. Only palm mute and let ring may start and end on the same event. If one end is deleted, the span is deleted too.
5. On a fretted instrument there are never two notes on the same string in the same event.
6. A note with `tieToNext` has, in the next event of the voice, a note at the same pitch (and on the same string). If that note is gone, `tieToNext` is removed: `repairDocument` does it after every successful command.
7. The tuplets of a voice do not overlap and do not leave the voice.
8. A rest with `fullMeasureRest` is the only event of its voice, is stored as a whole rest and lasts the whole measure, whatever the time signature (pickups included). Its written duration does not count: `eventDurations` and `voiceDuration` receive the length of the measure.
9. The chords of a lyrics line are in order, at different positions, and never inside a grapheme.

`checkDocument` checks all the rules. After every command, in development and in tests, a violation stops the command: it is always a bug in the command.

## 4.4 Inserting an event

`insertEvent(doc, { partId, rowId, voice, measureId, onset, duration, content })`:

1. If `onset` falls inside an event, that event is shortened up to `onset`. If it is a note, the remainder is deleted: no repeated notes are created.
2. Events entirely covered by the new duration are deleted.
3. If the last covered event goes on past the end, what is left uncovered becomes a **rest**.
4. If the duration goes past the end of the measure, the note is split: one piece per measure, joined by `tieToNext`. Rests are split without ties. Past the last measure, a new one is added.
5. Durations that cannot be written with a single sign are broken into tied values, cut on the beats of the measure.
6. The added rests use as few signs as possible, without crossing the middle of a 4/4 measure or the beats of compound time.
7. An empty measure holds a single rest with `fullMeasureRest: true`, in any time signature: the rest lasts the whole measure and is stored as a whole rest (rule 8 of § 4.3). New measures start like this. Rests already there are not merged by themselves.
8. Inside a tuplet the chosen duration is meant as written in the tuplet. An insertion that crosses its edge is refused, with an explanation.

Examples, each one a test (4/4, empty voice):

| Action | Result |
|---|---|
| quarter at 0 | `4` + rests `4`, `2` |
| half at 1/4 | rest `4`, `2`, rest `4` |
| half at 3/4 | rests `2`, `4`, then `4` tied to `4` in the next measure |
| quarter at 0 over a whole note | `4` + rests `4`, `2` |
| three eighths as a triplet at 0 | a 3:2 group of `8` + rests `4`, `2` |

## 4.5 Placing notes on the guitar neck (TAB-10)

Given the pitch to play, the candidates are the strings with `0 ≤ fret ≤ frets` that are free in the event. The lowest fret wins; on a tie, the highest string. If there are none, the insertion is refused and the ghost note is already red before the click. It is a fixed, documented rule that can always be overridden: it is not a fingering suggestion. The same rule picks the string when a tuning change keeps the pitches (TAB-7).

## 4.6 Chords anchored to the text (LYR-3)

Every change to the text is expressed as a replacement `[start, end) → new` on the line. For each chord at position `at`:

- `at < start`: unchanged;
- `at >= end`: shifted by `length(new) − (end − start)`;
- `start <= at < end`: moved to `start + length(new)`.

A pure insertion (`start = end`) exactly at `at` pushes the chord forward, because the chord belongs to the character that followed it. If two chords end up at the same point, the second moves forward one character: none is lost. Splitting a line with Enter moves the chords after the cut to the new line; joining two lines adds up the offsets. Indices never fall in the middle of a surrogate pair or a grapheme (`Intl.Segmenter`).

An edit that spans several lines or sections (`replaceLyricsRange`) sends the chords of the removed text to the point where it lands, and the chords after the end of the selection follow their character on the line that remains; the new lines of a paste get new ids. Chords past the end of the text (LYR-5) stay where they are until the text reaches them. Only `removeChordAnchor` and `removeChordsInRange` remove chords. The property test `src/core/commands/lyrics.property.test.ts` checks this over 1 000 random sequences.

## 4.7 Format versions

Every incompatible change bumps `formatVersion` and adds a pure `vN → vN+1` migration, with a test file of the previous version kept for good. Schemas are closed (`strictObject`): an unknown field is an error, not silently dropped.

| Version | What changes | Migration | Test file |
|---|---|---|---|
| 1 | first version | — | `tests/fixtures/format-1.mwr` |
| 2 | a measure's tempo is `{ text?, metronome?: { beat, bpm } }`, at least one of the two (NOT-15); in 1, `beat` and `bpm` were required | `tempoWithOptionalMetronome` in `src/core/file/migrations.ts` | — |

## 4.8 From Guitar Pro to the model (GPI-2)

The adapter is in `src/import/guitar-pro` ([architecture § 3.9](03-architecture.md)). Whatever has no counterpart goes into the report with instrument and measure (GPI-3); nothing is dropped silently.

| alphaTab | Our model | Notes |
|---|---|---|
| `Track` with fretted `staves` | fretted instrument from the catalogue, tuning and capo (≤ 12) | 3–10 strings; frets = max(24, highest fret + capo) up to 36; view from the staff options (staff, tablature, both; rhythm under the tablature) |
| percussion `Track` | the catalogue's drum kit | sounds from `percussionArticulations[n].outputMidiNumber`; 35→36, 40→38, 57→49 and 59→51 are the same sound and are not reported; other sounds we do not have take the nearest one of the same family (toms, cymbals, snare) or are removed, and are reported |
| other tracks | pitched instrument, at most 3 staves | program ≤ 7 → keyboard |
| `Note.string` (1 = low) | `string` = strings + 1 − `Note.string` | § 4.1 |
| `Note.fret` | `fret`; pitch = open string + capo + fret, written an octave higher for guitar and bass | spelling from the key (§ 4.1) |
| `Beat.duration`, dots, `tupletNumerator`/`Denominator` | the voice's `duration` and `tuplets` | beyond 1/64 or three dots: nearest duration, reported |
| incomplete or overfull measure | completed with rests or cut | reported (`measureShort`, `measureLong`) |
| voice 1 with no notes | full-measure rest | |
| `MasterBar`: time, key (from the measures of the first staff), repeats, `alternateEndings`, double barline, `section` | `MeasureInfo` | key only where it changes |
| tempo `Automation` at the start of the measure | metronome ♩ = bpm, with the text if there is one | mid-measure: reported |
| `isTieDestination` | `tieToNext` on the source note | removed if the next note of the voice is not the same, or if either is a dead note |
| hammer-on/pull-off, slide, slur | `spans` | ends checked: they exist, are in order, on the same string |
| `bendPoints` (quarter tones) | `bend` 1/4, 1/2, 1, 1½, 2; with release; pre-bend | a shape with more points becomes the nearest one, reported |
| dynamics | `dynamic` where it changes, per voice, starting from *f* | |
| `Chord` (`strings[0]` = high string, −1 = not played) | document shape and chord symbol | duplicates removed; an invalid shape keeps only the symbol, reported |
| `Lyrics` (verses 1–5) | syllables under the notes | `-` hyphen, `_` extender |
| `Score.artist`, `music`, `words` | `composer` = `music` or `artist`; `lyricist` = `words` | |
