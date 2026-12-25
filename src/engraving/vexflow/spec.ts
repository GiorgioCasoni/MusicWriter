/**
 * From a score block to the declarative description that VexFlow's `Publication` lays out (engine § 5.3).
 * The result also keeps, for every VexFlow id, the event it comes from: the marks drawn later
 * (`marks.ts`) and the click geometry (`geometry.ts`) need it.
 */
import { measureDurations } from '../../core/model/invariants';
import { diatonicIndex } from '../../core/model/pitch';
import { keyAt } from '../../core/model/query';
import type {
  Clef,
  Duration,
  Instrument,
  MeasureInfo,
  MusicDocument,
  MusicEvent,
  Note,
  Part,
  Pitch,
  ScoreBlock,
  Span,
} from '../../core/model/schema';
import { transposePitch, writtenKeyFifths } from '../../core/theory/spelling';
import { TAB_LINE_SPACING_UNITS } from './setup';
import {
  BarlineType,
  type ContinuousBoundary,
  type ContinuousOptions,
  type ContinuousSpan,
  type EasyScoreCompositionSpec,
  type EasyScoreContent,
  type EasyScoreMeasureSpec,
  type EasyScoreStaveSpec,
  type EasyScoreVoiceSpec,
  Fraction as VexFraction,
} from 'vexflow/bravura';

/** Suffix of the VexFlow id of an event drawn on a tablature line. */
export const TAB_SUFFIX = '~tab';
export const baseEventId = (vexId: string): string =>
  vexId.endsWith(TAB_SUFFIX) ? vexId.slice(0, -TAB_SUFFIX.length) : vexId;

/** One VexFlow stave: a row of a part, shown as a staff or as tablature. */
export interface StaveInfo {
  id: string;
  partId: string;
  rowId: string;
  rowIndex: number;
  tab: boolean;
  lines: number;
}

/** What a VexFlow note was made from. */
export interface EventInfo {
  event: MusicEvent;
  part: Part;
  instrument: Instrument | undefined;
  stave: StaveInfo;
  measureIndex: number;
  voiceIndex: number;
  /** Notes in the order of the VexFlow keys or positions. */
  notes: Note[];
  /** Pitches as displayed (concert pitch when asked). */
  pitches: Pitch[];
  /** Number of voices that are not only spaces in this measure of this row. */
  activeVoices: number;
  /** Clef in force at the event; tablature counts as treble. */
  clef: Clef;
}

/** A drawing that VexFlow does not make by itself: placed by `marks.ts` after the layout. */
export type ExtraMark =
  | { kind: 'hammerPull'; from: string; to: string; letter: 'H' | 'P' }
  | { kind: 'slide'; from: string; to: string; fromString: number; toString: number }
  | { kind: 'letRing' | 'palmMute'; from: string; to: string }
  | { kind: 'chordDiagram'; note: string; shapeId: string }
  | { kind: 'tempo'; note: string; tempo: NonNullable<MeasureInfo['tempo']> }
  /** NOT-12: a repeat played more than twice says how many times, over its end barline. */
  | { kind: 'repeatCount'; note: string; times: number }
  /** A tuplet of a tablature without the rhythm: it gives the exact lengths, and nothing is drawn. */
  | { kind: 'hiddenTuplet'; note: string }
  /** Grace notes kept clear of the barline and of what precedes their note. */
  | { kind: 'graceSpacing'; note: string }
  /** NOT-23: segno and coda over the start of a measure (VexFlow allows one sign and wants every target). */
  | { kind: 'navigationSigns'; note: string; signs: ('segno' | 'coda')[]; overVolta: boolean }
  /** NOT-23: Fine and the jumps over the end of a measure; raised over a repeat count. */
  | { kind: 'navigationJumps'; note: string; text: string; raised: boolean };

export interface ScoreSpec {
  spec: EasyScoreCompositionSpec;
  staves: StaveInfo[];
  events: Map<string, EventInfo>;
  extras: ExtraMark[];
}

const DURATION_CODES = { 1: 'w', 2: 'h', 4: 'q', 8: '8', 16: '16', 32: '32', 64: '64' } as const;
export const durationCode = (d: Duration): string => DURATION_CODES[d.base] + 'd'.repeat(d.dots);

