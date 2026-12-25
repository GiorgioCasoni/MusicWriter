/**
 * The insertion algorithm of data model § 4.4, on one voice of one measure. A voice is read as a
 * list of slots: a single event, or a whole tuplet, which outside the tuplet never splits.
 */
import { eventDurations, eventOnsets, measureDurations } from '../model/invariants';
import { meterAt } from '../model/query';
import type { Fraction, MusicEvent, Part, RowMeasure, ScoreBlock, Tuplet, Voice } from '../model/schema';
import {
  add,
  compare,
  div,
  durationOf,
  equals,
  less,
  lessOrEqual,
  type Meter,
  mul,
  noteDurations,
  restDurations,
  sub,
  sum,
  writtenDuration,
  ZERO,
} from '../model/time';
import type { CommandContext } from './run';
import { clone, refuse } from './run';

export interface Slot {
  events: MusicEvent[];
  tuplet?: Tuplet;
  onset: Fraction;
  end: Fraction;
}

export function readSlots(voice: Voice, measureLength: Fraction): Slot[] {
  const lengths = eventDurations(voice, measureLength);
  const slots: Slot[] = [];
  let onset = ZERO;
  for (let i = 0; i < voice.events.length;) {
    const first = voice.events[i];
    if (!first) break;
    const tuplet = voice.tuplets.find((t) => t.firstEventId === first.id);
    const count = tuplet ? tuplet.eventCount : 1;
    const end = add(onset, sum(lengths.slice(i, i + count)));
    const slot: Slot = { events: voice.events.slice(i, i + count), onset, end };
    if (tuplet) slot.tuplet = tuplet;
    slots.push(slot);
    onset = end;
    i += count;
  }
  return slots;
}

/** Slots of the events inside a tuplet, in written time from the start of the tuplet. */
function readInner(events: readonly MusicEvent[]): Slot[] {
  let onset = ZERO;
  return events.map((e) => {
    const end = add(onset, writtenDuration(e.duration));
    const slot = { events: [e], onset, end };
    onset = end;
    return slot;
  });
}

export const fullMeasureRest = (ctx: CommandContext): MusicEvent => ({
  id: ctx.ids.next('e'),
  type: 'rest',
  duration: { base: 1, dots: 0 },
  notes: [],
  fullMeasureRest: true,
});

/** Rests (or spaces) for [start, end), with the fewest signs (§ 4.4.6). */
export function gap(
  ctx: CommandContext,
  type: 'rest' | 'space',
  start: Fraction,
  end: Fraction,
  meter?: Meter,
): Slot[] {
  if (!less(start, end)) return [];
  const durations = restDurations(start, end, meter) ?? refuse('unwritableDuration');
  let onset = start;
  return durations.map((d) => {
    const length = writtenDuration(d);
    const slot = { events: [{ id: ctx.ids.next('e'), type, duration: d, notes: [] }], onset, end: add(onset, length) };
    onset = slot.end;
    return slot;
  });
}

/**
 * `template` written over [start, end): one sign if one sign is enough, otherwise tied notes cut on
 * the beats (§ 4.4.5) or rests with the fewest signs. The first piece is `template` itself, so its
 * id and properties survive; the others are new events. `tieOut` ties the last piece forwards.
 */
export function pieces(
  ctx: CommandContext,
  template: MusicEvent,
  start: Fraction,
  end: Fraction,
  meter: Meter | undefined,
  tieOut: boolean,
): Slot[] {
  const single = durationOf(sub(end, start));
  const durations =
    (single
      ? [single]
      : template.type === 'notes'
        ? noteDurations(start, end, meter)
        : restDurations(start, end, meter)) ?? refuse('unwritableDuration');
  delete template.fullMeasureRest;
  const originalTies = template.notes.map((n) => n.tieToNext);
  let onset = start;
  return durations.map((duration, i) => {
    const last = i === durations.length - 1;
    const event: MusicEvent =
      i === 0 ? template : { id: ctx.ids.next('e'), type: template.type, duration, notes: clone(template.notes) };
    event.duration = duration;
    event.notes.forEach((note, n) => {
      if (i > 0) note.id = ctx.ids.next('n');
      const tie = last ? tieOut || originalTies[n] === true : true;
      if (tie) note.tieToNext = true;
      else delete note.tieToNext;
    });
    const slot = { events: [event], onset, end: add(onset, writtenDuration(duration)) };
    onset = slot.end;
    return slot;
  });
}

