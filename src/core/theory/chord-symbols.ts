/**
 * Chord symbols (CHD-10, CHD-11): reading what the user typed, in international (C D E) or Italian
 * (Do Re Mi) names, and writing it back in either. A symbol that is not understood is never an error:
 * it stays written as typed, and the app simply offers no positions for it.
 *
 * This file imports types only, so that `scripts/build-chord-library.ts` can load it with Node.
 */
import type { Step } from '../model/pitch';

export type NoteNames = 'international' | 'italian';

const STEP_LIST: readonly Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Italian names of the steps. */
export const ITALIAN_STEP_NAMES: Record<Step, string> = {
  C: 'Do',
  D: 'Re',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};

/** Name of a step in the chosen system. */
export const stepName = (step: Step, names: NoteNames): string =>
  names === 'italian' ? ITALIAN_STEP_NAMES[step] : step;

/**
 * Intervals of a chord, as pitch classes above the root (0–11): the ones a position must contain and
 * the ones it may contain. Anything else is a foreign note.
 */
export interface ChordQuality {
  /** Canonical suffix, as written in the generated library ('' is the major triad). */
  suffix: string;
  required: readonly number[];
  optional: readonly number[];
  /** Other ways of writing it. */
  aliases: readonly string[];
}

// Intervals: 1 = 0, ♭9 = 1, 9 = 2, ♭3/♯9 = 3, 3 = 4, 11 = 5, ♭5/♯11 = 6, 5 = 7, ♯5/♭13 = 8, 6/13 = 9, ♭7 = 10, 7 = 11.
const q = (suffix: string, required: number[], optional: number[], aliases: string[] = []): ChordQuality => ({
  suffix,
  required,
  optional,
  aliases,
});

/**
 * Every chord the app recognises. Triads and sevenths need their root; ninths and beyond may leave out
 * the root and the fifth, as guitar voicings usually do. Eleventh chords need the seventh and the
 * eleventh; the third is optional, since it clashes with the eleventh and is usually left out. In the
 * thirteenth the eleventh is not allowed.
 */
export const CHORD_QUALITIES: readonly ChordQuality[] = [
  q('', [0, 4], [7], ['maj', 'M', 'major']),
  q('m', [0, 3], [7], ['min', '-', 'mi', 'minor']),
  q('5', [0, 7], []),
  q('dim', [0, 3, 6], [], ['°', 'o']),
  q('dim7', [0, 3, 6, 9], [], ['°7', 'o7']),
  q('aug', [0, 4, 8], [], ['+', '#5', '+5']),
  q('sus2', [0, 2], [7]),
  q('sus4', [0, 5], [7], ['sus']),
  q('7sus4', [0, 5, 10], [7], ['7sus']),
  q('6', [0, 4, 9], [7], ['M6', 'maj6']),
  q('m6', [0, 3, 9], [7], ['-6', 'min6']),
  q('69', [2, 4, 9], [0, 7], ['6/9', '6add9']),
  q('m69', [2, 3, 9], [0, 7], ['m6/9', '-69', '-6/9']),
  q('7', [0, 4, 10], [7]),
  q('7b5', [0, 4, 6, 10], [], ['7-5']),
  q('aug7', [0, 4, 8, 10], [], ['7#5', '+7', '7+5']),
  q('9', [2, 4, 10], [0, 7]),
  q('9b5', [2, 4, 6, 10], [0], ['9-5']),
  q('aug9', [2, 4, 8, 10], [0], ['9#5', '+9']),
  q('7b9', [1, 4, 10], [0, 7], ['7-9']),
  q('7#9', [3, 4, 10], [0, 7], ['7+9']),
  q('7b9#5', [1, 4, 8, 10], [0], ['aug7b9', '+7b9']),
  q('11', [5, 10], [0, 2, 4, 7]),
  q('9#11', [2, 4, 6, 10], [0, 7], ['9+11']),
  q('13', [4, 9, 10], [0, 2, 7]),
  q('13b9', [1, 4, 9, 10], [0, 7]),
  q('maj7', [0, 4, 11], [7], ['M7', 'Δ', 'Δ7', '7M', 'ma7', 'j7']),
  q('maj7b5', [0, 4, 6, 11], [], ['M7b5', 'Δb5', 'Δ7b5']),
  q('maj7#5', [0, 4, 8, 11], [], ['M7#5', 'Δ#5', 'Δ7#5', '+M7', 'augmaj7']),
  q('maj9', [2, 4, 11], [0, 7], ['M9', 'Δ9']),
  q('maj11', [4, 5, 11], [0, 2, 7], ['M11', 'Δ11']),
  q('maj13', [4, 9, 11], [0, 2, 7], ['M13', 'Δ13']),
  q('m7', [0, 3, 10], [7], ['-7', 'min7', 'mi7']),
  q('m7b5', [0, 3, 6, 10], [], ['ø', 'ø7', '-7b5', 'min7b5', 'm7-5']),
  q('m9', [2, 3, 10], [0, 7], ['-9', 'min9']),
  q('m9b5', [2, 3, 6, 10], [0], ['-9b5']),
  q('m11', [3, 5, 10], [0, 2, 7], ['-11', 'min11']),
  q('mmaj7', [0, 3, 11], [7], ['mM7', 'm7M', 'mΔ', 'mΔ7', '-Δ', '-Δ7', 'minmaj7', '-maj7', 'mmaj']),
  q('mmaj7b5', [0, 3, 6, 11], [], ['mM7b5', 'mΔb5', '-Δb5']),
  q('mmaj9', [2, 3, 11], [0, 7], ['mM9', 'mΔ9', '-Δ9']),
  q('mmaj11', [3, 5, 11], [0, 2, 7], ['mM11', 'mΔ11', '-Δ11']),
  q('add9', [0, 2, 4], [7], ['add2']),
  q('madd9', [0, 2, 3], [7], ['-add9', 'madd2', 'minadd9']),
];

