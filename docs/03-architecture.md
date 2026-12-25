# 3. Architecture

## 3.1 Technologies

Versions checked in December 2026. They are pinned **exactly**, without `^` (`.npmrc` has `save-exact`).

| Role | Choice | Version | Licence |
|---|---|---|---|
| Desktop shell | Electron | 45.8.1 | MIT |
| Language | TypeScript, `strict` | 6.0.3 | Apache-2.0 |
| Build | electron-vite + Vite | 6.0.0 + 8.4.4 | MIT |
| Interface | React | 19.3.1 | MIT |
| State | Zustand + Immer (patches) | 5.1.0 + 11.2.15 | MIT |
| Validation | zod | 4.6.7 | MIT |
| Music engraving | VexFlow | 5.11.0 | MIT |
| Audio synthesis | spessasynth_lib | 4.4.13 | Apache-2.0 |
| Guitar Pro reading | @coderline/alphatab, **importers only** | 1.9.0 | MPL-2.0 |
| Chord theory | tonal | 6.19.1 | MIT |
| Languages | i18next | 27.2.13 | MIT |
| Tests | Vitest, fast-check, Playwright | 5.1.2, 5.0.1, 1.66.0 | MIT, MIT, Apache-2.0 |
| Reading PDFs in tests, **development only** | pdfjs-dist | 6.5.438 | Apache-2.0 |
| Accessibility checks, **development only** | axe-core | 4.14.1 | MPL-2.0 |
| Chord library source, **development only** | @tombatossals/chords-db | 0.5.1 | MIT |
| Packages | electron-builder | 26.18.0 | MIT |
| Fonts | Bravura, Academico | 1.0.2, 1.0.1 (`@vexflow-fonts/*`) | OFL 1.1 |
| Sounds | `sonivox.sf2`, taken from alphaTab, in `resources/sounds/` | – | Apache-2.0 |

Development tools: ESLint 10.17.0 with @eslint/js 10.0.1, typescript-eslint 8.76.0, eslint-plugin-react-hooks 7.1.1, eslint-config-prettier 10.2.0, globals 17.15.0, Prettier 3.10.3, @vitejs/plugin-react 6.3.1, @types/react 19.3.4, @types/react-dom 19.3.0, @types/node 24.19.5 (Node types follow the Node inside Electron 45). `eslint-plugin-react` is not used because it does not support ESLint 10; the "no text in the interface code" rule (GEN-1) is written with `no-restricted-syntax`.

Node 22.18 or later, because the licence scripts are TypeScript run directly by Node. npm 11 does not run the install scripts of dependencies, so Electron downloads its binary on first start, or with `npx install-electron --no` as the CI does.

VexFlow is imported only from `vexflow/bravura`: `vexflow/core` loads its fonts from a CDN (that would break GEN-2) and the default entry bundles every font VexFlow knows. `vexflow/bravura` embeds Bravura and Academico as data, which is why the CSP allows `font-src data:`. A lint rule enforces it.

### Why these choices

- **Electron, not Tauri.** The drawing depends on how the browser measures text, and the PDF comes from Chromium's printing. Electron brings the same engine to every system; Tauri uses the system's own webview, which is different on each. The price is heavier packages.
- **VexFlow 5 with `Publication`.** MIT licence, pages in millimetres, 7-string tablature, slurs across systems, hit testing. alphaTab draws well but requires a visible attribution on the printed music, and I want clean prints. Verovio has excellent engraving but is built around MEI (one more format to handle), is LGPL, and its guitar techniques would need checking one by one. VexFlow's page layout is recent, so the version is pinned, there is a single point of contact (`src/engraving/vexflow`) and golden tests watch it. The fallback would be VexFlow's older API (`Stave`, `Formatter`, `System`) with system breaks computed by the app.
- **alphaTab only to read Guitar Pro.** It reads every format needed. Without its renderer the attribution does not apply; the obligations of the MPL-2.0 remain (§ 3.10). Its authors have said the licence may change in future versions: read the terms again before updating it.
- **spessasynth_lib for sound.** It plays SoundFonts in an `AudioWorklet`, and playback depends only on our own model, not on a second conversion through alphaTab. Its built-in sequencer started the first notes 90 to 450 ms late, differently on every start, so the app schedules its own events instead (§ 3.8).
- **Our own model, not MusicXML or MEI.** It must hold songs, diagrams and progressions too, and guarantee that string, fret and pitch always agree.
- **A single JSON file.** Readable, diffable, no dependencies.
- **Immutable document and pure commands.** Undo, recovery, caching and testing come almost for free.
- **Immer in `src/core` too.** Undo history is built from Immer patches and the commands live in `core`. Immer is plain TypeScript with no DOM.
- **No `react-i18next`.** A `useT()` hook of a few lines over i18next is enough. Keys are typed (`t('missing.key')` does not compile), English is the reference, and a test checks that both languages have the same keys and placeholders. The same catalogue translates the menus of the main process.
- **TypeScript 6.0.** `typescript-eslint` 8.76 accepts versions below 6.1, so not 7 yet.

