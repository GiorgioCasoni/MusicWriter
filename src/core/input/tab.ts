/**
 * Writing on a tablature (interface § 2.4, TAB-2…TAB-4): a cursor on a string at a time position, the
 * fret typed on the keyboard, the arrows that move the cursor.
 */
import { addNote, setStringFret } from '../commands/notes';
import { insertEvent } from '../commands/events';
import { addVoice } from '../commands/structure';
import { resolveVoice, type VoiceAddress } from '../commands/resolve';
import { type Command, refuse } from '../commands/run';
import { eventDurations, eventOnsets, measureDurations } from '../model/invariants';
import { findScore } from '../model/query';
import type { Duration, Fraction, MusicDocument, Note, Voice } from '../model/schema';
import { add, compare, equals, less, modulo, sub, ZERO } from '../model/time';
import { maxFret } from '../theory/fretboard';
import { eventStartingAt } from './grid';

/** Where the cursor is: a string of a part, at a time position of a measure, in a voice. */
export interface TabPosition extends VoiceAddress {
  onset: Fraction;
  /** 1 = the highest string. */
  string: number;
}

/**
 * Time positions of the cursor in a voice: the start of every event and, inside rests and spaces, a grid
 * as long as the chosen duration. Unlike the staff (§ 2.3.6), a note is never entered in the middle: → goes
 * from one event to the next.
 */
export function tabOnsets(voice: Voice | undefined, measureLength: Fraction, unit: Fraction): Fraction[] {
  const result: Fraction[] = [];
  const push = (value: Fraction): void => {
    if (!result.some((r) => equals(r, value))) result.push(value);
  };
  const grid = (start: Fraction, end: Fraction): void => {
    if (unit[0] <= 0) return;
    const offset = modulo(start, unit);
    let point = equals(offset, ZERO) ? add(start, unit) : add(sub(start, offset), unit);
    while (less(point, end)) {
      push(point);
      point = add(point, unit);
    }
  };
  if (!voice || voice.events.length === 0) {
    push(ZERO);
    grid(ZERO, measureLength);
    return result;
  }
  const onsets = eventOnsets(voice, measureLength);
  const durations = eventDurations(voice, measureLength);
  const inTuplet = new Set<number>();
  for (const tuplet of voice.tuplets) {
    const first = voice.events.findIndex((e) => e.id === tuplet.firstEventId);
    for (let k = 0; k < tuplet.eventCount && first >= 0; k++) inTuplet.add(first + k);
  }
  voice.events.forEach((event, i) => {
    const onset = onsets[i];
    const length = durations[i];
    if (!onset || !length) return;
    push(onset);
    if (event.type !== 'notes' && !inTuplet.has(i)) grid(onset, add(onset, length));
  });
  return result.sort(compare);
}

function voiceAt(doc: MusicDocument, p: VoiceAddress) {
  const block = findScore(doc, p.blockId);
  const part = block?.parts.find((x) => x.id === p.partId);
  const measureIndex = block?.measures.findIndex((m) => m.id === p.measureId) ?? -1;
  const rowIndex = part?.rows.findIndex((r) => r.id === p.rowId) ?? -1;
  if (!block || !part || measureIndex < 0 || rowIndex < 0) return undefined;
  const length = measureDurations(block.measures)[measureIndex] ?? ([1, 1] as Fraction);
  const voice = part.measures[measureIndex]?.rows[rowIndex]?.voices[p.voiceIndex];
  return { block, part, measureIndex, rowIndex, length, voice };
}

/** The note under the cursor, if the event starting there has one on that string. */
export function noteAtCursor(doc: MusicDocument, p: TabPosition): Note | undefined {
  const at = voiceAt(doc, p);
  if (!at?.voice) return undefined;
  const event = at.voice.events[eventStartingAt(at.voice, at.length, p.onset)];
  return event?.type === 'notes' ? event.notes.find((n) => n.string === p.string) : undefined;
}

/** The event that starts under the cursor, if any. */
export function eventAtCursor(doc: MusicDocument, p: TabPosition) {
  const at = voiceAt(doc, p);
  if (!at?.voice) return undefined;
  return at.voice.events[eventStartingAt(at.voice, at.length, p.onset)];
}

/**
 * ← →: the previous or next cursor position, across the measures. Past the last position of the last
 * measure → answers 'append': the interface adds a measure in the same gesture (interface § 2.4.3).
 */
