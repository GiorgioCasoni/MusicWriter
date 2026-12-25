# Getting started

This guide walks you through your first document in Music Writer: a score, a guitar tab, some chords and a song, and how to print or export them. It takes about fifteen minutes. If you have not installed the app yet, see [installation.md](installation.md).

Shortcuts are written for Windows and Linux. On macOS use `Cmd` wherever you see `Ctrl`.

## 1. The window

When the app starts with no document open, it shows the start screen. Its five buttons are the starting points of a new document:

| Starting point | What you get |
|---|---|
| **Score** | a score; you choose the instruments first |
| **Tablature** | a six-string guitar part, with the rhythm under the numbers |
| **Chords** | a block of chord diagrams and a chord progression |
| **Song** | lyrics with chords above them |
| **Empty** | nothing: you add the blocks yourself |

The choice only decides what the document starts with. Anything can be added later, and a single document can hold all of them.

Once a document is open, the window has three parts:

- **in the middle, the pages**, exactly as they will be printed. You write directly on them;
- **on the left, the document panel**: the list of the blocks (scores, songs, diagrams, progressions, texts, page breaks) and, inside a score, its instruments. "+ Block" adds a new block after the chosen one;
- **on the right, the properties panel**: everything that can be changed about what you selected.

The toolbar at the top changes with what you are working on. The status bar at the bottom shows the page, the measure, whether the document is saved, and the last message from the app. When something cannot be done, the reason appears there.

Both side panels can be closed from the **View** menu (`Ctrl+Shift+1` and `Ctrl+Shift+2`) to give the pages more room. The View menu also has the zoom, the light and dark theme and the interface language (English or Italian).

## 2. Title and page

Click the title area at the top of the first page, or choose **File → Document properties**. The properties panel shows the title, subtitle, composer, lyricist, arranger and copyright. Empty fields take no space on the page. Below them are the page settings: paper size (A4, A5, Letter or custom), orientation, margins, staff size, text size and page numbers.

## 3. Writing notes on a staff

Start from **Score**, choose an instrument (for example Piano or Voice) and confirm.

1. Choose a duration in the toolbar, for example the quarter note. This switches to **Write** mode (`N`).
2. Move the mouse over the staff. A grey **ghost note** follows the pointer and shows exactly what will be written; a label gives its name, such as "F♯5".
3. Click: the note is written, and the rest of the measure fills up with rests. The duration stays chosen, so you can keep clicking.
4. To make a chord, click on an existing note with the same duration at another pitch. Clicking a note that is already there removes it.

The ghost note turns red when a click would not be accepted; click anyway and the status bar tells you why.

Next to the durations in the toolbar are the dot, the rest, accidentals, tuplets, grace notes and the voices (1–4). Accidentals and tuplets apply to the next click only; the duration, dot and voice stay chosen until you change them.

If a note is too long for the space left in the measure, it is split and tied across the barline. If that happens in the last measure, a new measure is added.

### Selecting and editing

Press `Esc` for **Select** mode.

- Click a notehead to select the note; click an empty spot of the staff to select the measure. `Shift+click` extends the selection.
- The arrow keys `↑ ↓` move the selected note by a step, `Ctrl+↑ ↓` by an octave, `Alt+↑ ↓` by a semitone. You can also drag a notehead up or down.
- Choosing a duration in the toolbar changes the duration of the selected notes.
- `Delete` turns the selection into rests.
- `Ctrl+Z` undoes, `Ctrl+Shift+Z` redoes. Every gesture is one undo step.

With a note or a measure selected, the **properties panel** shows what you can add or change: dynamics, articulations, ornaments, text above or below, clef changes, time and key signatures, pickup measures, tempo marks, rehearsal marks, repeats and endings, D.C., D.S., Coda and Fine, system and page breaks. Ties, slurs and hairpins have buttons in the toolbar and keys: `T`, `S`, `<` and `>`.

### Lyrics under the notes

Select a note and press `Ctrl+L`. A field opens under it: type the syllable, then `Space` to go to the next note, `-` for a hyphen between syllables, `_` for an extender line.

### Instruments

The instruments of a score are listed under it in the document panel, where they can be added ("+ Instrument"), renamed, reordered and removed. The checkbox next to each one hides it from the pages and the exports without deleting it: this is how you make the single parts of a full score.

## 4. Writing guitar tablature

Start from **Tablature**, or add a guitar to a score.

1. Click a string of the tablature at the point in time you want. A rectangular cursor appears there.
2. Type the fret number. Two digits typed quickly one after the other (for example `1` then `2`) make one number, 12.
3. `↑ ↓` move to another string, so you can build a chord on the same beat; `← →` move in time. At the end of the last measure, `→` adds a new measure.
4. The duration comes from the toolbar, or from `+` (shorter) and `-` (longer), since the digit keys are taken by the frets.
5. `Delete` removes the note under the cursor; `Esc` removes the cursor.

Techniques apply to the note under the cursor, with a letter or with the buttons in the toolbar:

