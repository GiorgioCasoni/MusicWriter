import type { Instrument, Pitch } from './schema';

export const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Middle C (C4) = 60. */
export const pitchToMidi = (p: Pitch): number => (p.octave + 1) * 12 + STEP_SEMITONES[p.step] + p.alter;

/** Diatonic position: C4 = 28 (4 × 7). One unit per line or space on the staff. */
export const diatonicIndex = (p: Pitch): number => p.octave * 7 + STEPS.indexOf(p.step);

export const samePitch = (a: Pitch, b: Pitch): boolean =>
  a.step === b.step && a.alter === b.alter && a.octave === b.octave;

/** Sounding MIDI pitch of a written pitch on the given instrument. */
export const soundingMidi = (p: Pitch, instrument: Instrument): number =>
  pitchToMidi(p) + instrument.writtenToSounding.semitones;
