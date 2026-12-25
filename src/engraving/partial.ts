/**
 * Measure 3 of architecture § 3.5: after a change confined to one system, only that system is laid out
 * again, with the existing system breaks kept; the full layout follows when the user stops.
 * Pure: which measures changed, and the score block made of one system's measures.
 */
import { eventOnsets } from '../core/model/invariants';
import { keyAt, locateEvent } from '../core/model/query';
import type { Clef, MusicDocument, Part, ScoreBlock } from '../core/model/schema';
import { compare } from '../core/model/time';

const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

const PART_KEYS = ['id', 'instrumentId', 'name', 'shortName', 'view', 'showTabRhythm', 'visible'] as const;

/**
 * Indices of the measures whose drawing a change from `before` to `after` can affect, or undefined when
 * the change reaches further: measure count, parts, time, key or pickup changes reflow everything.
 */
export function changedMeasures(
  docBefore: MusicDocument,
  before: ScoreBlock,
  docAfter: MusicDocument,
  after: ScoreBlock,
): number[] | undefined {
  if (before.measures.length !== after.measures.length || before.parts.length !== after.parts.length) return undefined;
  if (before.showMeasureNumbers !== after.showMeasureNumbers || before.showConcertPitch !== after.showConcertPitch)
    return undefined;
  if (!sameJson(before.groups, after.groups)) return undefined;
  const changed = new Set<number>();
  for (const [i, measure] of after.measures.entries()) {
    const old = before.measures[i];
    if (old === measure) continue;
    if (!old || old.id !== measure.id) return undefined;
    if (!sameJson(old.time, measure.time) || !sameJson(old.key, measure.key)) return undefined;
    if (!sameJson(old.actualDuration, measure.actualDuration) || old.breakAfter !== measure.breakAfter)
      return undefined;
    changed.add(i);
  }
  for (const [p, part] of after.parts.entries()) {
    const old = before.parts[p];
    if (!old) return undefined;
    if (old === part) continue;
    if (PART_KEYS.some((key) => old[key] !== part[key]) || !sameJson(old.rows, part.rows)) return undefined;
    part.measures.forEach((measure, i) => {
      if (old.measures[i] !== measure) changed.add(i);
    });
  }
  if (before.spans !== after.spans) {
    const key = (s: ScoreBlock['spans'][number]): string => JSON.stringify(s);
    const kept = new Set(before.spans.map(key));
    const now = new Set(after.spans.map(key));
    const touched = [
      ...after.spans.filter((s) => !kept.has(key(s))).map((s) => ({ s, doc: docAfter })),
      ...before.spans.filter((s) => !now.has(key(s))).map((s) => ({ s, doc: docBefore })),
    ];
    for (const { s, doc } of touched) {
      for (const id of [s.fromEventId, s.toEventId]) {
        const location = locateEvent(doc, id);
        if (!location) return undefined;
        changed.add(location.measureIndex);
      }
    }
  }
  return [...changed].sort((a, b) => a - b);
}

/** Clef of a row in force at the start of a measure, from the clef changes before it. */
function clefInForce(part: Part, rowIndex: number, measureIndex: number): Clef {
  for (let m = measureIndex - 1; m >= 0; m--) {
    const row = part.measures[m]?.rows[rowIndex];
    if (!row || row.clefChanges.length === 0) continue;
    let latest: { clef: Clef; onset: [number, number] } | undefined;
    for (const change of row.clefChanges) {
      for (const voice of row.voices) {
        const index = voice.events.findIndex((e) => e.id === change.beforeEventId);
        const onset = eventOnsets(voice)[index];
        if (index >= 0 && onset && (!latest || compare(onset, latest.onset) >= 0))
          latest = { clef: change.clef, onset };
      }
    }
    if (latest) return latest.clef;
  }
  return part.rows[rowIndex]?.clef ?? 'treble';
}

/**
 * The measures `from` to `to` (inclusive) as a block of their own: the time, key and clefs in force at
 * `from` are written on its first measure, spans keep only those inside, and the parts carry their short
 * names, as on every system after the first. Measure numbers are left out until the full layout.
 */
export function systemBlock(block: ScoreBlock, from: number, to: number): ScoreBlock {
  let time = block.measures[0]?.time;
  for (let m = 0; m <= from; m++) time = block.measures[m]?.time ?? time;
  const measures = block.measures.slice(from, to + 1).map((m, i) => {
    const copy = { ...m };
    delete copy.breakAfter;
    if (i === 0 && from > 0) {
      if (time) copy.time = time;
      copy.key = keyAt(block, from);
    }
    return copy;
  });
  const ids = new Set<string>();
  const parts = block.parts.map((part) => {
    const sliced = part.measures.slice(from, to + 1);
    for (const measure of sliced)
      for (const row of measure.rows) for (const voice of row.voices) for (const e of voice.events) ids.add(e.id);
    return {
      ...part,
      name: from > 0 ? part.shortName : part.name,
      rows: part.rows.map((row, r) => ({ ...row, clef: from > 0 ? clefInForce(part, r, from) : row.clef })),
      measures: sliced,
    };
  });
  return {
    ...block,
    measures,
    parts,
    spans: block.spans.filter((s) => ids.has(s.fromEventId) && ids.has(s.toEventId)),
    showMeasureNumbers: false,
  };
}
