/** Voices, spans, parts and groups. */
import { eventOnsets, measureDurations, SINGLE_EVENT_SPANS } from '../model/invariants';
import { locateEvent, meterAt } from '../model/query';
import { type Clef, type Instrument, InstrumentSchema, type Part, PartSchema, type Span } from '../model/schema';
import { compare, ZERO } from '../model/time';
import { measureIndexOf, score } from './resolve';
import { clone, type Command, refuse } from './run';
import { fullMeasureRest, gap } from './timeline';

interface RowArgs {
  blockId: string;
  partId: string;
  measureId: string;
  rowId: string;
}

function rowOf(doc: Parameters<Command<unknown>>[0], args: RowArgs) {
  const block = score(doc, args.blockId);
  const part = block.parts.find((p) => p.id === args.partId) ?? refuse('notFound');
  const measureIndex = measureIndexOf(block, args.measureId);
  const rowIndex = part.rows.findIndex((r) => r.id === args.rowId);
  const row = part.measures[measureIndex]?.rows[rowIndex] ?? refuse('notFound');
  const length = measureDurations(block.measures)[measureIndex] ?? refuse('notFound');
  return { block, part, measureIndex, row, length };
}

/** A new voice (2 to 4) in one measure, made of spaces until something is written in it. */
export const addVoice: Command<RowArgs> = (doc, args, ctx) => {
  const { block, measureIndex, row, length } = rowOf(doc, args);
  if (row.voices.length >= 4) refuse('tooManyVoices');
  const events = gap(ctx, 'space', ZERO, length, meterAt(block, measureIndex)).flatMap((s) => s.events);
  row.voices.push({ events, tuplets: [] });
  return undefined;
};

/** Removes voice 2, 3 or 4 of one measure with its content. Its clef changes move to voice 1. */
export const removeVoice: Command<RowArgs & { voiceIndex: number }> = (doc, args) => {
  const { row, length } = rowOf(doc, args);
  if (args.voiceIndex === 0) refuse('firstVoice');
  const voice = row.voices[args.voiceIndex] ?? refuse('notFound');
  const first = row.voices[0] ?? refuse('notFound');
  const onsets = eventOnsets(voice, length);
  const firstOnsets = eventOnsets(first, length);
  for (const change of row.clefChanges) {
    const index = voice.events.findIndex((e) => e.id === change.beforeEventId);
    const onset = onsets[index];
    if (index < 0 || !onset) continue;
    const target = firstOnsets.findIndex((o) => compare(onset, o) <= 0);
    const event = first.events[target >= 0 ? target : first.events.length - 1];
    if (event) change.beforeEventId = event.id;
  }
  row.voices.splice(args.voiceIndex, 1);
  return undefined;
};

/** Clef change before an event; null removes it. */
export const setClefChange: Command<{ eventId: string; clef: Clef | null }> = (doc, args) => {
  const l = locateEvent(doc, args.eventId) ?? refuse('notFound');
  l.row.clefChanges = l.row.clefChanges.filter((c) => c.beforeEventId !== args.eventId);
  if (args.clef !== null) l.row.clefChanges.push({ beforeEventId: args.eventId, clef: args.clef });
  return undefined;
};

export type SpanArgs = Omit<Span, 'id'> & { blockId: string };

/** Slurs, hairpins, pedals, hammer-ons… Both ends in the same part, forwards in time (rule 4). */
export const addSpan: Command<SpanArgs> = (doc, args, ctx) => {
  const block = score(doc, args.blockId);
  const from = locateEvent(doc, args.fromEventId) ?? refuse('notFound');
  const to = locateEvent(doc, args.toEventId) ?? refuse('notFound');
  if (from.block !== block || to.block !== block) refuse('notFound');
  if (from.part.id !== to.part.id) refuse('differentParts');
  const lengths = measureDurations(block.measures);
  const a = eventOnsets(from.voice, lengths[from.measureIndex])[from.eventIndex] ?? ZERO;
  const z = eventOnsets(to.voice, lengths[to.measureIndex])[to.eventIndex] ?? ZERO;
  const single = args.fromEventId === args.toEventId && SINGLE_EVENT_SPANS.has(args.kind);
  if (
    !single &&
    (from.measureIndex > to.measureIndex || (from.measureIndex === to.measureIndex && compare(a, z) >= 0))
  ) {
    refuse('spanBackwards');
  }
  const span: Span = {
    id: ctx.ids.next('s'),
    kind: args.kind,
    fromEventId: args.fromEventId,
    toEventId: args.toEventId,
    side: args.side,
  };
  if (args.kind === 'hammerPull' || args.kind === 'slide') {
    const a1 = from.event.notes.find((n) => n.id === args.fromNoteId) ?? refuse('invalidArguments');
    const z1 = to.event.notes.find((n) => n.id === args.toNoteId) ?? refuse('invalidArguments');
    if (a1.string === undefined || a1.string !== z1.string) refuse('notesOnDifferentStrings');
    span.fromNoteId = a1.id;
    span.toNoteId = z1.id;
  }
  block.spans.push(span);
  return undefined;
};

export const removeSpan: Command<{ blockId: string; spanId: string }> = (doc, args) => {
  const block = score(doc, args.blockId);
  const index = block.spans.findIndex((s) => s.id === args.spanId);
  if (index < 0) refuse('notFound');
  block.spans.splice(index, 1);
  return undefined;
};

export const setSpanSide: Command<{ blockId: string; spanId: string; side: Span['side'] }> = (doc, args) => {
  const span = score(doc, args.blockId).spans.find((s) => s.id === args.spanId) ?? refuse('notFound');
  span.side = args.side;
  return undefined;
};

