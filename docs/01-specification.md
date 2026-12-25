# 1. Specification

Version 1.0, December 2026.

## 1.1 What it is

A desktop application for Windows, macOS and Linux to write music and print it. It does four things:

1. **scores** on the staff, for one or more instruments and one or more voices;
2. **tablature** for 6- and 7-string guitar and other fretted instruments;
3. **chord diagrams** and progressions, for guitar, other string instruments and keyboard;
4. **song lyrics with chords** above the lines.

All of it can live in the same document, and every document exports to PDF and PNG.

### The guiding principle: the app invents nothing

- It writes only what the user enters. No automatic composition, harmonisation, completion, note suggestions or AI features.
- Chord positions come from a fixed library shipped with the app. The app **offers** them and the user chooses; they can always be edited, or drawn from scratch.
- The only automatic additions are the ones that belong to engraving: rests that complete a measure, ties when a note crosses the barline, beaming, accidentals implied by the key, page layout.
- If an operation changes or loses some of the user's data, the app says so first, or shows it in a report.

### Who it is for

A musician who wants a clean sheet to print or to put into another document. They know the notation they need, not necessarily notation software.

## 1.2 Reading the requirements

**M** = required in version 1.0. **S** = planned for 1.0, but could be postponed if it held up the release. Each requirement has a code, used in tests and commit messages. Octaves follow scientific pitch notation: middle C is C4 (MIDI 60).

## 1.3 Documents and blocks (DOC)

A document is a vertical sequence of **blocks** that flow over the pages: score/tablature, lyrics with chords, diagrams, progression, free text, page break.

| Code | Pr. | Requirement |
|---|---|---|
| DOC-1 | M | Create a document from one of five starting points: score, tablature, chords, song, empty. The choice only decides the initial blocks. |
| DOC-2 | M | Add, move, duplicate and delete blocks of every kind, in any order. |
| DOC-3 | M | Edit title, subtitle, composer, lyricist, arranger and copyright. Empty fields take no space on the page. |
| DOC-4 | M | Set paper size (A4, A5, Letter, custom), orientation, margins, staff size, text size, page numbers. |
| DOC-5 | M | Always see the pages as they will be printed, with zoom from 25% to 400%, fit to width and fit to page. |
| DOC-6 | M | Save and reopen `.mwr` files without losing data. Saving is atomic: an interruption never damages the previous file. |
| DOC-7 | M | Undo and redo at least 200 operations, on every kind of block. One user gesture is one step. |
| DOC-8 | M | An automatic recovery copy every 30 seconds when there are changes; after a crash the app offers to restore it. |
| DOC-9 | M | Warn on close if there are unsaved changes. |
| DOC-10 | M | A list of the last 10 files; opening by double-click from the operating system. |
| DOC-11 | S | Open several documents, each in its own window. |

## 1.4 Scores (NOT)

