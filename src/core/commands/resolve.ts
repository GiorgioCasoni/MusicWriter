/** Turns command arguments into places in a draft, or refuses. */
import {
  type EventLocation,
  findScore,
  instrumentOf,
  keyAt,
  locateEvent,
  locateNote,
  type NoteLocation,
} from '../model/query';
import type { Instrument, MusicDocument, Note, Pitch, ScoreBlock } from '../model/schema';
import { soundingMidi } from '../model/pitch';
import { fretFor, maxFret, pitchOfFret, placeOnFretboard } from '../theory/fretboard';
import { writtenKeyFifths } from '../theory/spelling';
import { refuse } from './run';
import type { VoiceTarget } from './timeline';

export interface VoiceAddress {
  blockId: string;
  partId: string;
  measureId: string;
  rowId: string;
  /** 0 = voice 1. */
  voiceIndex: number;
}

export const score = (doc: MusicDocument, blockId: string): ScoreBlock => findScore(doc, blockId) ?? refuse('notFound');

export function measureIndexOf(block: ScoreBlock, measureId: string): number {
  const index = block.measures.findIndex((m) => m.id === measureId);
  return index >= 0 ? index : refuse('notFound');
}

export function resolveVoice(doc: MusicDocument, a: VoiceAddress): VoiceTarget {
  const block = score(doc, a.blockId);
  const part = block.parts.find((p) => p.id === a.partId) ?? refuse('notFound');
  const measureIndex = measureIndexOf(block, a.measureId);
  const rowIndex = part.rows.findIndex((r) => r.id === a.rowId);
  if (rowIndex < 0 || !Number.isInteger(a.voiceIndex) || a.voiceIndex < 0 || a.voiceIndex > 3) refuse('notFound');
  return { block, part, measureIndex, rowIndex, voiceIndex: a.voiceIndex };
}

export const eventAt = (doc: MusicDocument, eventId: string): EventLocation =>
  locateEvent(doc, eventId) ?? refuse('notFound');
export const noteAt = (doc: MusicDocument, noteId: string): NoteLocation =>
  locateNote(doc, noteId) ?? refuse('notFound');

export const toTarget = (l: EventLocation): VoiceTarget => ({
  block: l.block,
  part: l.part,
  measureIndex: l.measureIndex,
  rowIndex: l.rowIndex,
  voiceIndex: l.voiceIndex,
});

export function instrumentAt(doc: MusicDocument, t: VoiceTarget): Instrument {
  return instrumentOf(doc, t.part) ?? refuse('notFound');
}

/** Key of the measure as written for the instrument. */
export const writtenFifths = (t: VoiceTarget, instrument: Instrument): number =>
  writtenKeyFifths(keyAt(t.block, t.measureIndex).fifths, instrument);

/** A note as the user gives it: a pitch, or a string and a fret on fretted instruments. */
export interface NoteSpec {
  pitch?: Pitch;
  string?: number;
  fret?: number;
  percussionKey?: string;
}

/**
 * Completes a note for its instrument. Fretted: a given string and fret decide the pitch, a pitch
 * alone is placed with § 4.5. Percussion: the key decides the staff position.
 */
export function resolveNote(
  spec: NoteSpec,
  id: string,
  instrument: Instrument,
  fifths: number,
  occupied: ReadonlySet<number>,
): Note {
  if (instrument.kind === 'percussion') {
    const entry = instrument.percussionMap?.find((k) => k.key === spec.percussionKey) ?? refuse('invalidArguments');
    return { id, pitch: { ...entry.position }, percussionKey: entry.key };
  }
  const fretted = instrument.fretted;
  if (!fretted) {
    if (!spec.pitch || spec.string !== undefined || spec.fret !== undefined) refuse('invalidArguments');
    return { id, pitch: { ...spec.pitch } };
  }
  if (spec.string !== undefined && spec.fret !== undefined) {
    if (occupied.has(spec.string)) refuse('stringOccupied');
    if (!Number.isInteger(spec.fret) || spec.fret < 0 || spec.fret > maxFret(fretted))
      refuse('fretOutOfRange', { max: maxFret(fretted) });
    const pitch = pitchOfFret(instrument, spec.string, spec.fret, fifths) ?? refuse('invalidArguments');
    if (spec.pitch && soundingMidi(spec.pitch, instrument) !== soundingMidi(pitch, instrument))
      refuse('invalidArguments');
    return { id, pitch: spec.pitch ? { ...spec.pitch } : pitch, string: spec.string, fret: spec.fret };
  }
  if (!spec.pitch) refuse('invalidArguments');
  const sounding = soundingMidi(spec.pitch, instrument);
  const preferred = spec.string;
  const fret = preferred !== undefined && !occupied.has(preferred) ? fretFor(fretted, preferred, sounding) : undefined;
  const placed =
    preferred !== undefined && fret !== undefined
      ? { string: preferred, fret }
      : (placeOnFretboard(fretted, sounding, occupied) ?? refuse('noPlayableString'));
  return { id, pitch: { ...spec.pitch }, string: placed.string, fret: placed.fret };
}