export interface AddPartArgs {
  blockId: string;
  /** An instrument of the document, or a new one to add (its id is assigned here). */
  instrument: { id: string } | { definition: Omit<Instrument, 'id'> };
  name: string;
  shortName: string;
  view: Part['view'];
  clefs: Clef[];
  index?: number;
}

/** A new part, with a whole-measure rest in every measure. */
export const addPart: Command<AddPartArgs> = (doc, args, ctx) => {
  const block = score(doc, args.blockId);
  let instrument: Instrument;
  if ('id' in args.instrument) {
    const id = args.instrument.id;
    instrument = doc.instruments.find((i) => i.id === id) ?? refuse('notFound');
  } else {
    instrument = { ...clone(args.instrument.definition), id: ctx.ids.next('i') };
    if (!InstrumentSchema.safeParse(instrument).success) refuse('invalidArguments');
    if ((instrument.kind === 'fretted') !== (instrument.fretted !== undefined)) refuse('instrumentKindMismatch');
    if ((instrument.kind === 'percussion') !== (instrument.percussionMap !== undefined))
      refuse('instrumentKindMismatch');
    doc.instruments.push(instrument);
  }
  if (args.view !== 'staff' && instrument.kind !== 'fretted') refuse('notFretted');
  if (args.view !== 'staff' && args.clefs.length !== 1) refuse('tabNeedsOneStaff');
  const index = args.index ?? block.parts.length;
  if (!Number.isInteger(index) || index < 0 || index > block.parts.length) refuse('invalidArguments');
  const part: Part = {
    id: ctx.ids.next('p'),
    instrumentId: instrument.id,
    name: args.name,
    shortName: args.shortName,
    view: args.view,
    showTabRhythm: false,
    visible: true,
    rows: args.clefs.map((clef) => ({ id: ctx.ids.next('r'), clef })),
    measures: block.measures.map(() => ({
      rows: args.clefs.map(() => ({ voices: [{ events: [fullMeasureRest(ctx)], tuplets: [] }], clefChanges: [] })),
    })),
  };
  if (!PartSchema.safeParse(part).success) refuse('invalidArguments');
  block.parts.splice(index, 0, part);
  return undefined;
};

/** Removes a part with its content. Groups shrink around it; spans go with their events. */
export const removePart: Command<{ blockId: string; partId: string }> = (doc, args) => {
  const block = score(doc, args.blockId);
  const index = block.parts.findIndex((p) => p.id === args.partId);
  if (index < 0) refuse('notFound');
  if (block.parts.length === 1) refuse('lastPart');
  const ids = block.parts.map((p) => p.id);
  block.groups = block.groups.flatMap((g) => {
    let first = ids.indexOf(g.firstPartId);
    let last = ids.indexOf(g.lastPartId);
    if (first === index) first++;
    if (last === index) last--;
    if (first > last) return [];
    return [{ ...g, firstPartId: ids[first] ?? g.firstPartId, lastPartId: ids[last] ?? g.lastPartId }];
  });
  block.parts.splice(index, 1);
  return undefined;
};

/** Moves a part; a group that no longer has its ends in order is removed. */
export const movePart: Command<{ blockId: string; partId: string; index: number }> = (doc, args) => {
  const block = score(doc, args.blockId);
  const from = block.parts.findIndex((p) => p.id === args.partId);
  if (from < 0) refuse('notFound');
  if (!Number.isInteger(args.index) || args.index < 0 || args.index >= block.parts.length) refuse('invalidArguments');
  const [part] = block.parts.splice(from, 1);
  if (part) block.parts.splice(args.index, 0, part);
  const ids = block.parts.map((p) => p.id);
  block.groups = block.groups.filter((g) => ids.indexOf(g.firstPartId) <= ids.indexOf(g.lastPartId));
  return undefined;
};

export type PartProperties = Partial<Pick<Part, 'name' | 'shortName' | 'view' | 'showTabRhythm' | 'visible'>>;

export const setPartProperties: Command<{ blockId: string; partId: string; properties: PartProperties }> = (
  doc,
  args,
) => {
  const block = score(doc, args.blockId);
  const part = block.parts.find((p) => p.id === args.partId) ?? refuse('notFound');
  const next = { ...clone(part), ...clone(args.properties) };
  const instrument = doc.instruments.find((i) => i.id === part.instrumentId);
  if (next.view !== 'staff' && instrument?.kind !== 'fretted') refuse('notFretted');
  if (next.view !== 'staff' && part.rows.length !== 1) refuse('tabNeedsOneStaff');
  if (!PartSchema.safeParse(next).success) refuse('invalidArguments');
  // NOT-25: a score shows at least one of its instruments.
  if (!next.visible && !block.parts.some((p) => p !== part && p.visible)) refuse('lastShownPart');
  Object.assign(part, clone(args.properties));
  return undefined;
};

export const addGroup: Command<{
  blockId: string;
  firstPartId: string;
  lastPartId: string;
  symbol: 'bracket' | 'brace';
}> = (doc, args) => {
  const block = score(doc, args.blockId);
  const ids = block.parts.map((p) => p.id);
  const a = ids.indexOf(args.firstPartId);
  const z = ids.indexOf(args.lastPartId);
  if (a < 0 || z < a) refuse('invalidArguments');
  block.groups.push({ firstPartId: args.firstPartId, lastPartId: args.lastPartId, symbol: args.symbol });
  return undefined;
};

export const removeGroup: Command<{ blockId: string; index: number }> = (doc, args) => {
  const block = score(doc, args.blockId);
  if (!block.groups[args.index]) refuse('notFound');
  block.groups.splice(args.index, 1);
  return undefined;
};
