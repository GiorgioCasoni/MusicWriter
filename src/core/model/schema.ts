/**
 * Music Writer document format (.mwr), version 1.
 * This file is the source of truth of the data model: the TypeScript types derive from the zod schemas.
 * Rules that a schema cannot express live in `invariants.ts`.
 *
 * Conventions that hold across the whole model:
 * - string 1 = the highest; every "per string" array has string 1 at index 0;
 * - frets count from the nut, or from the capo when there is one; 0 = open string;
 * - pitches are WRITTEN pitches, as on the staff; sounding pitches come from `writtenToSounding`;
 * - durations are exact fractions of a whole note, never floating-point numbers.
 */
import { z } from 'zod';

export const FORMAT_VERSION = 2;

const Id = z.string().min(1);
const Positive = z.number().int().positive();

/** [numerator, denominator] of a whole note: [1, 4] = a quarter. */
export const FractionSchema = z.tuple([z.number().int().nonnegative(), Positive]);

export const PitchSchema = z.strictObject({
  step: z.enum(['C', 'D', 'E', 'F', 'G', 'A', 'B']),
  alter: z.number().int().min(-2).max(2),
  octave: z.number().int().min(-1).max(10),
});

export const DurationSchema = z.strictObject({
  /** 1 = whole, 2 = half, 4 = quarter, 8 = eighth… */
  base: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(8), z.literal(16), z.literal(32), z.literal(64)]),
  dots: z.number().int().min(0).max(2),
});

export const ClefSchema = z.enum(['treble', 'treble8vb', 'bass', 'alto', 'tenor', 'percussion']);

// ---------------------------------------------------------------- instruments

export const FrettedSetupSchema = z.strictObject({
  /** Sounding MIDI pitches of the open strings, from string 1 (the highest). */
  tuning: z.array(z.number().int().min(0).max(127)).min(3).max(10),
  frets: z.number().int().min(4).max(36),
  capo: z.number().int().min(0).max(12),
});

export const InstrumentSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  shortName: z.string(),
  kind: z.enum(['pitched', 'keyboard', 'fretted', 'percussion']),
  /** General MIDI program, 0 to 127. Ignored for percussion. */
  midiProgram: z.number().int().min(0).max(127),
  /** Interval added to the written pitch to get the sounding pitch. Guitar: -12 semitones, -7 steps. */
  writtenToSounding: z.strictObject({ semitones: z.number().int(), steps: z.number().int() }),
  fretted: FrettedSetupSchema.optional(),
  /** Percussion only: what each staff position plays. */
  percussionMap: z
    .array(
      z.strictObject({
        key: Id,
        name: z.string().min(1),
        position: PitchSchema,
        head: z.enum(['normal', 'x', 'circleX', 'diamond']),
        midi: z.number().int().min(0).max(127),
      }),
    )
    .optional(),
});

// ---------------------------------------------------------------- chords

export const FrettedShapeSchema = z.strictObject({
  id: Id,
  kind: z.literal('fretted'),
  symbol: z.string(),
  /** Tuning the shape is meant for, as in FrettedSetup. */
  tuning: z.array(z.number().int().min(0).max(127)).min(3).max(10),
  /** One value per string: absolute fret, 0 = open, 'x' = not played. */
  frets: z.array(z.union([z.number().int().min(0).max(36), z.literal('x')])),
  fingers: z
    .array(z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal('T'), z.null()]))
    .optional(),
  barres: z.array(z.strictObject({ fret: Positive, firstString: Positive, lastString: Positive })),
  /** First fret drawn and number of visible frets. */
  firstFret: Positive,
  visibleFrets: z.number().int().min(3).max(12),
});

export const KeyboardShapeSchema = z.strictObject({
  id: Id,
  kind: z.literal('keyboard'),
  symbol: z.string(),
  notes: z.array(PitchSchema).min(1),
  /** Octave of the first C drawn and number of visible octaves. */
  firstOctave: z.number().int().min(0).max(8),
  octaves: z.number().int().min(1).max(4),
});

export const ChordShapeSchema = z.discriminatedUnion('kind', [FrettedShapeSchema, KeyboardShapeSchema]);

// ---------------------------------------------------------------- musical events

