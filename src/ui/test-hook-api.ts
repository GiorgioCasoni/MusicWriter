/** Shape of the test view of the layout (see test-hook.ts); kept free of imports so tests can use it. */

export interface TestHook {
  /** Opens a document from its text, as File › Open would; resolves when the pages are laid out. */
  open(text: string, name: string): Promise<boolean>;
  /** A copy of the document being edited: tests read it, never change it. */
  document(): unknown;
  /** Resolves when the pages show the current document; with `full`, after the full layout. */
  whenLaidOut(full?: boolean): Promise<void>;
  /**
   * Where a click lands on a staff, in page millimetres: the time position as the app places it and the
   * line or space of a written pitch (or a number of half spaces below the top line).
   */
  pointFor(target: {
    partId: string;
    rowId: string;
    measureIndex: number;
    onset?: [number, number];
    pitch?: { step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'; alter: number; octave: number };
    steps?: number;
    tab?: boolean;
  }): { page: number; widthMm: number; heightMm: number; x: number; y: number } | undefined;
  /** Size of each page and where each slice sits on it, in millimetres. */
  slices(): {
    widthMm: number;
    heightMm: number;
    slices: { blockId: string; x: number; y: number; heightMm: number }[];
    /** Diagrams and progression measures, in page millimetres. */
    items: { blockId: string; itemId: string; x: number; y: number; w: number; h: number }[];
  }[];
  /** Text description of the pages for the goldens (tests § 6.2). */
  describe(): unknown;
  /** Every head and fret number, with its centre in page millimetres. */
  heads(): {
    page: number;
    widthMm: number;
    heightMm: number;
    eventId: string;
    noteIndex?: number;
    onTab: boolean;
    x: number;
    y: number;
  }[];
  /** Every diagram and progression measure on the pages, with its centre in page millimetres. */
  items(): { page: number; widthMm: number; heightMm: number; blockId: string; itemId: string; x: number; y: number }[];
  /** Every row of every song, with its slice origin on the page and what the editor knows of it. */
  songRows(): {
    page: number;
    widthMm: number;
    heightMm: number;
    blockId: string;
    sectionId: string;
    lineId: string;
    ox: number;
    oy: number;
    width: number;
    textTop: number;
    textHeight: number;
    chordBand: number;
    carets: { at: number; x: number }[];
    chords: { chordId: string; at: number; x: number; w: number }[];
    lastRow: boolean;
  }[];
  /** What is at a point of a page; `staffOnly` ignores heads, to check the staff geometry. */
  hit(page: number, x: number, y: number, staffOnly?: boolean): SerializableHit | undefined;
  /** A page as PNG, base64, made as File › Export makes it. */
  png(page: number, dpi: number, whiteBackground: boolean): Promise<string | undefined>;
  /** Milliseconds of the last layout. */
  lastLayoutMs(): number;
  /** Whether the pages on screen come from a full layout or from the quick layout of one system. */
  lastLayoutKind(): 'full' | 'partial' | undefined;
  /** Where the blocks of the last full layout were laid out. */
  lastLayoutWhere(): 'view' | 'window' | undefined;
  /** Lays out the open document again and returns the milliseconds taken. */
  relayout(): Promise<number>;
  /** PLY-1…5: what the sound is doing. `listen` starts the probe of the output; call it before Play. */
  playback: {
    listen(): Promise<void>;
    state(): PlaybackProbeState;
  };
  /** GEN-7: makes a block (its id) or a panel (`panel:properties`, `panel:blocks`) fail, or stop failing. */
  failOnPurpose(id: string, fail: boolean): void;
}

export interface PlaybackProbeState {
  status: string;
  cursor: { measureIndex: number; eventIds: string[] } | null;
  /** Voices sounding in the synthesizer. */
  voices: number;
  /** The moment of the song heard now, in seconds. */
  heard: number | undefined;
  rate: number;
  /** Largest sample of the output lately, and the frames where sound started and stopped. */
  level: number;
  onsets: number[];
  silences: number[];
  frequency: number;
  sampleRate: number;
  /** The audio clock against `performance.now()`. */
  output: { contextTime: number; performanceTime: number } | undefined;
  /** When the cursor moved (page clock), to which step, and the second of the song of that step. */
  cursorLog: { time: number; step: number; seconds: number }[];
  steps: number[];
  countInSeconds: number;
  durationSeconds: number;
  /** By part id: the channel and what it is set to; the same for the metronome and the count-in. */
  channels: Record<string, { channel: number; gain: number; muted: boolean } | undefined>;
}

export type SerializableHit =
  | { kind: 'head'; eventId: string; noteIndex?: number; onTab: boolean }
  | {
      kind: 'staff';
      partId: string;
      rowId: string;
      measureIndex: number;
      tab: boolean;
      stepsBelowTop: number;
      string?: number;
      nearestEventId?: string;
    };
