# Changelog

All notable changes to Music Writer. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A getting started guide and an installation guide, in `docs/`.
- A GitHub Actions pipeline: build, static verify, dynamic verify, test, docs, package and release.

### Changed

- The package files no longer carry the version in their name (`Music-Writer-setup.exe` and so on), so a download link to the latest release never changes.

## [1.0.0] - 2026-12-23

The first version.

### Documents and pages

- Documents made of blocks: scores, songs with chords, chord diagrams, progressions, text and page breaks, laid out on pages (A4, A5, Letter or a custom size, portrait or landscape) as they will be printed.
- Open, save and save as, recent files, a copy for recovery after a crash, a warning before closing with unsaved changes.
- Several documents, each in its own window.

### Scores and tablature

- Notes written with the mouse, with a ghost note that names the pitch; voices, tuplets, dots, ties, slurs, accidentals.
- Tablature written from the keyboard, two-digit frets, staff and tablature linked.
- Dynamics, hairpins, articulations, fermata, text above and below, clef, key and time changes, tempo marks, rehearsal marks.
- Repeats and endings; segno, coda, Fine, D.C. and D.S. with their variants.
- Grace notes, trills, mordents, turns, tremolo, octave lines, pedal, bowing and pick strokes, arpeggio.
- Drum kit with a standard map of heads and positions.
- Guitar techniques: hammer-on and pull-off, slide, bend, vibrato, palm mute, let ring, dead notes, harmonics.
- Instruments can be hidden from the pages and the exports, to make single parts.
- Copy and paste of measures and notes, undo and redo.

### Chords and songs

- Chord symbols above the staff; chord diagrams for guitar, other fretted instruments and piano, drawn with the mouse or chosen from a library, with a personal library.
- Progressions in a grid.
- Songs: lyrics with chords above the syllables, in sections.
- Lyrics under the notes, with several verses.

### Export

- Vector PDF with embedded fonts and selectable text, at the exact paper size.
- PNG of pages at 150, 300 or 600 dpi, white or transparent.
- Cropped PNG or PDF of the selection; copy as image; print.

### Playback

- Play, pause and stop with a cursor that follows the music; speed from 25% to 200%, metronome, count-in, a mixer for the instruments.
- Dynamics, hairpins, repeats, endings and jumps are played; bends, slides, vibrato and palm mute can be heard.
- Notes sound as they are written; this can be turned off.

### Import

- Guitar Pro files from `.gp3` to `.gp`, with a report of what could not be brought over.

### Interface

- English and Italian, light and dark themes, keyboard access to every command, WCAG AA contrast.
- A quick guide and the licences of every component, in the Help menu.
- Installable packages for Windows, macOS and Linux.