const ACCIDENTALS: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };
export const pitchKey = (p: Pitch): string => `${p.step.toLowerCase()}${ACCIDENTALS[p.alter] ?? ''}/${p.octave}`;

const MAJOR_KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
/** Key signature by fifths: the major name, which has the same signature as its relative minor. */
export const keyName = (fifths: number): string => MAJOR_KEYS[fifths + 7] ?? 'C';

const VEX_CLEFS: Record<Clef, string> = {
  treble: 'treble',
  // VexFlow has no "8" under the treble clef in this description: the clef is drawn without it.
  treble8vb: 'treble',
  bass: 'bass',
  alto: 'alto',
  tenor: 'tenor',
  percussion: 'percussion',
};

/** A pitch on the middle line, where rests sit. */
const MIDDLE_LINE: Record<Clef, string> = {
  treble: 'b/4',
  treble8vb: 'b/4',
  bass: 'd/3',
  alto: 'c/4',
  tenor: 'a/3',
  percussion: 'b/4',
};
const MIDDLE_INDEX: Record<Clef, number> = {
  treble: diatonicIndex({ step: 'B', alter: 0, octave: 4 }),
  treble8vb: diatonicIndex({ step: 'B', alter: 0, octave: 4 }),
  bass: diatonicIndex({ step: 'D', alter: 0, octave: 3 }),
  alto: diatonicIndex({ step: 'C', alter: 0, octave: 4 }),
  tenor: diatonicIndex({ step: 'A', alter: 0, octave: 3 }),
  percussion: diatonicIndex({ step: 'B', alter: 0, octave: 4 }),
};

const PERCUSSION_HEADS: Record<string, string> = { normal: '', x: '/x2', circleX: '/cx', diamond: '/d2' };

const timeString = (time: NonNullable<MeasureInfo['time']>): string =>
  time.symbol === 'common' ? 'C' : time.symbol === 'cut' ? 'C|' : `${time.beats}/${time.beatType}`;

/** Concert pitch is shown only for instruments that transpose by more than octaves. */
function displayTransposition(
  block: ScoreBlock,
  instrument: Instrument | undefined,
): { steps: number; semitones: number } {
  const t = instrument?.writtenToSounding;
  if (!block.showConcertPitch || !t || t.semitones % 12 === 0) return { steps: 0, semitones: 0 };
  return t;
}

function displayFifths(block: ScoreBlock, measureIndex: number, instrument: Instrument | undefined): number {
  // A percussion staff has no key signature: its positions are sounds, not pitches.
  if (instrument?.kind === 'percussion') return 0;
  const concert = keyAt(block, measureIndex).fifths;
  if (!instrument) return concert;
  const shift = displayTransposition(block, instrument);
  if (shift.semitones !== 0) return concert;
  const written = writtenKeyFifths(concert, instrument);
  // An octave transposition does not change the key; a key beyond 7 sharps or flats is respelled.
  return written > 7 ? written - 12 : written < -7 ? written + 12 : written;
}

const vexFraction = ([n, d]: [number, number]): VexFraction => new VexFraction(n, d);

interface Built {
  staves: StaveInfo[];
  events: Map<string, EventInfo>;
  extras: ExtraMark[];
  spans: ContinuousSpan[];
}

/** Notes sorted from low to high, as VexFlow orders the keys of a chord. */
const sortedNotes = (event: MusicEvent): Note[] =>
  [...event.notes].sort((a, b) => diatonicIndex(a.pitch) - diatonicIndex(b.pitch));