| Code | Pr. | Requirement |
|---|---|---|
| NOT-1 | M | Add, remove, reorder and rename instruments. Initial list: voice, piano, classical/acoustic/electric guitar with 6 and 7 strings, 4- and 5-string bass, ukulele, mandolin, banjo, violin, viola, cello, double bass, flute, oboe, clarinet in B♭, bassoon, alto and tenor sax, trumpet in B♭, horn in F, trombone, tuba, drum kit. |
| NOT-2 | M | Up to 4 voices per staff, with opposite stems. Piano and similar instruments on two staves with a brace. |
| NOT-3 | M | Enter notes and rests by **clicking on the staff**, after choosing the duration in the palette. A preview follows the pointer and shows exactly the note that will be written. |
| NOT-4 | M | Durations from whole note to sixty-fourth, with one or two dots; matching rests. |
| NOT-5 | M | Chords: a click on an existing event, with the same duration selected, adds the note. |
| NOT-6 | M | Accidentals: flat, sharp, natural, double flat, double sharp, courtesy accidental. The ones implied by the key are handled by the app. |
| NOT-7 | M | Triplets and other tuplets (2 to 13 notes in the time of n). |
| NOT-8 | M | Ties and slurs, also across systems and pages. |
| NOT-9 | M | Treble, treble 8vb, bass, alto, tenor and percussion clefs; changes at any point. |
| NOT-10 | M | Key and time signatures, changeable at any measure. Pickup measures. Common time and cut time. |
| NOT-11 | M | Insert, append and delete measures. |
| NOT-12 | M | Repeats with a number of times, endings (1st, 2nd time), double barline, final barline. |
| NOT-13 | M | Dynamics (*ppp* to *fff*, *sfz*, *fp*), crescendo and diminuendo. |
| NOT-14 | M | Articulations: staccato, staccatissimo, tenuto, accent, marcato, fermata. |
| NOT-15 | M | Tempo marks (text and/or metronome), rehearsal marks, free text above or below the staff. |
| NOT-16 | M | Lyrics under the notes: several verses, hyphenated syllables, extender lines. |
| NOT-17 | M | Chord symbols above the staff, with or without a diagram. |
| NOT-18 | M | Select a note, an event, a range of measures; copy, cut, paste, delete. Measures always stay complete. |
| NOT-19 | M | Change pitch by dragging vertically or with the arrow keys; change duration from the palette. |
| NOT-20 | M | Transposing instruments: show the transposed part or concert pitch. |
| NOT-21 | M | Force a system or page break after a measure. |
| NOT-22 | S | Acciaccaturas and appoggiaturas; trill, mordent, turn, tremolo; octave up and down; pedal; up-bow and down-bow; arpeggio. |
| NOT-23 | S | Segno, Coda, Fine, Da Capo, Dal Segno. |
| NOT-24 | S | Drum kit with a standard map of noteheads and positions. |
| NOT-25 | S | Choose which instruments to show and export, to make single parts. |

**Main acceptance criteria**

- *NOT-3.* Given an empty 4/4 measure in treble clef, with the quarter note chosen, a click on the second line at the start of the measure writes a quarter-note G4, followed by the rests that complete the measure.
- *NOT-3.* In D major, a click on the top line (F) writes an F♯, with no sign in front of it.
- *NOT-4.* A half note entered on the last beat of a 4/4 measure becomes two quarter notes tied across the barline. If it is the last measure, the app adds one.
- *NOT-18.* After any operation, `checkDocument` reports no problems.

## 1.5 Tablature (TAB)

| Code | Pr. | Requirement |
|---|---|---|
| TAB-1 | M | 6- and 7-string tablature; every instrument from 3 to 10 strings is supported. The highest string is at the top. |
| TAB-2 | M | **Mixed mouse and keyboard** entry: click on a string at a point in time, then type the fret number. Two digits typed within 800 ms make one number (1 and 2 → 12). |
| TAB-3 | M | Frets from 0 to the instrument's last fret. An invalid number is not written and the cursor shows it. |
| TAB-4 | M | ↑ ↓ change string, ← → change position in time. Delete removes the note. |
| TAB-5 | M | Show tablature only, staff only, or both. Staff and tablature are two views of the same data: a change in one appears at once in the other. |
| TAB-6 | M | Tunings: standard, Drop D, half step down, DADGAD, Open G, Open D; 7-string standard (B) and Drop A; custom. Movable capo. |
| TAB-7 | M | When changing the tuning, the user chooses whether to keep the frets (the pitches change) or the pitches (the frets change, where possible). The app lists the notes that can no longer be played before going on. |
| TAB-8 | M | Hammer-on and pull-off, slide, bend (also with release and pre-bend), vibrato, palm mute, dead note (X), ghost note, natural and artificial harmonics, let ring. |
| TAB-9 | M | In the tablature-only view, the rhythm (stems and flags under the numbers) can be shown or hidden. |
| TAB-10 | M | When a note is entered on the staff of a fretted instrument, the app puts it on the free string with the lowest fret. The user can move it to another string with the same pitch. |
| TAB-11 | S | Down and up pick strokes. |

