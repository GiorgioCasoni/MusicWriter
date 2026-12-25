/** Results of the layout (architecture § 3.5). All lengths are millimetres. */
import type { Clef, Fraction } from '../core/model/schema';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Ink of one note head or fret number: the click target of an event. */
export interface HeadRegion {
  kind: 'head';
  blockId: string;
  eventId: string;
  /** Index of the note in `event.notes`. */
  noteIndex?: number;
  /** Fret number on a tablature line rather than a head on a staff. */
  onTab: boolean;
  bounds: Box;
}

/** One measure of one staff or tablature, with what a click on an empty spot needs (engine § 5.4). */
export interface StaffRegion {
  kind: 'staff';
  blockId: string;
  partId: string;
  rowId: string;
  /** Zero-based index in `ScoreBlock.measures`. */
  measureIndex: number;
  tab: boolean;
  /** Horizontal extent of the measure and vertical extent of the lines. */
  bounds: Box;
  /** y of the top line and distance between two lines. */
  topLineY: number;
  lineSpacing: number;
  lines: number;
  /** Attack x of each event of the measure on this staff, sorted by x. */
  events: StaffEvent[];
  /** Where notes may start and end in the measure (VexFlow's note start and end x). */
  noteStartX: number;
  noteEndX: number;
  /** Clef at the start of the measure; tablature counts as treble. */
  clef: Clef;
  /** Actual length of the measure, in whole notes. */
  length: Fraction;
}

/** An event drawn on a staff, with what the input needs to place a click in time. */
export interface StaffEvent {
  eventId: string;
  x: number;
  voiceIndex: number;
  onset: Fraction;
  /** Clef in force at the event. */
  clef: Clef;
  /** Whole-measure rests are centred: their x says nothing about time. */
  fullMeasureRest: boolean;
}

/** A diagram of a diagrams block, or a measure of a progression: what a click selects there. */
export interface ItemRegion {
  kind: 'item';
  blockId: string;
  /** The diagram item id, or the progression measure id. */
  itemId: string;
  bounds: Box;
}

/** One row of a line of lyrics: what the caret, a click and the chords need. */
export interface LyricRegion {
  kind: 'lyric';
  blockId: string;
  sectionId: string;
  lineId: string;
  /** The row across the whole width of its column: chords on top, then the text. */
  bounds: Box;
  /** Top and height of the text, relative to the slice. */
  textTop: number;
  textHeight: number;
  /** Height of the band of the chords: 0 on a row without chords, where nothing is reserved. */
  chordBand: number;
  /** x of the caret before each character of the row and after its last one, by index in the line. */
  carets: { at: number; x: number }[];
  chords: { chordId: string; at: number; x: number; w: number }[];
  /** Width of a space: chords past the end of the text stand one space apart (LYR-5). */
  spaceMm: number;
  /** Length of the line, and whether this is its last row. */
  lineLength: number;
  lastRow: boolean;
}

/** The label of a section of lyrics. */
export interface LyricLabelRegion {
  kind: 'lyricLabel';
  blockId: string;
  sectionId: string;
  bounds: Box;
}

/** One printed line of a free text block: what the caret and a click need. */
export interface TextLineRegion {
  kind: 'textLine';
  blockId: string;
  bounds: Box;
  textTop: number;
  textHeight: number;
  /** x of the caret before each character of the line and after its last one, by index in the block's text. */
  carets: { at: number; x: number }[];
  /** Where the line starts and ends in the block's text; the spaces of a break belong to its end. */
  start: number;
  end: number;
  lastRow: boolean;
}

export type HitRegion = HeadRegion | StaffRegion | ItemRegion | LyricRegion | LyricLabelRegion | TextLineRegion;

/** An indivisible piece of a block: a system, a line of lyrics with its chords, a row of diagrams. */
export interface Slice {
  blockId: string;
  /** Height used for stacking, from the top of the ink to its bottom. */
  heightMm: number;
  gapBeforeMm: number;
  /** For example a section label with its first line. */
  keepWithNext: boolean;
  breakAfter?: 'page';
  /** A slice of a two-column song: see `Stackable.column`. */
  column?: string;
  /** Origin at the top left of the slice. */
  svg: SVGGElement;
  /** Coordinates relative to the slice. */
  hits: HitRegion[];
}

export interface PlacedSlice {
  slice: Slice;
  /** Top left corner of the slice on the page. */
  x: number;
  y: number;
}

export interface EngravedPage {
  /** One-based. */
  number: number;
  widthMm: number;
  heightMm: number;
  slices: PlacedSlice[];
  /** The printed page: what the editor shows and what PDF and PNG export (EXP-5). */
  svg: SVGSVGElement;
}

export interface EngravedDocument {
  pages: EngravedPage[];
}
