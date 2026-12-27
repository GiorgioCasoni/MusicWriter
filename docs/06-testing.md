# 6. Testing

## 6.1 Levels

| Level | Tool | What it covers |
|---|---|---|
| Unit | Vitest | commands, durations, pitches, chord symbols, anchoring, `perform` |
| Property | fast-check | rules that must hold after random sequences of commands |
| Golden | Playwright | drawn pages, compared with approved images |
| Integration | Playwright + Electron | files, PDF, PNG, security |
| E2E | Playwright + Electron | what a user actually does |

Every test name quotes its requirement and is in English, like all the code: `NOT-3: a click on the second line writes G4`.

Where they live: unit tests next to the code (`src/**/x.test.ts`) and in `tests/unit/`; e2e in `tests/e2e/` and, on their own after the others, in `tests/sync/`; goldens in `tests/golden/`, with the references in `tests/golden/__goldens__/`. `tests/support/app.ts` starts the built app with a temporary profile and the chosen preferences. Under the tests every window starts at 1280 × 800 even on a smaller screen, as on the CI machines, so both panels are open.

Only when the main process runs under tests (`MUSIC_WRITER_E2E=1`) does the page expose `window.__musicWriterTest`, a read-only view of the layout: it opens a document from text, describes the pages, checks clicks, produces PNGs. It never changes the document.

### Property tests

- `src/core/commands/property.test.ts`: 1 000 sequences of 50 random commands on the two examples and on an empty document, with a fixed seed. After every command `checkDocument` finds nothing; undoing everything gets back to the starting bytes, and redoing everything to the final document. The test also checks that every kind of command succeeded at least once.
- `src/core/commands/fretted.property.test.ts`: 1 000 sequences of 50 random commands on a 6- and a 7-string guitar, with the capo at 0 and at 3. The sequences include frets, pitches, string changes, tunings and capo in both TAB-7 modes, techniques, paste and delete. After every command, and after every undo, `tuning + capo + fret = pitch` holds for every note and the fret is on the neck. The TAB-7 cases are in `src/core/commands/fretted.test.ts`.
- `src/core/commands/lyrics.property.test.ts`: random edits of the lyrics never lose a chord (LYR-3).

`npm run test:coverage` requires at least 90% of lines, statements, functions and branches of `src/core` (excluding `testing.ts`, the test support) and is part of `npm run check`.

### Writing music

The writing e2e tests use real mouse clicks. `tests/support/score-input.ts` turns a point of the staff (part, measure, time position, pitch) into screen pixels, with `pointFor` and `heads` from the test view, which stay read-only. `close()` closes the windows without the unsaved changes warning.

- `tests/e2e/rewrite-02.spec.ts` rewrites example 02 from an empty window, compares the result with the file (ids renumbered, title and subtitle left out), then undoes and redoes every gesture.
- `tests/e2e/score-input.spec.ts` checks one requirement per test.
- `tests/e2e/preview-latency.spec.ts` measures the ghost note: 95th percentile under 50 ms, also with the CPU slowed down 4 times. It is part of `npm run check`.
- `tests/e2e/write-01-guitar.spec.ts` rewrites the guitar part of example 01 with the tablature cursor: clicks on the strings, digits and technique letters, and the Am7 chord symbol with Ctrl+K and the chord dialog, 26 steps, one per gesture. It compares the result with the file, comparing the chord by shape rather than by id, and leaving out clef, MIDI program and instrument name (the example uses `treble` and program 25, the catalogue `treble8vb` and 27, and no command changes them). Then it undoes every gesture and redoes it.
- `tests/e2e/tab-input.spec.ts` checks one TAB requirement per test; `clickTab` and `typeFret` in `tests/support/score-input.ts` click on a string and type a fret.
- `tests/e2e/notation-s.spec.ts` writes the marks of NOT-22…25 and TAB-11 through the interface.

### Chords

- `tests/e2e/chords.spec.ts` checks one CHD requirement per test, plus NOT-17. `clickItem` clicks on a diagram or a progression measure, found through `items` of the test view; `launchApp` accepts a profile to reuse, to try the personal library after a restart.
- `src/core/chords/library.test.ts` goes through the whole library: every position has all the required notes and no foreign ones.

### Documents, accessibility, layout