export function stepCursor(
  doc: MusicDocument,
  p: TabPosition,
  direction: 1 | -1,
  unit: Fraction,
): TabPosition | 'append' | undefined {
  const at = voiceAt(doc, p);
  if (!at) return undefined;
  const onsets = tabOnsets(at.voice, at.length, unit);
  if (direction === 1) {
    const next = onsets.find((o) => less(p.onset, o));
    if (next) return { ...p, onset: next };
    const measure = at.block.measures[at.measureIndex + 1];
    return measure ? { ...p, measureId: measure.id, onset: ZERO } : 'append';
  }
  const previous = [...onsets].reverse().find((o) => less(o, p.onset));
  if (previous) return { ...p, onset: previous };
  const measure = at.block.measures[at.measureIndex - 1];
  if (!measure) return undefined;
  const before = voiceAt(doc, { ...p, measureId: measure.id });
  if (!before) return undefined;
  const last = tabOnsets(before.voice, before.length, unit).at(-1) ?? ZERO;
  return { ...p, measureId: measure.id, onset: last };
}

/** How long a first digit waits for a second one (TAB-2). */
export const FRET_DIGIT_WINDOW_MS = 800;

/** The first digit of a fret, waiting for a second one at the same cursor position. */
export interface PendingDigit {
  digit: number;
  at: number;
  /** Identifies the cursor position: a digit typed elsewhere starts a new number. */
  place: string;
}

/**
 * TAB-2: a digit typed within 800 ms of a single previous digit, at the same place, completes it
 * (1 then 2 → 12). Otherwise it is a fret of its own.
 */
export function typedFret(
  pending: PendingDigit | null,
  digit: number,
  now: number,
  place: string,
): { fret: number; combined: boolean } {
  if (pending && pending.place === place && now - pending.at <= FRET_DIGIT_WINDOW_MS)
    return { fret: pending.digit * 10 + digit, combined: true };
  return { fret: digit, combined: false };
}

export interface WriteFretArgs extends TabPosition {
  fret: number;
  /** Duration of a new event; an event already there keeps its own. */
  duration: Duration;
}

/**
 * A fret typed at the cursor, as one command (TAB-2, TAB-3):
 * - on an event with notes, it sets the fret of the note on that string, or adds one (a chord);
 * - elsewhere it writes a new event of the chosen duration, which replaces what it covers (§ 4.4);
 * - a fret outside the instrument is refused, and nothing is written.
 */
export const writeFret: Command<WriteFretArgs> = (doc, args, ctx) => {
  const address: VoiceAddress = {
    blockId: args.blockId,
    partId: args.partId,
    measureId: args.measureId,
    rowId: args.rowId,
    voiceIndex: args.voiceIndex,
  };
  let target = resolveVoice(doc, address);
  const instrument = doc.instruments.find((i) => i.id === target.part.instrumentId) ?? refuse('notFound');
  const fretted = instrument.fretted ?? refuse('notFretted');
  if (!Number.isInteger(args.string) || args.string < 1 || args.string > fretted.tuning.length)
    refuse('invalidArguments');
  if (!Number.isInteger(args.fret) || args.fret < 0 || args.fret > maxFret(fretted))
    refuse('fretOutOfRange', { max: maxFret(fretted) });
  const row = target.part.measures[target.measureIndex]?.rows[target.rowIndex] ?? refuse('notFound');
  while (row.voices.length <= args.voiceIndex) {
    const reason = addVoice(doc, address, ctx);
    if (reason) return reason;
  }
  target = resolveVoice(doc, address);
  const length = measureDurations(target.block.measures)[target.measureIndex] ?? refuse('notFound');
  const voice = row.voices[args.voiceIndex];
  const existing = voice?.events[eventStartingAt(voice, length, args.onset)];
  if (existing?.type === 'notes') {
    const present = existing.notes.find((n) => n.string === args.string);
    if (present) return setStringFret(doc, { noteId: present.id, string: args.string, fret: args.fret }, ctx);
    return addNote(doc, { eventId: existing.id, note: { string: args.string, fret: args.fret } }, ctx);
  }
  return insertEvent(
    doc,
    {
      ...address,
      onset: args.onset,
      duration: args.duration,
      content: { type: 'notes', notes: [{ string: args.string, fret: args.fret }] },
    },
    ctx,
  );
};
