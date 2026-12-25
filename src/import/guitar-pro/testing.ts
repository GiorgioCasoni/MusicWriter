/**
 * For the tests only: a Guitar Pro file as alphaTab reads it, in plain data, so that the tests can
 * compare it with the converted document without importing alphaTab themselves.
 * Strings keep alphaTab's numbering (string 1 = the lowest).
 */
import * as alphaTab from '@coderline/alphatab/core';

export interface AlphaTabBeat {
  /** Actual length as a fraction of a whole note, dots and tuplet included. */
  length: [number, number];
  rest: boolean;
  empty: boolean;
  notes: { string: number; fret: number }[];
}

export interface AlphaTabTrack {
  name: string;
  percussion: boolean;
  strings: number;
  /** staves → bars → voices → beats; grace beats are left out. */
  staves: AlphaTabBeat[][][][];
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

function lengthOf(beat: alphaTab.model.Beat): [number, number] {
  let n = 1;
  let d: number = beat.duration;
  for (let i = 0; i < beat.dots; i++) {
    // Each dot adds half of the previous value: 1 + 1/2 + 1/4…
    n = n * 2 + 1;
    d *= 2;
  }
  if (beat.hasTuplet) {
    n *= beat.tupletDenominator;
    d *= beat.tupletNumerator;
  }
  const g = gcd(n, d);
  return [n / g, d / g];
}

export function readWithAlphaTab(bytes: Uint8Array): AlphaTabTrack[] {
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, new alphaTab.Settings());
  return score.tracks.map((track) => ({
    name: track.name,
    percussion: track.staves[0]?.isPercussion ?? false,
    strings: track.staves[0]?.tuning.length ?? 0,
    staves: track.staves.map((staff) =>
      staff.bars.map((bar) =>
        bar.voices.map((voice) =>
          voice.beats
            .filter((beat) => beat.graceType === alphaTab.model.GraceType.None)
            .map((beat) => ({
              length: lengthOf(beat),
              rest: beat.isRest,
              empty: beat.isEmpty,
              notes: beat.notes.map((n) => ({ string: n.string, fret: n.fret })),
            })),
        ),
      ),
    ),
  }));
}
