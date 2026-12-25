/** Strings and frets of fretted instruments (data model § 4.1, § 4.5). String 1 is the highest. */
import { soundingMidi } from '../model/pitch';
import type { Instrument, Pitch } from '../model/schema';
import { spellMidi } from './spelling';

export interface StringFret {
  string: number;
  fret: number;
}

type Fretted = NonNullable<Instrument['fretted']>;

/** Highest fret that can be written: frets count from the capo, so the capo takes some away. */
export const maxFret = (fretted: Fretted): number => fretted.frets - fretted.capo;

/** Fret that plays `sounding` on `string`, or undefined if the string cannot play it. */
export function fretFor(fretted: Fretted, string: number, sounding: number): number | undefined {
  const open = fretted.tuning[string - 1];
  if (open === undefined) return undefined;
  const fret = sounding - open - fretted.capo;
  return fret >= 0 && fret <= maxFret(fretted) ? fret : undefined;
}

/**
 * TAB-10, data model § 4.5: among the free strings that can play the sound, the lowest fret;
 * on equal frets, the highest string. A fixed, documented rule, not a fingering suggestion.
 */
export function placeOnFretboard(
  fretted: Fretted,
  sounding: number,
  occupied: ReadonlySet<number> = new Set(),
): StringFret | undefined {
  let best: StringFret | undefined;
  for (let string = 1; string <= fretted.tuning.length; string++) {
    if (occupied.has(string)) continue;
    const fret = fretFor(fretted, string, sounding);
    if (fret !== undefined && (!best || fret < best.fret)) best = { string, fret };
  }
  return best;
}

/** Written pitch of a fret, named after the key as written for the instrument. */
export function pitchOfFret(
  instrument: Instrument,
  string: number,
  fret: number,
  writtenFifths: number,
): Pitch | undefined {
  const open = instrument.fretted?.tuning[string - 1];
  if (open === undefined || !instrument.fretted) return undefined;
  const sounding = open + instrument.fretted.capo + fret;
  return spellMidi(sounding - instrument.writtenToSounding.semitones, writtenFifths);
}

export const soundingOf = soundingMidi;