/** A rest cut short: the rests that remain follow § 4.4.6; the first one keeps the event. */
function shortenRest(ctx: CommandContext, event: MusicEvent, start: Fraction, end: Fraction, meter?: Meter): Slot[] {
  const rests = gap(ctx, leftoverType(event), start, end, meter);
  const first = rests[0]?.events[0];
  if (rests[0] && first) {
    event.duration = first.duration;
    delete event.fullMeasureRest;
    rests[0].events = [event];
  }
  return rests;
}

const leftoverType = (e: MusicEvent): 'rest' | 'space' => (e.type === 'space' ? 'space' : 'rest');

/**
 * Empties [a, b) (§ 4.4.1–3): an event that starts before `a` is shortened, and a note loses its
 * tie; events inside are removed; what an event leaves uncovered after `b` becomes a rest.
 * A tuplet partly inside the range refuses the edit.
 */
export function clearRange(ctx: CommandContext, slots: Slot[], a: Fraction, b: Fraction, meter?: Meter): Slot[] {
  const result: Slot[] = [];
  for (const slot of slots) {
    if (lessOrEqual(slot.end, a) || lessOrEqual(b, slot.onset)) {
      result.push(slot);
      continue;
    }
    const [event] = slot.events;
    if (slot.tuplet || !event) {
      if (less(slot.onset, a) || less(b, slot.end)) refuse('tupletBoundary');
      continue;
    }
    if (less(slot.onset, a)) {
      for (const note of event.notes) delete note.tieToNext;
      result.push(
        ...(event.type === 'notes'
          ? pieces(ctx, event, slot.onset, a, meter, false)
          : shortenRest(ctx, event, slot.onset, a, meter)),
      );
    }
    if (less(b, slot.end)) result.push(...gap(ctx, leftoverType(event), b, slot.end, meter));
  }
  return result;
}

export const sortSlots = (slots: Slot[]): Slot[] => slots.sort((x, y) => compare(x.onset, y.onset));

/**
 * Writes slots back into a voice. Clef changes whose event disappeared move to the event of the
 * same voice that now starts at, or first after, the old position.
 */
export function writeVoice(row: RowMeasure, voiceIndex: number, slots: Slot[], before: Map<string, Fraction>): void {
  const voice = row.voices[voiceIndex];
  if (!voice) return;
  voice.events = slots.flatMap((s) => s.events);
  voice.tuplets = slots.flatMap((s) => {
    const first = s.events[0];
    if (!s.tuplet || !first) return [];
    s.tuplet.firstEventId = first.id;
    s.tuplet.eventCount = s.events.length;
    return [s.tuplet];
  });
  const now = new Set(voice.events.map((e) => e.id));
  for (const change of row.clefChanges) {
    const position = before.get(change.beforeEventId);
    if (position === undefined || now.has(change.beforeEventId)) continue;
    const target = slots.find((s) => lessOrEqual(position, s.onset)) ?? slots[slots.length - 1];
    const event = target?.events[0];
    if (event) change.beforeEventId = event.id;
  }
  // Two clef changes before the same event: the later one in the list wins.
  const keep = row.clefChanges.map(
    (c, i) => !row.clefChanges.slice(i + 1).some((d) => d.beforeEventId === c.beforeEventId),
  );
  keepOnly(row.clefChanges, (_, i) => keep[i] === true);
}

/** Removes, in place, the items that fail the test: an array that loses nothing produces no patch. */
export function keepOnly<T>(items: T[], test: (item: T, index: number) => boolean): void {
  const flags = items.map(test);
  for (let i = items.length - 1; i >= 0; i--) if (!flags[i]) items.splice(i, 1);
}

export function onsetMap(voice: Voice, measureLength: Fraction): Map<string, Fraction> {
  const onsets = eventOnsets(voice, measureLength);
  return new Map(voice.events.map((e, i) => [e.id, onsets[i] ?? ZERO]));
}

export interface VoiceTarget {
  block: ScoreBlock;
  part: Part;
  measureIndex: number;
  rowIndex: number;
  voiceIndex: number;
}

export function targetRow(t: VoiceTarget): RowMeasure {
  return t.part.measures[t.measureIndex]?.rows[t.rowIndex] ?? refuse('notFound');
}

