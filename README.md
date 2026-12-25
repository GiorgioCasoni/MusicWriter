# Music Writer

A desktop app to write scores, guitar tablature, chord diagrams and songs with chords, and to export them as PDF and PNG. It works offline: no account, no telemetry, no network requests.

*Italiano: [LEGGIMI.md](LEGGIMI.md).*

## What it does

- **Scores and tablature.** Notes are written with the mouse on the staff, or by typing fret numbers on the tablature. Several voices, tuplets, ties and slurs, grace notes, dynamics and hairpins, articulations and ornaments, repeats and endings, D.C., D.S., Coda and Fine. Drum kit with a standard map. Guitar techniques: hammer-on and pull-off, slides, bends, vibrato, palm mute, let ring, dead notes, harmonics.
- **Chords.** Chord symbols above the staff, chord diagrams for guitar, other fretted instruments and piano, drawn with the mouse or chosen from a library; progressions in a grid.
- **Songs.** Lyrics with chords above the syllables, in sections.
- **Pages.** A document is a sequence of blocks (scores, songs, diagrams, progressions, text) laid out on pages, as they will be printed.
- **Export.** Vector PDF with embedded fonts; PNG of whole pages at 150, 300 or 600 dpi; a cropped PNG or PDF of the selection, to put music into other documents; copy as image; print.
- **Playback.** Play, pause and stop with a cursor that follows the music; speed, metronome, count-in, a mixer for the instruments. Inserted notes sound as they are written.
- **Guitar Pro import.** Files from `.gp3` to `.gp`, with a report of what could not be brought over.
- **Interface** in English and Italian, light and dark themes. The app never adds or suggests music of its own: what is on the page is what you wrote.

## Install

Download the package for your system from the releases page. Step-by-step instructions for each system are in [docs/installation.md](docs/installation.md); to learn the app, start from [docs/getting-started.md](docs/getting-started.md).

| System | Package |
|---|---|
| Windows 10 and 11 | `Music-Writer-setup.exe` |
| macOS (Intel and Apple Silicon) | `Music-Writer-x64.dmg`, `Music-Writer-arm64.dmg` |
| Linux | `Music-Writer.AppImage`, `Music-Writer-amd64.deb` |

The packages are **not signed**: a signing certificate costs money every year. The first time, the system warns about an unknown developer.

- **Windows.** SmartScreen shows “Windows protected your PC”: click *More info*, then *Run anyway*.
- **macOS.** The first time, right-click the app in Applications and choose *Open*, then *Open* again. If macOS still refuses, open *System Settings › Privacy & Security* and click *Open Anyway*.
- **Linux.** Make the AppImage executable (`chmod +x Music-Writer.AppImage`) and run it, or install the `.deb` with `sudo apt install ./Music-Writer-amd64.deb`.

The Windows package has been tried on a clean install. The macOS and Linux packages are built by the GitHub pipeline and have not yet been tried on clean machines.

## Licence

Music Writer is © 2026 Giorgio Casoni and is distributed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, study, change and share it for any **noncommercial** purpose. Selling the app, or using it in a commercial product or service, needs a separate licence from the author.

**What you write with Music Writer is yours.** Scores, tablature, diagrams, songs and the files exported from them are your work, not part of the software: you may use them as you wish, sell them included.

This licence is *source-available*, not “open source” in the sense of the Open Source Initiative, which does not allow limits on commercial use.

The app contains third-party components, each under its own licence (MIT, Apache-2.0, ISC, OFL-1.1, MPL-2.0): the full list and texts are in the app, under *Help › About and Licences*. alphaTab, used to read Guitar Pro files, is under MPL-2.0; its source is at <https://github.com/CoderLine/alphaTab>.

## Build from source

Node.js 22.18 or later.

```sh
npm install
npm run dev        # the app, reloading on changes
npm run check      # every check: types, lint, format, unit, end-to-end and image tests, licences
npm run package    # the installable package for this system, in release/
```

The documents in [`docs/`](docs/) describe how the app works and how it is built: the [getting started guide](docs/getting-started.md), the [installation guide](docs/installation.md), the [specification](docs/01-specification.md), the [interface](docs/02-interface.md), the [architecture](docs/03-architecture.md), the [data model](docs/04-data-model.md), the [engraving engine](docs/05-engraving.md), the [tests](docs/06-testing.md) and the [performance measurements](docs/performance.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).