const BY_SUFFIX = new Map<string, ChordQuality>();
for (const quality of CHORD_QUALITIES) {
  for (const name of [quality.suffix, ...quality.aliases]) BY_SUFFIX.set(name, quality);
}

/** The quality written in the library with this canonical suffix. */
export const qualityOf = (suffix: string): ChordQuality | undefined =>
  CHORD_QUALITIES.find((quality) => quality.suffix === suffix);

export interface NoteName {
  step: Step;
  /** −2…+2. */
  alter: number;
  /** The text the user typed for it, e.g. "Sib", "C#". */
  text: string;
  /** Which names the user typed. */
  names: NoteNames;
}

export interface ParsedChord {
  root: NoteName;
  quality: ChordQuality;
  /** The suffix exactly as typed, between the root and the bass. */
  suffixText: string;
  bass?: NoteName;
}

const ITALIAN = Object.entries(ITALIAN_STEP_NAMES).map(([step, name]) => ({ step: step as Step, name }));

/** Reads a note name at the start of `text`: every way it can be read, as [note, rest]. */
function readNoteNames(text: string): { note: NoteName; rest: string }[] {
  const readings: { note: NoteName; rest: string }[] = [];
  const accidentals = (head: string, step: Step, names: NoteNames): void => {
    let alter = 0;
    let i = head.length;
    // One kind of accidental, at most two.
    const first = text[i];
    const sign = first === '#' || first === '♯' ? 1 : first === 'b' || first === '♭' ? -1 : 0;
    readings.push({ note: { step, alter: 0, text: head, names }, rest: text.slice(i) });
    while (sign !== 0 && Math.abs(alter) < 2) {
      const c = text[i];
      const s = c === '#' || c === '♯' ? 1 : c === 'b' || c === '♭' ? -1 : 0;
      if (s !== sign) break;
      alter += s;
      i += 1;
      readings.push({ note: { step, alter, text: text.slice(0, i), names }, rest: text.slice(i) });
    }
  };
  for (const { step, name } of ITALIAN) {
    if (text.slice(0, name.length).toLowerCase() === name.toLowerCase()) {
      accidentals(text.slice(0, name.length), step, 'italian');
    }
  }
  const letter = text[0]?.toUpperCase();
  if (letter && (STEP_LIST as readonly string[]).includes(letter)) {
    accidentals(text.slice(0, 1), letter as Step, 'international');
  }
  return readings;
}

/** A note name standing alone, as after the slash of C/G. */
function readWholeNote(text: string): NoteName | undefined {
  return readNoteNames(text).find((r) => r.rest === '')?.note;
}

const normaliseSuffix = (suffix: string): string =>
  suffix
    .replace(/[\s()]/g, '')
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#');

/**
 * Reads a chord symbol. Returns undefined when the symbol is not recognised: the caller keeps the text
 * as it is. Among several readings (Fa + "ug"? F + "aug"!) the one whose suffix is known wins; the
 * longest root is tried first, then the longest accidental.
 */
