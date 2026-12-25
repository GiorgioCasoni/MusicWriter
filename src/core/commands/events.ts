/** Events and tuplets: data model § 4.4. */
import { measureDurations } from '../model/invariants';
import { meterAt } from '../model/query';
import type { Duration, Fraction, MusicEvent } from '../model/schema';
import { add, compare, less, mul, writtenDuration, ZERO } from '../model/time';
import { pitchToMidi } from '../model/pitch';
import {
  eventAt,
  instrumentAt,
  type NoteSpec,
  resolveNote,
  resolveVoice,
  toTarget,
  type VoiceAddress,
  writtenFifths,
} from './resolve';
import { type Command, refuse } from './run';
import { clearRange, gap, onsetMap, place, readSlots, sortSlots, targetRow, writeVoice } from './timeline';

export type EventContent = { type: 'rest' } | { type: 'space' } | { type: 'notes'; notes: NoteSpec[] };

export interface InsertEventArgs extends VoiceAddress {
  /** From the start of the measure, in real time. */
  onset: Fraction;
  /** Inside a tuplet, the written duration (§ 4.4.8). */
  duration: Duration;
  content: EventContent;
}

/** § 4.4: writes an event, shortening, removing and splitting what is in the way. */
export const insertEvent: Command<InsertEventArgs> = (doc, args, ctx) => {
  const t = resolveVoice(doc, args);
  const { content } = args;
  if (content.type === 'space' && t.voiceIndex === 0) refuse('invalidArguments');
  const event: MusicEvent = { id: ctx.ids.next('e'), type: content.type, duration: args.duration, notes: [] };
  if (content.type === 'notes') {
    if (content.notes.length === 0) refuse('invalidArguments');
    const instrument = instrumentAt(doc, t);
    const fifths = writtenFifths(t, instrument);
    const occupied = new Set<number>();
    for (const spec of content.notes) {
      const note = resolveNote(spec, ctx.ids.next('n'), instrument, fifths, occupied);
      if (
        event.notes.some((n) => pitchToMidi(n.pitch) === pitchToMidi(note.pitch) && n.pitch.step === note.pitch.step)
      ) {
        refuse('noteExists');
      }
      if (note.string !== undefined) occupied.add(note.string);
      event.notes.push(note);
    }
    event.notes.sort((a, b) => pitchToMidi(a.pitch) - pitchToMidi(b.pitch));
  }
  place(ctx, t, args.onset, writtenDuration(args.duration), event);
  return undefined;
};

/** Changes the value of an event: shorter leaves rests, longer covers what follows (§ 4.4). */
export const setDuration: Command<{ eventId: string; duration: Duration }> = (doc, args, ctx) => {
  const l = eventAt(doc, args.eventId);
  const t = toTarget(l);
  const length = measureDurations(l.block.measures)[l.measureIndex] ?? refuse('notFound');
  const onset = onsetMap(l.voice, length).get(l.event.id) ?? ZERO;
  place(ctx, t, onset, writtenDuration(args.duration), l.event);
  return undefined;
};

const NOTE_ONLY: readonly (keyof MusicEvent)[] = ['grace', 'articulations', 'ornament', 'strum', 'lyrics'];

/** A note becomes a rest; in voices 2–4 a rest becomes a space. Voice 1 never has gaps. */
export const deleteEvent: Command<{ eventId: string }> = (doc, args, ctx) => {
  const l = eventAt(doc, args.eventId);
  const e = l.event;
  if (e.type === 'notes') {
    e.type = 'rest';
    e.notes = [];
    for (const key of NOTE_ONLY) Reflect.deleteProperty(e, key);
    return undefined;
  }
  if (e.type === 'space' || l.voiceIndex === 0) return undefined;
  if (!e.fullMeasureRest) {
    e.type = 'space';
    return undefined;
  }
  const length = measureDurations(l.block.measures)[l.measureIndex] ?? refuse('notFound');
  const spaces = gap(ctx, 'space', ZERO, length, meterAt(l.block, l.measureIndex));
  l.voice.events = spaces.flatMap((s) => s.events);
  const first = l.voice.events[0];
  if (first) first.id = e.id;
  return undefined;
};

export interface CreateTupletArgs extends VoiceAddress {
  onset: Fraction;
  /** `actual` notes of value `unit` in the time of `normal`: a triplet of eighths is 3, 2, eighth. */
  actual: number;
  normal: number;
  unit: Duration;
}

/** An empty tuplet: `actual` rests of the unit value, ready to be written into. */
export const createTuplet: Command<CreateTupletArgs> = (doc, args, ctx) => {
  const t = resolveVoice(doc, args);
  const { actual, normal } = args;
  if (
    !Number.isInteger(actual) ||
    !Number.isInteger(normal) ||
    actual < 2 ||
    normal < 1 ||
    actual > 32 ||
    normal > 32
  ) {
    refuse('invalidArguments');
  }
  const row = targetRow(t);
  const voice = row.voices[t.voiceIndex] ?? refuse('notFound');
  const length = measureDurations(t.block.measures)[t.measureIndex] ?? refuse('notFound');
  const unit = writtenDuration(args.unit);
  const end = add(args.onset, mul(unit, [normal, 1]));
  if (less(args.onset, ZERO) || !less(args.onset, length)) refuse('outsideMeasure');
  if (less(length, end)) refuse('tupletAcrossBarline');
  const slots = readSlots(voice, length);
  if (slots.some((s) => s.tuplet && compare(s.onset, args.onset) <= 0 && less(args.onset, s.end)))
    refuse('nestedTuplet');
  const before = onsetMap(voice, length);
  const events: MusicEvent[] = Array.from({ length: actual }, () => ({
    id: ctx.ids.next('e'),
    type: 'rest' as const,
    duration: { ...args.unit },
    notes: [],
  }));
  const tuplet = { id: ctx.ids.next('t'), firstEventId: events[0]?.id ?? '', eventCount: actual, actual, normal };
  const kept = clearRange(ctx, slots, args.onset, end, meterAt(t.block, t.measureIndex));
  writeVoice(row, t.voiceIndex, sortSlots([...kept, { events, tuplet, onset: args.onset, end }]), before);
  return undefined;
};

/** Removes a tuplet and its content: the time it took becomes rests. */
export const removeTuplet: Command<{ tupletId: string }> = (doc, args, ctx) => {
  for (const block of doc.blocks) {
    if (block.type !== 'score') continue;
    for (const part of block.parts) {
      for (const [measureIndex, measure] of part.measures.entries()) {
        for (const row of measure.rows) {
          for (const [voiceIndex, voice] of row.voices.entries()) {
            if (!voice.tuplets.some((x) => x.id === args.tupletId)) continue;
            const length = measureDurations(block.measures)[measureIndex] ?? refuse('notFound');
            const slots = readSlots(voice, length);
            const slot = slots.find((s) => s.tuplet?.id === args.tupletId) ?? refuse('notFound');
            const type = voiceIndex === 0 ? 'rest' : 'space';
            const rests = gap(ctx, type, slot.onset, slot.end, meterAt(block, measureIndex));
            writeVoice(
              row,
              voiceIndex,
              sortSlots([...slots.filter((s) => s !== slot), ...rests]),
              onsetMap(voice, length),
            );
            return undefined;
          }
        }
      }
    }
  }
  return refuse('notFound');
};
