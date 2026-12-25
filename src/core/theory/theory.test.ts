import { describe, expect, it } from 'vitest';
import { GUITAR, PIANO } from '../testing';
import { pitchOfFret, placeOnFretboard } from './fretboard';
import {
  intervalFifths,
  keyAlter,
  pitchAtStaffPosition,
  spellMidi,
  spellings,
  transposePitch,
  writtenKeyFifths,
} from './spelling';

const fretted = GUITAR.fretted ?? { tuning: [], frets: 0, capo: 0 };

describe('spelling', () => {
  it('NOT-3: a click on the second line of the treble clef writes G4', () => {
    expect(pitchAtStaffPosition('G', 4, 0)).toEqual({ step: 'G', alter: 0, octave: 4 });
  });
  it('NOT-3: in D major the top line writes F sharp, with no sign shown', () => {
    expect(pitchAtStaffPosition('F', 5, 2)).toEqual({ step: 'F', alter: 1, octave: 5 });
    expect(pitchAtStaffPosition('F', 5, 2, 0)).toEqual({ step: 'F', alter: 0, octave: 5 });
  });
  it('knows the key signatures', () => {
    expect(keyAlter(3, 'G')).toBe(1);
    expect(keyAlter(3, 'D')).toBe(0);
    expect(keyAlter(-2, 'E')).toBe(-1);
    expect(keyAlter(-2, 'A')).toBe(0);
    expect(keyAlter(0, 'B')).toBe(0);
  });
  it('§ 4.1: names a sound after the key first, then naturals, then sharps or flats', () => {
    expect(spellMidi(66, 2)).toEqual({ step: 'F', alter: 1, octave: 4 });
    expect(spellMidi(66, -6)).toEqual({ step: 'G', alter: -1, octave: 4 });
    expect(spellMidi(61, 0)).toEqual({ step: 'C', alter: 1, octave: 4 });
    expect(spellMidi(61, -1)).toEqual({ step: 'D', alter: -1, octave: 4 });
    expect(spellMidi(60, 7)).toEqual({ step: 'B', alter: 1, octave: 3 });
    expect(spellings(60).length).toBeGreaterThanOrEqual(3);
  });
  it('transposes by interval and refuses triple accidentals', () => {
    expect(transposePitch({ step: 'C', alter: 0, octave: 4 }, 1, 2)).toEqual({ step: 'D', alter: 0, octave: 4 });
    expect(transposePitch({ step: 'E', alter: 0, octave: 5 }, -7, -12)).toEqual({ step: 'E', alter: 0, octave: 4 });
    expect(transposePitch({ step: 'B', alter: 2, octave: 4 }, 0, 1)).toBeUndefined();
  });
  it('computes written keys of transposing instruments', () => {
    expect(intervalFifths(1, 2)).toBe(2);
    expect(intervalFifths(-7, -12)).toBe(0);
    expect(() => intervalFifths(1, 5)).toThrow(RangeError);
    const clarinet = { ...PIANO, writtenToSounding: { semitones: -2, steps: -1 } };
    expect(writtenKeyFifths(0, clarinet)).toBe(2);
    expect(writtenKeyFifths(3, GUITAR)).toBe(3);
  });
});

describe('§ 4.5: fretboard placement (TAB-10)', () => {
  it('chooses the lowest fret, then the highest string', () => {
    expect(placeOnFretboard(fretted, 64)).toEqual({ string: 1, fret: 0 });
    expect(placeOnFretboard(fretted, 59)).toEqual({ string: 2, fret: 0 });
    expect(placeOnFretboard(fretted, 60)).toEqual({ string: 2, fret: 1 });
  });
  it('skips strings already used in the event, and gives up when none is left', () => {
    expect(placeOnFretboard(fretted, 64, new Set([1]))).toEqual({ string: 2, fret: 5 });
    expect(placeOnFretboard(fretted, 30)).toBeUndefined();
    expect(placeOnFretboard(fretted, 100)).toBeUndefined();
  });
  it('accounts for the capo', () => {
    expect(placeOnFretboard({ ...fretted, capo: 2 }, 66)).toEqual({ string: 1, fret: 0 });
  });
  it('names the written pitch of a fret', () => {
    expect(pitchOfFret(GUITAR, 6, 0, 0)).toEqual({ step: 'E', alter: 0, octave: 3 });
    expect(pitchOfFret(GUITAR, 9, 0, 0)).toBeUndefined();
  });
});
