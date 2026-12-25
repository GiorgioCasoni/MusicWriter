/** Measures: insert, remove, attributes, key, time signature and pickup. */
import { eventOnsets, measureDurations } from '../model/invariants';
import { meterAt } from '../model/query';
import {
  type Clef,
  type Fraction,
  type Key,
  type MeasureInfo,
  MeasureInfoSchema,
  type MusicEvent,
  type ScoreBlock,
  type TimeSignature,
  type Voice,
} from '../model/schema';
import { add, compare, fraction, less, lessOrEqual, max, min, restDurations, sub, sum, ZERO } from '../model/time';
import { measureIndexOf, score } from './resolve';
import { clone, type Command, type CommandContext, refuse } from './run';
import { appendMeasures, fullMeasureRest, gap, pieces, readSlots, type Slot, sortSlots } from './timeline';

interface BlockArgs {
  blockId: string;
}

const validCount = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 1000;

/** Empty measures before `index` (index = number of measures: at the end). */
export const insertMeasures: Command<BlockArgs & { index: number; count: number }> = (doc, args, ctx) => {
  const block = score(doc, args.blockId);
  if (
    !Number.isInteger(args.index) ||
    args.index < 0 ||
    args.index > block.measures.length ||
    !validCount(args.count)
  ) {
    refuse('invalidArguments');
  }
  const oldFirst = block.measures[0];
  appendMeasures(block, args.count, ctx, args.index);
  const newFirst = block.measures[0];
  if (args.index === 0 && oldFirst && newFirst) {
    // Time and key stay at the start of the block (rule: the first measure declares them).
    if (oldFirst.time) newFirst.time = oldFirst.time;
    if (oldFirst.key) newFirst.key = oldFirst.key;
    delete oldFirst.time;
    delete oldFirst.key;
  }
  return undefined;
};

function timeAt(block: ScoreBlock, index: number): TimeSignature | undefined {
  for (let i = Math.min(index, block.measures.length - 1); i >= 0; i--) {
    const time = block.measures[i]?.time;
    if (time) return time;
  }
  return undefined;
}

