/**
 * A click on a staff in write mode (interface § 2.3), as one command so that it is one undo step:
 * - on an event of the same duration it adds the note to the chord, or removes it if it is there (NOT-5);
 * - elsewhere it writes a new event that replaces what it covers (§ 4.4, NOT-3, NOT-4);
 * - with a tuplet chosen, outside a tuplet, it first creates the tuplet (NOT-7);
 * - in a voice the measure does not have yet, it first adds the voices, made of spaces (NOT-2);
 * - with a grace note chosen, on an event with notes it adds a grace note at that pitch before it, or
 *   removes it if it is there (NOT-22).
 */
import { addNote, removeNote, setEventProperties, setNoteProperties } from '../commands/notes';
import { createTuplet, insertEvent } from '../commands/events';
import { addVoice } from '../commands/structure';
import { resolveVoice, type NoteSpec, type VoiceAddress } from '../commands/resolve';
import { type Command, refuse } from '../commands/run';
import { measureDurations } from '../model/invariants';
import { samePitch } from '../model/pitch';
import { locateEvent } from '../model/query';
import type { Duration, Fraction, GraceNote, Instrument, MusicEvent, Note, Pitch } from '../model/schema';
import { soundingMidi } from '../model/pitch';
import { placeOnFretboard } from '../theory/fretboard';
import { eventStartingAt, insideTuplet } from './grid';

export interface WriteArgs extends VoiceAddress {
  onset: Fraction;
  duration: Duration;
  /** A rest instead of a note. */
  rest: boolean;
  /** Written pitch of the note; for percussion, the staff position of the sound. */
  pitch?: Pitch;
  /** Shows the accidental in brackets (NOT-6). */
  courtesy?: boolean;
  /** Creates a tuplet of this ratio when the click is not inside one already. */
  tuplet?: { actual: number; normal: number };
  /** NOT-22: a grace note before the event under the click; an acciaccatura has a slash. */
  grace?: 'acciaccatura' | 'appoggiatura';
}

/** The note to write: a pitch, or the percussion sound that sits at that staff position. */
export function noteSpecFor(instrument: Instrument, pitch: Pitch): NoteSpec {
  if (instrument.kind !== 'percussion') return { pitch };
  const entry = instrument.percussionMap?.find(
    (e) => e.position.step === pitch.step && e.position.octave === pitch.octave,
  );
  return entry ? { percussionKey: entry.key } : refuse('noPercussionSound');
}

const sameNote = (note: Note, spec: NoteSpec): boolean =>
  spec.percussionKey !== undefined
    ? note.percussionKey === spec.percussionKey
    : spec.pitch !== undefined && samePitch(note.pitch, spec.pitch);

export const writeAt: Command<WriteArgs> = (doc, args, ctx) => {
  const address: VoiceAddress = {
    blockId: args.blockId,
    partId: args.partId,
    measureId: args.measureId,
    rowId: args.rowId,
    voiceIndex: args.voiceIndex,
  };
  let target = resolveVoice(doc, address);
  const row = target.part.measures[target.measureIndex]?.rows[target.rowIndex] ?? refuse('notFound');
  while (row.voices.length <= args.voiceIndex) {
    const reason = addVoice(doc, address, ctx);
    if (reason) return reason;
  }
  target = resolveVoice(doc, address);
  const length = measureDurations(target.block.measures)[target.measureIndex] ?? refuse('notFound');
  const voice = row.voices[args.voiceIndex];
  const instrument = doc.instruments.find((i) => i.id === target.part.instrumentId) ?? refuse('notFound');

  let spec: NoteSpec | undefined;
  if (!args.rest) spec = noteSpecFor(instrument, args.pitch ?? refuse('invalidArguments'));

  const startsTuplet = args.tuplet !== undefined && !insideTuplet(voice, length, args.onset);
  const existing = voice?.events[eventStartingAt(voice, length, args.onset)];
  if (args.grace) {
    if (existing?.type !== 'notes' || !args.pitch || instrument.kind === 'percussion') refuse('graceNeedsNote');
    return toggleGrace(doc, ctx, existing, instrument, args.pitch, args.grace === 'acciaccatura');
  }
  if (
    spec &&
    !startsTuplet &&
    existing?.type === 'notes' &&
    existing.duration.base === args.duration.base &&
    existing.duration.dots === args.duration.dots
  ) {
    const present = existing.notes.find((n) => sameNote(n, spec));
    if (present) return removeNote(doc, { noteId: present.id }, ctx);
    const reason = addNote(doc, { eventId: existing.id, note: spec }, ctx);
    if (reason) return reason;
    return courtesy(doc, ctx, existing.id, spec, args.courtesy);
  }

  if (startsTuplet && args.tuplet) {
    const reason = createTuplet(
      doc,
      { ...address, onset: args.onset, actual: args.tuplet.actual, normal: args.tuplet.normal, unit: args.duration },
      ctx,
    );
    if (reason) return reason;
  }
  const reason = insertEvent(
    doc,
    {
      ...address,
      onset: args.onset,
      duration: args.duration,
      content: spec ? { type: 'notes', notes: [spec] } : { type: 'rest' },
    },
    ctx,
  );
  if (reason || !spec) return reason;
  const after = row.voices[args.voiceIndex];
  const written = after?.events[eventStartingAt(after, length, args.onset)];
  return written ? courtesy(doc, ctx, written.id, spec, args.courtesy) : undefined;
};

/** Adds the grace note, or takes it away if it is there; on a fretted instrument it gets a string (TAB-10). */
function toggleGrace(
  doc: Parameters<Command<unknown>>[0],
  ctx: Parameters<Command<unknown>>[2],
  event: MusicEvent,
  instrument: Instrument,
  pitch: Pitch,
  slash: boolean,
): ReturnType<Command<unknown>> {
  const notes = event.grace?.notes ?? [];
  const kept = notes.filter((g) => !samePitch(g.pitch, pitch));
  let next: GraceNote[] = kept;
  if (kept.length === notes.length) {
    const note: GraceNote = { pitch };
    if (instrument.fretted) {
      const place = placeOnFretboard(instrument.fretted, soundingMidi(pitch, instrument)) ?? refuse('noPlayableString');
      note.string = place.string;
      note.fret = place.fret;
    }
    next = [...notes, note];
  }
  // The group keeps its kind once it exists; the first grace note decides it.
  const grace = next.length > 0 ? { slash: event.grace?.slash ?? slash, notes: next } : null;
  return setEventProperties(doc, { eventId: event.id, properties: { grace } }, ctx);
}

function courtesy(
  doc: Parameters<Command<unknown>>[0],
  ctx: Parameters<Command<unknown>>[2],
  eventId: string,
  spec: NoteSpec,
  wanted: boolean | undefined,
): ReturnType<Command<unknown>> {
  if (!wanted) return undefined;
  const note = locateEvent(doc, eventId)?.event.notes.find((n) => sameNote(n, spec));
  return note
    ? setNoteProperties(doc, { noteId: note.id, properties: { accidentalDisplay: 'courtesy' } }, ctx)
    : undefined;
}
