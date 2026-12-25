/**
 * NOT-18, logic only: copy, cut (copy then clear), paste and clear, for whole measures or for a
 * run of events in one voice. Copies are plain data, independent of the document they came from.
 */
import { eventDurations, measureDurations } from '../model/invariants';
import { soundingMidi } from '../model/pitch';
import { instrumentOf, locateEvent } from '../model/query';
import type { Fraction, Instrument, MusicDocument, MusicEvent, Pitch, RowMeasure, Span } from '../model/schema';
import { add, equals, less, sub, ZERO } from '../model/time';
import { fretFor, placeOnFretboard } from '../theory/fretboard';
import { spellMidi, transposePitch } from '../theory/spelling';
import { fail, type Result } from '../result';
import { copyWithNewIds } from './copy';
import { measureIndexOf, resolveVoice, score, type VoiceAddress, writtenFifths } from './resolve';
import { clone, type Command, refuse } from './run';
import { appendMeasures, fullMeasureRest, place, tupletRatio } from './timeline';

export interface MeasureClip {
  kind: 'measures';
  lengths: Fraction[];
  /** One entry per copied part: its instrument and, per measure, its staves. */
  parts: { instrument: Instrument; measures: RowMeasure[][] }[];
  /** Spans with both ends inside the copy. */
  spans: Span[];
}

export interface EventClip {
  kind: 'events';
  instrument: Instrument;
  events: { event: MusicEvent; length: Fraction }[];
}

export type Clip = MeasureClip | EventClip;

interface RangeArgs {
  blockId: string;
  partIds: string[];
  measureId: string;
  count: number;
}

function range(doc: MusicDocument, args: RangeArgs) {
  const block = score(doc, args.blockId);
  const from = measureIndexOf(block, args.measureId);
  if (!Number.isInteger(args.count) || args.count < 1 || from + args.count > block.measures.length)
    refuse('invalidArguments');
  const parts = args.partIds.map((id) => block.parts.find((p) => p.id === id) ?? refuse('notFound'));
  if (parts.length === 0) refuse('invalidArguments');
  return { block, from, parts };
}

/** Copies whole measures of some parts. */
export function copyMeasures(doc: MusicDocument, args: RangeArgs): Result<MeasureClip> {
  try {
    const { block, from, parts } = range(doc, args);
    const lengths = measureDurations(block.measures).slice(from, from + args.count);
    const clipParts = parts.map((part) => ({
      instrument: clone(instrumentOf(doc, part) ?? refuse('notFound')),
      measures: part.measures.slice(from, from + args.count).map((m) => clone(m.rows)),
    }));
    const inside = new Set(
      clipParts.flatMap((p) => p.measures.flat(2).flatMap((r) => r.voices.flatMap((v) => v.events.map((e) => e.id)))),
    );
    const spans = clone(block.spans.filter((s) => inside.has(s.fromEventId) && inside.has(s.toEventId)));
    return { ok: true, value: { kind: 'measures', lengths, parts: clipParts, spans } };
  } catch (error) {
    return refusalResult(error);
  }
}

/** Copies consecutive events of one voice, possibly across barlines. Tuplets are copied with whole measures. */
export function copyEvents(doc: MusicDocument, eventIds: string[]): Result<EventClip> {
  try {
    const located = eventIds.map((id) => locateEvent(doc, id) ?? refuse('notFound'));
    located.sort((a, b) => a.measureIndex - b.measureIndex || a.eventIndex - b.eventIndex);
    const first = located[0] ?? refuse('invalidArguments');
    const lengths = measureDurations(first.block.measures);
    located.forEach((l, i) => {
      if (
        l.block !== first.block ||
        l.part !== first.part ||
        l.rowIndex !== first.rowIndex ||
        l.voiceIndex !== first.voiceIndex
      ) {
        refuse('invalidArguments');
      }
      if (!equals(tupletRatio(l.voice, l.event.id), [1, 1])) refuse('tupletBoundary');
      const previous = located[i - 1];
      if (!previous) return;
      const follows =
        (previous.measureIndex === l.measureIndex && previous.eventIndex + 1 === l.eventIndex) ||
        (previous.measureIndex + 1 === l.measureIndex &&
          l.eventIndex === 0 &&
          previous.eventIndex === previous.voice.events.length - 1);
      if (!follows) refuse('invalidArguments');
    });
    const instrument = clone(instrumentOf(doc, first.part) ?? refuse('notFound'));
    const events = located.map((l) => {
      const event = clone(l.event);
      delete event.fullMeasureRest;
      return { event, length: eventDurations(l.voice, lengths[l.measureIndex])[l.eventIndex] ?? ZERO };
    });
    return { ok: true, value: { kind: 'events', instrument, events } };
  } catch (error) {
    return refusalResult(error);
  }
}

function refusalResult(error: unknown): { ok: false; reason: ReturnType<typeof fail> } {
  if (error instanceof Error && 'reason' in error)
    return { ok: false, reason: (error as { reason: ReturnType<typeof fail> }).reason };
  throw error;
}

interface Unplayable {
  pitch: Pitch;
}

/**
 * Adapts the notes of copied events to the target instrument: same sounding pitch, written for the
 * target transposition; fretted targets keep the string when they can, otherwise § 4.5.
 */