function keyInForce(block: ScoreBlock, index: number): Key | undefined {
  for (let i = Math.min(index, block.measures.length - 1); i >= 0; i--) {
    const key = block.measures[i]?.key;
    if (key) return key;
  }
  return undefined;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Removes measures. The measure that follows keeps the time and key it had, so its length never changes. */
export const removeMeasures: Command<BlockArgs & { index: number; count: number }> = (doc, args) => {
  const block = score(doc, args.blockId);
  const { index, count } = args;
  if (!Number.isInteger(index) || index < 0 || !validCount(count) || index + count > block.measures.length) {
    refuse('invalidArguments');
  }
  if (count >= block.measures.length) refuse('lastMeasure');
  const following = block.measures[index + count];
  if (following) {
    const time = timeAt(block, index + count);
    const key = keyInForce(block, index + count);
    if (time && !following.time && (index === 0 || !same(time, timeAt(block, index - 1)))) following.time = clone(time);
    if (key && !following.key && (index === 0 || !same(key, keyInForce(block, index - 1)))) following.key = clone(key);
  }
  block.measures.splice(index, count);
  for (const part of block.parts) part.measures.splice(index, count);
  return undefined;
};

type Nullable<T> = { [K in keyof T]?: T[K] | null };
export type MeasureAttributes = Nullable<
  Pick<
    MeasureInfo,
    'repeatStart' | 'repeatEnd' | 'volta' | 'rightBarline' | 'rehearsalMark' | 'navigation' | 'tempo' | 'breakAfter'
  >
>;
const ATTRIBUTE_KEYS = [
  'repeatStart',
  'repeatEnd',
  'volta',
  'rightBarline',
  'rehearsalMark',
  'navigation',
  'tempo',
  'breakAfter',
] as const;

/** Repeats, endings, barlines, marks, tempo and breaks; null removes. */
export const setMeasureAttributes: Command<BlockArgs & { measureId: string; attributes: MeasureAttributes }> = (
  doc,
  args,
) => {
  const block = score(doc, args.blockId);
  const measure = block.measures[measureIndexOf(block, args.measureId)] ?? refuse('notFound');
  const target = measure as Record<string, unknown>;
  for (const key of ATTRIBUTE_KEYS) {
    if (!(key in args.attributes)) continue;
    const value = args.attributes[key];
    if (value === null || value === undefined || value === false) Reflect.deleteProperty(target, key);
    else target[key] = clone(value);
  }
  if (!MeasureInfoSchema.safeParse(target).success) refuse('invalidArguments');
  return undefined;
};

/** Key change (concert pitch). Stored pitches never change: only their display does. */
export const setKey: Command<BlockArgs & { measureId: string; key: Key | null }> = (doc, args) => {
  const block = score(doc, args.blockId);
  const index = measureIndexOf(block, args.measureId);
  const measure = block.measures[index] ?? refuse('notFound');
  if (args.key === null) {
    if (index === 0) refuse('firstMeasureNeedsTimeAndKey');
    delete measure.key;
  } else {
    measure.key = clone(args.key);
    if (!MeasureInfoSchema.safeParse(measure).success) refuse('invalidArguments');
  }
  return undefined;
};

/** Time signature change; the content from here to the next change flows into the new measures. */
export const setTimeSignature: Command<BlockArgs & { measureId: string; time: TimeSignature | null }> = (
  doc,
  args,
  ctx,
) => {
  const block = score(doc, args.blockId);
  const index = measureIndexOf(block, args.measureId);
  const measure = block.measures[index] ?? refuse('notFound');
  const lengths = measureDurations(block.measures);
  if (args.time === null) {
    if (index === 0) refuse('firstMeasureNeedsTimeAndKey');
    delete measure.time;
  } else {
    if (args.time.beats > 64) refuse('invalidArguments');
    measure.time = clone(args.time);
    if (!MeasureInfoSchema.safeParse(measure).success) refuse('invalidArguments');
  }
  rebar(block, index, lengths, ctx);
  return undefined;
};

/** Pickup (or any measure of irregular length); null returns to the length of the time signature. */
export const setPickup: Command<BlockArgs & { measureId: string; actualDuration: Fraction | null }> = (
  doc,
  args,
  ctx,
) => {
  const block = score(doc, args.blockId);
  const index = measureIndexOf(block, args.measureId);
  const measure = block.measures[index] ?? refuse('notFound');
  const lengths = measureDurations(block.measures);
  if (args.actualDuration === null) delete measure.actualDuration;
  else {
    const [n, d] = args.actualDuration;
    if (!Number.isInteger(n) || !Number.isInteger(d) || n <= 0 || d <= 0 || n / d > 16) refuse('invalidArguments');
    const value = fraction(n, d);
    if (!restDurations(ZERO, value)) refuse('unwritableDuration');
    measure.actualDuration = value;
  }
  rebar(block, index, lengths, ctx);
  return undefined;
};

interface Item {
  slot: Slot;
  onset: Fraction;
  end: Fraction;
  filler: boolean;
}

interface ClefMark {
  row: number;
  voice: number;
  onset: Fraction;
  clef: Clef;
}

const PLAIN_KEYS = new Set(['id', 'type', 'duration', 'notes', 'fullMeasureRest']);

/** Content flows into the new measures; notes crossing a barline are split and tied. */
function rebar(block: ScoreBlock, from: number, oldLengths: Fraction[], ctx: CommandContext): void {
  let to = from + 1;
  while (to < block.measures.length && !block.measures[to]?.time) to++;
  const starts: Fraction[] = [];
  let position = ZERO;
  for (let i = from; i < to; i++) {
    starts.push(position);
    position = add(position, oldLengths[i] ?? ZERO);
  }
  const referenced = new Set(block.spans.flatMap((s) => [s.fromEventId, s.toEventId]));
  /** Plain rests of voice 1 and plain spaces are rewritten around the notes, with § 4.4.6. */
  const isFiller = (e: MusicEvent, voice: number): boolean =>
    (e.type === 'space' || e.fullMeasureRest === true || (voice === 0 && e.type === 'rest')) &&
    !referenced.has(e.id) &&
    Object.keys(e).every((k) => PLAIN_KEYS.has(k));

  /** streams[part][row][voice] */
  const streams = block.parts.map((part) =>
    part.rows.map((_, r) => {
      const voices: Item[][] = [[], [], [], []];
      for (let i = from; i < to; i++) {
        const voicesHere = part.measures[i]?.rows[r]?.voices ?? [];
        voicesHere.forEach((voice, v) => {
          for (const slot of readSlots(voice, oldLengths[i] ?? ZERO)) {
            const [first] = slot.events;
            voices[v]?.push({
              slot,
              onset: add(starts[i - from] ?? ZERO, slot.onset),
              end: add(starts[i - from] ?? ZERO, slot.end),
              filler: !slot.tuplet && first !== undefined && isFiller(first, v),
            });
          }
        });
      }
      return voices;
    }),
  );
  const clefs = block.parts.map((part) =>
    part.rows.flatMap((_, r) => {
      const marks: ClefMark[] = [];
      for (let i = from; i < to; i++) {
        const row = part.measures[i]?.rows[r];
        for (const change of row?.clefChanges ?? []) {
          row?.voices.forEach((voice, v) => {
            const at = voice.events.findIndex((e) => e.id === change.beforeEventId);
            if (at < 0) return;
            const onset = eventOnsets(voice, oldLengths[i])[at] ?? ZERO;
            marks.push({ row: r, voice: v, onset: add(starts[i - from] ?? ZERO, onset), clef: change.clef });
          });
        }
      }
      return marks;
    }),
  );

  const contentEnd = streams
    .flat(2)
    .flatMap((items) => items.filter((it) => !it.filler).map((it) => it.end))
    .reduce(max, ZERO);
  let newLengths = measureDurations(block.measures);
  let total = sum(newLengths.slice(from, to));
  let count = to - from;
  while (less(total, contentEnd)) {
    appendMeasures(block, 1, ctx, to);
    to++;
    count++;
    newLengths = measureDurations(block.measures);
    total = sum(newLengths.slice(from, to));
  }

  block.parts.forEach((part, p) => {
    let start = ZERO;
    for (let i = from; i < from + count; i++) {
      const length = newLengths[i] ?? ZERO;
      const end = add(start, length);
      const meter = meterAt(block, i);
      const measure = part.measures[i] ?? refuse('notFound');
      measure.rows = part.rows.map((_, r) => {
        const byVoice = (streams[p]?.[r] ?? []).map((items) => cutMeasure(items, start, end, meter, ctx));
        let voiceCount = 1;
        byVoice.forEach((slots, v) => {
          if (slots.length > 0) voiceCount = v + 1;
        });
        const voices: Voice[] = byVoice.slice(0, voiceCount).map((slots, v) => {
          if (v === 0 && slots.length === 0) return { events: [fullMeasureRest(ctx)], tuplets: [] };
          return toVoice(fillGaps(slots, length, v === 0 ? 'rest' : 'space', meter, ctx));
        });
        const clefChanges = (clefs[p] ?? [])
          .filter((m) => m.row === r && lessOrEqual(start, m.onset) && less(m.onset, end))
          .map((m) => ({ beforeEventId: eventAtOrAfter(voices, m, start, length), clef: m.clef }));
        return { voices, clefChanges };
      });
      start = end;
    }
  });
}

/** The part of a stream that falls into [start, end), with onsets relative to the measure. */
function cutMeasure(
  items: Item[],
  start: Fraction,
  end: Fraction,
  meter: ReturnType<typeof meterAt>,
  ctx: CommandContext,
): Slot[] {
  const result: Slot[] = [];
  for (const item of items) {
    if (item.filler || lessOrEqual(item.end, start) || lessOrEqual(end, item.onset)) continue;
    if (item.slot.tuplet) {
      if (less(item.onset, start) || less(end, item.end)) refuse('tupletAcrossBarline');
      result.push({ ...item.slot, onset: sub(item.onset, start), end: sub(item.end, start) });
      continue;
    }
    const original = item.slot.events[0];
    if (!original) continue;
    const from = max(item.onset, start);
    const to = min(item.end, end);
    const crosses = less(end, item.end);
    const isFirst = compare(from, item.onset) === 0;
    if (isFirst && crosses) fragmentSource(item);
    // The first fragment keeps the event; the others are copies with new ids.
    const template: MusicEvent = isFirst ? original : { ...clone(fragmentSource(item)), id: ctx.ids.next('e') };
    if (!isFirst) {
      for (const n of template.notes) n.id = ctx.ids.next('n');
    }
    result.push(
      ...pieces(ctx, template, sub(from, start), sub(to, start), meter, crosses && template.type === 'notes'),
    );
  }
  return result;
}

/** A snapshot of the event taken before its first fragment is rewritten. */
const sources = new WeakMap<Item, MusicEvent>();
function fragmentSource(item: Item): MusicEvent {
  const known = sources.get(item);
  if (known) return known;
  const first = item.slot.events[0] ?? refuse('notFound');
  const snapshot: MusicEvent = { id: first.id, type: first.type, duration: first.duration, notes: clone(first.notes) };
  sources.set(item, snapshot);
  return snapshot;
}

function fillGaps(
  slots: Slot[],
  length: Fraction,
  type: 'rest' | 'space',
  meter: ReturnType<typeof meterAt>,
  ctx: CommandContext,
): Slot[] {
  const result: Slot[] = [];
  let position = ZERO;
  for (const slot of sortSlots(slots)) {
    result.push(...gap(ctx, type, position, slot.onset, meter), slot);
    position = slot.end;
  }
  result.push(...gap(ctx, type, position, length, meter));
  return result;
}

function toVoice(slots: Slot[]): Voice {
  const events = slots.flatMap((s) => s.events);
  const tuplets = slots.flatMap((s) => {
    const first = s.events[0];
    return s.tuplet && first ? [{ ...s.tuplet, firstEventId: first.id, eventCount: s.events.length }] : [];
  });
  return { events, tuplets };
}

function eventAtOrAfter(voices: Voice[], mark: ClefMark, start: Fraction, length: Fraction): string {
  const relative = sub(mark.onset, start);
  for (const voice of [voices[mark.voice], voices[0]]) {
    if (!voice) continue;
    const onsets = eventOnsets(voice, length);
    const index = onsets.findIndex((o) => lessOrEqual(relative, o));
    const event = voice.events[index];
    if (event) return event.id;
  }
  const last = voices[0]?.events[voices[0].events.length - 1];
  return last?.id ?? refuse('notFound');
}
