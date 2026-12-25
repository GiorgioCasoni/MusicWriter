# 2. Interface

## 2.1 The window

```
┌──────────────────────────────────────────────────────────────────────────┐
│ File  Edit  Insert  View  Play  Help                                     │
├──────────────────────────────────────────────────────────────────────────┤
│ ↶ ↷ │ ▶ ■ 100% Metronome Count-in │ [context tools]            │ 100% ▾  │
├────────────┬───────────────────────────────────────────┬─────────────────┤
│ DOCUMENT   │                                           │ PROPERTIES      │
│ ▸ Title    │        ┌───────────────────────┐          │                 │
│ ▸ Chords   │        │                       │          │ of the selected │
│ ▾ Score    │        │   the real page,      │          │ element         │
│    Voice   │        │   edited directly     │          │                 │
│    Guitar  │        │                       │          │                 │
│ ▸ Song     │        │                       │          │                 │
│ + Block    │        └───────────────────────┘          │                 │
├────────────┴───────────────────────────────────────────┴─────────────────┤
│ Page 1 of 3 · Measure 5 · Guitar · String 2           Saved              │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Centre:** the real pages. You edit right there, not in a separate editor.
- **Left:** the list of all the blocks, in document order, and, inside a score, its instruments. A free text block is shown by its first words. A click chooses the block; it moves by dragging, with its arrows or with Alt+↑/↓ on its name; it is duplicated with its button or with Edit → Duplicate block (Ctrl+D); ✕ removes it (Undo brings it back). The checkbox next to each instrument shows or hides it: a hidden instrument is neither drawn nor exported but stays in the document, so single parts can be made from a full score. The last visible instrument cannot be hidden (NOT-25). "+ Block" adds, after the current block, a score (with a choice of instruments), a song, diagrams, a progression, a text or a page break. The panel can be closed.
- **Playback (PLY-1…5):** in the toolbar, ▶ (Play/Pause), ■ (Stop), the speed in percent (25–200, a number field), the metronome and the count-in, which toggle on and off; the same commands are in the Play menu. Play plays the score of the selection or of the cursor, otherwise the chosen one, otherwise the first one, starting from the selected note or measure. During playback a vertical line in the accent colour, as tall as the system, follows the music and the view scrolls with it. The score properties have the mixer: volume, mute and solo for each instrument. Speed, metronome and count-in are remembered between sessions; the mixer belongs to the window and is not saved in the document. Any edit stops playback. Playback follows the jumps (D.C., D.S., Fine, Coda) and makes bends, slides, vibrato and palm mute audible (PLY-6). A note written with the mouse or with the tablature keyboard sounds at once, for a little over half a second, at its instrument's volume; Play → "Sound Inserted Notes On or Off" turns it off and on again, and the choice is remembered (PLY-7).
- **Top bar:** changes with the context. With a score it shows durations, accidentals and marks; with a song, sections and columns; with a diagram, fingering and barre.
- **Right:** properties of the selected element. At the top of the block list, "Title and page" shows the document properties: title, subtitle, composer, lyricist, arranger, copyright, and the page (A4, A5, Letter or a custom size in mm, orientation, margins, staff, text, page numbers). It can also be reached from File → Document properties and with a click on the page header. Each field changes the document when you leave it; a value out of range is refused with a message. The panel can be closed.
- **Minimum window size:** 1024 × 700. Below 1280 px the right panel starts closed. View → Document panel (Ctrl+Shift+1) and Properties panel (Ctrl+Shift+2) close and reopen the two panels; the pages take their space.
- **Accessibility (GEN-5):** every control has an accessible name and visible focus (an outline in the accent colour); the colours of both themes meet AA contrast; the page area is in the Tab order and scrolls with the arrow keys. Every command is in a menu or has a key.

**Several windows (DOC-11).** Each window has its own document and the title "name – Music Writer". Open, Import, recent files and files opened from the system use the active window if its document has no unsaved changes; otherwise they open a new window, and the modified document stays as it was, with no questions asked. New stays in the active window; File → New window (Ctrl+Shift+N) opens an empty one. Closing a window closes only that one (with the warning if it has changes); menus act on the active window.

With no document, the centre shows the start screen: the five starting points of DOC-1 (score, tablature, chords, song, empty), "Open…" and the recent files. File → New (Ctrl+N) shows the same choices in a dialog over the document; Esc closes it without changing anything. While a modal dialog is open the page keys do nothing. The status bar shows the document name, the page, the mode, "Modified" or "Saved", and the last message.

The look is plain on purpose: the page is what matters, the interface uses neutral tones and a single accent colour for selection, cursor and active state. The music icons are Bravura glyphs, so they match what gets written.

## 2.2 Modes

Scores have just two modes, always visible in the toolbar:

- **Select** (Esc): click to select, drag to move or to select an area.
- **Write** (N): a click inserts. Choosing a duration also switches to it.

Other blocks have no modes: you click and type.

## 2.3 Writing on a staff (mouse)

1. Choose a duration in the palette; dot, rest, tuplet and accidental are toggles next to it.
2. Moving the mouse over the staff shows a **ghost note** snapped to the line or space and to the nearest event or time position. A label gives its name, for example "F♯5".
3. Click: the note is written. The duration stays selected for the next one.
4. A click on an existing event of the same duration adds the note to the chord. A click on a note already there at the same pitch removes it.
5. If the duration is different, the new event **replaces** the ones it covers; whatever time is left uncovered becomes a rest.
6. The available time positions are the starts of the existing events plus, inside rests and long notes, a grid equal to the chosen duration.

The ghost note does not go through the layout engine: it is a layer drawn over the page (GEN-3).

Details:
- Accidental, courtesy accidental and tuplet apply to a single click; duration, dots, rest and voice stay chosen. Otherwise, after one F♯, every following note would come out sharp without you noticing.
- A tuplet has a ratio chosen from a list: 2:3, 3:2, 4:3, 5:4, 6:4, 7:4, 8:6, 9:8, 10:8, 11:8, 12:8, 13:8. The first click creates the group; clicks inside the group fill its positions.
- If a click would not be accepted, the ghost note turns red, and the click shows the reason in the status bar.
- On the drum kit the label gives the name of the sound, for example "Snare".
- The voice is chosen with the buttons 1–4. Writing in a voice that does not exist yet creates it, filled with spaces.
- **Grace notes (NOT-22).** The acciaccatura and appoggiatura buttons in the palette stay on until they are turned off. With one of them on, a click on a written note adds a grace note at the pitch of the click; a second click at the same pitch removes it. Grace notes take no time. On guitar the app chooses string and fret as for ordinary notes. The drum kit has no grace notes.
- **Drum kit (NOT-24).** Each line and space is a sound of the drum map; a click writes that sound.

### Selecting and editing

In **Select** mode:
- a click on a notehead selects the note and its event; Shift+click extends the selection to events of the same voice;
- a click on an empty spot of the staff selects the measure; Shift+click extends to the neighbouring measures and staves;
- a vertical drag on a notehead changes its pitch by steps, as a single undo step;
- a drag on an empty spot selects every measure the rectangle touches.

With events selected, a duration in the palette changes their duration. The "‿", "⌒", "<" and ">" buttons add a tie, a slur, a crescendo and a diminuendo. The Insert menu also adds octave up (8va), octave down (8vb) and pedal on the same events.

The properties panel shows, depending on the selection:
- **the note or events:** dynamic, articulations, down-bow and up-bow (on guitar and bass they are called down and up pick strokes, TAB-11), ornament (trill, mordent, lower mordent, turn, tremolo), arpeggio and strum, text above or below, clef change, courtesy accidental, side and removal of slurs and hairpins, verse and lyrics;
- **the measure:** insert before, append at the end, delete, time signature and symbol, key and mode, pickup, tempo mark (a text, the metronome or both: the "Metronome mark" checkbox can only be turned off when there is a text), rehearsal mark, repeats and number of times, endings, jumps (Segno, Coda, Fine, "To Coda", D.C. and D.S. with their variants, NOT-23), barline, break;
- **the instrument:** name and short name;
- **the score:** concert pitch, measure numbers.

Text fields change the document on Enter or when you leave the field: one undo step.

Lyrics are typed in a field that appears under the selected note (Ctrl+L or "Lyrics"). In that field Space moves to the next note, `-` writes a hyphen, `_` an extender line.

## 2.4 Writing tablature (mouse and keyboard)

1. Click on a string: a rectangular **cursor** appears on that string, at that point in time. It shows the number already there, if any.
2. Type the fret. The number appears at once. A second digit within 800 ms completes the number.
3. The cursor stays where it is, so you can build a chord with ↑ and ↓. → moves to the next event; at the end of the voice it makes room in the next measure.
4. The duration is chosen from the palette or with `+` (shorter) and `-` (longer), because the digits are the frets.
5. Techniques apply to the note under the cursor: `H` hammer-on/pull-off to the next note on the same string, `S` slide, `B` bend, `V` vibrato, `P` palm mute, `X` dead note, `L` let ring.

Details:
- A click on a string, on the line or on a number, places the cursor in both modes. Esc removes it; so does a click on the staff or outside the lines. The status bar shows "String n".
- The cursor stops at the start of each event and, inside rests and spaces, on a grid equal to the palette duration. It never lands in the middle of a note.
- A fret typed on an event that already has notes adds the note on that string, or changes its fret; the event keeps its duration. Elsewhere, a new event of the palette duration is written.
- Two digits make one number only if they are typed at the same spot within 800 ms. They become a single undo step. If the number is past the last fret (with a capo, counted from the capo) it is not written: the cursor turns red and the status bar says which fret is the highest.
- The cursor shows the typed number immediately, before the page is laid out again.
- → after the last position of the last measure adds an empty measure, in a single undo step.
- The selection follows the cursor: the properties panel shows the note under the cursor.
- Besides the letters above: `G` ghost note; `A` harmonic, cycling natural → artificial → none; `T` tie. `B` writes a whole-step bend; type (bend, bend and release, pre-bend) and amount are changed in the properties.
- `P` and `L` pressed on the event right after a palm mute or let ring extend it; on an event already inside one they shorten it, or split it in two. Two lines that touch are joined.
- The technique letters work only with the cursor. Without the cursor, `S` is still the slur.
- Alt+↑ ↓ move the note to the string above or below that can play it and is free; tied notes follow it, and so does the cursor. The note properties also list the possible strings.
- The techniques also have buttons in the toolbar, visible while the cursor is shown.

**Fretted instrument properties:** view (staff and tablature, tablature only, staff only), "Show the rhythm under the numbers" (tablature only), "Tuning and capo…".

**Tuning and capo** (TAB-6, TAB-7): a dialog with the standard tunings for that number of strings, a custom one (one note per string; the lowest string can be added or removed, from 3 to 10), the capo from 0 to 12, and the choice of what stays the same: *the pitches* (the default) or *the frets*. Before applying, the dialog lists the notes that could no longer be played (part, measure, string, fret, note) and the hammer-ons or slides that would be lost; the button says how many notes it removes. It applies to every part that uses the instrument.

## 2.5 Chords

The chord dialog opens from a chord symbol, from a diagram or from Insert → Chord:

```
┌ Chord ──────────────────────────────────┐
│ Name [ Am7            ]   Guitar ▾      │
│                                         │
│ Mine        [▦]                         │
│ Library     [▦] [▦] [▦] [▦]  ‹ 1/3 ›    │
│                                         │
│   large editable grid                   │
│   click = dot · above = ○/× ·           │
│   drag = barre                          │
│                                         │
│ ☐ Fingering      [Save to mine]         │
│                    [Cancel] [Insert]    │
└─────────────────────────────────────────┘
```

The library offers, it does not preselect: "Insert" stays disabled until you pick or draw a position, or choose "Name only".

- **Where it opens.** Ctrl+K or Insert → Chord with a note selected (NOT-17); "Add diagram…" in the properties of a diagrams block; a double click on a diagram or on a chord symbol above the staff; "Diagram…" next to a chord of a progression.
- **Instrument.** The list offers the fretted instruments of the document, the standard tunings (6- and 7-string guitar, 4- and 5-string bass, ukulele, mandolin, banjo), a custom tuning from 3 to 10 strings, and the keyboard. It starts from the instrument of the part, or the last one used.
- **Suggestions.** "Mine" first, then the library, six per page. One of your own positions is removed with the × next to it.
- **Grid.** Always vertical, lowest string on the left. A click on a crossing adds or removes the dot, a click above the string toggles ○ and ×, dragging along a fret makes the barre. Next to it: first fret, visible frets, "Fit to the dots", and the "Fingering" checkbox with one finger per string under the grid.
- **Keyboard.** A click on a key presses or releases it; first octave and number of octaves (1–4).
- **Corrections.** A shape is stored once in the document and every diagram, symbol and progression chord that uses it points to it. If the shape is used elsewhere, the dialog says "This diagram is used in N places" and the correction applies everywhere. Choosing a different chord instead creates a new shape just for that spot.

**Diagrams and progression blocks** (CHD-8, CHD-9). They are added with "+ Block" under the document list; in the list they are chosen and removed. On the page, a click chooses a diagram or a measure, Delete removes it.
- Diagram properties: diagrams per row, size, orientation, fingering; for the chosen diagram, caption, "Edit…", move, remove.
- Progression: a double click or Enter on a measure opens a field on the page where the chords are typed separated by spaces, "N.C." for no chord; Enter writes, Tab moves to the next measure, Esc closes. Properties: measures per row, time signature, show diagrams, add measure; for the chosen measure, the beats of each chord, its diagram, section label, start and end of repeat, endings, move, insert before, remove.

**Note names** (CHD-11): View → Note names → as the interface language, international (C D E), Italian (Do Re Mi). It changes the names in the interface and the chord symbols on the page and in exports, not the file.

## 2.6 Songs

- The text is edited on the page with the usual caret, selection, copy and paste.
- Hovering over a line shows a `+` in the chord space, snapped to the nearest character. Click: a text field, type the chord, Enter.
- In the chord field, Tab and Shift+Tab move to the next or previous word.
- A selected chord moves one character with ← →, is edited with Enter and deleted with Delete; it can be dragged along the line or onto another line, snapping to characters.
- The caret is drawn on the page; keystrokes go to a hidden field, so accented letters, emoji and paste work as anywhere else. Double click: the word. Shift+click or drag: selection.
- Deleting text never removes chords: they move to the next character, even if all the text goes. Edit → "Remove the chords of the selection" removes them on purpose; so does Delete on a chosen chord, or emptying its field.
- Ctrl+Enter or the "Section" button in the toolbar start a section at the caret's line. Label, joining and moving of the section, columns and diagrams at the top are in the properties, together with the list of chords that have no diagram and their "Choose…".
- "+ Block" → Song adds an empty song.

With two columns the left column fills first, then the right, 8 mm apart. When the rest of the song fits on the page, the split is the one that makes the taller column as short as possible, so the last page is balanced.

### Chord grid from the keyboard

The grid of the chord dialog is a single element in the Tab order, with a drawn cursor: the arrow keys move between strings and frets (above the first fret is the open / not played row), Space or Enter add or remove the dot, B on the first and last string of the same fret makes the barre, Esc cancels a barre in progress. A hidden live region announces where you are and what is there.

### Free text

Free text is written on the page with the same keys as a song: click for the caret, drag or Shift to select, double click for the word, Enter for a new line, Ctrl+arrows and Ctrl+Backspace by word, Esc to leave. On macOS it follows the system: Option+arrows and Option+Backspace by word, Cmd+←/→ to the start and end of the line, Cmd+Backspace to the start of the line (not yet tried on a real Mac). Style (title, body, note) and alignment are in the properties. A new block gets the caret at once.

## 2.7 Keyboard shortcuts

`Ctrl` on Windows and Linux, `Cmd` on macOS.

| Keys | Action |
|---|---|
| Ctrl+N, O, S, Shift+S | New, open, save, save as |
| Ctrl+Shift+O | Import a Guitar Pro file |
| Ctrl+Shift+N | New window |
| Ctrl+E, Ctrl+P | Export, print |
| Ctrl+Z, Ctrl+Shift+Z (also Ctrl+Y on Windows) | Undo, redo |
| Ctrl+X, C, V, A; Delete | Cut, copy, paste, select all, delete |
| Ctrl+Shift+C | Copy the selection as an image |
| Ctrl+D | Duplicate the current block |
| Alt+↑ ↓ on a block name | Move the block in the list |
| Esc, N | Select, write |
| ← → with a diagrams or progression block chosen | Previous/next diagram or measure; Enter opens the diagram |
| Ctrl+Shift+1, 2 | Close or reopen the document panel, the properties panel |
| ← → ↑ ↓ | Previous/next event; pitch by one step, or string |
| Ctrl+↑ ↓ | Octave |
| Alt+↑ ↓ | Semitone; in tablature, the same note on the neighbouring string |
| + − . | Shorter duration, longer duration, dot |
| T | Tie |
| S, <, > | Slur, crescendo, diminuendo on the selected events |
| Ctrl+L | Lyrics under the selected note |
| Ctrl+K | Chord: symbol on the selected note, new diagram, diagram of a progression measure; in a song, chord field at the caret or diagram of the chosen chord |
| Ctrl+Enter | In a song, new section from the caret's line |
| Space | Play / pause (not when a button or field has focus) |
| Shift+Space | Stop |
| Ctrl+wheel, Ctrl+0, Ctrl+1 | Zoom, fit page, 100% |

Single letters do nothing while a text field is active. There, undo, copy, paste and the other editing commands act on the field's text: the menu shows these shortcuts but leaves the keys to the page.

The dot key (.) adds or removes a dot; the double dot has a button in the palette.

## 2.8 Export

A single dialog: format (PDF or PNG), content (document, pages, selection), resolution, background, crop margin, a preview with the size in millimetres and pixels. It remembers the last choices.

If the image would be larger than 16 000 pixels on a side at that resolution, it says so and does not export.

**Selection (EXP-3, EXP-8).** It can be chosen only when something is selected, and exports to PNG or PDF. The cropped PDF has one page of exactly the size of the crop, vector, with selectable text. What gets cropped: selected notes or measures → the whole systems that contain them; a block chosen in the list → the whole block; a chosen diagram → just that diagram; a progression measure → its row; in a song → the selected lines; with the caret in a text → the block. Margin from 0 to 20 mm, 2 mm by default. A selection over several pages gives one file per page. The preview shows the crop, or the page, with a checkerboard under a transparent background. The last choices (format, content, resolution, background, margin) are kept even after the app is closed.

**Copy as image (EXP-7).** Edit → Copy as image (Ctrl+Shift+C): the same selection, with a 2 mm margin, at 300 dpi on a white background, to the clipboard. With nothing chosen, a message says so. Over several pages the first one is copied, and the message says so.

**Print (EXP-6).** File → Print… (Ctrl+P) opens the system print dialog with all the pages, at the paper size.

## 2.9 Guitar Pro import (GPI-1…4)

File → Open also accepts `.gp3`, `.gp4`, `.gp5`, `.gpx` and `.gp`; File → Import Guitar Pro… (Ctrl+Shift+O) shows only those. If there are unsaved changes, the warning comes before the file is chosen. The file becomes a new document with no file of its own: the name comes from the Guitar Pro file, Save asks where to save it, and the file is not added to the recent ones. All the tracks go into a single score block, visible as in the file.

While importing, a dialog shows a progress bar and "Cancel" (also Esc); after 30 s the import stops by itself. If something was simplified or left out, a report dialog lists the items by instrument, with the measures ("measures 1–3, 5"), and has "Copy" and "Close"; it can be reopened from File → Import report. With no simplifications a message in the status bar is enough. A damaged file, one that is too large or one that is not Guitar Pro gives a message that says why, and that the open document has not changed.

## 2.10 Messages

- Every error says what happened and what you can do. No codes or internal terms.
- Confirmation only for actions that cannot be undone. Deleting a block can be undone, so it does not ask.
- Long exports and imports show their progress and can be cancelled.

## 2.11 Help

The Help menu has the **Quick guide** (F1): a dialog with ten short sections, from the document to the keys, that points to the menus for the full list of commands. **About and licences** gives the version, the copyright, the app's licence with its text, the statement that what you write is yours and can be sold, and the list of third-party components, each with its licence to open. On macOS the same dialog also opens from "About Music Writer" in the app menu.