export function buildScoreSpec(doc: MusicDocument, block: ScoreBlock): ScoreSpec {
  const parts = block.parts.filter((p) => p.visible);
  const lengths = measureDurations(block.measures);
  const built: Built = { staves: [], events: new Map(), extras: [], spans: [] };
  const staves: EasyScoreStaveSpec[] = [];
  const showNames = parts.length > 1;
  const firstTempoInOpening = block.measures[0]?.tempo;
  const extenders = extenderTargets(block);

  for (const part of parts) {
    const instrument = doc.instruments.find((i) => i.id === part.instrumentId);
    const fretted = instrument?.fretted;
    const showStaff = part.view !== 'tab' || !fretted;
    const showTab = part.view !== 'staff' && fretted !== undefined;
    const transposition = displayTransposition(block, instrument);
    const display = (p: Pitch): Pitch =>
      transposition.semitones === 0 ? p : (transposePitch(p, transposition.steps, transposition.semitones) ?? p);

    for (const [rowIndex, row] of part.rows.entries()) {
      const name = showNames && rowIndex === 0 ? { name: part.name, shortName: part.shortName } : {};
      if (showStaff) {
        const info: StaveInfo = { id: row.id, partId: part.id, rowId: row.id, rowIndex, tab: false, lines: 5 };
        built.staves.push(info);
        let clef: Clef = row.clef;
        const measures: EasyScoreMeasureSpec[] = part.measures.map((measure, m) => {
          const rowMeasure = measure.rows[rowIndex];
          const info0 = block.measures[m];
          const spec: Mutable<EasyScoreMeasureSpec> = { voices: [] };
          if (m > 0 && info0?.time) spec.time = timeString(info0.time);
          if (m > 0 && info0?.key && instrument?.kind !== 'percussion')
            spec.key = keyName(displayFifths(block, m, instrument));
          if (info0?.actualDuration) spec.span = `${info0.actualDuration[0]}/${info0.actualDuration[1]}`;
          const barline = endBarline(info0);
          if (barline !== undefined) spec.endBarline = barline;
          if (!rowMeasure) return spec;
          const changes = new Map(rowMeasure.clefChanges.map((c) => [c.beforeEventId, c.clef]));
          const firstId = rowMeasure.voices[0]?.events[0]?.id;
          const atStart = firstId !== undefined ? changes.get(firstId) : undefined;
          if (atStart && (atStart !== clef || m === 0)) {
            if (m > 0) spec.clef = VEX_CLEFS[atStart];
            clef = atStart;
          }
          const active = rowMeasure.voices.filter((v) => v.events.some((e) => e.type !== 'space')).length;
          const chords: { note: string; text: string }[] = [];
          const verses = new Map<number, { note: string; text: string; hyphenAfter?: boolean; extendTo?: string }[]>();
          const startClef = clef;
          spec.voices = rowMeasure.voices.map((voice, v): EasyScoreVoiceSpec => {
            let voiceClef = startClef;
            const notes: EasyScoreContent[] = [];
            for (const event of voice.events) {
              const change = changes.get(event.id);
              if (change && !(event.id === firstId && v === 0) && v === 0 && change !== voiceClef) {
                notes.push({ change: { clef: VEX_CLEFS[change] } });
              }
              if (change && v === 0) voiceClef = change;
              const ordered = sortedNotes(event);
              built.events.set(event.id, {
                event,
                part,
                instrument,
                stave: info,
                measureIndex: m,
                voiceIndex: v,
                notes: ordered,
                pitches: ordered.map((n) => display(n.pitch)),
                activeVoices: active,
                clef: voiceClef,
              });
              notes.push(
                staffContent(
                  event,
                  ordered.map((n) => display(n.pitch)),
                  voiceClef,
                  lengths[m] ?? [1, 1],
                  instrument,
                ),
              );
              if (event.grace && event.type === 'notes') built.extras.push({ kind: 'graceSpacing', note: event.id });
              if (event.chord) {
                chords.push({ note: event.id, text: event.chord.symbol });
                if (event.chord.showDiagram && event.chord.shapeId) {
                  built.extras.push({ kind: 'chordDiagram', note: event.id, shapeId: event.chord.shapeId });
                }
              }
              for (const lyric of event.lyrics ?? []) {
                const list = verses.get(lyric.verse) ?? [];
                const mark: { note: string; text: string; hyphenAfter?: boolean; extendTo?: string } = {
                  note: event.id,
                  text: lyric.text,
                };
                if (lyric.continues === 'hyphen') mark.hyphenAfter = true;
                const target = lyric.continues === 'extender' ? extenders.get(`${event.id}#${lyric.verse}`) : undefined;
                if (target) mark.extendTo = target;
                list.push(mark);
                verses.set(lyric.verse, list);
              }
            }
            if (v === 0) clef = voiceClef;
            const spec: Mutable<EasyScoreVoiceSpec> = { notes, autoBeam: true };
            if (active > 1) spec.stem = v % 2 === 0 ? 'up' : 'down';
            const tuplets = tupletSpecs(voice);
            if (tuplets.length > 0) spec.tuplets = tuplets;
            return spec;
          });
          if (chords.length > 0) spec.chords = chords;
          if (verses.size > 0) {
            const count = Math.max(...verses.keys());
            spec.verses = Array.from({ length: count }, (_, i) => verses.get(i + 1) ?? []);
          }
          return spec;
        });
        const first = block.measures[0];
        const stave: Mutable<EasyScoreStaveSpec> = {
          id: info.id,
          ...name,
          clef: VEX_CLEFS[firstClef(part, rowIndex)],
          key: keyName(displayFifths(block, 0, instrument)),
          time: first?.time ? timeString(first.time) : '4/4',
          measures,
        };
        staves.push(stave);
      }
      if (showTab && rowIndex === 0) {
        const info: StaveInfo = {
          id: `${row.id}${TAB_SUFFIX}`,
          partId: part.id,
          rowId: row.id,
          rowIndex,
          tab: true,
          lines: fretted.tuning.length,
        };
        built.staves.push(info);
        const drawStem = part.view === 'tab' && part.showTabRhythm;
        const measures: EasyScoreMeasureSpec[] = part.measures.map((measure, m) => {
          const rowMeasure = measure.rows[rowIndex];
          const info0 = block.measures[m];
          const spec: Mutable<EasyScoreMeasureSpec> = { voices: [] };
          if (m > 0 && info0?.time) spec.time = timeString(info0.time);
          if (info0?.actualDuration) spec.span = `${info0.actualDuration[0]}/${info0.actualDuration[1]}`;
          const barline = endBarline(info0);
          if (barline !== undefined) spec.endBarline = barline;
          if (!rowMeasure) return spec;
          const active = rowMeasure.voices.filter((v) => v.events.some((e) => e.type !== 'space')).length;
          const chords: { note: string; text: string }[] = [];
          spec.voices = rowMeasure.voices.map((voice, v): EasyScoreVoiceSpec => {
            const notes = voice.events.map((event): EasyScoreContent => {
              const id = `${event.id}${TAB_SUFFIX}`;
              const ordered = sortedNotes(event);
              built.events.set(id, {
                event,
                part,
                instrument,
                stave: info,
                measureIndex: m,
                voiceIndex: v,
                notes: ordered,
                pitches: ordered.map((n) => n.pitch),
                activeVoices: active,
                clef: 'treble',
              });
              if (!showStaff && event.chord) chords.push({ note: id, text: event.chord.symbol });
              if (!showStaff && event.chord?.showDiagram && event.chord.shapeId) {
                built.extras.push({ kind: 'chordDiagram', note: id, shapeId: event.chord.shapeId });
              }
              const duration = durationCode(event.duration);
              if (event.type !== 'notes')
                return { skip: event.fullMeasureRest ? fullMeasureSkip(lengths[m] ?? [1, 1]) : duration, id };
              const positions = ordered.map((n) => ({ str: n.string ?? 1, fret: fretText(n) }));
              // TAB-9: with one voice, stems and flags go under the numbers, below the lowest line.
              const below = drawStem && active <= 1 ? { stemDirection: -1 } : {};
              // A whole note has no stem, in the rhythm under the tablature as on the staff.
              return { tab: { positions, duration, ...below }, id, drawStem: drawStem && event.duration.base > 1 };
            });
            const spec: Mutable<EasyScoreVoiceSpec> = { notes };
            // The tuplets give their notes the exact length; without the rhythm they are not drawn.
            const tuplets = tupletSpecs(voice);
            if (tuplets.length > 0) spec.tuplets = tuplets;
            if (!drawStem) {
              for (const t of voice.tuplets)
                built.extras.push({ kind: 'hiddenTuplet', note: `${t.firstEventId}${TAB_SUFFIX}` });
            }
            if (drawStem) {
              spec.autoBeam = true;
              if (active > 1) spec.stem = v % 2 === 0 ? 'up' : 'down';
            }
            return spec;
          });
          if (chords.length > 0) spec.chords = chords;
          return spec;
        });
        const first = block.measures[0];
        staves.push({
          id: info.id,
          ...(showStaff ? {} : name),
          kind: 'tab',
          options: { numLines: fretted.tuning.length, spacingBetweenLinesPx: TAB_LINE_SPACING_UNITS },
          ...(showStaff ? { showTimeSignature: false } : {}),
          time: first?.time ? timeString(first.time) : '4/4',
          measures,
        });
      }
    }
  }

  addSpans(block, built);
  addTies(block, built);
  addVoltas(block, built);
  for (const [m, info] of block.measures.entries()) {
    if (!info.tempo || (m === 0 && firstTempoInOpening)) continue;
    const note = firstEventOfTopStave(block, built, m);
    if (note) built.extras.push({ kind: 'tempo', note, tempo: info.tempo });
  }
  for (const [m, info] of block.measures.entries()) {
    const marks = info.navigation ?? [];
    const signs = marks.filter((k): k is 'segno' | 'coda' => k === 'segno' || k === 'coda');
    const jumps = marks.flatMap((k) => JUMP_TEXTS[k] ?? []);
    const first = signs.length > 0 ? firstEventOfTopStave(block, built, m) : undefined;
    const overVolta = (info.volta ?? []).length > 0;
    if (first) built.extras.push({ kind: 'navigationSigns', note: first, signs, overVolta });
    const last = jumps.length > 0 ? lastEventOfTopStave(block, built, m) : undefined;
    const raised = (info.repeatEnd?.times ?? 0) > 2;
    if (last) built.extras.push({ kind: 'navigationJumps', note: last, text: jumps.join(' · '), raised });
  }
  for (const [m, info] of block.measures.entries()) {
    if (!info.repeatEnd || info.repeatEnd.times <= 2) continue;
    const note = lastEventOfTopStave(block, built, m);
    if (note) built.extras.push({ kind: 'repeatCount', note, times: info.repeatEnd.times });
  }

  const continuous: Mutable<ContinuousOptions> = {
    mode: 'balanced',
    measureNumbers: block.showMeasureNumbers,
    courtesy: true,
    textLanes: 'system',
    verticalSpacing: 'profile',
    spans: built.spans,
    boundaries: boundaries(block),
    groups: groups(block, built.staves),
  };
  const spec: EasyScoreCompositionSpec = { staves, accidentals: 'key-aware', continuous };
  if (firstTempoInOpening) {
    const note = firstEventOfTopStave(block, built, 0);
    if (note) built.extras.push({ kind: 'tempo', note, tempo: firstTempoInOpening });
  }
  return { spec, staves: built.staves, events: built.events, extras: built.extras };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function firstClef(part: Part, rowIndex: number): Clef {
  const row = part.rows[rowIndex];
  const first = part.measures[0]?.rows[rowIndex];
  const firstId = first?.voices[0]?.events[0]?.id;
  const change = first?.clefChanges.find((c) => c.beforeEventId === firstId);
  return change?.clef ?? row?.clef ?? 'treble';
}

function endBarline(info: MeasureInfo | undefined): BarlineType | undefined {
  if (info?.rightBarline === 'double') return BarlineType.DOUBLE;
  if (info?.rightBarline === 'final') return BarlineType.END;
  return undefined;
}

const fullMeasureSkip = (length: [number, number]): { duration: string; durationOverride: VexFraction } => ({
  duration: 'w',
  durationOverride: vexFraction(length),
});

function staffContent(
  event: MusicEvent,
  pitches: Pitch[],
  clef: Clef,
  measureLength: [number, number],
  instrument: Instrument | undefined,
): EasyScoreContent {
  const duration = durationCode(event.duration);
  const clefField = clef === 'treble' ? {} : { clef: VEX_CLEFS[clef] };
  if (event.type === 'space')
    return { skip: event.fullMeasureRest ? fullMeasureSkip(measureLength) : duration, id: event.id };
  if (event.type === 'rest') {
    const rest = event.fullMeasureRest
      ? { keys: [MIDDLE_LINE[clef]], duration: 'wr', alignCenter: true, durationOverride: vexFraction(measureLength) }
      : { keys: [MIDDLE_LINE[clef]], duration: `${duration}r` };
    return { note: { ...rest, ...clefField }, id: event.id };
  }
  const percussion = instrument?.kind === 'percussion' ? instrument.percussionMap : undefined;
  const notes = sortedNotes(event);
  const keys = pitches.map((p, i) => {
    const head = notes[i]?.dead ? 'x' : percussion?.find((entry) => entry.key === notes[i]?.percussionKey)?.head;
    return pitchKey(p) + (head ? (PERCUSSION_HEADS[head] ?? '') : '');
  });
  const forced = notes.some((n) => n.accidentalDisplay === 'always' || n.accidentalDisplay === 'courtesy');
  const stem = event.stem === 'up' ? { stemDirection: 1 } : event.stem === 'down' ? { stemDirection: -1 } : {};
  const note = forced
    ? {
        heads: keys.map((key, i) => {
          const display = notes[i]?.accidentalDisplay;
          return display === 'always'
            ? { key, accidental: 'force' as const }
            : display === 'courtesy'
              ? { key, accidental: 'cautionary' as const }
              : { key };
        }),
        duration,
        ...clefField,
        ...stem,
      }
    : { keys, duration, ...clefField, ...stem };
  if (event.grace) {
    const grace = {
      side: 'before' as const,
      slur: false,
      notes: [
        {
          keys: event.grace.notes.map((g) => pitchKey(g.pitch)),
          duration: '8',
          slash: event.grace.slash,
          ...clefField,
        },
      ],
    };
    return { note, id: event.id, grace };
  }
  return { note, id: event.id };
}

export function fretText(note: Note): string {
  const fret = String(note.fret ?? 0);
  if (note.dead) return 'X';
  if (note.harmonic) return `<${fret}>`;
  if (note.ghost) return `(${fret})`;
  return fret;
}

function tupletSpecs(voice: {
  events: MusicEvent[];
  tuplets: { firstEventId: string; eventCount: number; actual: number; normal: number }[];
}) {
  return voice.tuplets.flatMap((t) => {
    const start = voice.events.findIndex((e) => e.id === t.firstEventId);
    return start < 0 ? [] : [{ start, count: t.eventCount, options: { numNotes: t.actual, notesOccupied: t.normal } }];
  });
}

/** Every event of a row, voice by voice, across measures, with where it is. */
function* voiceSequence(part: Part, rowIndex: number, voiceIndex: number) {
  for (const [m, measure] of part.measures.entries()) {
    const voice = measure.rows[rowIndex]?.voices[voiceIndex];
    for (const event of voice?.events ?? []) yield { event, measureIndex: m };
  }
}

/** An extender runs to the last note before the next syllable of the same verse: key `event#verse`. */
function extenderTargets(block: ScoreBlock): Map<string, string> {
  const targets = new Map<string, string>();
  for (const part of block.parts.filter((p) => p.visible)) {
    for (const [rowIndex] of part.rows.entries()) {
      for (let v = 0; v < 4; v++) {
        const sequence = [...voiceSequence(part, rowIndex, v)].map((s) => s.event);
        sequence.forEach((event, i) => {
          for (const lyric of event.lyrics ?? []) {
            if (lyric.continues !== 'extender') continue;
            let last: MusicEvent | undefined;
            for (const next of sequence.slice(i + 1)) {
              if (next.lyrics?.some((l) => l.verse === lyric.verse)) break;
              if (next.type === 'notes') last = next;
            }
            if (last) targets.set(`${event.id}#${lyric.verse}`, last.id);
          }
        });
      }
    }
  }
  return targets;
}

/** The first event of voice 1 on the first visible stave, in a measure. */
function firstEventOfTopStave(block: ScoreBlock, built: Built, measureIndex: number): string | undefined {
  const top = built.staves[0];
  if (!top) return undefined;
  const part = block.parts.find((p) => p.id === top.partId);
  const event = part?.measures[measureIndex]?.rows[top.rowIndex]?.voices[0]?.events[0];
  return event ? event.id + (top.tab ? TAB_SUFFIX : '') : undefined;
}

function lastEventOfTopStave(block: ScoreBlock, built: Built, measureIndex: number): string | undefined {
  const top = built.staves[0];
  if (!top) return undefined;
  const part = block.parts.find((p) => p.id === top.partId);
  const events = part?.measures[measureIndex]?.rows[top.rowIndex]?.voices[0]?.events ?? [];
  const event = events[events.length - 1];
  return event ? event.id + (top.tab ? TAB_SUFFIX : '') : undefined;
}

/** The words of the jumps: Italian, as they are printed in every language. */
const JUMP_TEXTS: Partial<Record<NonNullable<MeasureInfo['navigation']>[number], string>> = {
  fine: 'Fine',
  toCoda: 'al Coda',
  daCapo: 'D.C.',
  daCapoAlFine: 'D.C. al Fine',
  daCapoAlCoda: 'D.C. al Coda',
  dalSegno: 'D.S.',
  dalSegnoAlFine: 'D.S. al Fine',
  dalSegnoAlCoda: 'D.S. al Coda',
};

/** Endings: adjacent measures with the same numbers form one bracket. */
function addVoltas(block: ScoreBlock, built: Built): void {
  let start = -1;
  const key = (m: number): string => (block.measures[m]?.volta ?? []).join(',');
  for (let m = 0; m <= block.measures.length; m++) {
    const current = m < block.measures.length ? key(m) : '';
    const previous = start >= 0 ? key(start) : '';
    if (start >= 0 && current !== previous) {
      const from = firstEventOfTopStave(block, built, start);
      const to = lastEventOfTopStave(block, built, m - 1);
      const numbers = block.measures[start]?.volta ?? [];
      if (from && to) {
        built.spans.push({
          kind: 'volta',
          id: `volta-${start}`,
          from,
          to,
          text: numbers.map((n) => `${n}.`).join(' '),
        });
      }
      start = -1;
    }
    if (start < 0 && current !== '') start = m;
  }
}

/** Ties of the notes with `tieToNext`, on the staff and on the tablature. */
function addTies(block: ScoreBlock, built: Built): void {
  for (const part of block.parts.filter((p) => p.visible)) {
    for (const [rowIndex] of part.rows.entries()) {
      for (let v = 0; v < 4; v++) {
        const sequence = [...voiceSequence(part, rowIndex, v)].map((s) => s.event);
        sequence.forEach((event, i) => {
          const next = sequence[i + 1];
          if (!next) return;
          for (const note of event.notes) {
            if (!note.tieToNext) continue;
            for (const suffix of ['', TAB_SUFFIX]) {
              const from = built.events.get(event.id + suffix);
              const to = built.events.get(next.id + suffix);
              if (!from || !to) continue;
              const fromHead = from.notes.findIndex((n) => n.id === note.id);
              const toHead = to.notes.findIndex(
                (n) =>
                  n.pitch.step === note.pitch.step &&
                  n.pitch.alter === note.pitch.alter &&
                  n.pitch.octave === note.pitch.octave &&
                  n.string === note.string,
              );
              if (fromHead < 0 || toHead < 0) continue;
              // A dead note is a cross without pitch: no tie joins it to a sounding note.
              if (Boolean(to.notes[toHead]?.dead) !== Boolean(note.dead)) continue;
              built.spans.push({
                kind: 'tie',
                id: `tie-${note.id}${suffix}`,
                from: event.id + suffix,
                to: next.id + suffix,
                fromHead,
                toHead,
              });
            }
          }
        });
      }
    }
  }
}

/** Slur side from the stems: a slur goes on the side of the heads (engine § 5.3). */
function slurSide(span: Span, built: Built): 'above' | 'below' {
  if (span.side !== 'auto') return span.side;
  const from = built.events.get(span.fromEventId);
  if (!from) return 'above';
  if (from.activeVoices > 1) return from.voiceIndex % 2 === 0 ? 'above' : 'below';
  const middle = MIDDLE_INDEX[from.clef];
  const pitches = [...from.pitches, ...(built.events.get(span.toEventId)?.pitches ?? [])];
  if (pitches.length === 0) return 'above';
  const average = pitches.reduce((sum, p) => sum + diatonicIndex(p), 0) / pitches.length;
  // Low notes have stems up, so the slur goes below, and the other way round.
  return average < middle ? 'below' : 'above';
}

function addSpans(block: ScoreBlock, built: Built): void {
  for (const span of block.spans) {
    const onStaff = built.events.has(span.fromEventId) && built.events.has(span.toEventId);
    const tabFrom = span.fromEventId + TAB_SUFFIX;
    const tabTo = span.toEventId + TAB_SUFFIX;
    const onTab = built.events.has(tabFrom) && built.events.has(tabTo);
    const from = onStaff ? span.fromEventId : tabFrom;
    const to = onStaff ? span.toEventId : tabTo;
    if (!onStaff && !onTab) continue;
    const base = { id: span.id, from, to };
    switch (span.kind) {
      case 'slur':
        built.spans.push({ ...base, kind: 'slur', side: slurSide(span, built) });
        break;
      case 'crescendo':
      case 'diminuendo':
        built.spans.push({ ...base, kind: span.kind });
        break;
      case 'ottavaUp':
      case 'ottavaDown':
        if (onStaff) built.spans.push({ ...base, kind: 'ottava', text: span.kind === 'ottavaUp' ? '8va' : '8vb' });
        break;
      case 'pedal':
        built.spans.push({ ...base, kind: 'pedal', pedalStyle: 'bracket' });
        break;
      case 'glissando':
        if (onStaff) built.spans.push({ ...base, kind: 'glissando' });
        break;
      case 'hammerPull': {
        const fromNote = noteOf(built, tabFrom, span.fromNoteId) ?? noteOf(built, span.fromEventId, span.fromNoteId);
        const toNote = noteOf(built, tabTo, span.toNoteId) ?? noteOf(built, span.toEventId, span.toNoteId);
        if (onStaff) built.spans.push({ ...base, kind: 'slur', side: slurSide(span, built) });
        if (onTab) {
          const string = fromNote?.string;
          built.spans.push({
            id: `${span.id}${TAB_SUFFIX}`,
            kind: 'slur',
            from: tabFrom,
            to: tabTo,
            side: 'above',
            ...(string !== undefined ? { string } : {}),
          });
          const up = (toNote?.fret ?? 0) >= (fromNote?.fret ?? 0);
          built.extras.push({ kind: 'hammerPull', from: tabFrom, to: tabTo, letter: up ? 'H' : 'P' });
        }
        break;
      }
      case 'slide': {
        if (onStaff) built.spans.push({ ...base, kind: 'glissando' });
        if (onTab) {
          const fromNote = noteOf(built, tabFrom, span.fromNoteId);
          const toNote = noteOf(built, tabTo, span.toNoteId);
          built.extras.push({
            kind: 'slide',
            from: tabFrom,
            to: tabTo,
            fromString: fromNote?.string ?? 1,
            toString: toNote?.string ?? 1,
          });
        }
        break;
      }
      case 'palmMute':
      case 'letRing':
        built.extras.push({ kind: span.kind, from: onTab ? tabFrom : from, to: onTab ? tabTo : to });
        break;
    }
  }
}

const noteOf = (built: Built, vexId: string, noteId: string | undefined): Note | undefined => {
  const info = built.events.get(vexId);
  return info?.notes.find((n) => n.id === noteId) ?? info?.notes[0];
};

function boundaries(block: ScoreBlock): ContinuousBoundary[] {
  const result: ContinuousBoundary[] = [];
  block.measures.forEach((info, m) => {
    const boundary: Mutable<ContinuousBoundary> = { measure: m + 1 };
    const previous = block.measures[m - 1];
    if (previous?.breakAfter) boundary.breakBefore = 'force';
    if (info.rehearsalMark) boundary.rehearsal = info.rehearsalMark;
    if (info.repeatStart) boundary.repeatStart = true;
    if (info.repeatEnd) boundary.repeatEnd = true;
    if (Object.keys(boundary).length > 1) result.push(boundary);
  });
  return result;
}

function groups(block: ScoreBlock, staves: StaveInfo[]): NonNullable<ContinuousOptions['groups']> {
  const result: { first: string; last: string; type: 'brace' | 'bracket'; barlines: boolean }[] = [];
  const ofPart = (partId: string): StaveInfo[] => staves.filter((s) => s.partId === partId);
  for (const part of block.parts.filter((p) => p.visible)) {
    const own = ofPart(part.id);
    const first = own[0];
    const last = own[own.length - 1];
    if (!first || !last || first === last) continue;
    const staffRows = own.filter((s) => !s.tab).length;
    result.push({ first: first.id, last: last.id, type: staffRows > 1 ? 'brace' : 'bracket', barlines: true });
  }
  for (const group of block.groups) {
    const first = ofPart(group.firstPartId)[0];
    const lastOwn = ofPart(group.lastPartId);
    const last = lastOwn[lastOwn.length - 1];
    if (first && last && first !== last) {
      result.push({ first: first.id, last: last.id, type: group.symbol, barlines: true });
    }
  }
  return result;
}