| Key | Technique |
|---|---|
| `H` | hammer-on or pull-off to the next note on the same string |
| `S` | slide |
| `B` | bend (type and amount in the properties) |
| `V` | vibrato |
| `P` | palm mute |
| `L` | let ring |
| `X` | dead note |
| `G` | ghost note |
| `A` | harmonic (natural, artificial, none) |
| `T` | tie |

Staff and tablature are two views of the same notes: what you write in one appears at once in the other. When you write a note on the staff of a guitar, the app puts it on the free string with the lowest fret; `Alt+↑ ↓` moves it to another string.

In the properties of a guitar part you choose the view (staff and tablature, tablature only, staff only), whether to show the rhythm under the numbers, and **Tuning and capo…**. When you change the tuning, you decide whether to keep the pitches or the frets, and the app lists any note that could no longer be played before applying the change.

## 5. Chords and diagrams

### A chord symbol above the staff

Select a note and press `Ctrl+K` (or **Insert → Chord…**). Type the chord name, for example `Am7`. You can also use Italian names such as `Lam7`.

The dialog shows "Mine" (your own saved positions) and the library's positions for that chord, six per page. Click one to choose it, or draw your own on the large grid:

- click a crossing of string and fret to add or remove a dot;
- click above a string to switch between open (○) and not played (×);
- drag along a fret to make a barre.

**Insert** writes the chord. Nothing is chosen for you: if you only want the name without a diagram, choose "Name only". "Save to mine" keeps a position in your personal library for other documents.

### Diagrams and progressions

"+ Block" → **Chord diagrams** adds a grid of chord boxes; "Add diagram…" in its properties opens the same chord dialog. The properties also set the number of diagrams per row, their size, orientation and fingering.

"+ Block" → **Chord progression** adds measures of chords. Double-click a measure (or press `Enter`) and type the chords separated by spaces, `N.C.` for no chord; `Tab` moves to the next measure. Section labels, repeats and endings are in the properties of the measure.

Correcting a diagram that is used in several places corrects it everywhere; the dialog tells you how many places use it.

## 6. Songs: lyrics with chords

Start from **Song**, or "+ Block" → **Song**.

- Type the lyrics as in any text editor. `Enter` starts a new line, and you can paste several lines at once.
- Move the mouse just above a line: a `+` appears over the nearest letter. Click it, type the chord, press `Enter`. With the caret in the text, `Ctrl+K` does the same.
- In the chord field, `Tab` and `Shift+Tab` jump to the next or previous word.
- A chord can be dragged along the line, or moved one letter at a time with `← →` after clicking it.

Chords are attached to a letter, not to a position on the page: if you edit the words before a chord, it moves with its syllable. Deleting text never deletes a chord; it moves to the next letter. To remove chords on purpose, select the text and choose **Edit → Remove the chords of the selection**, or click a chord and press `Delete`.

`Ctrl+Enter` (or the **Section** button) starts a section at the current line: Verse, Chorus, Bridge or a label of your own. The song's properties set one or two columns and can show the diagrams of the chords used at the top of the song.

## 7. Playing it back

- `Space` plays and pauses, `Shift+Space` stops. The same commands are in the **Play** menu and in the toolbar.
- Playback starts from the selected note or measure, or from the beginning. A line on the page follows the music, and the view scrolls with it.
- The toolbar sets the speed (25% to 200%, without changing the pitch), the metronome and the count-in.
- In the properties of a score, the mixer sets volume, mute and solo for each instrument.
- Each note sounds briefly as you write it. **Play → Sound Inserted Notes On or Off** turns that off.

The sound is there to check what you wrote, not to sound realistic. Songs, diagrams and progressions are not played.

## 8. Saving, exporting and printing

- `Ctrl+S` saves the document as a `.mwr` file; **File → Open recent** lists the last ten. A double-click on a `.mwr` file opens it in the app.
- The app keeps a recovery copy of unsaved changes. If it closes unexpectedly, it offers to restore your work the next time it starts.
- `Ctrl+E` (**File → Export…**) saves all the pages, one page or just the selection, as **PDF** or **PNG**. PNGs can be 150, 300 or 600 dpi, on a white or transparent background.
- To put a bit of music into a Word document or a presentation, select it (some notes, a block, a diagram, a few lines of a song) and either export the selection or use **Edit → Copy as image** (`Ctrl+Shift+C`), then paste.
- `Ctrl+P` (**File → Print…**) prints through the system dialog.

What you see on the page is exactly what ends up in the PDF, the image or on paper.

## 9. Opening Guitar Pro files

**File → Import Guitar Pro…** (`Ctrl+Shift+O`) opens `.gp3`, `.gp4`, `.gp5`, `.gpx` and `.gp` files as a new document. If something in the file could not be brought over exactly, a report lists it by instrument and measure; you can reopen it from **File → Import report**. Save the result as a `.mwr` file to keep it.

## 10. Where to go from here

- **Help → Quick Guide** (`F1`) has a short summary of all of this inside the app.
- Every command is in a menu, and the menus show its shortcut.
- The two example documents in the [`examples/`](../examples/) folder of the repository show most of what the app can do: open them with **File → Open…**.
- The complete list of shortcuts is in [§ 2.7 of the interface document](02-interface.md#27-keyboard-shortcuts).
