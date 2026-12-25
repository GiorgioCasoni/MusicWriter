/** Runs of events in a voice, for the selection (NOT-18) and the arrows ← → (interface § 2.7). */
import { locateEvent } from '../model/query';
import type { MusicDocument, MusicEvent, Part } from '../model/schema';

/** Every event of one voice of one row, across the measures, with its measure. */
export function voiceEvents(
  part: Part,
  rowIndex: number,
  voiceIndex: number,
): { event: MusicEvent; measureIndex: number }[] {
  return part.measures.flatMap((measure, measureIndex) =>
    (measure.rows[rowIndex]?.voices[voiceIndex]?.events ?? []).map((event) => ({ event, measureIndex })),
  );
}

/** The events from `anchor` to `focus`, in time order, when both are in the same voice; else only `focus`. */
export function eventRun(doc: MusicDocument, anchor: string, focus: string): MusicEvent[] {
  const a = locateEvent(doc, anchor);
  const b = locateEvent(doc, focus);
  if (!b) return [];
  if (!a || a.part !== b.part || a.rowIndex !== b.rowIndex || a.voiceIndex !== b.voiceIndex) return [b.event];
  const all = voiceEvents(b.part, b.rowIndex, b.voiceIndex).map((x) => x.event);
  const i = all.indexOf(a.event);
  const j = all.indexOf(b.event);
  return all.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/** The event before or after one, in its voice, skipping spaces; undefined at the ends. */
export function adjacentEvent(doc: MusicDocument, eventId: string, direction: 1 | -1): MusicEvent | undefined {
  const l = locateEvent(doc, eventId);
  if (!l) return undefined;
  const all = voiceEvents(l.part, l.rowIndex, l.voiceIndex)
    .map((x) => x.event)
    .filter((e) => e.type !== 'space' || e.id === eventId);
  return all[all.indexOf(l.event) + direction];
}

/** The next event with notes after one, in its voice: where the syllable editor goes (NOT-16). */
export function nextNoteEvent(doc: MusicDocument, eventId: string): MusicEvent | undefined {
  let current = adjacentEvent(doc, eventId, 1);
  while (current && current.type !== 'notes') current = adjacentEvent(doc, current.id, 1);
  return current;
}
