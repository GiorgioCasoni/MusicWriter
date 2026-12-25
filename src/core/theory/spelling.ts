/** Pitch names, keys and transposition (data model § 4.1). */
import { diatonicIndex, pitchToMidi, STEP_SEMITONES, STEPS, type Step } from '../model/pitch';
import type { Instrument, Pitch } from '../model/schema';

const SHARP_ORDER: readonly Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: readonly Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** Alteration that the key signature gives to a step: +1, -1 or 0. */
export function keyAlter(fifths: number, step: Step): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).includes(step) ? -1 : 0;
  return 0;
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Every spelling of a MIDI pitch with at most a double sharp or flat. */
export function spellings(midi: number): Pitch[] {
  return STEPS.flatMap((step) => {
    const difference = mod(midi - STEP_SEMITONES[step], 12);
    return [difference, difference - 12]
      .filter((alter) => alter >= -2 && alter <= 2)
      .map((alter) => ({ step, alter, octave: (midi - STEP_SEMITONES[step] - alter) / 12 - 1 }));
  });
}

/**
 * Names a pitch that comes from a fret or a transposition (data model § 4.1): first the notes of
 * the key, then a natural, then sharps in sharp or neutral keys and flats in flat keys.
 * `fifths` is the key as written for the instrument.
 */
export function spellMidi(midi: number, fifths: number): Pitch {
  const candidates = spellings(midi);
  const preferred = fifths >= 0 ? 1 : -1;
  const rank = (p: Pitch): number => {
    if (p.alter === keyAlter(fifths, p.step)) return 0;
    if (p.alter === 0) return 1;
    if (p.alter === preferred) return 2;
    if (p.alter === -preferred) return 3;
    return 4;
  };
  const best = [...candidates].sort((a, b) => rank(a) - rank(b))[0];
  if (!best) throw new RangeError(`No spelling for MIDI ${String(midi)}`);
  return best;
}

/** A pitch moved by a diatonic and chromatic interval; undefined if it would need a triple accidental. */
export function transposePitch(pitch: Pitch, steps: number, semitones: number): Pitch | undefined {
  const index = diatonicIndex(pitch) + steps;
  const step = STEPS[mod(index, 7)];
  if (!step) return undefined;
  const octave = Math.floor(index / 7);
  const natural = (octave + 1) * 12 + STEP_SEMITONES[step];
  const alter = pitchToMidi(pitch) + semitones - natural;
  return alter >= -2 && alter <= 2 ? { step, alter, octave } : undefined;
}

/** Circle-of-fifths distance of an interval (a major second up = +2, an octave = 0). */
export function intervalFifths(steps: number, semitones: number): number {
  for (let f = 0; f <= 14; f++) {
    for (const candidate of [f, -f]) {
      if (mod(4 * candidate - steps, 7) === 0 && mod(7 * candidate - semitones, 12) === 0) return candidate;
    }
  }
  throw new RangeError(`Not an interval: ${String(steps)} steps, ${String(semitones)} semitones`);
}

/** Key as written for an instrument, from the concert key of the measure (data model § 4.1). */
export function writtenKeyFifths(concertFifths: number, instrument: Instrument): number {
  const { steps, semitones } = instrument.writtenToSounding;
  return concertFifths + intervalFifths(-steps, -semitones);
}

/**
 * The pitch written by a click on a staff position: the key signature decides the accidental
 * unless one is chosen (NOT-3: in D major the top line writes F♯).
 */
export function pitchAtStaffPosition(step: Step, octave: number, writtenFifths: number, alter?: number): Pitch {
  return { step, octave, alter: alter ?? keyAlter(writtenFifths, step) };
}