export const NoteSchema = z.strictObject({
  id: Id,
  /** Written pitch. For percussion, the position on the staff. */
  pitch: PitchSchema,
  /** Fretted instruments only. */
  string: Positive.optional(),
  fret: z.number().int().min(0).max(36).optional(),
  /** Percussion only: refers to Instrument.percussionMap[].key. */
  percussionKey: Id.optional(),
  /** Tie to the same pitch (and string) in the next event of the voice: data model § 4.3, rule 6. */
  tieToNext: z.boolean().optional(),
  accidentalDisplay: z.enum(['auto', 'always', 'courtesy']).optional(),
  dead: z.boolean().optional(),
  ghost: z.boolean().optional(),
  harmonic: z.enum(['natural', 'artificial']).optional(),
  vibrato: z.boolean().optional(),
  bend: z
    .strictObject({ kind: z.enum(['bend', 'bendRelease', 'preBend']), quarterTones: z.number().int().min(1).max(12) })
    .optional(),
});

export const GraceNoteSchema = z.strictObject({
  pitch: PitchSchema,
  string: Positive.optional(),
  fret: z.number().int().min(0).max(36).optional(),
});

export const EventSchema = z.strictObject({
  id: Id,
  /** 'space' takes time but is not drawn: it completes voices 2 to 4. */
  type: z.enum(['notes', 'rest', 'space']),
  duration: DurationSchema,
  notes: z.array(NoteSchema),
  /**
   * Whole-measure rest: the only event of its voice. It lasts the whole measure in any time signature
   * (pickups included), whatever `duration` says; `duration` is stored as a whole note.
   */
  fullMeasureRest: z.boolean().optional(),
  stem: z.enum(['auto', 'up', 'down']).optional(),
  beam: z.enum(['auto', 'break', 'join']).optional(),
  grace: z.strictObject({ slash: z.boolean(), notes: z.array(GraceNoteSchema).min(1) }).optional(),
  articulations: z
    .array(z.enum(['staccato', 'staccatissimo', 'tenuto', 'accent', 'marcato', 'fermata', 'upBow', 'downBow']))
    .optional(),
  ornament: z.enum(['trill', 'mordent', 'turn', 'tremolo1', 'tremolo2', 'tremolo3']).optional(),
  strum: z.enum(['down', 'up', 'arpeggio']).optional(),
  dynamic: z.enum(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz', 'fp']).optional(),
  text: z.strictObject({ value: z.string().min(1), placement: z.enum(['above', 'below']) }).optional(),
  chord: z.strictObject({ symbol: z.string().min(1), shapeId: Id.optional(), showDiagram: z.boolean() }).optional(),
  lyrics: z
    .array(
      z.strictObject({
        verse: Positive,
        text: z.string(),
        /** 'hyphen': the word goes on; 'extender': line up to the next syllable. */
        continues: z.enum(['none', 'hyphen', 'extender']),
      }),
    )
    .optional(),
});

export const TupletSchema = z.strictObject({
  id: Id,
  firstEventId: Id,
  eventCount: Positive,
  /** Triplet: actual 3, normal 2. */
  actual: Positive,
  normal: Positive,
});

export const VoiceSchema = z.strictObject({ events: z.array(EventSchema), tuplets: z.array(TupletSchema) });

export const RowMeasureSchema = z.strictObject({
  /** One to four voices. Voice 1 always fills the whole measure. */
  voices: z.array(VoiceSchema).min(1).max(4),
  /** Clef changes before the given event (the first of the measure included). */
  clefChanges: z.array(z.strictObject({ beforeEventId: Id, clef: ClefSchema })),
});

export const SpanSchema = z.strictObject({
  id: Id,
  kind: z.enum([
    'slur',
    'crescendo',
    'diminuendo',
    'ottavaUp',
    'ottavaDown',
    'pedal',
    'glissando',
    'hammerPull',
    'slide',
    'palmMute',
    'letRing',
  ]),
  fromEventId: Id,
  toEventId: Id,
  /** Required for hammerPull and slide, which link two notes on the same string. */
  fromNoteId: Id.optional(),
  toNoteId: Id.optional(),
  side: z.enum(['auto', 'above', 'below']),
});

// ---------------------------------------------------------------- score

export const PartSchema = z.strictObject({
  id: Id,
  instrumentId: Id,
  name: z.string(),
  shortName: z.string(),
  /** How the content is shown: 'tab' and 'staff+tab' only for 'fretted' instruments. It never changes the content. */
  view: z.enum(['staff', 'tab', 'staff+tab']),
  /** Stems and flags under the fret numbers; only with view 'tab'. */
  showTabRhythm: z.boolean(),
  /** Hidden parts stay in the document but are neither drawn nor exported. */
  visible: z.boolean(),
  /** One logical staff for most instruments, two for piano and similar. */
  rows: z
    .array(z.strictObject({ id: Id, clef: ClefSchema }))
    .min(1)
    .max(3),
  /** One item per measure of the block, in the order of ScoreBlock.measures. */
  measures: z.array(z.strictObject({ rows: z.array(RowMeasureSchema).min(1).max(3) })),
});

export const MeasureInfoSchema = z.strictObject({
  id: Id,
  /** Present on the first measure, then only where they change. */
  time: z
    .strictObject({
      beats: Positive,
      beatType: DurationSchema.shape.base,
      symbol: z.enum(['common', 'cut']).optional(),
    })
    .optional(),
  /** Fifths: negative = flats, positive = sharps. The key is in concert pitch. */
  key: z.strictObject({ fifths: z.number().int().min(-7).max(7), mode: z.enum(['major', 'minor']) }).optional(),
  /** Actual length, when different from the time signature (pickup). */
  actualDuration: FractionSchema.optional(),
  repeatStart: z.boolean().optional(),
  repeatEnd: z.strictObject({ times: z.number().int().min(2) }).optional(),
  /** Ending numbers: adjacent measures with the same numbers form one bracket. */
  volta: z.array(Positive).optional(),
  rightBarline: z.enum(['double', 'final']).optional(),
  rehearsalMark: z.string().optional(),
  navigation: z
    .array(
      z.enum([
        'segno',
        'coda',
        'fine',
        'toCoda',
        'daCapo',
        'daCapoAlFine',
        'daCapoAlCoda',
        'dalSegno',
        'dalSegnoAlFine',
        'dalSegnoAlCoda',
      ]),
    )
    .optional(),
  /** NOT-15: a text, a metronome mark, or both (format 2; in format 1 the metronome was required). */
  tempo: z
    .strictObject({
      text: z.string().min(1).optional(),
      metronome: z.strictObject({ beat: DurationSchema, bpm: z.number().positive().max(999) }).optional(),
    })
    .refine((tempo) => tempo.text !== undefined || tempo.metronome !== undefined, 'A tempo needs a text or a metronome')
    .optional(),
  breakAfter: z.enum(['system', 'page']).optional(),
});

export const ScoreBlockSchema = z.strictObject({
  id: Id,
  type: z.literal('score'),
  measures: z.array(MeasureInfoSchema).min(1),
  parts: z.array(PartSchema).min(1),
  groups: z.array(z.strictObject({ firstPartId: Id, lastPartId: Id, symbol: z.enum(['bracket', 'brace']) })),
  spans: z.array(SpanSchema),
  showMeasureNumbers: z.boolean(),
  /** Shows transposing instruments in concert pitch. It never changes the stored pitches. */
  showConcertPitch: z.boolean(),
});

// ---------------------------------------------------------------- other blocks

export const ChordAnchorSchema = z.strictObject({
  id: Id,
  /** Index (UTF-16 units) of the character the chord sits on; it may go past the end of the text. */
  at: z.number().int().nonnegative(),
  symbol: z.string().min(1),
  shapeId: Id.optional(),
});

export const LyricsBlockSchema = z.strictObject({
  id: Id,
  type: z.literal('lyrics'),
  columns: z.union([z.literal(1), z.literal(2)]),
  sections: z.array(
    z.strictObject({
      id: Id,
      label: z.string(),
      lines: z.array(z.strictObject({ id: Id, text: z.string(), chords: z.array(ChordAnchorSchema) })),
    }),
  ),
  /** Draws, at the top of the block, the diagrams of the chords used that have a shape. */
  showDiagrams: z.boolean(),
});

export const DiagramsBlockSchema = z.strictObject({
  id: Id,
  type: z.literal('diagrams'),
  perRow: z.number().int().min(1).max(12),
  size: z.enum(['small', 'medium', 'large']),
  orientation: z.enum(['vertical', 'horizontal']),
  showFingers: z.boolean(),
  items: z.array(z.strictObject({ id: Id, shapeId: Id, caption: z.string().optional() })),
});

export const ProgressionBlockSchema = z.strictObject({
  id: Id,
  type: z.literal('progression'),
  measuresPerRow: z.number().int().min(1).max(8),
  time: z.strictObject({ beats: Positive, beatType: DurationSchema.shape.base }),
  showDiagrams: z.boolean(),
  measures: z.array(
    z.strictObject({
      id: Id,
      label: z.string().optional(),
      repeatStart: z.boolean().optional(),
      repeatEnd: z.strictObject({ times: z.number().int().min(2) }).optional(),
      /** The `beats` add up to time.beats. A null symbol means no chord (N.C.). */
      chords: z
        .array(z.strictObject({ id: Id, symbol: z.string().nullable(), beats: Positive, shapeId: Id.optional() }))
        .min(1),
    }),
  ),
});

export const TextBlockSchema = z.strictObject({
  id: Id,
  type: z.literal('text'),
  style: z.enum(['heading', 'body', 'note']),
  align: z.enum(['left', 'center', 'right']),
  text: z.string(),
});

export const PageBreakBlockSchema = z.strictObject({ id: Id, type: z.literal('pageBreak') });

export const BlockSchema = z.discriminatedUnion('type', [
  ScoreBlockSchema,
  LyricsBlockSchema,
  DiagramsBlockSchema,
  ProgressionBlockSchema,
  TextBlockSchema,
  PageBreakBlockSchema,
]);

// ---------------------------------------------------------------- document

export const DocumentSchema = z.strictObject({
  formatVersion: z.literal(FORMAT_VERSION),
  id: Id,
  meta: z.strictObject({
    title: z.string(),
    subtitle: z.string(),
    composer: z.string(),
    lyricist: z.string(),
    arranger: z.string(),
    copyright: z.string(),
  }),
  page: z.strictObject({
    size: z.union([
      z.enum(['A4', 'A5', 'Letter']),
      z.strictObject({ widthMm: z.number().min(50).max(1000), heightMm: z.number().min(50).max(1000) }),
    ]),
    orientation: z.enum(['portrait', 'landscape']),
    marginsMm: z.strictObject({
      top: z.number().min(0),
      right: z.number().min(0),
      bottom: z.number().min(0),
      left: z.number().min(0),
    }),
    /** Height of a staff (four spaces) in millimetres. */
    staffSizeMm: z.number().min(3).max(12),
    /** Text size of lyrics and text blocks, in points. */
    textSizePt: z.number().min(6).max(36),
    showPageNumbers: z.boolean(),
  }),
  instruments: z.array(InstrumentSchema),
  /** Copies of the shapes in use: the file stays readable without the app's library. */
  shapes: z.array(ChordShapeSchema),
  blocks: z.array(BlockSchema),
});

export type Fraction = z.infer<typeof FractionSchema>;
export type Pitch = z.infer<typeof PitchSchema>;
export type Duration = z.infer<typeof DurationSchema>;
export type Clef = z.infer<typeof ClefSchema>;
export type Instrument = z.infer<typeof InstrumentSchema>;
export type ChordShape = z.infer<typeof ChordShapeSchema>;
export type Note = z.infer<typeof NoteSchema>;
export type MusicEvent = z.infer<typeof EventSchema>;
export type Tuplet = z.infer<typeof TupletSchema>;
export type Voice = z.infer<typeof VoiceSchema>;
export type Span = z.infer<typeof SpanSchema>;
export type Part = z.infer<typeof PartSchema>;
export type MeasureInfo = z.infer<typeof MeasureInfoSchema>;
export type ScoreBlock = z.infer<typeof ScoreBlockSchema>;
export type Block = z.infer<typeof BlockSchema>;
export type MusicDocument = z.infer<typeof DocumentSchema>;
export type RowMeasure = z.infer<typeof RowMeasureSchema>;
export type GraceNote = z.infer<typeof GraceNoteSchema>;
export type LyricsBlock = z.infer<typeof LyricsBlockSchema>;
export type DiagramsBlock = z.infer<typeof DiagramsBlockSchema>;
export type ProgressionBlock = z.infer<typeof ProgressionBlockSchema>;
export type TextBlock = z.infer<typeof TextBlockSchema>;
export type PageBreakBlock = z.infer<typeof PageBreakBlockSchema>;
export type ChordAnchor = z.infer<typeof ChordAnchorSchema>;
export type Key = NonNullable<MeasureInfo['key']>;
export type TimeSignature = NonNullable<MeasureInfo['time']>;
