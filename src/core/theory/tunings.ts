/**
 * Tunings offered for fretted instruments (TAB-6). Sounding MIDI pitches of the open strings, from
 * string 1, the highest (data model § 4.1). Names are interface text, keyed by `key`.
 */
export const TUNINGS = {
  standard: [64, 59, 55, 50, 45, 40],
  dropD: [64, 59, 55, 50, 45, 38],
  halfStepDown: [63, 58, 54, 49, 44, 39],
  dadgad: [62, 57, 55, 50, 45, 38],
  openG: [62, 59, 55, 50, 43, 38],
  openD: [62, 57, 54, 50, 45, 38],
  sevenStandard: [64, 59, 55, 50, 45, 40, 35],
  sevenDropA: [64, 59, 55, 50, 45, 40, 33],
  bass4: [43, 38, 33, 28],
  bass5: [43, 38, 33, 28, 23],
  ukulele: [69, 64, 60, 67],
  mandolin: [76, 69, 62, 55],
  banjoOpenG: [62, 59, 55, 50, 67],
} as const satisfies Record<string, readonly number[]>;

export type TuningKey = keyof typeof TUNINGS;

/** The tunings with as many strings as the instrument, in the order of TAB-6. */
export function tuningsFor(strings: number): TuningKey[] {
  return (Object.keys(TUNINGS) as TuningKey[]).filter((key) => TUNINGS[key].length === strings);
}

/** The named tuning equal to `tuning`, if any. */
export function tuningName(tuning: readonly number[]): TuningKey | undefined {
  return (Object.keys(TUNINGS) as TuningKey[]).find(
    (key) => TUNINGS[key].length === tuning.length && TUNINGS[key].every((v, i) => v === tuning[i]),
  );
}

/** Lowest and highest strings a custom tuning may have (TAB-1). */
export const MIN_STRINGS = 3;
export const MAX_STRINGS = 10;