export function parseChordSymbol(symbol: string): ParsedChord | undefined {
  const text = symbol.trim();
  if (text === '') return undefined;
  const readings = readNoteNames(text).sort((a, b) => a.rest.length - b.rest.length);
  for (const { note, rest } of readings) {
    const whole = BY_SUFFIX.get(normaliseSuffix(rest));
    if (whole) return { root: note, quality: whole, suffixText: rest };
    const slash = rest.lastIndexOf('/');
    if (slash < 0) continue;
    const quality = BY_SUFFIX.get(normaliseSuffix(rest.slice(0, slash)));
    const bass = readWholeNote(rest.slice(slash + 1));
    if (quality && bass) return { root: note, quality, suffixText: rest.slice(0, slash), bass };
  }
  return undefined;
}

/** A chord from its root and its suffix given apart, as the library source writes them. */
export function chordFromParts(root: string, suffix: string): ParsedChord | undefined {
  const note = readWholeNote(root);
  if (!note) return undefined;
  const whole = BY_SUFFIX.get(normaliseSuffix(suffix));
  if (whole) return { root: note, quality: whole, suffixText: suffix };
  const slash = suffix.lastIndexOf('/');
  const quality = slash < 0 ? undefined : BY_SUFFIX.get(normaliseSuffix(suffix.slice(0, slash)));
  const bass = slash < 0 ? undefined : readWholeNote(suffix.slice(slash + 1));
  return quality && bass ? { root: note, quality, suffixText: suffix.slice(0, slash), bass } : undefined;
}

const pc = (n: { step: Step; alter: number }): number => (((SEMITONES[n.step] + n.alter) % 12) + 12) % 12;

/** Pitch class (0 = C) of the root. */
export const rootClass = (chord: ParsedChord): number => pc(chord.root);
/** Pitch class of the bass: the one after the slash, otherwise the root. */
export const bassClass = (chord: ParsedChord): number => pc(chord.bass ?? chord.root);

/** The pitch classes a position may contain, and those it must contain. */
export function classesFor(
  root: number,
  quality: ChordQuality,
  bass?: number,
): { required: Set<number>; allowed: Set<number> } {
  const required = new Set(quality.required.map((i) => (root + i) % 12));
  const allowed = new Set([...required, ...quality.optional.map((i) => (root + i) % 12)]);
  if (bass !== undefined) {
    required.add(bass);
    allowed.add(bass);
  }
  return { required, allowed };
}

export const chordClasses = (chord: ParsedChord): { required: Set<number>; allowed: Set<number> } =>
  classesFor(rootClass(chord), chord.quality, chord.bass && pc(chord.bass));

/** Reads a library key back: root, quality and bass pitch classes. */
export function parseLibraryKey(key: string): { root: number; quality: ChordQuality; bass?: number } | undefined {
  const match = /^(\d+):([^/]*)(?:\/(\d+))?$/.exec(key);
  const quality = match && qualityOf(match[2] ?? '');
  if (!match || !quality) return undefined;
  const root = Number(match[1]);
  return match[3] === undefined ? { root, quality } : { root, quality, bass: Number(match[3]) };
}

/** Key of a chord in the library: root, canonical suffix and, for slash chords, the bass. */
export function libraryKey(chord: ParsedChord): string {
  const base = `${String(rootClass(chord))}:${chord.quality.suffix}`;
  return chord.bass ? `${base}/${String(pc(chord.bass))}` : base;
}

function writeNote(note: NoteName, names: NoteNames): string {
  if (names === note.names) return note.text;
  const accidentals = note.text.slice(note.names === 'italian' ? ITALIAN_STEP_NAMES[note.step].length : 1);
  return stepName(note.step, names) + accidentals;
}

/**
 * The symbol as shown on the page (CHD-11): only the note names change, the rest stays as typed.
 * An unrecognised symbol is shown as typed.
 */
export function displayChordSymbol(symbol: string, names: NoteNames): string {
  const chord = parseChordSymbol(symbol);
  if (!chord) return symbol;
  const lead = symbol.length - symbol.trimStart().length;
  const root = writeNote(chord.root, names);
  const bass = chord.bass ? `/${writeNote(chord.bass, names)}` : '';
  return `${symbol.slice(0, lead)}${root}${chord.suffixText}${bass}`;
}
