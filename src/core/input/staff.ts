/**
 * Staff positions and pitches (NOT-3): which written step a line or space stands for in each clef,
 * and the pitch a click writes there. Positions count half spaces down from the top line.
 */
import { diatonicIndex, STEPS, type Step } from '../model/pitch';
import type { Clef, Instrument, Pitch } from '../model/schema';
import { pitchAtStaffPosition, transposePitch } from '../theory/spelling';

/** Written pitch on the top line of each clef. `treble8vb` is written as treble (data model § 4.1). */
const TOP_LINE: Record<Clef, Pitch> = {
  treble: { step: 'F', alter: 0, octave: 5 },
  treble8vb: { step: 'F', alter: 0, octave: 5 },
  bass: { step: 'A', alter: 0, octave: 3 },
  alto: { step: 'G', alter: 0, octave: 4 },
  tenor: { step: 'E', alter: 0, octave: 4 },
  percussion: { step: 'F', alter: 0, octave: 5 },
};

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Step and octave of a staff position: 0 = top line, 1 = the space below, 8 = bottom line. */
export function staffPosition(clef: Clef, stepsBelowTop: number): { step: Step; octave: number } {
  const index = diatonicIndex(TOP_LINE[clef]) - stepsBelowTop;
  return { step: STEPS[mod(index, 7)] ?? 'C', octave: Math.floor(index / 7) };
}

/** Inverse of `staffPosition`: where a pitch sits, accidentals aside. */
export const stepsBelowTop = (clef: Clef, pitch: Pitch): number => diatonicIndex(TOP_LINE[clef]) - diatonicIndex(pitch);

/** An accidental chosen in the palette: an alteration, or nothing to follow the key signature. */
export type ChosenAccidental = -2 | -1 | 0 | 1 | 2 | null;

/**
 * The written pitch a click at a staff position writes. `fifths` is the key shown on the staff.
 * When the staff shows concert pitch (NOT-20) the position is a sounding pitch and becomes written here.
 */
export function pitchAtPosition(
  clef: Clef,
  steps: number,
  fifths: number,
  accidental: ChosenAccidental,
  concert?: Instrument['writtenToSounding'],
): Pitch | undefined {
  const { step, octave } = staffPosition(clef, steps);
  const shown = pitchAtStaffPosition(step, octave, fifths, accidental ?? undefined);
  if (!concert || concert.semitones === 0) return shown;
  return transposePitch(shown, -concert.steps, -concert.semitones);
}