- `tests/e2e/accessibility.spec.ts` (GEN-5) runs axe-core (WCAG 2.1 A and AA) on the start screen, a document, the properties, the song and text carets and every dialog, in both themes; it writes a chord in the grid with the keyboard only; it tries Copy as image from the keyboard and the closable panels. `tests/support/axe.ts` injects axe with `evaluate`: `@axe-core/playwright` opens a second page to finish its analysis, and Electron does not allow that. `tests/unit/contrast.test.ts` computes the contrast of the variables of both themes.
- `tests/e2e/document.spec.ts`, `block-errors.spec.ts`, `export-selection.spec.ts`, `recovery.spec.ts`, `recent.spec.ts` check DOC-1…3, 8, 10, GEN-7 and EXP-3, 6, 7, 8 (the cropped PDF). `failOnPurpose` in the test view makes a block or a panel fail; `slices()` gives pages, slices and diagrams in millimetres; printing under tests is logged in `__musicWriterPrintLog`. `tests/unit/atomic-save.test.ts` interrupts a save 100 times.
- `tests/e2e/complete-document.spec.ts` writes a document with every kind of block, saves it, reopens it from the recent files after a restart and exports it to PDF, PNG and cropped PNG.
- `tests/e2e/layout-view.spec.ts` (GEN-4, measure 4) checks that the full layout after an edit happens in the layout view and gives the same pages as one done in the window (except for VexFlow's `id`s, which must stay unique), and that after a crash of the view the next edit creates a new one. `lastLayoutWhere()` in the test view says where the layout was done.

### Playback

- `src/core/performance/perform.test.ts` (PLY-3) compares the performance of the two examples with a list written by hand: measures in playing order, times and durations as fractions, notes with pitch and velocity, cursor steps. Plus small cases for repeats, endings, triplets, ties across a repeat, transposition and capo, dynamics, hairpins, articulations, octave lines, fermatas and tempo changes, and a property test on the number of repeats. `src/audio/song.test.ts` checks the synthesizer's channels, programs and events.
- The playback e2e tests really listen to the output: `playback.listen()` in the test view hooks up a probe (`src/audio/probe.worklet.js`, loaded only under tests) that reports the exact sample where a sound starts and ends, its level and the pitch of a held tone. `tests/support/playback-documents.ts` writes short scores: claves hits separated by rests, only rests, a held A.
- `tests/sync/playback-sync.spec.ts` (PLY-2) brings the samples onto the page's clock with `getOutputTimestamp` and measures the distance between each sound and the cursor's movement: within 50 ms, at 50, 100 and 200%. It is the Playwright project `sync`, which runs on its own after `e2e` and `golden`: in the full suite its window ended up under the other tests' windows, and Chromium gives a covered window one frame per second.
- `tests/e2e/playback-stop.spec.ts` checks that after Stop, Pause, an edit and the end of the song no voice and no sound are left, even after a second.
- `tests/e2e/playback.spec.ts` checks PLY-1, 2, 4, 5 and 7: buttons, keys and menus, starting from a selection inside a repeat, cursor and scrolling, mixer, speed without pitch change (440 Hz within 1%), metronome and count-in, a bend (494 Hz instead of 440) and the note that sounds as it is written.

### Guitar Pro

`tests/unit/guitar-pro/files.ts` lists the public files (`tests/fixtures/guitar-pro/`, rebuilt by `scripts/make-guitar-pro-fixtures.ts`) and my own private ones (`private/`, outside git, because they are tabs of copyrighted songs); the tests on the private files run only where they exist. alphaTab writes only `.gp`, so the public `.gp3`, `.gp4` and `.gp5` cases need short files of your own, exported for example with TuxGuitar.

- `formats.test.ts` (GPI-1): every file imports and passes schema and rules; one for each of the five formats (only with the private files).
- `notes-match.test.ts`: for every file, every beat of every voice compared with what alphaTab reads: string, fret and duration; only the measures the report says were changed are left out. With the string numbering reversed the test fails on every file.
- `convert.test.ts` (GPI-2): `prova-completa.gp` item by item (tracks, tunings, capo, triplet, voices, ties and slurs, TAB-8 techniques, tempo, key, repeats, endings, a chord with diagram, syllables, dynamics); the `.gpx` gives the same document, except for the view of the 7-string (alphaTab's reader for format 6 does not read the staff view options, and shows it with staff and tablature).
- `report.test.ts` (GPI-3): the exact report of `semplificazioni.gp` and the text of every item in Italian and English.
- `robustness.test.ts` (GPI-4): every file cut at many points and with altered bytes, 500 random sequences after each signature (fast-check, fixed seed), other formats refused, the 50 MB limit: always an answer, never an exception.
- `engraving.test.ts`: engraving fixes that real files brought out, such as a tuplet in an instrument with staff and tablature when the tablature does not show the rhythm.
- `src/ui/import/import-client.test.ts`: the 30 s limit, a worker crash, Cancel.
- `tests/e2e/import-guitar-pro.spec.ts`: Import and Open with every file, pages drawn with no blocks in error, Save asking where; the report, Copy and reopening it from the menu; damaged and non-Guitar Pro files that leave the document as it was. `stubOpenDialog` (`tests/support/stub-dialogs.ts`) replaces the Open dialog and remembers the filters offered. The report is also covered by `accessibility.spec.ts`.

### Project and packages

- `help.spec.ts` checks the quick guide and the licences; `tests/unit/licenses-screen.test.ts` that the list of licences matches the dependencies; `tests/unit/project-files.test.ts` that version, licence, README, LEGGIMI, CONTRIBUTING, CHANGELOG, package configuration and icon agree with each other.
- `tests/package/smoke.spec.ts` tries the installed Windows package; it is run by hand after `npm run package` (`npm run package:smoke`).
- `tests/perf/edit.spec.ts` measures the times after an edit, slowing down the window and the layout view, and the longest block of the window's thread until the full layout arrives; like the other performance tests, it is not part of `npm run check`.

## 6.2 Goldens

- They compare PNGs at 150 dpi **and** a text description: systems per page, measures per system, notehead positions rounded to 0.1 mm. The description tells you what changed, the image shows you whether it looks bad.
- Images depend on the rasteriser, so they are compared only where they were approved: for now on my Windows PC (`{name}-win32.png`), never in CI (`CI` set). The text description is compared on every system. Text widths change by a few tenths of a millimetre with the screen's scale, so the tests always run at 125 %, the scale of the screen where the goldens were approved.
- `tests/support/documents.ts` and `tests/support/stub-dialogs.ts` open the examples and replace the system dialogs.
- Playwright never creates a missing golden: they are generated with `npx playwright test --project=golden --update-snapshots`, then looked at.
- **A golden is never updated to make a test pass.** Only when the change is intended, after looking at the image, with the reason in the commit.
- In every golden, two chords above the same lyrics line never overlap: the check is in `tests/golden/examples.spec.ts` and applies to future goldens too.
- Minimum cases: the two examples; 7 strings in the double view; 4 voices; piano with a slur across two systems; mixed triplets and eighths; notes with many ledger lines; a two-column song with dense chords; a barre at the 12th fret; a two-octave keyboard; drum kit; an A5 landscape page.

## 6.3 PDF and PNG

Read the produced file, don't trust the absence of errors: number and size of pages, embedded fonts, extractable text (title, verses), no extra blank page. For PNGs: size, `pHYs` density, first pixel transparent when asked for. The PDF is read with `pdfjs-dist` (Mozilla's PDF library, which runs in Node with no native dependencies; development only); EXP-5 is checked by comparing the words of the pages on screen with those of the PDF.

## 6.4 Three easy mistakes

1. **Reversed strings.** A test for every adapter with an asymmetric shape, for example Am7 = string 6 ×, 5 ○, 4 fret 2, 3 ○, 2 fret 1, 1 ○.
2. **Guitar octave.** String 1 open sounds E4 (64) and is written E5 (76).
3. **Printed page different from the screen.** Compare the editor's page with the PDF converted to an image.

## 6.5 Looking at the pages

After any change that affects the drawing, generate the PDFs of the examples, convert them to images and **look at them**: symbols colliding, slurs through notes, overlapping text, uneven spacing. Automated tests do not catch all of it.

## 6.6 Timings

`npm run test:perf` measures layout (GEN-4) and is not part of `npm run check`: method and results in [performance.md](performance.md).
