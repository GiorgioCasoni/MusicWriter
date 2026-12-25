/** The note names in use (CHD-11), from the preferences: for the interface and for the pages. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { Step } from '../core/model/pitch';
import type { Pitch } from '../core/model/schema';
import { type NoteNames, stepName } from '../core/theory/chord-symbols';
import { ACCIDENTAL_TEXT } from './score/glyphs';

export const noteNamesStore = createStore<{ names: NoteNames }>(() => ({ names: 'international' }));

export const useNoteNames = (): NoteNames => useStore(noteNamesStore, (s) => s.names);

/** A step with its accidental, e.g. "Sib" or "Bb". */
export const noteName = (step: Step, alter: number, names: NoteNames): string =>
  `${stepName(step, names)}${ACCIDENTAL_TEXT[alter] ?? ''}`;

/** A pitch with its octave, e.g. "Sol3" or "G3". */
export const pitchName = (p: Pitch, names: NoteNames): string =>
  `${noteName(p.step, p.alter, names)}${String(p.octave)}`;
