/**
 * Consequences that every command shares (data model § 4.3), applied by `run` after a successful
 * command: a tie whose target is gone is removed (rule 6), a span whose ends are gone or no longer
 * valid is removed (rule 4), a clef change whose event is gone is dropped, a chord shape that nothing
 * uses is removed.
 */
import { eventOnsets, measureDurations, nextEventInVoice, SINGLE_EVENT_SPANS, tieTarget } from '../model/invariants';
import type { Fraction, MusicDocument, ScoreBlock } from '../model/schema';
import { compare, ZERO } from '../model/time';
import { keepOnly } from './timeline';

export function repairDocument(doc: MusicDocument): void {
  for (const block of doc.blocks) if (block.type === 'score') repairScore(block);
  removeUnusedShapes(doc);
}

/** A chord shape that nothing refers to any more is not kept in the file. */
function removeUnusedShapes(doc: MusicDocument): void {
  const used = new Set<string>();
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (k === 'shapeId' && typeof v === 'string') used.add(v);
        else visit(v);
      }
    }
  };
  visit(doc.blocks);
  if (doc.shapes.every((s) => used.has(s.id))) return;
  keepOnly(doc.shapes, (s) => used.has(s.id));
}

function repairScore(block: ScoreBlock): void {
  const lengths = measureDurations(block.measures);
  const place = new Map<string, { part: string; measure: number; onset: Fraction }>();
  const notes = new Map<string, { event: string; string: number | undefined }>();
  for (const part of block.parts) {
    part.measures.forEach((measure, mi) => {
      measure.rows.forEach((row, ri) => {
        const ids = new Set(row.voices.flatMap((v) => v.events.map((e) => e.id)));
        keepOnly(row.clefChanges, (c) => ids.has(c.beforeEventId));
        row.voices.forEach((voice, vi) => {
          const onsets = eventOnsets(voice, lengths[mi]);
          voice.events.forEach((event, ei) => {
            place.set(event.id, { part: part.id, measure: mi, onset: onsets[ei] ?? ZERO });
            for (const note of event.notes) {
              notes.set(note.id, { event: event.id, string: note.string });
              if (note.tieToNext && !tieTarget(note, nextEventInVoice(part.measures, mi, ri, vi, ei))) {
                delete note.tieToNext;
              }
            }
          });
        });
      });
    });
  }
  keepOnly(block.spans, (s) => {
    const from = place.get(s.fromEventId);
    const to = place.get(s.toEventId);
    if (!from || !to || from.part !== to.part) return false;
    const single = s.fromEventId === s.toEventId && SINGLE_EVENT_SPANS.has(s.kind);
    if (!single && (from.measure > to.measure || (from.measure === to.measure && compare(from.onset, to.onset) >= 0)))
      return false;
    if (s.kind !== 'hammerPull' && s.kind !== 'slide') return true;
    const a = notes.get(s.fromNoteId ?? '');
    const z = notes.get(s.toNoteId ?? '');
    return a?.event === s.fromEventId && z?.event === s.toEventId && a.string === z.string;
  });
}
