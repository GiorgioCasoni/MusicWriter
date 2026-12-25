/**
 * Chord positions offered for a symbol (CHD-6, CHD-7, specification § 1.6): the user's own first, then
 * the included library. The library covers the six-string guitar and the ukulele in standard tuning; a
 * seven-string guitar gets the six-string shapes with string 7 not played; a keyboard gets the root
 * position and the inversions, built from the notes of the chord. Other instruments get nothing: the
 * dialog then opens on an empty grid. Nothing is chosen for the user.
 */
import guitarData from '../../../resources/chords/guitar.json';
import ukuleleData from '../../../resources/chords/ukulele.json';
import { pitchToMidi, STEP_SEMITONES, STEPS, type Step } from '../model/pitch';
import type { ChordShape, Pitch } from '../model/schema';
import { type ChordQuality, libraryKey, type ParsedChord, parseChordSymbol, rootClass } from '../theory/chord-symbols';

export type FrettedShape = Extract<ChordShape, { kind: 'fretted' }>;
export type KeyboardShape = Extract<ChordShape, { kind: 'keyboard' }>;
/** A shape not yet in a document: no id. */
export type ShapeDraft = Omit<FrettedShape, 'id'> | Omit<KeyboardShape, 'id'>;

type Fret = number | 'x';
interface LibraryPosition {
  frets: Fret[];
  fingers: (1 | 2 | 3 | 4 | null)[];
  barres: { fret: number; firstString: number; lastString: number }[];
  firstFret: number;
}
interface LibraryFile {
  source: string;
  tuning: number[];
  positions: Record<string, LibraryPosition[]>;
}

export const GUITAR_LIBRARY = guitarData as LibraryFile;
export const UKULELE_LIBRARY = ukuleleData as LibraryFile;

/** For what the positions are wanted: a tuning, or a keyboard. */
export type ShapeTarget = { kind: 'fretted'; tuning: readonly number[] } | { kind: 'keyboard' };

const sameTuning = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** Frets drawn: at least 4, enough for the highest fret of the shape. */
export function visibleFretsFor(frets: readonly Fret[], firstFret: number): number {
  const highest = Math.max(firstFret, ...frets.filter((f): f is number => f !== 'x'));
  return Math.min(12, Math.max(4, highest - firstFret + 1));
}

function fromLibrary(position: LibraryPosition, symbol: string, tuning: readonly number[], extra: number) {
  const frets: Fret[] = [...position.frets, ...Array<Fret>(extra).fill('x')];
  const shape: Omit<FrettedShape, 'id'> = {
    kind: 'fretted',
    symbol,
    tuning: [...tuning],
    frets,
    fingers: [...position.fingers, ...Array<null>(extra).fill(null)],
    barres: position.barres.map((b) => ({ ...b })),
    firstFret: position.firstFret,
    visibleFrets: visibleFretsFor(frets, position.firstFret),
  };
  return shape;
}

/** The library for a tuning, and how many low strings it leaves unplayed. */
function libraryFor(tuning: readonly number[]): { library: LibraryFile; extra: number } | undefined {
  for (const library of [GUITAR_LIBRARY, UKULELE_LIBRARY]) {
    if (sameTuning(tuning, library.tuning)) return { library, extra: 0 };
  }
  // Seven-string guitar: the six-string shapes, string 7 not played.
  if (tuning.length === 7 && sameTuning(tuning.slice(0, 6), GUITAR_LIBRARY.tuning)) {
    return { library: GUITAR_LIBRARY, extra: 1 };
  }
  return undefined;
}

// ------------------------------------------------------------------ keyboard

/** Degree of an interval above the root (1 = root, 3 = third…), as the chord spells it. */
function degreeOf(interval: number, quality: ChordQuality): number {
  const has = (i: number): boolean => quality.required.includes(i) || quality.optional.includes(i);
  switch (interval) {
    case 0:
      return 1;
    case 1:
    case 2:
      return 2;
    case 3:
      return has(4) ? 2 : 3; // ♯9 beside a major third
    case 4:
      return 3;
    case 5:
      return 4;
    case 6:
      return has(7) ? 4 : 5; // ♯11 beside a fifth, otherwise ♭5
    case 7:
      return 5;
    case 8:
      return has(7) ? 6 : 5; // ♭13 beside a fifth, otherwise ♯5
    case 9:
      return quality.suffix === 'dim7' ? 7 : 6;
    default:
      return 7;
  }
}

/** Spells the pitch at `midi` as the given degree above the root. */
function spellDegree(rootStep: Step, degree: number, midi: number): Pitch {
  const step = STEPS[(STEPS.indexOf(rootStep) + degree - 1) % 7] ?? 'C';
  const pc = ((midi % 12) + 12) % 12;
  let alter = pc - STEP_SEMITONES[step];
  if (alter > 6) alter -= 12;
  if (alter < -6) alter += 12;
  const octave = Math.floor((midi - alter) / 12) - 1;
  return { step, alter, octave };
}

