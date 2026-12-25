/** Read-only lookups in a document. They work on drafts too. */
import { measureDurations } from './invariants';
import type {
  Block,
  Instrument,
  Key,
  MusicDocument,
  MusicEvent,
  Note,
  Part,
  RowMeasure,
  ScoreBlock,
  Voice,
} from './schema';
import type { Meter } from './time';

export const findBlock = (doc: MusicDocument, blockId: string): Block | undefined =>
  doc.blocks.find((b) => b.id === blockId);

export function findScore(doc: MusicDocument, blockId: string): ScoreBlock | undefined {
  const block = findBlock(doc, blockId);
  return block?.type === 'score' ? block : undefined;
}

export const instrumentOf = (doc: MusicDocument, part: Part): Instrument | undefined =>
  doc.instruments.find((i) => i.id === part.instrumentId);

/** Time signature in force at a measure. */
export function meterAt(block: ScoreBlock, measureIndex: number): Meter {
  for (let i = Math.min(measureIndex, block.measures.length - 1); i >= 0; i--) {
    const time = block.measures[i]?.time;
    if (time) return { beats: time.beats, beatType: time.beatType };
  }
  return { beats: 4, beatType: 4 };
}

/** Key (concert pitch) in force at a measure. */
export function keyAt(block: ScoreBlock, measureIndex: number): Key {
  for (let i = Math.min(measureIndex, block.measures.length - 1); i >= 0; i--) {
    const key = block.measures[i]?.key;
    if (key) return key;
  }
  return { fifths: 0, mode: 'major' };
}

export const measureLengths = (block: ScoreBlock) => measureDurations(block.measures);

export interface EventLocation {
  doc: MusicDocument;
  block: ScoreBlock;
  part: Part;
  partIndex: number;
  measureIndex: number;
  rowIndex: number;
  row: RowMeasure;
  voiceIndex: number;
  voice: Voice;
  eventIndex: number;
  event: MusicEvent;
}

/** Where an event is. A linear search: documents are small and this runs once per command. */
export function locateEvent(doc: MusicDocument, eventId: string): EventLocation | undefined {
  for (const block of doc.blocks) {
    if (block.type !== 'score') continue;
    for (const [partIndex, part] of block.parts.entries()) {
      for (const [measureIndex, measure] of part.measures.entries()) {
        for (const [rowIndex, row] of measure.rows.entries()) {
          for (const [voiceIndex, voice] of row.voices.entries()) {
            const eventIndex = voice.events.findIndex((e) => e.id === eventId);
            const event = voice.events[eventIndex];
            if (event) {
              return { doc, block, part, partIndex, measureIndex, rowIndex, row, voiceIndex, voice, eventIndex, event };
            }
          }
        }
      }
    }
  }
  return undefined;
}

export interface NoteLocation extends EventLocation {
  note: Note;
  noteIndex: number;
}

export function locateNote(doc: MusicDocument, noteId: string): NoteLocation | undefined {
  for (const block of doc.blocks) {
    if (block.type !== 'score') continue;
    for (const part of block.parts) {
      for (const measure of part.measures) {
        for (const row of measure.rows) {
          for (const voice of row.voices) {
            for (const event of voice.events) {
              const noteIndex = event.notes.findIndex((n) => n.id === noteId);
              const note = event.notes[noteIndex];
              if (note) {
                const location = locateEvent(doc, event.id);
                return location ? { ...location, note, noteIndex } : undefined;
              }
            }
          }
        }
      }
    }
  }
  return undefined;
}