A new dependency needs a good reason, an allowed licence (§ 3.10) and an exact version.

## 3.2 Processes

```
main (Node)              preload              renderer (Chromium, sandbox)
─ files, recovery, menus ─ minimal typed API  ─ interface, model, layout,
─ dialogs, PDF printing                         audio, Guitar Pro import (in a worker)
─ windows, file types
```

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, a CSP with no remote origins, navigation and new windows blocked. `script-src` has `'wasm-unsafe-eval'`, which allows compiling WebAssembly (the audio processor needs it), not `eval`.
- The preload exposes only named functions (`openDocument`, `saveDocument`, `exportPdf`, `exportCroppedPdf`, `savePng`, `copyText`…), never `ipcRenderer`. The exact list is `RENDERER_API_KEYS` in `src/shared/ipc.ts`, and an e2e test checks there is nothing else. The personal chord library goes through `getPersonalShapes`, `addPersonalShape` and `removePersonalShape`: the main process validates every shape with zod and writes `chords.json`. A file it cannot read is copied aside before being written again, never overwritten.
- In production the page is loaded from `app://renderer/`, served by the main process with the CSP as a header: a stable origin, and no disk access outside `out/renderer` (paths that leave it get 403). No inline scripts, no remote origins; `data:` is allowed for fonts and images (VexFlow and PNG export need it). In development the page comes from the Vite server on `localhost`, with a looser CSP that applies only there. The main process checks scheme and host of the sender of every IPC message (for custom schemes `URL.origin` is the string `"null"` and cannot be used).
- Every session has a network filter that cancels and logs any non-local request (`app:`, `data:`, `blob:`, `devtools:`; in development also the local server), denies every permission and turns off the spell checker, which on Windows and Linux downloads dictionaries.
- The main process validates every message with zod. The renderer never picks arbitrary paths: it gets them from the system dialogs or the recent files.
- Each window has a **layout view** (`layout.html`, a `WebContentsView` that is never shown, with the same protections and `backgroundThrottling: false`), created at the first full layout after an edit and closed with the window. VexFlow needs the DOM, so a Web Worker would not do. It is a detached `WebContentsView` rather than a hidden `BrowserWindow` so that the app still counts one window per document. Window and view talk over a `MessageChannel`: the window asks for the port with `connectLayout`, and the preload hands it to the page as a message. If the view crashes, the main process tells the window (`layout:lost`) and the next request creates another one.

## 3.3 Modules

```
src/
  core/            plain TypeScript: no DOM, React, Electron, VexFlow
    model/         schema.ts, invariants.ts, exact durations (time.ts), lookups
    commands/      every change to the document; run.ts, repair.ts, timeline.ts (§ 4.4)
    history/       undo and redo with Immer patches
    theory/        pitches, keys, chord symbols, positions on the fretboard
    chords/        library, search, shapes
    performance/   document -> sound events
    file/          serialisation, version migrations (the disk side is main/document-file.ts)
  engraving/       model -> SVG pages in millimetres
    vexflow/       the ONLY place that imports vexflow
    diagrams/      fretboard and keyboard
    lyrics/        lyrics with chords
    composer/      blocks -> pages
    hit/           point on the page -> element
  audio/           the ONLY place that imports spessasynth_lib
  import/guitar-pro/   the ONLY place that imports alphatab
  export/          PNG, data for the PDF
  ui/              React
  shared/          used by main, preload and ui: name, preferences, IPC contract, translations (i18n/)
  main/  preload/
resources/         fonts, sounds, generated chord library (chords/: guitar.json, ukulele.json, report.md, licence)
scripts/           library generation, licence checks, icon
tests/             e2e/, golden/, fixtures/
```

Dependency rules, enforced by ESLint (`no-restricted-imports`):

