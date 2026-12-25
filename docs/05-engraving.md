# 5. Engraving engine

Before writing the VexFlow adapter I tried everything in this chapter in a small prototype, in December 2026, with VexFlow 5.11.0 in Chrome. That prototype is in [`spike/`](../spike/) (`npm install`, then `npm start`): it is throwaway code, useful to see how things work, not meant to be copied into the app.

Most of the documentation and examples for VexFlow online are for versions before 5.1. The type definitions in `node_modules/vexflow/build/types/src/` are the reliable source, especially `publication.d.ts`, `easyscore/composition.d.ts`, `continuouslayout.d.ts`, `continuousspan.d.ts`, `headoccurrences.d.ts`.

## 5.1 The idea

VexFlow 5.11 has `Publication`: it takes a declarative description and returns SVG pages in millimetres, with system breaks, justification, and slurs broken across systems. But Music Writer has to mix scores with other blocks. So:

1. each `score` block is laid out on a **strip**: a sheet as wide as the content area and very tall;
2. one SVG group per system is extracted;
3. our own composer distributes the systems over the pages together with the other blocks.

```ts
const result = new Publication(spec).render(host, {
  paper: { width: contentWidthMm, height: 5000 },
  margins: { top: 2, right: 0, bottom: 2, left: 0 },
  staffSize: page.staffSizeMm,
  pageNumbers: false,
  maxExtraGap: 0,
});
```

- `host` must be in the DOM and not `display: none`. An off-screen container is fine.
- First of all: `await document.fonts.ready`. Layout measures the fonts.
- The HTML page must declare `<meta charset="utf-8">`, otherwise the symbols come out as the wrong characters.
- If the strip goes past 5000 mm you get several pages: handle the list, not just `pages[0]`.

## 5.2 Extracting the systems

The direct children of the SVG are: a background rectangle, title and metadata, then **one `<g transform>` per system**, in the same order as `pages[i].systems` (which gives `measures`, `x`, `y`, `width`, `height` in mm).

This structure is not documented. The adapter checks that the number of groups matches the number of systems and fails loudly if it changes. A golden test guards it.

`systems[i].height` may not include all the ink (lines from the neighbouring system, very high notes): spacing also uses the real extent of noteheads and marks.

## 5.3 From the model to VexFlow

| Model | VexFlow |
|---|---|
| duration 1, 2, 4, 8… | `'w' 'h' 'q' '8' '16' '32' '64'`, dots with `d`: `'hd'`, `'hdd'` |
| rest | same duration + `r`: `'qr'`, `'hdr'`; `keys: ['b/4']` |
| `space` | `{ skip: 'h' }` |
| rest in tablature | `{ skip }`: a real rest on a `tab` staff throws |
| pitch | `keys: ['f#/5']`, with `clef` on every note outside treble clef |
| accidentals | `accidentals: 'key-aware'`: pass the real pitches, VexFlow decides the signs |
| event `id` | an `id` field next to `note` or `tab`; it comes back in the results |
| `staff+tab` view | two `staves` with different ids (`<row>`, `<row>:tab`) and a `bracket` group |
| 7-string tablature | `kind: 'tab'`, `options: { numLines: 7 }` |
| rhythm under the tab | `drawStem: true` + `autoBeam` |
| X note, ghost note | `fret: 'X'`, `fret: '(5)'` |
| several voices | several entries in `voices`, with `stem: 'up' / 'down'` |
| triplet | `tuplets: [{ start, count, options: { numNotes: 3, notesOccupied: 2 } }]` |
| pickup | `span: '1/4'` on the measure |
| clef change | `{ change: { clef: 'bass' } }` inside `notes` |
| note on the other staff | `stave: '<id>'` on the note |
| drum kit | `clef: 'percussion'`, `keys: ['g/5/x2']` |
| grace notes | `grace: { side: 'before', notes, slur }` |
| chord symbols | `chords: [{ note, text }]` |
| lyrics | `verses`, with `hyphenAfter`, `extendTo`; `textLanes: 'system'` |
| brace, bracket | `continuous.groups`, `type: 'brace' / 'bracket'` |
| repeats, rehearsal marks | `continuous.boundaries` (`measure` starts at 1) |
| forced break | `boundaries: [{ measure, breakBefore: 'force' }]` |
| endings | `volta` span |
| slur, hairpins | `slur`, `tie`, `crescendo`, `diminuendo` spans in `continuous.spans` |
| octave, pedal | `ottava` span (with `text: '8va'`), `pedal` (with `pedalStyle`) |
| Segno, Dal Segno… | `boundaries[].navigation` |
| hammer-on, palm mute | `slur` and `palmMute` spans (with `strings`) on the tab |
| articulations, bends, vibrato | `engraving.prepareNote` |
| everything else | `engraving.place` |

```ts
engraving: {
  // `source` is the object we wrote; `note` is the VexFlow note just created
  prepareNote: (source, note) => {
    if (source.id === 'x') note.addModifier(new Articulation('a.').setPosition(Modifier.Position.ABOVE), 0);
  },
  // called on every layout: keep only the last composition
  place: (score, addMark) => { composition = score; /* addMark({ source, bounds, draw }) */ },
}
```

### Limits found