**Main acceptance criteria**

- *TAB-2.* Click on the 5th string at the first beat and type `1` `2`: 12 appears on the 5th string. The sounding pitch is A3 (MIDI 57); in the double view the staff shows A4, because guitar is written an octave higher.
- *TAB-5.* Changing the fret from 12 to 10, the staff shows the note a whole step lower.
- *TAB-1.* With 7 strings, fret 0 on the 7th string sounds B1 (MIDI 35).

## 1.6 Chords and progressions (CHD)

| Code | Pr. | Requirement |
|---|---|---|
| CHD-1 | M | A chord box, the neck seen from above: strings, frets, black dots where to press, × for strings not played, ○ for open strings, the number of the first fret when it does not start at the nut. |
| CHD-2 | M | Draw the diagram by clicking: a click on a crossing adds or removes a dot, a click above a string toggles open / not played, a horizontal drag makes a barre. |
| CHD-3 | M | Optional fingering (1–4, T). Vertical or horizontal orientation. Three sizes. |
| CHD-4 | M | Instruments: 6- and 7-string guitar, 4- and 5-string bass, ukulele, mandolin, banjo, and any custom tuning from 3 to 10 strings. |
| CHD-5 | M | Keyboard format: a stretch of keyboard with the keys to press highlighted. |
| CHD-6 | M | When a symbol is typed (for example Am7) the app offers the library positions for that instrument. It enters one only when the user picks it. If there are none, it opens the empty grid. |
| CHD-7 | M | Save your own positions in a personal library, reusable in other documents. They come before the bundled ones. |
| CHD-8 | M | **Diagrams** block: a grid of chords with name, caption and a chosen number of columns. |
| CHD-9 | M | **Progression** block: measures with one or more chords, repeats, section labels, N.C., optional diagrams. |
| CHD-10 | M | Accepted chord spellings: `C`, `Cm`, `C-`, `C7`, `Cmaj7`, `CΔ`, `C7M`, `Cm7b5`, `Cø`, `Cdim`, `C°`, `Caug`, `C+`, `Csus4`, `Cadd9`, `C/G`, and Italian names (`Do`, `Lam7`). A symbol that is not recognised stays as written, without errors. |
| CHD-11 | M | A preference to show note names in international (A, B, C) or Italian (La, Si, Do) notation. The file keeps the text the user typed. |

The bundled library covers 6-string guitar and ukulele. For 7-string guitar the app offers the 6-string shapes with the seventh string not played. For keyboard it offers root position and inversions, worked out from the notes of the chord. Other instruments start from the empty grid and the personal library: that is deliberate, because there is no verified source I could include.

**Acceptance criterion, CHD-1.** The diagram of open Am7 shows, from the low string to the high one: ×, ○, fret 2, ○, fret 1, ○.

## 1.7 Lyrics with chords (LYR)

| Code | Pr. | Requirement |
|---|---|---|
| LYR-1 | M | Write the lyrics as in an ordinary editor: Enter makes a new line, paste accepts several lines. |
| LYR-2 | M | Clicking in the space above a line opens a field at that point: type the chord, Enter confirms. Tab moves to the start of the next word. |
| LYR-3 | M | Each chord is anchored to a **character**. If the text before it changes, the chord moves with its syllable. If the character is deleted, the chord moves to the next character: it never disappears by itself. |
| LYR-4 | M | Drag a chord along the line, snapping to characters. |
| LYR-5 | M | Chords past the end of the text and on empty lines (intros, instrumentals). |
| LYR-6 | M | If two chords next to each other would overlap, the text between them widens just enough. The anchoring does not change. |
| LYR-7 | M | Sections with a label (Verse, Chorus, Bridge or free text), highlighted in print and never separated from their first line. |
| LYR-8 | M | One or two columns. A line that is too long wraps between two words, together with its chords. |
| LYR-9 | M | At the top of the block, if wanted, the diagrams of the chords used, each once, in order of appearance. |