/** Appends empty measures to a block: every part gets a whole-measure rest on every staff. */
export function appendMeasures(
  block: ScoreBlock,
  count: number,
  ctx: CommandContext,
  index = block.measures.length,
): void {
  for (let i = 0; i < count; i++) {
    block.measures.splice(index + i, 0, { id: ctx.ids.next('m') });
    for (const part of block.parts) {
      part.measures.splice(index + i, 0, {
        rows: part.rows.map(() => ({ voices: [{ events: [fullMeasureRest(ctx)], tuplets: [] }], clefChanges: [] })),
      });
    }
  }
}

/**
 * Writes `template` for `length` from `onset` (§ 4.4). Outside a tuplet the length is real time;
 * past the barline a note continues, tied, in the next measure, added if missing; a rest continues
 * untied. Inside a tuplet the length is written time and may not cross the tuplet's border.
 * Returns the events written, the first one being `template`.
 */
export function place(
  ctx: CommandContext,
  t: VoiceTarget,
  onset: Fraction,
  length: Fraction,
  template: MusicEvent,
  intoTuplets = true,
): MusicEvent[] {
  const row = targetRow(t);
  const voice = row.voices[t.voiceIndex] ?? refuse('notFound');
  const measureLength = measureDurations(t.block.measures)[t.measureIndex] ?? refuse('notFound');
  if (less(onset, ZERO) || !less(onset, measureLength) || !less(ZERO, length)) refuse('outsideMeasure');
  const before = onsetMap(voice, measureLength);
  const slots = readSlots(voice, measureLength);
  const tuplet = slots.find((s) => s.tuplet && lessOrEqual(s.onset, onset) && less(onset, s.end));

  if (tuplet && !intoTuplets) refuse('tupletBoundary');
  if (tuplet?.tuplet) {
    const ratio: Fraction = [tuplet.tuplet.actual, tuplet.tuplet.normal];
    const start = mul(sub(onset, tuplet.onset), ratio);
    const end = add(start, length);
    const inner = readInner(tuplet.events);
    const total = inner[inner.length - 1]?.end ?? ZERO;
    if (less(total, end)) refuse('tupletBoundary');
    const written = pieces(ctx, template, start, end, undefined, false);
    tuplet.events = sortSlots([...clearRange(ctx, inner, start, end), ...written]).flatMap((s) => s.events);
    writeVoice(row, t.voiceIndex, slots, before);
    return written.flatMap((s) => s.events);
  }

  const end = add(onset, length);
  const cut = less(measureLength, end) ? measureLength : end;
  const crosses = !equals(cut, end);
  const meter = meterAt(t.block, t.measureIndex);
  const continuation: MusicEvent | undefined = crosses
    ? { id: ctx.ids.next('e'), type: template.type, duration: template.duration, notes: clone(template.notes) }
    : undefined;
  continuation?.notes.forEach((n) => (n.id = ctx.ids.next('n')));
  const written = pieces(ctx, template, onset, cut, meter, crosses && template.type === 'notes');
  writeVoice(row, t.voiceIndex, sortSlots([...clearRange(ctx, slots, onset, cut, meter), ...written]), before);
  const events = written.flatMap((s) => s.events);
  if (!continuation) return events;
  if (t.measureIndex + 1 >= t.block.measures.length) appendMeasures(t.block, 1, ctx);
  const next = { ...t, measureIndex: t.measureIndex + 1 };
  const nextRow = targetRow(next);
  // A voice that the next measure lacks is added, filled with spaces.
  while (nextRow.voices.length <= t.voiceIndex) {
    const nextLength = measureDurations(t.block.measures)[next.measureIndex] ?? refuse('notFound');
    nextRow.voices.push({
      events: gap(ctx, 'space', ZERO, nextLength, meterAt(t.block, next.measureIndex)).flatMap((s) => s.events),
      tuplets: [],
    });
  }
  return [...events, ...place(ctx, next, ZERO, sub(end, cut), continuation, intoTuplets)];
}

/** Ratio between written and actual time inside the tuplet that contains `event`, if any. */
export function tupletRatio(voice: Voice, eventId: string): Fraction {
  const index = voice.events.findIndex((e) => e.id === eventId);
  for (const t of voice.tuplets) {
    const first = voice.events.findIndex((e) => e.id === t.firstEventId);
    if (index >= first && index < first + t.eventCount) return div([t.normal, 1], [t.actual, 1]);
  }
  return [1, 1];
}
