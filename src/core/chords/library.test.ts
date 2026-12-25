import { describe, expect, it } from 'vitest';
import { pitchToMidi } from '../model/pitch';
import { classesFor, parseChordSymbol, parseLibraryKey } from '../theory/chord-symbols';
import {
  emptyFretted,
  emptyKeyboard,
  GUITAR_LIBRARY,
  keyboardPositions,
  libraryPositions,
  proposals,
  type ShapeDraft,
  UKULELE_LIBRARY,
} from './library';

const GUITAR = [64, 59, 55, 50, 45, 40];
const SEVEN = [...GUITAR, 35];
const UKULELE = [69, 64, 60, 67];

describe('every position of the library has only allowed notes and all the required ones', () => {
  it.each([
    ['guitar', GUITAR_LIBRARY],
    ['ukulele', UKULELE_LIBRARY],
  ])('%s', (_, library) => {
    let checked = 0;
    for (const [key, positions] of Object.entries(library.positions)) {
      const chord = parseLibraryKey(key);
      expect(chord, key).toBeDefined();
      if (!chord) continue;
      const { required, allowed } = classesFor(chord.root, chord.quality, chord.bass);
      for (const position of positions) {
        expect(position.frets).toHaveLength(library.tuning.length);
        const sounding = position.frets.flatMap((f, i) => (f === 'x' ? [] : [(library.tuning[i] ?? 0) + f]));
        const classes = new Set(sounding.map((m) => m % 12));
        const label = `${key} ${position.frets.join(',')}`;
        expect(
          [...classes].filter((c) => !allowed.has(c)),
          label,
        ).toEqual([]);
        expect(
          [...required].filter((c) => !classes.has(c)),
          label,
        ).toEqual([]);
        if (chord.bass !== undefined) expect(Math.min(...sounding) % 12, label).toBe(chord.bass);
        for (const barre of position.barres) {
          expect(position.frets[barre.firstString - 1], label).toBe(barre.fret);
          expect(position.frets[barre.lastString - 1], label).toBe(barre.fret);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1900);
  });
});

describe('CHD-6: positions offered for a symbol', () => {
  it('CHD-1: the first Am7 for the guitar is the open one: ×, ○, 2, ○, 1, ○ from the lowest string', () => {
    const [first] = libraryPositions('Am7', { kind: 'fretted', tuning: GUITAR });
    expect(first?.kind === 'fretted' && first.frets).toEqual([0, 1, 0, 2, 0, 'x']);
    expect(first?.kind === 'fretted' && first.firstFret).toBe(1);
  });

  it('Italian names find the same positions', () => {
    const target = { kind: 'fretted', tuning: GUITAR } as const;
    expect(libraryPositions('Lam7', target).map((s) => s.kind === 'fretted' && s.frets)).toEqual(
      libraryPositions('Am7', target).map((s) => s.kind === 'fretted' && s.frets),
    );
  });

  it('the shape keeps the symbol as typed', () => {
    const [first] = libraryPositions('Lam7', { kind: 'fretted', tuning: GUITAR });
    expect(first?.symbol).toBe('Lam7');
  });

  it('a seven-string guitar gets the six-string shapes with string 7 not played', () => {
    const six = libraryPositions('C', { kind: 'fretted', tuning: GUITAR });
    const seven = libraryPositions('C', { kind: 'fretted', tuning: SEVEN });
    expect(seven).toHaveLength(six.length);
    expect(seven[0]?.kind === 'fretted' && seven[0].frets).toEqual([0, 1, 0, 2, 3, 'x', 'x']);
  });

  it('the ukulele has its own library', () => {
    const [first] = libraryPositions('C', { kind: 'fretted', tuning: UKULELE });
    expect(first?.kind === 'fretted' && first.frets).toEqual([3, 0, 0, 0]);
  });

  it('other tunings and unknown symbols get nothing: the dialog opens on an empty grid', () => {
    expect(libraryPositions('C', { kind: 'fretted', tuning: [62, 59, 55, 50, 45, 38] })).toEqual([]);
    expect(libraryPositions('C', { kind: 'fretted', tuning: [43, 38, 33, 28] })).toEqual([]);
    expect(libraryPositions('Cxyz', { kind: 'fretted', tuning: GUITAR })).toEqual([]);
  });

  it('slash chords have the bass below', () => {
    const shapes = libraryPositions('C/E', { kind: 'fretted', tuning: GUITAR });
    expect(shapes.length).toBeGreaterThan(0);
    for (const s of shapes) {
      if (s.kind !== 'fretted') continue;
      const low = Math.min(...s.frets.flatMap((f, i) => (f === 'x' ? [] : [(GUITAR[i] ?? 0) + f])));
      expect(low % 12).toBe(4);
    }
  });

  it('open positions near the nut come first, then by first fret', () => {
    const shapes = libraryPositions('G', { kind: 'fretted', tuning: GUITAR });
    const firsts = shapes.map((s) => (s.kind === 'fretted' ? s.firstFret : 0));
    expect(firsts[0]).toBe(1);
    expect(firsts.slice(1)).toEqual([...firsts.slice(1)].sort((a, b) => a - b));
  });
});

describe('CHD-5: keyboard positions are the root position and the inversions', () => {
  it('C major: C E G, E G C, G C E around middle C', () => {
    const chord = parseChordSymbol('C');
    if (!chord) throw new Error('not read');
    const names = keyboardPositions('C', chord).map((s) =>
      s.notes.map((n) => `${n.step}${n.alter === 1 ? '#' : n.alter === -1 ? 'b' : ''}${String(n.octave)}`).join(' '),
    );
    expect(names).toEqual(['C4 E4 G4', 'E4 G4 C5', 'G4 C5 E5']);
  });

  it('notes are spelled from the chord: Bb7 has Ab, F#m has A and C#, Cdim7 has Bbb', () => {
    const spelled = (symbol: string): string => {
      const chord = parseChordSymbol(symbol);
      const [first] = chord ? keyboardPositions(symbol, chord) : [];
      return (first?.notes ?? [])
        .map((n) => `${n.step}${'#'.repeat(Math.max(0, n.alter))}${'b'.repeat(Math.max(0, -n.alter))}`)
        .join(' ');
    };
    expect(spelled('Bb7')).toBe('Bb D F Ab');
    expect(spelled('F#m')).toBe('F# A C#');
    expect(spelled('Cdim7')).toBe('C Eb Gb Bbb');
    expect(spelled('C/G')).toBe('G C E');
    expect(spelled('C7b5')).toBe('C E Gb Bb');
    expect(spelled('Caug')).toBe('C E G#');
    expect(spelled('C9#11')).toBe('C D E F# G Bb');
    expect(spelled('C7#9')).toBe('C D# E G Bb');
    expect(spelled('C13')).toBe('C D E G A Bb');
    expect(spelled('Cm7b5')).toBe('C Eb Gb Bb');
  });

  it('the drawn keys cover every note', () => {
    const chord = parseChordSymbol('Cmaj13');
    if (!chord) throw new Error('not read');
    for (const shape of keyboardPositions('Cmaj13', chord)) {
      const first = (shape.firstOctave + 1) * 12;
      for (const n of shape.notes) {
        expect(pitchToMidi(n)).toBeGreaterThanOrEqual(first);
        expect(pitchToMidi(n)).toBeLessThanOrEqual(first + shape.octaves * 12);
      }
    }
  });
});

describe('CHD-7: the user positions come before the included ones', () => {
  const mine: ShapeDraft = {
    kind: 'fretted',
    symbol: 'Lam7',
    tuning: GUITAR,
    frets: [5, 5, 5, 5, 7, 5],
    barres: [{ fret: 5, firstString: 1, lastString: 6 }],
    firstFret: 5,
    visibleFrets: 4,
  };

  it('found under any name of the same chord, for the same tuning only', () => {
    const list = proposals('Am7', { kind: 'fretted', tuning: GUITAR }, [mine]);
    expect(list[0]).toEqual({ shape: { ...mine, symbol: 'Am7' }, source: 'personal' });
    expect(list[1]?.source).toBe('library');
    expect(proposals('Am7', { kind: 'fretted', tuning: SEVEN }, [mine])[0]?.source).toBe('library');
    expect(proposals('Am', { kind: 'fretted', tuning: GUITAR }, [mine])[0]?.source).toBe('library');
  });

  it('an unrecognised symbol matches as written', () => {
    const odd = { ...mine, symbol: 'Amxyz' };
    expect(proposals('Amxyz', { kind: 'fretted', tuning: GUITAR }, [odd])).toHaveLength(1);
    expect(proposals('Amxy', { kind: 'fretted', tuning: GUITAR }, [odd])).toHaveLength(0);
  });
});

describe('CHD-6: with no positions, an empty grid', () => {
  it('every string not played, from the nut; an empty keyboard of one octave', () => {
    expect(emptyFretted('X', [43, 38, 33, 28])).toEqual({
      kind: 'fretted',
      symbol: 'X',
      tuning: [43, 38, 33, 28],
      frets: ['x', 'x', 'x', 'x'],
      barres: [],
      firstFret: 1,
      visibleFrets: 4,
    });
    expect(emptyKeyboard('X')).toEqual({ kind: 'keyboard', symbol: 'X', notes: [], firstOctave: 4, octaves: 1 });
  });
});