function adaptEvents(
  events: MusicEvent[],
  source: Instrument,
  target: Instrument,
  fifths: number,
  unplayable: Unplayable[],
): void {
  if ((source.kind === 'percussion') !== (target.kind === 'percussion')) refuse('instrumentKindMismatch');
  for (const event of events) {
    const occupied = new Set<number>();
    for (const note of event.notes) {
      if (target.kind === 'percussion') {
        if (!target.percussionMap?.some((k) => k.key === note.percussionKey)) unplayable.push({ pitch: note.pitch });
        continue;
      }
      const copied = note.pitch;
      const sounding = soundingMidi(copied, source);
      const { steps, semitones } = source.writtenToSounding;
      note.pitch =
        transposePitch(
          note.pitch,
          steps - target.writtenToSounding.steps,
          semitones - target.writtenToSounding.semitones,
        ) ?? spellMidi(sounding - target.writtenToSounding.semitones, fifths);
      const fretted = target.fretted;
      if (!fretted) {
        delete note.string;
        delete note.fret;
        continue;
      }
      const kept =
        note.string !== undefined && !occupied.has(note.string) ? fretFor(fretted, note.string, sounding) : undefined;
      const placed =
        kept !== undefined && note.string !== undefined
          ? { string: note.string, fret: kept }
          : placeOnFretboard(fretted, sounding, occupied);
      if (!placed) {
        unplayable.push({ pitch: copied });
        continue;
      }
      note.string = placed.string;
      note.fret = placed.fret;
      occupied.add(placed.string);
    }
  }
}

const refuseUnplayable = (unplayable: Unplayable[]): void => {
  if (unplayable.length > 0) refuse('unplayableNotes', { notes: unplayable.map((u) => u.pitch) });
};

/** Pastes whole measures from `measureId` on, into consecutive parts from `partId`; measures are added at the end if needed. */
export const pasteMeasures: Command<{ blockId: string; partId: string; measureId: string; clip: MeasureClip }> = (
  doc,
  args,
  ctx,
) => {
  const block = score(doc, args.blockId);
  const { clip } = args;
  const from = measureIndexOf(block, args.measureId);
  const firstPart = block.parts.findIndex((p) => p.id === args.partId);
  if (firstPart < 0) refuse('notFound');
  if (clip.parts.length === 0 || firstPart + clip.parts.length > block.parts.length) refuse('invalidArguments');
  const missing = from + clip.lengths.length - block.measures.length;
  if (missing > 0) appendMeasures(block, missing, ctx);
  const lengths = measureDurations(block.measures);
  clip.lengths.forEach((length, k) => {
    if (!equals(length, lengths[from + k] ?? ZERO)) refuse('measureLengthMismatch');
  });
  const copy = copyWithNewIds({ parts: clip.parts.map((p) => p.measures), spans: clip.spans }, ctx.ids);
  const unplayable: Unplayable[] = [];
  copy.parts.forEach((measures, p) => {
    const part = block.parts[firstPart + p] ?? refuse('notFound');
    const source = clip.parts[p]?.instrument ?? refuse('notFound');
    const target = instrumentOf(doc, part) ?? refuse('notFound');
    measures.forEach((rows, k) => {
      if (rows.length !== part.rows.length) refuse('staffCountMismatch');
      const fifths = writtenFifths({ block, part, measureIndex: from + k, rowIndex: 0, voiceIndex: 0 }, target);
      adaptEvents(
        rows.flatMap((r) => r.voices.flatMap((v) => v.events)),
        source,
        target,
        fifths,
        unplayable,
      );
      const measure = part.measures[from + k] ?? refuse('notFound');
      measure.rows = rows;
    });
  });
  refuseUnplayable(unplayable);
  block.spans.push(...copy.spans);
  return undefined;
};

/** Pastes events into a voice from `onset` on, as if each were inserted (§ 4.4). */
export const pasteEvents: Command<VoiceAddress & { onset: Fraction; clip: EventClip }> = (doc, args, ctx) => {
  const t = resolveVoice(doc, args);
  const target = instrumentOf(doc, t.part) ?? refuse('notFound');
  if (args.clip.events.length === 0) refuse('nothingToPaste');
  const unplayable: Unplayable[] = [];
  const events = args.clip.events.map((e) => copyWithNewIds(e.event, ctx.ids));
  adaptEvents(events, args.clip.instrument, target, writtenFifths(t, target), unplayable);
  refuseUnplayable(unplayable);
  let measureIndex = t.measureIndex;
  let onset = args.onset;
  events.forEach((event, i) => {
    if (t.voiceIndex === 0 && event.type === 'space') event.type = 'rest';
    const length = args.clip.events[i]?.length ?? refuse('invalidArguments');
    place(ctx, { ...t, measureIndex }, onset, length, event, false);
    onset = add(onset, length);
    let measureLength = measureDurations(t.block.measures)[measureIndex] ?? ZERO;
    while (!less(onset, measureLength) && i < events.length - 1) {
      onset = sub(onset, measureLength);
      measureIndex++;
      if (measureIndex >= t.block.measures.length) appendMeasures(t.block, 1, ctx);
      measureLength = measureDurations(t.block.measures)[measureIndex] ?? ZERO;
    }
  });
  return undefined;
};

/** Empties whole measures of some parts: one whole-measure rest per staff; the last clef change stays. */
export const clearMeasures: Command<RangeArgs> = (doc, args, ctx) => {
  const { from, parts } = range(doc, args);
  for (const part of parts) {
    for (let i = from; i < from + args.count; i++) {
      const measure = part.measures[i] ?? refuse('notFound');
      measure.rows = measure.rows.map((row) => {
        const rest = fullMeasureRest(ctx);
        const last = row.clefChanges[row.clefChanges.length - 1];
        return {
          voices: [{ events: [rest], tuplets: [] }],
          clefChanges: last ? [{ beforeEventId: rest.id, clef: last.clef }] : [],
        };
      });
    }
  }
  return undefined;
};