- `core` imports nothing but itself, zod, tonal and immer, and uses no DOM or Node globals;
- `shared` imports only zod and i18next; `preload` only electron and `shared`; `ui` does not import Node, Electron or `main`;
- `engraving`, `audio`, `import`, `export` import `core`, never `ui`;
- the three "contained" libraries are imported only in their folder;
- alphaTab's renderer (`AlphaTabApi`, `rendering`) is never imported;
- unit tests next to the code (`*.test.ts`) follow the rules of their folder and may also import vitest and fast-check.

The rules are in `eslint.boundaries.mjs`; `tests/unit/boundaries.test.ts` checks that a violation makes lint fail.

## 3.4 Data flow

```
gesture -> command -> new document (immutable) + inverse patches -> history
                          │
                          ├─> layout of the changed blocks only -> SVG pages
                          └─> "modified" indicator, automatic recovery
```

- The document is the single source of truth. The SVG is an output: state is never read from it and it is never edited by hand.
- A **command** is a pure function `(doc, args) => Result<doc, Reason>`. It never changes the document it receives. If it cannot act it returns a reason, and the interface shows it.
- The history keeps Immer patches. Continuous gestures (dragging, typing) are grouped into one step.
- Selection, mode, zoom and playback live in a separate store and go neither into the file nor into the history.
- In development and tests `checkDocument` runs after every command and stops on a violation: a broken rule is always a bug in the command, and the document stays as it was.

## 3.5 Layout

Details and recipes in [05-engraving.md](05-engraving.md). In short: each block produces indivisible **slices** (a system, a line of lyrics with its chords, a row of diagrams), measured in millimetres; the composer distributes them over the pages.

```ts
interface Slice {
  blockId: string;
  heightMm: number;
  gapBeforeMm: number;
  keepWithNext: boolean;      // e.g. a section label with its first line
  breakAfter?: 'page';
  svg: SVGGElement;           // origin at the top left of the slice
  hits: HitRegion[];          // coordinates in mm relative to the slice
}
```

The two columns of a song are composed inside the block, page by page.

**Performance.** On the prototype's test machine (2 cores, no GPU) VexFlow laid out 40 measures × 4 staves in 0.45 s, 120 in 1.2 s and 240 in 2.0 s, on the main thread. That is not enough for GEN-4 by itself, so there are four measures, added in this order as the measurements asked for them:

1. a cache per block, keyed on the identity of the immutable object;
2. layout deferred by 120 ms and cancelled if a new edit arrives; in the meantime the "confirmed" ghost note stays on screen;
3. re-layout of the changed system only, keeping the existing breaks fixed, with a full layout when the user stops;
4. layout in a hidden page that returns serialised SVG, so the interface never freezes.

Points 1–3 are in `src/ui/editor/layout.ts` and `src/engraving/incremental.ts`: after an edit, pages that receive the same slices in the same positions also stay the same objects. Point 4: the full layout that follows an edit sends only the blocks missing from the cache to the layout view; the view lays them out with VexFlow and returns the slices as SVG text with their hit regions (`src/engraving/remote.ts`); the window turns them back into SVG, caches them and composes the pages without VexFlow. A block that fails in the view comes back empty and the window lays it out itself, with the grey box in its own language. If the view does not answer, the window does the layout itself as before. Opening a document still lays it out at once in the window. Measurements in [performance.md](performance.md).

**Errors (GEN-7).** A block that throws during layout becomes a grey box with the block type, the reason and "The rest of the document works; you can save"; the box is not cached, so the block comes back as soon as the cause goes away. In the interface, the pages, the block list and the properties each sit inside a React error boundary (`src/ui/ErrorBoundary.tsx`): a part that fails shows a box with "Try again", the document stays in the editor's state and can be saved.

## 3.6 `.mwr` files

Indented UTF-8 JSON, so it is readable and can be compared with Git. Details in [04-data-model.md](04-data-model.md).

- **Writing:** a temporary file in the same folder, `fsync`, rename.
- **Reading:** a 50 MB limit, `JSON.parse`, migration, `DocumentSchema`, `checkDocument`. An invalid file is never half opened: the problem is explained.
- **Newer version of the app:** the file is refused with a clear message, without trying to read it.
- **Recovery:** a copy in `userData/recovery/<id>.json`, deleted after a save or a normal close.

## 3.7 Export

