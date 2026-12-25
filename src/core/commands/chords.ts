/**
 * Chords: shapes, chord symbols above the staff (NOT-17), the diagrams block (CHD-8) and the
 * progression block (CHD-9).
 *
 * A shape is stored once in `doc.shapes` and referenced by id. Correcting a shape changes it wherever
 * it is used. A shape that nothing refers to any more is removed by `repairDocument`.
 */
import type { ShapeDraft } from '../chords/library';
import { shapeIssues } from '../model/invariants';
import {
  type Block,
  type ChordShape,
  ChordShapeSchema,
  type DiagramsBlock,
  type MusicDocument,
  type ProgressionBlock,
} from '../model/schema';
import { eventAt } from './resolve';
import { clone, type Command, type CommandContext, refuse } from './run';

/** A shape already in the document, or a new one to add (an identical shape is reused). */
export type ShapeRef = { shapeId: string } | { draft: ShapeDraft };

/** Keys sorted, so that two shapes compare equal whatever the order of their fields. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

function checkedDraft(draft: ShapeDraft, id: string): ChordShape {
  const parsed = ChordShapeSchema.safeParse({ ...clone(draft), id });
  if (!parsed.success) refuse('invalidArguments');
  if (shapeIssues(parsed.data).length > 0) refuse('invalidArguments');
  return parsed.data;
}

/** The id of the shape referred to, adding it to the document when it is new. */
export function resolveShape(doc: MusicDocument, ref: ShapeRef, ctx: CommandContext): string {
  if ('shapeId' in ref) {
    if (!doc.shapes.some((s) => s.id === ref.shapeId)) refuse('unknownShape');
    return ref.shapeId;
  }
  const wanted = canonical({ ...checkedDraft(ref.draft, 'new'), id: '' });
  const same = doc.shapes.find((s) => canonical({ ...s, id: '' }) === wanted);
  if (same) return same.id;
  const shape = checkedDraft(ref.draft, ctx.ids.next('sh'));
  doc.shapes.push(shape);
  return shape.id;
}

/** Corrects a shape: it changes wherever it is used. */
export const editShape: Command<{ shapeId: string; draft: ShapeDraft }> = (doc, args) => {
  const index = doc.shapes.findIndex((s) => s.id === args.shapeId);
  if (index < 0) refuse('unknownShape');
  doc.shapes[index] = checkedDraft(args.draft, args.shapeId);
  return undefined;
};

/** Places where a shape is used: chord symbols, diagrams, progression chords, lyrics chords. */
export function shapeUses(doc: MusicDocument, shapeId: string): number {
  let uses = 0;
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (k === 'shapeId' && v === shapeId) uses += 1;
        else visit(v);
      }
    }
  };
  visit(doc.blocks);
  return uses;
}

// ------------------------------------------------------------------ chord symbols (NOT-17)

export interface EventChord {
  symbol: string;
  shape?: ShapeRef;
  showDiagram: boolean;
}

/** Writes, changes or (with null) removes the chord symbol above an event. */
export const setEventChord: Command<{ eventId: string; chord: EventChord | null }> = (doc, args, ctx) => {
  const { event } = eventAt(doc, args.eventId);
  if (args.chord === null) {
    delete event.chord;
    return undefined;
  }
  const symbol = args.chord.symbol.trim();
  if (symbol === '') refuse('invalidArguments');
  const shapeId = args.chord.shape ? resolveShape(doc, args.chord.shape, ctx) : undefined;
  if (args.chord.showDiagram && !shapeId) refuse('invalidArguments');
  event.chord = shapeId ? { symbol, shapeId, showDiagram: args.chord.showDiagram } : { symbol, showDiagram: false };
  return undefined;
};

// ------------------------------------------------------------------ blocks

function blockOf<T extends Block['type']>(doc: MusicDocument, blockId: string, type: T): Extract<Block, { type: T }> {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (block?.type !== type) refuse('notFound');
  return block as Extract<Block, { type: T }>;
}

/** A new, empty block of diagrams. */
export const newDiagramsBlock = (id: string): DiagramsBlock => ({
  id,
  type: 'diagrams',
  perRow: 5,
  size: 'medium',
  orientation: 'vertical',
  showFingers: false,
  items: [],
});

/** A new progression of four measures without chords, in 4/4. */
export function newProgressionBlock(id: string, ids: () => string): ProgressionBlock {
  return {
    id,
    type: 'progression',
    measuresPerRow: 4,
    time: { beats: 4, beatType: 4 },
    showDiagrams: false,
    measures: Array.from({ length: 4 }, () => ({ id: ids(), chords: [{ id: ids(), symbol: null, beats: 4 }] })),
  };
}

// ------------------------------------------------------------------ diagrams block (CHD-8)

const itemIndex = (block: DiagramsBlock, itemId: string): number => {
  const index = block.items.findIndex((i) => i.id === itemId);
  return index >= 0 ? index : refuse('notFound');
};