function keyboardShape(symbol: string, notes: Pitch[]): Omit<KeyboardShape, 'id'> {
  const midis = notes.map(pitchToMidi);
  const lowest = Math.min(...midis);
  const highest = Math.max(...midis);
  const firstOctave = Math.max(0, Math.floor(lowest / 12) - 1);
  const firstC = (firstOctave + 1) * 12;
  const octaves = Math.min(4, Math.max(1, Math.ceil((highest - firstC) / 12)));
  return { kind: 'keyboard', symbol, notes, firstOctave, octaves };
}

/**
 * Root position and inversions, in close position around middle C. With a bass after the slash, the
 * bass stays below and the notes above it are inverted.
 */
export function keyboardPositions(symbol: string, chord: ParsedChord): Omit<KeyboardShape, 'id'>[] {
  const root = rootClass(chord);
  const intervals = [...new Set([...chord.quality.required, ...chord.quality.optional])].sort((a, b) => a - b);
  const tones = intervals.map((interval) => ({
    pc: (root + interval) % 12,
    degree: degreeOf(interval, chord.quality),
  }));
  const bass = chord.bass;
  const bassPc = bass ? (STEP_SEMITONES[bass.step] + bass.alter + 12) % 12 : undefined;
  const upper = bassPc === undefined ? tones : tones.filter((t) => t.pc !== bassPc);
  const shapes: Omit<KeyboardShape, 'id'>[] = [];
  for (let inversion = 0; inversion < upper.length; inversion++) {
    const order = [...upper.slice(inversion), ...upper.slice(0, inversion)];
    const notes: Pitch[] = [];
    // The bass, if any, in octave 3; the chord from octave 4 upwards, each note above the previous one.
    if (bass && bassPc !== undefined) notes.push(spellDegree(bass.step, 1, 48 + bassPc));
    let previous: number | undefined;
    for (const tone of order) {
      const midi = previous === undefined ? 60 + tone.pc : previous + 1 + ((tone.pc - previous - 1 + 120) % 12);
      notes.push(spellDegree(chord.root.step, tone.degree, midi));
      previous = midi;
    }
    shapes.push(keyboardShape(symbol, notes));
  }
  return shapes;
}

// ------------------------------------------------------------------ proposals

/** The included positions for a symbol, in library order. */
export function libraryPositions(symbol: string, target: ShapeTarget): ShapeDraft[] {
  const chord = parseChordSymbol(symbol);
  if (!chord) return [];
  if (target.kind === 'keyboard') return keyboardPositions(symbol, chord);
  const found = libraryFor(target.tuning);
  if (!found) return [];
  return (found.library.positions[libraryKey(chord)] ?? []).map((p) =>
    fromLibrary(p, symbol, target.tuning, found.extra),
  );
}

/** Whether a shape of the user's own is meant for this symbol and target. */
function matches(shape: ShapeDraft, symbol: string, target: ShapeTarget): boolean {
  if (shape.kind !== target.kind) return false;
  if (shape.kind === 'fretted' && target.kind === 'fretted' && !sameTuning(shape.tuning, target.tuning)) return false;
  const a = parseChordSymbol(shape.symbol);
  const b = parseChordSymbol(symbol);
  return a && b ? libraryKey(a) === libraryKey(b) : shape.symbol.trim() === symbol.trim();
}

export interface Proposal {
  shape: ShapeDraft;
  source: 'personal' | 'library';
}

/** CHD-6, CHD-7: the user's own positions first, then the library's. */
export function proposals(symbol: string, target: ShapeTarget, personal: readonly ShapeDraft[]): Proposal[] {
  const own = personal
    .filter((shape) => matches(shape, symbol, target))
    .map((shape): Proposal => ({ shape: { ...shape, symbol }, source: 'personal' }));
  const included = libraryPositions(symbol, target).map((shape): Proposal => ({ shape, source: 'library' }));
  return [...own, ...included];
}

/** An empty grid for a tuning (CHD-6: no positions found). */
export function emptyFretted(symbol: string, tuning: readonly number[]): Omit<FrettedShape, 'id'> {
  return {
    kind: 'fretted',
    symbol,
    tuning: [...tuning],
    frets: tuning.map(() => 'x' as const),
    barres: [],
    firstFret: 1,
    visibleFrets: 4,
  };
}

/** An empty keyboard of one octave from middle C. */
export function emptyKeyboard(symbol: string): Omit<KeyboardShape, 'id'> {
  return { kind: 'keyboard', symbol, notes: [], firstOctave: 4, octaves: 1 };
}
