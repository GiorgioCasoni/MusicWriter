/** Notes inside an event (NOT-5, NOT-19, TAB-1…). */
import { nextEventInVoice, tieTarget } from '../model/invariants';
import { pitchToMidi, samePitch } from '../model/pitch';
import { EventSchema, type MusicEvent, type Note, NoteSchema, type Pitch } from '../model/schema';
import { fretFor, maxFret, pitchOfFret, placeOnFretboard } from '../theory/fretboard';
import { soundingMidi } from '../model/pitch';
import { deleteEvent } from './events';
import { eventAt, instrumentAt, noteAt, type NoteSpec, resolveNote, toTarget, writtenFifths } from './resolve';
import { type Command, refuse } from './run';

const sortNotes = (e: MusicEvent): void => {
  e.notes.sort((a, b) => pitchToMidi(a.pitch) - pitchToMidi(b.pitch));
};

const otherStrings = (e: MusicEvent, except: Note): Set<number> =>
  new Set(e.notes.filter((n) => n !== except && n.string !== undefined).map((n) => n.string ?? 0));

/** NOT-5: adds a note to a chord. */
export const addNote: Command<{ eventId: string; note: NoteSpec }> = (doc, args, ctx) => {
  const l = eventAt(doc, args.eventId);
  if (l.event.type !== 'notes') refuse('invalidArguments');
  const t = toTarget(l);
  const instrument = instrumentAt(doc, t);
  const occupied = new Set(l.event.notes.flatMap((n) => (n.string === undefined ? [] : [n.string])));
  const note = resolveNote(args.note, ctx.ids.next('n'), instrument, writtenFifths(t, instrument), occupied);
  if (l.event.notes.some((n) => samePitch(n.pitch, note.pitch))) refuse('noteExists');
  l.event.notes.push(note);
  sortNotes(l.event);
  return undefined;
};

/** Removes a note; the last note of an event leaves a rest, as deleting the event does. */
export const removeNote: Command<{ noteId: string }> = (doc, args, ctx) => {
  const l = noteAt(doc, args.noteId);
  if (l.event.notes.length === 1) return deleteEvent(doc, { eventId: l.event.id }, ctx);
  l.event.notes.splice(l.noteIndex, 1);
  return undefined;
};

/**
 * NOT-19: changes the written pitch. On fretted instruments the note keeps its string when it can,
 * otherwise it is placed with § 4.5; with no free string the change is refused.
 */
export const setPitch: Command<{ noteId: string; pitch: Pitch }> = (doc, args) => {
  const l = noteAt(doc, args.noteId);
  const { note, event } = l;
  if (event.notes.some((n) => n !== note && samePitch(n.pitch, args.pitch))) refuse('noteExists');
  const instrument = instrumentAt(doc, toTarget(l));
  if (instrument.kind === 'percussion') refuse('invalidArguments');
  const fretted = instrument.fretted;
  if (fretted && note.string !== undefined) {
    const sounding = soundingMidi(args.pitch, instrument);
    const same = fretFor(fretted, note.string, sounding);
    const placed =
      same !== undefined
        ? { string: note.string, fret: same }
        : (placeOnFretboard(fretted, sounding, otherStrings(event, note)) ?? refuse('noPlayableString'));
    note.string = placed.string;
    note.fret = placed.fret;
  }
  note.pitch = { ...args.pitch };
  sortNotes(event);
  return undefined;
};

/** TAB: puts a note on a string and fret; the pitch follows. */
export const setStringFret: Command<{ noteId: string; string: number; fret: number }> = (doc, args) => {
  const l = noteAt(doc, args.noteId);
  const t = toTarget(l);
  const instrument = instrumentAt(doc, t);
  const fretted = instrument.fretted ?? refuse('notFretted');
  if (!Number.isInteger(args.string) || args.string < 1 || args.string > fretted.tuning.length)
    refuse('invalidArguments');
  if (!Number.isInteger(args.fret) || args.fret < 0 || args.fret > maxFret(fretted))
    refuse('fretOutOfRange', { max: maxFret(fretted) });
  if (otherStrings(l.event, l.note).has(args.string)) refuse('stringOccupied');
  const pitch =
    pitchOfFret(instrument, args.string, args.fret, writtenFifths(t, instrument)) ?? refuse('invalidArguments');
  if (l.event.notes.some((n) => n !== l.note && samePitch(n.pitch, pitch))) refuse('noteExists');
  l.note.string = args.string;
  l.note.fret = args.fret;
  l.note.pitch = pitch;
  sortNotes(l.event);
  return undefined;
};

type Nullable<T> = { [K in keyof T]?: T[K] | null };

export type NoteProperties = Nullable<
  Pick<Note, 'tieToNext' | 'accidentalDisplay' | 'dead' | 'ghost' | 'harmonic' | 'vibrato' | 'bend'>
>;

const NOTE_KEYS = ['tieToNext', 'accidentalDisplay', 'dead', 'ghost', 'harmonic', 'vibrato', 'bend'] as const;

/** Sets or, with null, removes note properties. A tie needs its target (rule 6). */
export const setNoteProperties: Command<{ noteId: string; properties: NoteProperties }> = (doc, args) => {
  const l = noteAt(doc, args.noteId);
  const p = args.properties;
  if (p.tieToNext) {
    const next = nextEventInVoice(l.part.measures, l.measureIndex, l.rowIndex, l.voiceIndex, l.eventIndex);
    if (!tieTarget(l.note, next)) refuse('noTieTarget');
  }
  const target = l.note as Record<string, unknown>;
  for (const key of NOTE_KEYS) {
    if (!(key in p)) continue;
    const value = p[key];
    if (value === null || value === undefined || value === false) Reflect.deleteProperty(target, key);
    else target[key] = typeof value === 'object' ? { ...value } : value;
  }
  if (!NoteSchema.safeParse(target).success) refuse('invalidArguments');
  return undefined;
};

export type EventProperties = Nullable<
  Pick<
    MusicEvent,
    'stem' | 'beam' | 'grace' | 'articulations' | 'ornament' | 'strum' | 'dynamic' | 'text' | 'chord' | 'lyrics'
  >
>;

const EVENT_KEYS = [
  'stem',
  'beam',
  'grace',
  'articulations',
  'ornament',
  'strum',
  'dynamic',
  'text',
  'chord',
  'lyrics',
] as const;
const NOTES_ONLY = new Set(['grace', 'articulations', 'ornament', 'strum', 'lyrics']);

/** Sets or, with null, removes event properties. Articulations, lyrics and the like need notes. */
export const setEventProperties: Command<{ eventId: string; properties: EventProperties }> = (doc, args) => {
  const l = eventAt(doc, args.eventId);
  const p = args.properties;
  const shape = p.chord?.shapeId;
  if (shape !== undefined && !doc.shapes.some((s) => s.id === shape)) refuse('unknownShape');
  const target = l.event as Record<string, unknown>;
  for (const key of EVENT_KEYS) {
    if (!(key in p)) continue;
    const value = p[key];
    if (value === null || value === undefined) {
      Reflect.deleteProperty(target, key);
      continue;
    }
    if (NOTES_ONLY.has(key) && l.event.type !== 'notes') refuse('invalidArguments');
    target[key] = JSON.parse(JSON.stringify(value)) as unknown;
  }
  if (!EventSchema.safeParse(target).success) refuse('invalidArguments');
  return undefined;
};