export const addDiagram: Command<{ blockId: string; shape: ShapeRef; caption?: string; index?: number }> = (
  doc,
  args,
  ctx,
) => {
  const block = blockOf(doc, args.blockId, 'diagrams');
  const index = args.index ?? block.items.length;
  if (!Number.isInteger(index) || index < 0 || index > block.items.length) refuse('invalidArguments');
  const shapeId = resolveShape(doc, args.shape, ctx);
  const caption = args.caption?.trim();
  block.items.splice(index, 0, { id: ctx.ids.next('i'), shapeId, ...(caption ? { caption } : {}) });
  return undefined;
};

/** Changes the shape shown by one diagram (only there), or its caption; an empty caption removes it. */
export const setDiagram: Command<{ blockId: string; itemId: string; shape?: ShapeRef; caption?: string }> = (
  doc,
  args,
  ctx,
) => {
  const block = blockOf(doc, args.blockId, 'diagrams');
  const item = block.items[itemIndex(block, args.itemId)] ?? refuse('notFound');
  if (args.shape) item.shapeId = resolveShape(doc, args.shape, ctx);
  if (args.caption !== undefined) {
    const caption = args.caption.trim();
    if (caption) item.caption = caption;
    else delete item.caption;
  }
  return undefined;
};

export const removeDiagram: Command<{ blockId: string; itemId: string }> = (doc, args) => {
  const block = blockOf(doc, args.blockId, 'diagrams');
  block.items.splice(itemIndex(block, args.itemId), 1);
  return undefined;
};

export const moveDiagram: Command<{ blockId: string; itemId: string; index: number }> = (doc, args) => {
  const block = blockOf(doc, args.blockId, 'diagrams');
  const from = itemIndex(block, args.itemId);
  if (!Number.isInteger(args.index) || args.index < 0 || args.index >= block.items.length) refuse('invalidArguments');
  const [item] = block.items.splice(from, 1);
  if (item) block.items.splice(args.index, 0, item);
  return undefined;
};

// ------------------------------------------------------------------ progression block (CHD-9)

type ProgressionMeasure = ProgressionBlock['measures'][number];

const measureIndex = (block: ProgressionBlock, measureId: string): number => {
  const index = block.measures.findIndex((m) => m.id === measureId);
  return index >= 0 ? index : refuse('notFound');
};

/**
 * Beats of n chords typed in one measure: equal parts, the first chords take what is left over
 * (4/4: two chords 2 + 2, three chords 2 + 1 + 1). Undefined when there are more chords than beats.
 */
