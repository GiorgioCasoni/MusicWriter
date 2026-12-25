# Contributing to Music Writer

Thank you for wanting to help. Bug reports, corrections of the translations and fixes are welcome.

## Before you start

- **Scope.** The app does what [`docs/01-specification.md`](docs/01-specification.md) describes, and nothing more: § 1.12 lists what it will not do (among others: note entry by letter names, MusicXML and MIDI, anything that uses the network). New features start as a discussion in an issue.
- **The app invents nothing.** No generative or suggestion features: the only automatic additions are those listed in § 1.1 of the specification.
- **Read the docs that matter for your change.** [`docs/02-interface.md`](docs/02-interface.md) for `src/ui`, [`docs/03-architecture.md`](docs/03-architecture.md) for new modules, dependencies or IPC, [`docs/04-data-model.md`](docs/04-data-model.md) for `src/core` and the adapters, [`docs/05-engraving.md`](docs/05-engraving.md) for `src/engraving` and `src/export`.

## Rules of the project

1. **Never lose the user's work.** An operation that discards data warns first, or produces a report.
2. **The document is the source of truth.** It changes only through the commands in `src/core/commands`. Never read state back from the SVG.
3. **Boundaries.** `vexflow` only in `src/engraving/vexflow`, `spessasynth_lib` only in `src/audio`, `@coderline/alphatab` only in `src/import/guitar-pro`. `src/core` knows nothing about the DOM, React or Electron. ESLint enforces this.
4. **alphaTab is used only to read files**, never to draw (`AlphaTabApi`, `rendering`): its renderer requires a visible attribution on the printed music, and the prints must stay clean.
5. **String 1 is the highest string**, everywhere in our code. The libraries use opposite conventions: see the table in § 4.1 of the data model.
6. **Durations are exact fractions.** Never floating-point numbers.
7. **Exact dependency versions.** A new dependency needs a good reason, explained in the pull request, an allowed licence (§ 3.10 of the architecture) and an exact version.

## How to work

- Node.js 22.18 or later. `npm install`, then `npm run dev`.
- Code, comments, test names and commit messages are in English. The texts of the interface are only in `src/shared/i18n/` (Italian and English, the same keys).
- Write the tests of a requirement with the code, with the requirement's code in the test name (`'NOT-3: a click on the second line writes G4'`). See [`docs/06-testing.md`](docs/06-testing.md).
- Before using a VexFlow API, check its types in `node_modules/vexflow/build/types/src/`: most examples online are for older versions.
- A change to the drawing: look at the pages it produces. Goldens change only on purpose, never to make a test pass.
- When behaviour changes, update the documents in `docs/` in the same commit.
- Small commits: `fix(tab): two-digit fret after a rest (TAB-2)`.
- `npm run check` must pass before a pull request.

| Command | What it does |
|---|---|
| `npm run dev` | the app in development, reloading on changes |
| `npm run build` | build into `out/` |
| `npm run typecheck` | `tsc` on the three projects: node, web, test |
| `npm run lint` | ESLint, module boundaries included; no warnings allowed |
| `npm run format` / `format:check` | Prettier |
| `npm test` | Vitest: `src/**/*.test.ts`, `scripts/`, `tests/unit/` |
| `npm run test:coverage` | the same tests, with coverage of `src/core` ≥ 90% |
| `npm run test:e2e` | build + Playwright on Electron (`tests/e2e/`, then `tests/sync/` on its own) |
| `npm run test:golden` | build + goldens (`tests/golden/`); to update them, only on purpose: `npx playwright test --project=golden --update-snapshots` |
| `npm run check:licenses` | licences of the production dependencies |
| `npm run check:docs` | relative links of the Markdown files |
| `npm run check` | all of the above, in sequence |

The e2e tests start the app in `out/`: after a change they need a build (`test:e2e` and `test:golden` do it themselves).

## The pipeline

Every push and pull request runs `.github/workflows/pipeline.yml` on GitHub Actions. Each stage starts only when the one before has passed:

| Stage | What it does | Where |
|---|---|---|
| Build | `npm run build`, kept as an artifact for the later stages | Linux |
| Static verify | types, lint, formatting, licences of the dependencies | Linux |
| Dynamic verify | unit and property tests with coverage of `src/core` ≥ 90% (`npm run test:coverage`) | Windows, macOS, Linux |
| Test | end-to-end, golden and playback-sync tests on the built app | Windows, macOS, Linux |
| Docs | every relative link of the Markdown files reaches a file and a heading (`npm run check:docs`) | Linux |
| Package | the installable packages, and a try of the Windows one; only on the default branch and on version tags | Windows, macOS, Linux |
| Release | a GitHub release with the packages; only on a `v*` tag | Linux |

In CI the goldens compare the text description of the pages, not the images: those are approved on one machine only (see [docs/06-testing.md](docs/06-testing.md#62-goldens)).

To publish a version: update `version` in `package.json`, add its section to `CHANGELOG.md`, commit, then tag and push:

```sh
git tag v1.1.0
git push origin v1.1.0
```

The release stage checks that the tag matches `package.json` and that the changelog has a section for that version.

## Your contribution and its licence

Music Writer is distributed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md), and its author, Giorgio Casoni, may also offer it under other terms, commercial ones included. To keep that possible, every contribution needs this agreement:

> By submitting a contribution (code, documentation, translations, images or other material) to this project, I confirm that it is my own work, or that I have the right to submit it, and I grant Giorgio Casoni a perpetual, worldwide, non-exclusive, royalty-free, irrevocable licence to use, copy, modify, distribute and sublicense it, and to license it under any terms, including commercial ones. I keep my own rights to my contribution.

Write in the description of your pull request: *I agree to the contribution licence in CONTRIBUTING.md.* A pull request without it cannot be merged.