- **PDF:** a hidden window, protected like the main one (`print.html`), receives the SVG pages with `getPrintJob`, puts one per sheet with zero margins, loads the fonts and answers `printReady`. Then `webContents.printToPDF({ pageSize, margins: 0, printBackground: true })`. Chromium prints on a grid of 1/75 inch (0.34 mm), so an A4 comes out 209.89 or 210.23 mm wide, never 210, even with CSS `@page`. The app asks for the grid size just larger than the sheet, then rewrites every `/MediaBox` in the file to the exact size, with numbers of the same byte length so the PDF's offset table stays valid (`src/main/pdf-box.ts`). The drawing does not change scale or position; only a 0.23 mm strip of white margin on the right is lost. Letter already falls on the grid. If a box cannot be rewritten at the same length, the file stays as Chromium made it. Checked in Electron 45: embedded fonts, vector content, extractable text, A4 of 595.28 × 841.89 points.
- **PNG:** a self-contained SVG with the fonts embedded as data, drawn on a canvas at the chosen resolution and redrawn until a sample of pixels stops changing (fonts can arrive a moment later). Several pages give numbered files (`name-1.png`, or `name-01.png` past nine pages). The white background is added only when asked for. Above 16 000 px on a side the app warns and suggests a lower resolution.
- **Crop (EXP-3, EXP-7, EXP-8):** `src/export/crop.ts` works out the box of the selection from the layout's slices and hit regions only; the PNG is the page's own SVG with the `viewBox` narrowed to the box (`croppedSvg`). The cropped PDF uses the same hidden window and the same Chromium printing as the full PDF, one page the size of the box; a selection over several pages gives several numbered files, because `printToPDF` cannot give each page its own size. The clipboard is written by the main process (`clipboard.write` with an `image/png` `ClipboardItem`).
- **Print (EXP-6):** the same hidden window as the PDF, then `webContents.print` with the system dialog and the sheet at the page size. Under tests the call is logged in `__musicWriterPrintLog` instead of running, since the system dialog cannot be driven.
- All of them start from the same `Slice`s as the editor (EXP-5).
- The density is written into the PNG (`pHYs` chunk), so Word and the like use the real size.

## 3.8 Audio

```
ScoreBlock -> perform(): Performance -> buildSong(): Song -> Player -> WorkletSynthesizer -> Web Audio
              src/core/performance     src/audio/song.ts   src/audio/player.ts
```

- `perform` is pure and testable: it expands repeats and endings (`playOrder`), joins ties even across a repeat, and applies dynamics, hairpins, articulations, fermatas, octave lines, transposition and capo. Times are exact fractions of a whole note; the tempo maps turn them into seconds. It returns the notes, the cursor steps (measure, position, events) and the metronome clicks; `startingAt` cuts the performance from a point, `countIn` adds the count-in. With no metronome mark the tempo is ♩ = 120. Dynamics use a fixed scale (ppp 16, pp 33, p 49, mp 64, mf 80, f 96, ff 112, fff 127), starting at mf.
- Jumps: at the end of a measure with D.C. or D.S. (with or without "al Fine", "al Coda") playback goes back, once, to the start or to the first Segno. From there repeats are not taken again and only the last endings play, as in common practice; the music stops after the measure with Fine, and from the measure with "To Coda" it jumps to the first Coda.
- `buildSong` gives the synthesizer events in seconds, at 100% speed. One channel per part; pitched parts skip the drum channels (9, 25, 41…), and percussion, metronome and count-in get one channel each, so the mixer can silence them on their own. The synthesizer adds channels beyond 16.
- The player schedules its own events, 120 ms ahead, every 20 ms, on the audio processor's clock, which it measures before each Play; speed moves only the times, not the pitch. The processor's clock lags behind the audio clock by an amount that changes from one start to the next (0–90 ms) and then stays put, which is why it is measured each time. The cursor reads what is actually heard (`getOutputTimestamp`) and finds its step by bisection, every frame.
- Volume, mute and solo are channel levels (`gain`, `isMuted`). Stop and pause: channels muted at once, then `stopAll` once the events already sent have passed. The sound is dry (no reverb or chorus), so Stop is silence at once.
- Sounds and the audio processor are local files; the `AudioContext` is created at the first Play.
- Playback state (`src/ui/playback/playback.ts`) does not go into the document: speed, metronome and count-in are in `localStorage`, the mixer lasts as long as the window.

## 3.9 Guitar Pro import

