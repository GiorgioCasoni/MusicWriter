/**
 * What an import reports (GPI-3, GPI-4). Kept apart from the converter so that the interface can use
 * these types without bundling alphaTab, which runs in a worker (architecture § 3.9).
 */
import type { MusicDocument } from '../core/model/schema';

/** Files larger than this are refused before they are read (architecture § 3.9). */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

/** An import that runs longer than this is stopped (architecture § 3.9). */
export const IMPORT_TIMEOUT_MS = 30_000;

/**
 * Something of the file that was left out or simplified. Every code has a text in the translations,
 * under `import.issue.<code>`.
 */
export const IMPORT_ISSUE_CODES = [
  // Tracks and instruments
  'trackStrings',
  'trackStaves',
  'trackEmpty',
  // Measures
  'timeSignature',
  'tempoInsideMeasure',
  'tempoChange',
  'tripletFeel',
  'freeTime',
  'direction',
  'simile',
  'pedal',
  // Rhythm
  'duration',
  'measureShort',
  'measureLong',
  'voices',
  'tupletBroken',
  'grace',
  // Notes
  'fretRange',
  'stringConflict',
  'drumSound',
  'tie',
  // Techniques
  'bendShape',
  'whammy',
  'slideInOut',
  'harmonicKind',
  'tapping',
  'slapPop',
  'trill',
  'fingering',
  'fade',
  'wah',
  'rasgueado',
  'golpe',
  'barre',
  'ottava',
  'dynamic',
  'ornament',
  'spanBroken',
  // Chords and words
  'chordDiagram',
  'chordName',
  'lyricsOnRest',
] as const;
export type ImportIssueCode = (typeof IMPORT_ISSUE_CODES)[number];

/** One kind of simplification in one part: the measures are numbered from 1, in increasing order. */
export interface ImportIssue {
  code: ImportIssueCode;
  /** The part's name; undefined for what concerns the whole score (tempo, directions). */
  part?: string;
  measures: number[];
}

export const IMPORT_FAILURE_CODES = ['notGuitarPro', 'damaged', 'empty', 'tooLarge', 'timeout', 'internal'] as const;
export type ImportFailureCode = (typeof IMPORT_FAILURE_CODES)[number];

export type ImportResult =
  | { ok: true; doc: MusicDocument; issues: ImportIssue[]; format: GuitarProFormat }
  | { ok: false; failure: ImportFailureCode; detail?: string };

export type GuitarProFormat = 'gp3' | 'gp4' | 'gp5' | 'gpx' | 'gp';

/** Interface texts the converter needs (GEN-1: no text written in the code). */
export interface ImportTexts {
  /** A track without a name: `{{n}}` is its number. */
  untitledTrack: string;
}

/** What the page sends to the import worker. */
export interface ImportRequest {
  bytes: Uint8Array;
  texts: ImportTexts;
}

/** Measures as a short text: 1, 3–5, 9. */
export function measureRanges(measures: readonly number[]): string {
  const parts: string[] = [];
  let start: number | undefined;
  let previous: number | undefined;
  for (const m of [...measures, Number.NaN]) {
    if (previous !== undefined && m === previous + 1) {
      previous = m;
      continue;
    }
    if (start !== undefined && previous !== undefined)
      parts.push(start === previous ? String(start) : `${String(start)}–${String(previous)}`);
    start = m;
    previous = m;
  }
  return parts.join(', ');
}