- Every measure must be **full**, otherwise `BadComposition`. Our model guarantees it.
- A `glissando` span on a `tab` staff throws. The **slide** is drawn with `engraving.place`, between the `getFretInk()` of the two notes.
- The `text` field of a `slur` is ignored: the letters H and P are added with `engraving.place`.
- `palmMute` also writes the string numbers ("P.M. 5,7"). For just "P.M." it has to be drawn with `engraving.place`.
- Slurs need an explicit `side`, from the stem direction: without it, in one test the curve went through the notes.
- "D.S." is written at the **start** of the given measure, whereas common practice puts it at the end: where needed, it is drawn with `engraving.place`.
- `engraving.place` **does not reserve space**: for diagrams above the staff, set `spaceAbove` on the `stave`, computed from the diagram's height.
- A full-measure rest in a time other than 4/4 needs `duration: 'wr'`, `alignCenter: true` and `durationOverride` equal to the length of the measure.
- Staff lines are grey by default: set `MetricsDefaults.Stave.strokeStyle` to black, then `Metrics.clear()`.
- In `engraving.place` the boxes of annotations are not final yet (text lanes are settled later): positions of added marks are computed inside `draw()`.
- With large words and short notes VexFlow drops the hyphen between syllables: the space reserved next to the hyphen has to be widened. Fret numbers and lyrics are also set larger than VexFlow's defaults, which print at about 5 pt on a 6.5 mm staff; the sizes are in `src/engraving/vexflow/setup.ts`.
- The `treble8vb` clef is drawn without the 8: still an open limitation.

## 5.4 From a click to an element

Noteheads and fret numbers already have their position in mm: `pages[i].heads.get(eventId)` and `heads.hitTest(x, y)`.

Empty spots of the staff need the staff geometry. In the prototype, 44 positions out of 44 were traced back to the right staff, measure, pitch or string, and event:

```
scale    = staffSizeMm / 40
dy       = headCentre.mm − note.getYs()[0] · scale        (once per system)
dx       = head.x.mm − note.getAbsoluteX() · scale
native   = ((xMm − dx) / scale, (yMm − dy) / scale)
staff    = composition.staves[measure − 1][staffIndex]
steps    = round((yNative − staff.getYForLine(0)) / (staff.getSpacingBetweenLines() / 2))
string   = round((yNative − staff.getYForLine(0)) / staff.getSpacingBetweenLines()) + 1
time     = event with the nearest getAbsoluteX(), then the inner grid
```

`dy` and `dx` come from any note of the system. If the system holds only rests, the transform is read from the SVG group (outer and inner: the group contains a second `<g>` with another translation).

These values are computed once after layout and stored in `HitRegion`. VexFlow is never called while the mouse moves.

## 5.5 Chord diagrams

One drawing for every use: `drawFretboard(shape, options)` and `drawKeyboard(shape, options)` return **primitives** (lines, circles, rectangles, texts). Two small translators turn them into SVG (blocks) and into a VexFlow `RenderContext` (above the staff). So a chord looks identical everywhere.

VexFlow also has `FretDiagram`, useful as a visual reference, but it does not cover the keyboard.

In the diagrams block every row splits the width into equal parts; a diagram wider than its part takes the space it needs and the row wraps earlier. Chord symbols are drawn with the names of the CHD-11 preference, from a copy of the document kept per block, so the layout cache stays valid.

Starting proportions, with `s` = distance between strings: fret height 1.25 s; dot Ø 0.62 s; nut 0.18 s; lines 0.06 s; ○ and × Ø 0.5 s above the nut. The name sits above, centred; the first fret number to the left of the first visible fret. `s` is 2.0, 2.8 and 4.0 mm for the three sizes.

### Library

Source: `@tombatossals/chords-db` 0.5.1 (MIT), a development dependency: 2 069 guitar positions and 2 114 ukulele ones; after filtering, 1 923 and 1 932 are left (report in `resources/chords/report.md`). The package has not been updated since 2022 and its data needs **filtering**: comparing 1 442 guitar positions with the theoretical notes of each chord, 105 contain notes that do not belong. 88 of them are `11`, `13` and `maj13` chords, where the definition you adopt matters too; the rest are scattered.

`scripts/build-chord-library.ts`, run by hand, with its output committed in `resources/chords/`:

1. converts to our conventions (§ 4.1);
2. uses an explicit table of required and optional intervals for each suffix;
3. drops positions with foreign notes or missing required ones, and suffixes that are not in the table;
4. writes a report of what was dropped;
5. sorts: positions with open strings near the nut first, then by first fret.

## 5.6 Lyrics with chords

Text is measured with `canvas.measureText` and the same fonts as the SVG. For each line:

1. width of the text up to each chord → x position of the chord;
2. if the previous chord ends past `x − 1.5 mm`, add space in the text before the anchored character, preferably on the space between words; inside a word, a joining hyphen is added in the drawing only, not in the data;
3. if the line is too wide, break it at the last usable space: chords follow their character;
4. lines without chords reserve no space above;
5. each chords + text pair is an indivisible slice; the pieces of one wrapped line stay together;
6. with two columns the width is `(width − 8 mm) / 2`, and the sections are arranged as described in [§ 2.6](02-interface.md).

Each drawn line carries a `lyric` region with the caret positions for every grapheme and the boxes of the chords; each label a `lyricLabel` region. The song editor uses only these regions, never the drawing.

In the same way, each printed line of a free text carries a `textLine` region: where it starts and ends in the block's text, and the caret `x` before each grapheme. The spaces where the line wraps belong to its end; several spaces in a row stay as they were written (`wrapText` in `src/engraving/blocks/text.ts`).

Each text segment is a separate `<text>` with an explicit `x`: the result does not depend on the browser's spacing.

## 5.7 PNG

Fonts must be embedded in the SVG as `data:` (woff2), otherwise the image uses fallback fonts. After `img.decode()` the fonts can arrive a moment late: the prototype waits a fixed 300 ms; the app (`src/export/png.ts`) redraws until a sample of pixels at a fixed step stays the same between two draws. The density goes into a `pHYs` chunk right after the header (`src/export/png-chunks.ts`).
