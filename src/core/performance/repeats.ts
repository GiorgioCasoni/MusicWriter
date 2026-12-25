/**
 * The order in which the measures of a score are played (PLY-3): repeats and endings unfolded, then the
 * navigation marks followed (PLY-6): Da Capo and Dal Segno, Fine, the jump to the Coda.
 */
import type { MeasureInfo } from '../model/schema';

export interface PlayedIndex {
  /** Zero-based index in `ScoreBlock.measures`. */
  measureIndex: number;
  /** One-based pass through the repeated section; 1 outside repeats. */
  pass: number;
}

/** Guard against malformed repeats: no score plays more measures than this. */
const MAX_PLAYED = 20_000;

type Mark = NonNullable<MeasureInfo['navigation']>[number];

/** Where each jump goes back to. */
const JUMPS: Partial<Record<Mark, 'start' | 'segno'>> = {
  daCapo: 'start',
  daCapoAlFine: 'start',
  daCapoAlCoda: 'start',
  dalSegno: 'segno',
  dalSegnoAlFine: 'segno',
  dalSegnoAlCoda: 'segno',
};

const sameEnding = (a: MeasureInfo | undefined, b: MeasureInfo | undefined): boolean =>
  (a?.volta ?? []).join(',') === (b?.volta ?? []).join(',');

/** True when the measure belongs to the last ending of its bracket group: no other ending follows it. */
function inLastEnding(measures: readonly MeasureInfo[], index: number): boolean {
  let last = index;
  while (measures[last + 1]?.volta && sameEnding(measures[last + 1], measures[index])) last++;
  return !measures[last + 1]?.volta;
}

/**
 * Walks the measures as a player reads them. A `repeatEnd` sends back to the last `repeatStart` (or to the
 * start, or to the measure after the last completed repeat) until it has been played `times` times. A measure
 * with ending numbers plays only in those passes; after the last measure of an ending that does not repeat,
 * the passes start again from 1.
 *
 * At the end of a measure with D.C. or D.S. the reading goes back once to the start or to the segno. From
 * there repeats are not taken again and only the last endings play; the music stops after the measure with
 * Fine, and jumps from the measure with «al Coda» to the coda.
 */
export function playOrder(measures: readonly MeasureInfo[]): PlayedIndex[] {
  const order: PlayedIndex[] = [];
  const segno = measures.findIndex((m) => m.navigation?.includes('segno'));
  const coda = measures.findIndex((m) => m.navigation?.includes('coda'));
  let start = 0;
  let pass = 1;
  let i = 0;
  let jumped = false;
  while (i < measures.length && order.length < MAX_PLAYED) {
    const measure = measures[i];
    if (!measure) break;
    const marks = measure.navigation ?? [];
    if (jumped) {
      if (measure.volta && !inLastEnding(measures, i)) {
        i++;
        continue;
      }
      order.push({ measureIndex: i, pass: measure.volta ? Math.max(...measure.volta) : 1 });
      if (marks.includes('fine')) break;
      i = marks.includes('toCoda') && coda > i ? coda : i + 1;
      continue;
    }
    if (measure.repeatStart && i !== start) {
      start = i;
      pass = 1;
    }
    if (measure.volta && !measure.volta.includes(pass)) {
      i++;
      continue;
    }
    order.push({ measureIndex: i, pass });
    if (measure.repeatEnd) {
      if (pass < measure.repeatEnd.times) {
        pass++;
        i = start;
        continue;
      }
      pass = 1;
      start = i + 1;
    } else if (measure.volta && !measures[i + 1]?.volta) {
      // The last ending is over: what follows is played once.
      pass = 1;
      start = i + 1;
    }
    const jump = marks.map((k) => JUMPS[k]).find((target) => target !== undefined);
    const target = jump === 'start' ? 0 : jump === 'segno' ? segno : -1;
    if (target >= 0) {
      jumped = true;
      i = target;
      continue;
    }
    i++;
  }
  return order;
}