It runs in a Web Worker (`src/import/guitar-pro/worker.ts`) with a 30 s and 50 MB limit. The main process only reads the bytes (`readBinaryFile`, with the same limit) and passes them to the page; the worker reads and converts them and answers with an `ImportResult` (`src/import/issues.ts`): the document, the `ImportIssue[]` report and the format, or the reason it failed. The result goes through `DocumentSchema` and `checkDocument` like any file; if it does not pass, the import fails rather than opening a wrong document. Cancel, the time limit and a worker crash all end it with `terminate` (`src/ui/import/import-client.ts`).

- **Only the Guitar Pro readers.** The app imports `@coderline/alphatab/core`, not the main entry: that one, loaded in a worker, turns it into an alphaTab worker. `ScoreLoader.loadScoreFromBytes` tries every reader, including MusicXML, Capella and alphaTex, which are out of scope (§ 1.12): so the signature is checked first (`FICHIER GUITAR PRO v3/4/5`, `BCFZ`/`BCFS`, a zip with `Content/score.gpif`), then a "witness" in place of `Logger.log` reads which reader accepted the file, and any other reader gives "not a Guitar Pro file".
- **Modules.** `read.ts` (signature and reading), `instruments.ts` (tracks → instruments), `measures.ts` (measures, time, key, repeats), `events.ts` (beats → events, techniques, syllables), `chords.ts` (diagrams), `convert.ts` (everything together, ties, spans), `collect.ts` (ids and report), `import.ts` (the whole thing, with the final checks). Mappings in [data model § 4.8](04-data-model.md).
- **Clipboard.** "Copy" in the report goes through the main process with `copyText` (text up to 1 000 000 characters), because in the page `navigator.clipboard` asks for a permission that the session denies.

alphaTab's renderer (`AlphaTabApi`, `rendering.*`) is never used: it would put an attribution on the printed music, and I want the prints clean.

## 3.10 Licences and packages

Packages: `electron-builder.yml`, the icon in `build/`, the pipeline in `.github/workflows/pipeline.yml`.

- `npm run package` builds the package for the system it runs on: NSIS per user with a choice of folder and the licence shown, DMG for Intel and Apple Silicon, AppImage and deb, with the `.mwr` file association. The packages are not signed. `npm run package:smoke` (`tests/package/smoke.spec.ts`, outside `check`) installs the Windows package silently into a temporary folder, starts it with an example as a double-click would, exports a PDF and uninstalls it.
- The package file names carry no version (`Music-Writer-setup.exe`, `Music-Writer-arm64.dmg`, `Music-Writer-x64.dmg`, `Music-Writer.AppImage`, `Music-Writer-amd64.deb`), so a link to `releases/latest/download/<file>` always gives the latest version.
- The pipeline (`.github/workflows/pipeline.yml`, described in [CONTRIBUTING.md](../CONTRIBUTING.md#the-pipeline)) builds the packages on each of the three systems for the default branch and for version tags, tries the Windows package, and on a `v*` tag publishes a GitHub release with the packages and the changelog section of that version.
- The icon is `build/icon.svg`: a page with a folded corner in the interface's accent colour, with Bravura's G clef in white. `npm run icon` (`scripts/make-icon.ts`) has Chromium draw it with Bravura loaded on a canvas of exactly 1024 px and writes `build/icon.png`; electron-builder makes the Windows and macOS icons from it.
- `scripts/check-licenses` fails if a production dependency is not MIT, ISC, BSD, Apache-2.0, MPL-2.0, OFL-1.1 or equivalent (MIT-0, 0BSD, CC0-1.0, BlueOak-1.0.0, Unlicense). SPDX expressions are evaluated whole (`OR`: one allowed alternative is enough; `AND`: all are needed); `WITH` and non-SPDX texts are not allowed. The list comes from `npm query .prod`.
- **Help → About and licences** lists everything the app ships, with the full texts: the production dependencies, Electron (pointing to `LICENSES.chromium.html` for Chromium), the Sonivox sounds, the chords-db shapes. For alphaTab it says that the app contains it under MPL-2.0 and where to find its source; if one of its files is ever changed, that file must be published under the same licence. The texts are collected by `scripts/collect-licenses.ts` (`npm run licenses:collect`) into `src/ui/help/third-party.json`; `check:licenses` fails if that file is out of date.
- The app's licence: PolyForm Noncommercial 1.0.0, in `LICENSE.md`. What people write with the app is not "the software" of the licence: it belongs to whoever wrote it.
