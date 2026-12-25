/**
 * The instruments offered when a part is added (NOT-1). Names are interface text: they come from the
 * translations, keyed by `key`, and are copied into the document when the part is created.
 * Tunings are sounding MIDI pitches from string 1, the highest (data model § 4.1).
 */
import type { Clef, Instrument, Part } from '../model/schema';

export const INSTRUMENT_KEYS = [
  'voice',
  'piano',
  'classicalGuitar',
  'acousticGuitar',
  'electricGuitar',
  'sevenStringGuitar',
  'bass4',
  'bass5',
  'ukulele',
  'mandolin',
  'banjo',
  'violin',
  'viola',
  'cello',
  'doubleBass',
  'flute',
  'oboe',
  'clarinet',
  'bassoon',
  'altoSax',
  'tenorSax',
  'trumpet',
  'horn',
  'trombone',
  'tuba',
  'drums',
] as const;
export type InstrumentKey = (typeof INSTRUMENT_KEYS)[number];

export interface CatalogEntry {
  key: InstrumentKey;
  kind: Instrument['kind'];
  midiProgram: number;
  writtenToSounding: Instrument['writtenToSounding'];
  /** One clef per staff: two for the piano. */
  clefs: Clef[];
  view: Part['view'];
  fretted?: NonNullable<Instrument['fretted']>;
  percussionMap?: NonNullable<Instrument['percussionMap']>;
}

const CONCERT = { semitones: 0, steps: 0 };
const OCTAVE_DOWN = { semitones: -12, steps: -7 };

const pitched = (key: InstrumentKey, midiProgram: number, clef: Clef, writtenToSounding = CONCERT): CatalogEntry => ({
  key,
  kind: 'pitched',
  midiProgram,
  writtenToSounding,
  clefs: [clef],
  view: 'staff',
});

const fretted = (
  key: InstrumentKey,
  midiProgram: number,
  tuning: number[],
  frets: number,
  clef: Clef,
  writtenToSounding = OCTAVE_DOWN,
): CatalogEntry => ({
  key,
  kind: 'fretted',
  midiProgram,
  writtenToSounding,
  clefs: [clef],
  view: 'staff+tab',
  fretted: { tuning, frets, capo: 0 },
});

const STANDARD_GUITAR = [64, 59, 55, 50, 45, 40];

/**
 * General MIDI drum sounds on the usual staff positions. Each position holds one sound,
 * so a click on the staff always names exactly one of them.
 */
export const DRUM_MAP: NonNullable<Instrument['percussionMap']> = [
  { key: 'crash', name: 'Crash', position: { step: 'B', alter: 0, octave: 5 }, head: 'x', midi: 49 },
  { key: 'hiHatOpen', name: 'Hi-hat open', position: { step: 'A', alter: 0, octave: 5 }, head: 'circleX', midi: 46 },
  { key: 'hiHat', name: 'Hi-hat', position: { step: 'G', alter: 0, octave: 5 }, head: 'x', midi: 42 },
  { key: 'ride', name: 'Ride', position: { step: 'F', alter: 0, octave: 5 }, head: 'x', midi: 51 },
  { key: 'highTom', name: 'High tom', position: { step: 'E', alter: 0, octave: 5 }, head: 'normal', midi: 50 },
  { key: 'midTom', name: 'Mid tom', position: { step: 'D', alter: 0, octave: 5 }, head: 'normal', midi: 47 },
  { key: 'snare', name: 'Snare', position: { step: 'C', alter: 0, octave: 5 }, head: 'normal', midi: 38 },
  { key: 'floorTom', name: 'Floor tom', position: { step: 'A', alter: 0, octave: 4 }, head: 'normal', midi: 43 },
  { key: 'kick', name: 'Kick', position: { step: 'F', alter: 0, octave: 4 }, head: 'normal', midi: 36 },
];

export const CATALOG: Readonly<Record<InstrumentKey, CatalogEntry>> = {
  voice: pitched('voice', 52, 'treble'),
  piano: {
    key: 'piano',
    kind: 'keyboard',
    midiProgram: 0,
    writtenToSounding: CONCERT,
    clefs: ['treble', 'bass'],
    view: 'staff',
  },
  classicalGuitar: fretted('classicalGuitar', 24, STANDARD_GUITAR, 19, 'treble8vb'),
  acousticGuitar: fretted('acousticGuitar', 25, STANDARD_GUITAR, 20, 'treble8vb'),
  electricGuitar: fretted('electricGuitar', 27, STANDARD_GUITAR, 24, 'treble8vb'),
  sevenStringGuitar: fretted('sevenStringGuitar', 27, [...STANDARD_GUITAR, 35], 24, 'treble8vb'),
  bass4: fretted('bass4', 33, [43, 38, 33, 28], 24, 'bass'),
  bass5: fretted('bass5', 33, [43, 38, 33, 28, 23], 24, 'bass'),
  // Re-entrant G C E A: the fourth string is higher than the third.
  ukulele: fretted('ukulele', 24, [69, 64, 60, 67], 15, 'treble', CONCERT),
  mandolin: fretted('mandolin', 25, [76, 69, 62, 55], 17, 'treble', CONCERT),
  // Five-string banjo in open G, the short fifth string tuned to G4.
  banjo: fretted('banjo', 105, [62, 59, 55, 50, 67], 22, 'treble8vb'),
  violin: pitched('violin', 40, 'treble'),
  viola: pitched('viola', 41, 'alto'),
  cello: pitched('cello', 42, 'bass'),
  doubleBass: pitched('doubleBass', 43, 'bass', OCTAVE_DOWN),
  flute: pitched('flute', 73, 'treble'),
  oboe: pitched('oboe', 68, 'treble'),
  clarinet: pitched('clarinet', 71, 'treble', { semitones: -2, steps: -1 }),
  bassoon: pitched('bassoon', 70, 'bass'),
  altoSax: pitched('altoSax', 65, 'treble', { semitones: -9, steps: -5 }),
  tenorSax: pitched('tenorSax', 66, 'treble', { semitones: -14, steps: -8 }),
  trumpet: pitched('trumpet', 56, 'treble', { semitones: -2, steps: -1 }),
  horn: pitched('horn', 60, 'treble', { semitones: -7, steps: -4 }),
  trombone: pitched('trombone', 57, 'bass'),
  tuba: pitched('tuba', 58, 'bass'),
  drums: {
    key: 'drums',
    kind: 'percussion',
    midiProgram: 0,
    writtenToSounding: CONCERT,
    clefs: ['percussion'],
    view: 'staff',
    percussionMap: DRUM_MAP,
  },
};

/** The instrument stored in the document, without its id (the command assigns it). */
export function instrumentDefinition(
  entry: CatalogEntry,
  names: { name: string; shortName: string },
): Omit<Instrument, 'id'> {
  const definition: Omit<Instrument, 'id'> = {
    name: names.name,
    shortName: names.shortName,
    kind: entry.kind,
    midiProgram: entry.midiProgram,
    writtenToSounding: { ...entry.writtenToSounding },
  };
  if (entry.fretted) definition.fretted = { ...entry.fretted, tuning: [...entry.fretted.tuning] };
  if (entry.percussionMap)
    definition.percussionMap = entry.percussionMap.map((e) => ({ ...e, position: { ...e.position } }));
  return definition;
}
