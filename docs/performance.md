# Performance

Measurements for GEN-4: after a change, the page must be updated within 300 ms for 40 measures × 4 staves and within 1 s for 120 measures × 4 staves, on a mid-range laptop, without freezing the interface.

## Machine and method

All the numbers below come from my laptop: Acer Aspire 7 A715-51G, Intel Core i5-1240P (12 cores), 20 GB of RAM, Windows 11, Electron 45.8.1, VexFlow 5.11.0, on mains power. Each measurement is taken twice: at the machine's normal speed and with the CPU slowed down 4 times by Chromium (`Emulation.setCPUThrottlingRate`). A 12-core machine is not a mid-range laptop, so GEN-4 counts as met only in the slowed-down case.

`npm run test:perf` (`tests/perf/layout.spec.ts`) opens a generated score (`tests/support/generate.ts`) in the built app and lays it out six times. The first run warms up the caches and does not count; the value reported is the median of the other five.

The generated score has:
- four staves per system: soprano with lyrics, alto, piano on two staves;
- 4/4 time, with quarter notes, beamed eighths, three-note chords in the piano and a few accidentals.

Two times:
- **layout**: from document to SVG pages (`engraveDocument`);
- **to the screen**: layout plus two frames, so React has updated the view and the browser has painted.

It is not part of `npm run check`: the times depend on the machine and on whatever else is running.

## A full layout

20 December 2026.

| Measures × 4 staves | A4 pages | Layout | To the screen | Slowed 4×: layout | Slowed 4×: to the screen |
|---|---|---|---|---|---|
| 4 (one system) | 1 | 39 ms | 41 ms | 165 ms | 174 ms |
| 40 | 4 | 256 ms | 262 ms | 1 515 ms | 1 554 ms |
| 120 | 10 | 724 ms | 739 ms | 4 421 ms | 4 493 ms |
| 240 | 20 | 1 463 ms | 1 485 ms | 9 306 ms | 9 412 ms |

Time grows linearly with the measures: about 6 ms per measure at normal speed, 38 ms per measure with the CPU slowed down. The 4× slowdown actually costs about 6×, because Chromium also slows down style and text measurement.

With a full layout after every change:

- at normal speed it stays within the limit for 40 measures (262 ms) and for 120 (739 ms);
- with the CPU slowed down it does not: 1.6 s and 4.5 s.

So the measures of [§ 3.5](03-architecture.md) are needed. The decisive one is the third, re-laying out only the system that was touched while keeping the existing breaks fixed:
- one system of four staves costs 174 ms with the CPU slowed down, under GEN-4's 300 ms, and the cost does not depend on the length of the piece;
- the rest of the document is laid out again when the user stops.

The fourth (layout off the interface thread) is there so the interface does not freeze during that full layout, which takes seconds for 240 measures.

## After a change: quick layout

20 December 2026, same machine. `tests/perf/edit.spec.ts`: in the generated score a click writes a note in measure 2. Median of five clicks, after one warm-up click.

| Measures × 4 staves | CPU | Layout | Click to screen | Full layout that follows |
|---|---|---|---|---|
| 40 | normal | 84 ms (quick) | 147 ms | 760 ms |
| 40 | slowed 4× | 674 ms (quick) | 1 200 ms | 7.3 s |
| 120 | normal | 67 ms (quick) | 166 ms | 2.2 s |
| 120 | slowed 4× | 676 ms (quick) | 1 316 ms | 20 s |
| 240 | normal | 3.8 s (full) | 4.9 s | 3.8 s |
| 240 | slowed 4× | 519 ms (partly quick) | 2 000 ms | 32 s |

What this says:
- At normal speed GEN-4 is met for 40 and 120 measures: 147 and 166 ms, against the 300 ms and 1 s required. The quick layout does not depend on the length of the piece.
- With the CPU slowed down it is not: a single system of 3 measures × 4 staves costs VexFlow about 500 ms (60 ms at normal speed), and the rest is the command with its checks and painting the page. Keeping the system fixed does not change the cost: with and without the constraint the times are the same.
- On 240 measures the quick layout was sometimes not used, and the app did the full one. The result was right, but slow. (The cause turned out to be the bug described below.)
- The full layout that follows freezes the interface for seconds on 120 and 240 measures. That is what the fourth measure, layout off the interface thread, is for.
- Reusing the untouched pages brought the time to the screen, at normal speed on 40 measures, from 235 to 147 ms.

The ghost note (`tests/e2e/preview-latency.spec.ts`, part of `npm run check`): 95th percentile of 9 ms at normal speed and 12–16 ms with the CPU slowed down 4 times. It used to be 50 ms. To know whether a click would be accepted, the ghost note now runs the command on an Immer draft, without patches, without repairing the whole document and without the checks, and only when the target under the pointer changes.

## Layout off the interface thread

22 December 2026, same machine and same test (`tests/perf/edit.spec.ts`), with the layout view slowed down as much as the window. "Thread blocked" is the longest gap between two ticks of a 10 ms timer in the window, from the updated page until the full layout arrives: before the layout view, it was as long as the full layout itself.

| Measures × 4 staves | CPU | Quick layout | Click to screen | Full layout (in the view) | Thread blocked | Before the layout view |
|---|---|---|---|---|---|---|
| 40 | normal | 31 ms | 70 ms | 309 ms | 50 ms | 760 ms |
| 40 | slowed 4× | 171 ms | 350 ms | 1.8 s | 384 ms | 7.3 s |
| 120 | normal | 23 ms | 89 ms | 848 ms | 143 ms | 2.2 s |
| 120 | slowed 4× | 157 ms | 536 ms | 5.4 s | 808 ms | 20 s |
| 240 | normal | 27 ms | 158 ms | 1.7 s | 257 ms | 3.8 s |
| 240 | slowed 4× | 249 ms | 998 ms | 10.5 s | 1.6 s | 32 s |

What this says:
- Measuring brought out a bug: translating chord names (CHD-11) copied every score block, so the quick layout of a single system no longer kicked in. With that fixed (`displayedDocument` reuses the objects that have no chord symbols to translate), the quick layout is back to 23–31 ms at normal speed, even on 240 measures.
- At normal speed GEN-4 is met with a wide margin: 70 ms for 40 measures, 89 ms for 120. With the CPU slowed down, 536 ms for 120 measures is under the second; 350 ms for 40 measures is slightly over the 300 ms required.
- The full layout no longer freezes the interface for its whole duration: what is left is the time the window takes to turn the received slices back into SVG and recompose the pages, from 50 ms to 1.6 s in the worst case (240 measures, CPU slowed down), against 32 s before.

## For reference: the prototype

On the prototype's test machine (2 cores, no GPU) VexFlow laid out 40 measures in 0.45 s, 120 in 1.2 s and 240 in 2.0 s. The app lays out the same amount of music with more marks (lyrics, chords, four staves) and one SVG page per sheet.
