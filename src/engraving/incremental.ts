/**
 * Layout after a change (architecture § 3.5, measure 3): when one command touched one system of one
 * score, only that system is laid out again, keeping the system breaks, and the pages are recomposed.
 * Anything wider returns undefined, and the caller lays out the whole document.
 */
import type { MusicDocument } from '../core/model/schema';
import { assemble, cachedBlockSlices, type EngraveCache, type EngraveEnvironment } from './engrave';
import { pageFrame } from './page-format';
import { changedMeasures, systemBlock } from './partial';
import type { EngravedDocument, Slice } from './types';
import { engraveScore } from './vexflow/score';

/** Measures shown on a slice of a score, from its click regions. */
export const sliceMeasures = (slice: Slice): number[] => [
  ...new Set(slice.hits.flatMap((h) => (h.kind === 'staff' ? [h.measureIndex] : []))),
];

export function engraveChange(
  before: MusicDocument,
  doc: MusicDocument,
  env: EngraveEnvironment & { cache: EngraveCache },
): EngravedDocument | undefined {
  if (before.page !== doc.page || before.instruments !== doc.instruments || before.shapes !== doc.shapes)
    return undefined;
  if (before.meta !== doc.meta || before.blocks.length !== doc.blocks.length) return undefined;
  let index = -1;
  for (const [i, block] of doc.blocks.entries()) {
    if (before.blocks[i] === block) continue;
    if (index >= 0) return undefined;
    index = i;
  }
  const oldBlock = before.blocks[index];
  const newBlock = doc.blocks[index];
  if (oldBlock?.type !== 'score' || newBlock?.type !== 'score' || oldBlock.id !== newBlock.id) return undefined;
  const oldSlices = env.cache.get(before, oldBlock, true);
  const changed = oldSlices && changedMeasures(before, oldBlock, doc, newBlock);
  if (!oldSlices || !changed || changed.length === 0) return undefined;
  const position = oldSlices.findIndex((slice) => {
    const measures = sliceMeasures(slice);
    return changed.every((m) => measures.includes(m));
  });
  const oldSlice = oldSlices[position];
  if (!oldSlice) return undefined;
  const measures = sliceMeasures(oldSlice);
  const from = Math.min(...measures);
  const to = Math.max(...measures);
  let fresh: Slice[];
  try {
    fresh = engraveScore({
      doc,
      block: systemBlock(newBlock, from, to),
      frame: pageFrame(doc.page),
      host: env.host,
      gapBeforeMm: oldSlice.gapBeforeMm,
      oneSystemFrom: from,
    });
  } catch {
    return undefined;
  }
  const slice = fresh[0];
  if (fresh.length !== 1 || !slice) return undefined;
  if (oldSlice.breakAfter) slice.breakAfter = oldSlice.breakAfter;
  const slices = oldSlices.map((s, i) => (i === position ? slice : s));
  env.cache.set(doc, newBlock, slices, true);
  return assemble(doc, env, (block, context) =>
    block === newBlock ? slices : cachedBlockSlices(doc, block, context, env),
  );
}
