/**
 * Edits made from the keyboard, the palette and the properties panel, each as one command so that one
 * gesture is one undo step (DOC-7).
 */
import { setDuration } from '../commands/events';
import { removeNote, setNoteProperties, setPitch } from '../commands/notes';
import { deleteEvent } from '../commands/events';
import { eventAt, noteAt, toTarget, writtenFifths } from '../commands/resolve';
import { type Command, refuse } from '../commands/run';
import { nextEventInVoice, tieTarget } from '../model/invariants';
import { diatonicIndex, pitchToMidi, STEPS } from '../model/pitch';
import { instrumentOf, locateNote } from '../model/query';
import type { Duration, MusicEvent, Pitch } from '../model/schema';
import { keyAlter, spellMidi } from '../theory/spelling';

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** A pitch moved by diatonic steps; the key signature decides the accidental (NOT-19, arrows ↑ ↓). */
export function stepPitch(pitch: Pitch, steps: number, fifths: number): Pitch {
  const index = diatonicIndex(pitch) + steps;
  const step = STEPS[mod(index, 7)] ?? 'C';
  return { step, octave: Math.floor(index / 7), alter: keyAlter(fifths, step) };
}

/** A pitch moved by semitones, named from the key (Alt + ↑ ↓). */
export const semitonePitch = (pitch: Pitch, semitones: number, fifths: number): Pitch =>
  spellMidi(pitchToMidi(pitch) + semitones, fifths);

export type PitchMove = 'step' | 'octave' | 'semitone';

/**
 * Moves notes up or down. Notes are moved from the far end first, so that a chord moved by a step
 * never collides with itself.
 */
export const moveNotes: Command<{ noteIds: string[]; move: PitchMove; delta: number }> = (doc, args, ctx) => {
  if (args.noteIds.length === 0 || args.delta === 0) refuse('invalidArguments');
  const located = args.noteIds.map((id) => noteAt(doc, id));
  located.sort((a, b) => (pitchToMidi(b.note.pitch) - pitchToMidi(a.note.pitch)) * Math.sign(args.delta));
  for (const l of located) {
    const instrument = instrumentOf(doc, l.part) ?? refuse('notFound');
    if (instrument.kind === 'percussion') refuse('invalidArguments');
    const fifths = writtenFifths(toTarget(l), instrument);
    const pitch =
      args.move === 'octave'
        ? { ...l.note.pitch, octave: l.note.pitch.octave + args.delta }
        : args.move === 'step'
          ? stepPitch(l.note.pitch, args.delta, fifths)
          : semitonePitch(l.note.pitch, args.delta, fifths);
    if (pitch.octave < 0 || pitch.octave > 9) refuse('invalidArguments');
    const reason = setPitch(doc, { noteId: l.note.id, pitch }, ctx);
    if (reason) return reason;
  }
  return undefined;
};

/** Sets the same duration on several events (palette, + − .). */
export const setDurations: Command<{ eventIds: string[]; duration: Duration }> = (doc, args, ctx) => {
  if (args.eventIds.length === 0) refuse('invalidArguments');
  for (const eventId of args.eventIds) {
    const reason = setDuration(doc, { eventId, duration: args.duration }, ctx);
    if (reason) return reason;
  }
  return undefined;
};

/** The next shorter (+) or longer (−) value, keeping the dots; undefined past the ends. */
export function shorterOrLonger(duration: Duration, direction: 1 | -1): Duration | undefined {
  const bases = [1, 2, 4, 8, 16, 32, 64] as const;
  const index = bases.indexOf(duration.base) + direction;
  const base = bases[index];
  return base === undefined ? undefined : { base, dots: duration.dots };
}

/**
 * T (NOT-8): ties the notes of an event to the same notes in the next event of the voice, or unties
 * them when they are all tied. It never writes the target note: the app adds nothing by itself.
 */
export const toggleTie: Command<{ eventId: string; noteId?: string }> = (doc, args, ctx) => {
  const l = eventAt(doc, args.eventId);
  const notes = l.event.notes.filter((n) => args.noteId === undefined || n.id === args.noteId);
  if (notes.length === 0) refuse('invalidArguments');
  const next = nextEventInVoice(l.part.measures, l.measureIndex, l.rowIndex, l.voiceIndex, l.eventIndex);
  const tieable = notes.filter((n) => tieTarget(n, next));
  const untie = tieable.length > 0 && tieable.every((n) => n.tieToNext);
  if (tieable.length === 0) {
    if (notes.some((n) => n.tieToNext)) {
      for (const n of notes) delete n.tieToNext;
      return undefined;
    }
    refuse('nothingToTie');
  }
  for (const note of tieable) {
    const reason = setNoteProperties(doc, { noteId: note.id, properties: { tieToNext: untie ? null : true } }, ctx);
    if (reason) return reason;
  }
  return undefined;
};

export type Continues = NonNullable<MusicEvent['lyrics']>[number]['continues'];

/** NOT-16: the syllable of one verse under an event; empty text removes it. */
export const setSyllable: Command<{ eventId: string; verse: number; text: string; continues: Continues }> = (
  doc,
  args,
) => {
  const l = eventAt(doc, args.eventId);
  if (!Number.isInteger(args.verse) || args.verse < 1 || args.verse > 20) refuse('invalidArguments');
  if (l.event.type !== 'notes') refuse('invalidArguments');
  const text = args.text.trim();
  const others = (l.event.lyrics ?? []).filter((x) => x.verse !== args.verse);
  const lyrics = text ? [...others, { verse: args.verse, text, continues: args.continues }] : others;
  lyrics.sort((a, b) => a.verse - b.verse);
  if (lyrics.length > 0) l.event.lyrics = lyrics;
  else delete l.event.lyrics;
  return undefined;
};

/**
 * Canc on a selection (NOT-18): the chosen notes go, and an event left with no notes becomes a rest;
 * the chosen events become rests (or spaces in voices 2–4). The measures stay complete.
 */
export const deleteItems: Command<{ noteIds: string[]; eventIds: string[] }> = (doc, args, ctx) => {
  if (args.noteIds.length === 0 && args.eventIds.length === 0) refuse('invalidArguments');
  for (const noteId of args.noteIds) {
    if (!locateNote(doc, noteId)) continue;
    const reason = removeNote(doc, { noteId }, ctx);
    if (reason) return reason;
  }
  for (const eventId of args.eventIds) {
    const reason = deleteEvent(doc, { eventId }, ctx);
    if (reason) return reason;
  }
  return undefined;
};
