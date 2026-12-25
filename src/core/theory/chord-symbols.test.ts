import { describe, expect, it } from 'vitest';
import { chordClasses, chordFromParts, displayChordSymbol, libraryKey, parseChordSymbol } from './chord-symbols';

const read = (symbol: string): string | undefined => {
  const chord = parseChordSymbol(symbol);
  return chord && libraryKey(chord);
};

describe('CHD-10: chord symbols', () => {
  it.each([
    ['C', '0:'],
    ['Cm', '0:m'],
    ['C-', '0:m'],
    ['C7', '0:7'],
    ['Cmaj7', '0:maj7'],
    ['CΔ', '0:maj7'],
    ['C7M', '0:maj7'],
    ['Cm7b5', '0:m7b5'],
    ['Cø', '0:m7b5'],
    ['Cdim', '0:dim'],
    ['C°', '0:dim'],
    ['Caug', '0:aug'],
    ['C+', '0:aug'],
    ['Csus4', '0:sus4'],
    ['Cadd9', '0:add9'],
    ['C/G', '0:/7'],
  ])('%s is read', (symbol, key) => {
    expect(read(symbol)).toBe(key);
  });

  it.each([
    ['Do', '0:'],
    ['Lam7', '9:m7'],
    ['Sib', '10:'],
    ['Fa#m', '6:m'],
    ['Solsus4', '7:sus4'],
    ['Mi7', '4:7'],
    ['Re/Fa#', '2:/6'],
    ['do', '0:'],
    ['Sim7b5', '11:m7b5'],
    ['Reb', '1:'],
  ])('the Italian name %s is read', (symbol, key) => {
    expect(read(symbol)).toBe(key);
  });

  it.each([
    ['Bb', '10:'],
    ['B♭m', '10:m'],
    ['F#7', '6:7'],
    ['Faug', '5:aug'],
    ['Fa', '5:'],
    ['am', '9:m'],
    ['C6/9', '0:69'],
    ['Cm(maj7)', '0:mmaj7'],
    ['Em/B', '4:m/11'],
    ['A7(b9)', '9:7b9'],
    [' G7 ', '7:7'],
  ])('also %s', (symbol, key) => {
    expect(read(symbol)).toBe(key);
  });

  it.each(['', 'H7', 'Cxyz', 'C/H', 'N.C.', '%', 'C7(b9,#11)'])(
    '%j is not recognised, and stays as typed',
    (symbol) => {
      expect(parseChordSymbol(symbol)).toBeUndefined();
      expect(displayChordSymbol(symbol, 'italian')).toBe(symbol);
    },
  );

  it('the notes a position may and must contain', () => {
    const am7 = parseChordSymbol('Am7');
    if (!am7) throw new Error('not read');
    const { required, allowed } = chordClasses(am7);
    expect([...required].sort((a, b) => a - b)).toEqual([0, 7, 9]);
    expect([...allowed].sort((a, b) => a - b)).toEqual([0, 4, 7, 9]);
    const slash = parseChordSymbol('C/G');
    expect(slash && [...chordClasses(slash).required].sort((a, b) => a - b)).toEqual([0, 4, 7]);
  });
});

describe('CHD-11: international or Italian names', () => {
  it.each([
    ['Am7', 'italian', 'Lam7'],
    ['Lam7', 'international', 'Am7'],
    ['Sib7', 'international', 'Bb7'],
    ['F#m', 'italian', 'Fa#m'],
    ['C/G', 'italian', 'Do/Sol'],
    ['Re/F#', 'international', 'D/F#'],
    ['Re/F#', 'italian', 'Re/Fa#'],
    ['CΔ', 'italian', 'DoΔ'],
    ['B♭m', 'italian', 'Si♭m'],
    ['Lam7', 'italian', 'Lam7'],
    ['am', 'international', 'am'],
  ] as const)('%s is shown as %s → %s; only the note names change', (symbol, names, shown) => {
    expect(displayChordSymbol(symbol, names)).toBe(shown);
  });
});

describe('the library source gives root and suffix apart', () => {
  it.each([
    ['A', 'b13b9', undefined],
    ['A', 'm7', '9:m7'],
    ['C#', '', '1:'],
    ['E', 'm/B', '4:m/11'],
    ['E', '/H', undefined],
    ['H', 'm', undefined],
    ['C', 'xyz/G', undefined],
  ])('%s + %j', (root, suffix, key) => {
    const chord = chordFromParts(root, suffix);
    expect(chord && libraryKey(chord)).toBe(key);
  });
});