export function splitBeats(count: number, beats: number): number[] | undefined {
  if (count < 1 || count > beats) return undefined;
  const base = Math.floor(beats / count);
  const extra = beats % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Text written for a chord-less beat; also read back when typed. */
const NO_CHORD = /^(n\.?c\.?|—|-)$/i;

/** Reads what the user typed in a measure: symbols separated by spaces; N.C. (or nothing) for no chord. */
export function readMeasureText(text: string): (string | null)[] {
  const tokens = text.split(/\s+/).filter((t) => t !== '');
  if (tokens.length === 0) return [null];
  return tokens.map((t) => (NO_CHORD.test(t) ? null : t));
}

export interface ProgressionChord {
  symbol: string | null;
  beats: number;
  /** A new shape; null takes the shape away; left out, the shape stays while the symbol does. */
  shape?: ShapeRef | null;
}

/**
 * Sets the chords of one measure. Chords keep their id and their shape when the same symbol stays at
 * the same place; a changed symbol loses the shape, which belonged to the old chord.
 */
export const setProgressionChords: Command<{ blockId: string; measureId: string; chords: ProgressionChord[] }> = (
  doc,
  args,
  ctx,
) => {
  const block = blockOf(doc, args.blockId, 'progression');
  const measure = block.measures[measureIndex(block, args.measureId)] ?? refuse('notFound');
  if (args.chords.length === 0) refuse('invalidArguments');
  if (args.chords.some((c) => !Number.isInteger(c.beats) || c.beats < 1)) refuse('invalidArguments');
  if (args.chords.reduce((a, c) => a + c.beats, 0) !== block.time.beats) refuse('measureLengthMismatch');
  measure.chords = args.chords.map((chord, i) => {
    const old = measure.chords[i];
    const symbol = chord.symbol === null ? null : chord.symbol.trim() || null;
    const shapeId =
      chord.shape === null
        ? undefined
        : chord.shape
          ? resolveShape(doc, chord.shape, ctx)
          : old && old.symbol === symbol
            ? old.shapeId
            : undefined;
    if (symbol === null && shapeId) refuse('invalidArguments');
    return { id: old?.id ?? ctx.ids.next('c'), symbol, beats: chord.beats, ...(shapeId ? { shapeId } : {}) };
  });
  return undefined;
};

/** Adds measures without chords before `index` (at the end when it is the number of measures). */
export const insertProgressionMeasures: Command<{ blockId: string; index: number; count: number }> = (
  doc,
  args,
  ctx,
) => {
  const block = blockOf(doc, args.blockId, 'progression');
  if (!Number.isInteger(args.index) || args.index < 0 || args.index > block.measures.length) refuse('invalidArguments');
  if (!Number.isInteger(args.count) || args.count < 1 || args.count > 64) refuse('invalidArguments');
  const added: ProgressionMeasure[] = Array.from({ length: args.count }, () => ({
    id: ctx.ids.next('pm'),
    chords: [{ id: ctx.ids.next('c'), symbol: null, beats: block.time.beats }],
  }));
  block.measures.splice(args.index, 0, ...added);
  return undefined;
};

/** Removes measures; one always stays, so that the block can still be clicked. */
export const removeProgressionMeasures: Command<{ blockId: string; measureIds: string[] }> = (doc, args) => {
  const block = blockOf(doc, args.blockId, 'progression');
  const ids = new Set(args.measureIds);
  if (ids.size === 0 || [...ids].some((id) => !block.measures.some((m) => m.id === id))) refuse('notFound');
  if (ids.size >= block.measures.length) refuse('lastMeasure');
  block.measures = block.measures.filter((m) => !ids.has(m.id));
  return undefined;
};

export const moveProgressionMeasure: Command<{ blockId: string; measureId: string; index: number }> = (doc, args) => {
  const block = blockOf(doc, args.blockId, 'progression');
  const from = measureIndex(block, args.measureId);
  if (!Number.isInteger(args.index) || args.index < 0 || args.index >= block.measures.length)
    refuse('invalidArguments');
  const [measure] = block.measures.splice(from, 1);
  if (measure) block.measures.splice(args.index, 0, measure);
  return undefined;
};

/** Section label, start and end of a repeat. Null or an empty label removes them. */
export const setProgressionMeasure: Command<{
  blockId: string;
  measureId: string;
  label?: string | null;
  repeatStart?: boolean;
  repeatEnd?: { times: number } | null;
}> = (doc, args) => {
  const block = blockOf(doc, args.blockId, 'progression');
  const measure = block.measures[measureIndex(block, args.measureId)] ?? refuse('notFound');
  if (args.label !== undefined) {
    const label = args.label?.trim();
    if (label) measure.label = label;
    else delete measure.label;
  }
  if (args.repeatStart !== undefined) {
    if (args.repeatStart) measure.repeatStart = true;
    else delete measure.repeatStart;
  }
  if (args.repeatEnd !== undefined) {
    if (args.repeatEnd === null) delete measure.repeatEnd;
    else {
      if (!Number.isInteger(args.repeatEnd.times) || args.repeatEnd.times < 2 || args.repeatEnd.times > 99)
        refuse('invalidArguments');
      measure.repeatEnd = { times: args.repeatEnd.times };
    }
  }
  return undefined;
};

/**
 * The time of the progression. Each chord keeps its beats and the last one of every measure takes the
 * difference. If a chord would no longer fit, nothing changes: the user removes it first (rule 3).
 */
export const setProgressionTime: Command<{
  blockId: string;
  beats: number;
  beatType: ProgressionBlock['time']['beatType'];
}> = (doc, args) => {
  const block = blockOf(doc, args.blockId, 'progression');
  if (!Number.isInteger(args.beats) || args.beats < 1 || args.beats > 32) refuse('invalidArguments');
  for (const measure of block.measures) {
    const before = measure.chords.slice(0, -1).reduce((a, c) => a + c.beats, 0);
    if (before >= args.beats) refuse('progressionChordsLost');
  }
  for (const measure of block.measures) {
    const last = measure.chords[measure.chords.length - 1];
    const before = measure.chords.slice(0, -1).reduce((a, c) => a + c.beats, 0);
    if (last) last.beats = args.beats - before;
  }
  block.time = { beats: args.beats, beatType: args.beatType };
  return undefined;
};

// ------------------------------------------------------------------ lyrics chords

/**
 * The symbol and diagram of a chord over lyrics. With `everywhere`, the diagram chosen (or taken away)
 * goes to every chord of the block with the same symbol, so that LYR-9 shows it once.
 */
export const setLyricsChord: Command<{
  blockId: string;
  chordId: string;
  symbol: string;
  shape: ShapeRef | null;
  everywhere: boolean;
}> = (doc, args, ctx) => {
  const block = doc.blocks.find((b) => b.id === args.blockId);
  if (block?.type !== 'lyrics') return refuse('notFound');
  const symbol = args.symbol.trim();
  if (symbol === '') refuse('invalidArguments');
  const chords = block.sections.flatMap((s) => s.lines.flatMap((l) => l.chords));
  const chord = chords.find((c) => c.id === args.chordId) ?? refuse('notFound');
  const shapeId = args.shape ? resolveShape(doc, args.shape, ctx) : undefined;
  chord.symbol = symbol;
  for (const c of args.everywhere ? chords.filter((x) => x.symbol === symbol) : [chord]) {
    if (shapeId) c.shapeId = shapeId;
    else delete c.shapeId;
  }
  return undefined;
};