**Acceptance criterion, LYR-3.** With `D` above the "v" of "Il vento", typing "freddo " after "Il " leaves the chord above the "v" of "vento".

## 1.8 Export and print (EXP)

| Code | Pr. | Requirement |
|---|---|---|
| EXP-1 | M | Vector PDF with embedded fonts, exact physical size and selectable text. |
| EXP-2 | M | PNG of whole pages at 150, 300 or 600 dpi, one or all; several pages give numbered files. |
| EXP-3 | M | **Cropped** PNG of the selection: a block, some systems or a single diagram, with an adjustable margin. It is meant for putting music into other documents. |
| EXP-4 | M | White or transparent background for PNGs. |
| EXP-5 | M | PDF and PNG reproduce the page on screen exactly, without cursor, selection or grids. |
| EXP-6 | M | Direct printing through the system dialog. |
| EXP-7 | M | Copy the selection to the clipboard as an image. |
| EXP-8 | S | Cropped PDF of the selection. |

## 1.9 Playback (PLY)

| Code | Pr. | Requirement |
|---|---|---|
| PLY-1 | M | Play score/tablature blocks, from the start or from the selection; pause and stop. |
| PLY-2 | M | A cursor on the page that follows the music, with automatic scrolling. |
| PLY-3 | M | Respect tempo, repeats, endings, ties, tuplets, dynamics, transposition, capo. |
| PLY-4 | M | Volume, mute and solo for each instrument; speed from 25% to 200% without changing pitch. |
| PLY-5 | M | Metronome and count-in, both optional. |
| PLY-6 | S | Bends, slides, vibrato and palm mute sound recognisable; jumps (Da Capo, Coda). |
| PLY-7 | S | Play the note when it is entered; can be turned off. |

Sound is there to check what you wrote: realism is not a goal. Lyrics, diagrams and progressions are not played.

## 1.10 Guitar Pro import (GPI)

| Code | Pr. | Requirement |
|---|---|---|
| GPI-1 | M | Open `.gp3`, `.gp4`, `.gp5`, `.gpx` and `.gp` files and turn them into a new, editable document. |
| GPI-2 | M | Import: tracks, tunings, capo, notes, rests, tuplets, voices, ties and slurs, the techniques of TAB-8, tempo, key, repeats, endings, chords with diagrams, lyrics, dynamics. |
| GPI-3 | M | Show a report of what was not imported or was simplified, with instrument and measure. |
| GPI-4 | M | A damaged or unsupported file gives an understandable message; the open document does not change. |

Exporting to Guitar Pro is not planned.

## 1.11 General requirements (GEN)

| Code | Pr. | Requirement |
|---|---|---|
| GEN-1 | M | Interface in Italian and English, following the system language and changeable. No text written in the code. |
| GEN-2 | M | Works fully offline. No telemetry, no account, no network requests. |
| GEN-3 | M | Entry preview within 50 ms of a mouse movement. |
| GEN-4 | M | After a change, the page is updated within 300 ms for 40 measures × 4 staves and within 1 s for 120 measures × 4 staves, on a mid-range laptop. The interface does not freeze in the meantime. |
| GEN-5 | M | Every command reachable from the keyboard or a menu; visible focus; WCAG AA contrast; accessible names on controls. |
| GEN-6 | M | Light and dark theme for the interface. The page stays white. |
| GEN-7 | M | No error may lose the user's work: a block that cannot be drawn shows a box with the reason, and the rest of the document stays usable. |
| GEN-8 | M | Installable packages: Windows (NSIS), macOS (DMG, Intel and Apple Silicon), Linux (AppImage and deb). |

## 1.12 Not in version 1.0

These are out of scope for 1.0:

- MusicXML and MIDI import and export; MIDI keyboards;
- note entry by letter name (A–G) from the keyboard, and text formats;
- automatic transposition of pieces and songs, chord recognition from notes;
- early notation, microtones, historical tablatures;
- collaboration, cloud, web or mobile versions, plugins;
- any generative feature.

MusicXML is the first candidate for the next version.
