/**
 * Distributes slices on pages (architecture § 3.5). Pure: positions only, no drawing.
 * Slices keep their order; a slice never splits; a group joined by `keepWithNext` moves to the
 * next page as a whole when it does not fit, unless it is alone on its page.
 */
import type { PageFrame } from '../page-format';

export interface Stackable {
  heightMm: number;
  gapBeforeMm: number;
  keepWithNext: boolean;
  breakAfter?: 'page';
  /**
   * Slices of a two-column block (LYR-8) carry the block id: consecutive ones flow down the left column
   * and then the right, page by page; on the last page the two columns are balanced.
   */
  column?: string;
}

/** Space between the two columns of a song. */
export const COLUMN_GAP_MM = 8;

/** Width of one of two columns. */
export const columnWidth = (contentWidthMm: number): number => (contentWidthMm - COLUMN_GAP_MM) / 2;

/** A page break block: the next slice starts a new page. */
export const PAGE_BREAK = { pageBreak: true } as const;
export type ComposerItem<S extends Stackable> = S | typeof PAGE_BREAK;

export interface Placement<S> {
  slice: S;
  x: number;
  y: number;
}

type Frame = Pick<PageFrame, 'margins' | 'contentHeightMm'> & { contentWidthMm?: number };

/** Consecutive slices joined by `keepWithNext`, and the forced breaks between them. */
function units<S extends Stackable>(items: readonly ComposerItem<S>[]): (S[] | typeof PAGE_BREAK)[] {
  const result: (S[] | typeof PAGE_BREAK)[] = [];
  let current: S[] = [];
  const flush = (): void => {
    if (current.length > 0) result.push(current);
    current = [];
  };
  for (const item of items) {
    if ('pageBreak' in item) {
      flush();
      result.push(PAGE_BREAK);
      continue;
    }
    current.push(item);
    if (!item.keepWithNext) flush();
    if (item.breakAfter === 'page') {
      flush();
      result.push(PAGE_BREAK);
    }
  }
  flush();
  return result;
}

export function compose<S extends Stackable>(items: readonly ComposerItem<S>[], frame: Frame): Placement<S>[][] {
  const top = frame.margins.top;
  const bottom = top + frame.contentHeightMm;
  const pages: Placement<S>[][] = [[]];
  let y = top;
  const page = (): Placement<S>[] => pages[pages.length - 1] ?? [];
  const newPage = (): void => {
    pages.push([]);
    y = top;
  };

  const all = units(items);
  for (let u = 0; u < all.length; u++) {
    const unit = all[u];
    if (unit === undefined) continue;
    if (!Array.isArray(unit)) {
      if (page().length > 0) newPage();
      continue;
    }
    const column = unit[0]?.column;
    if (column !== undefined) {
      // The run of units of the same two-column block.
      const run: S[][] = [];
      for (let v = u; v < all.length; v++) {
        const next = all[v];
        if (!Array.isArray(next) || next[0]?.column !== column) break;
        run.push(next);
      }
      u += run.length - 1;
      flowColumns(run);
      continue;
    }
    const height = unit.reduce((total, slice, i) => total + (i === 0 ? 0 : slice.gapBeforeMm) + slice.heightMm, 0);
    const gap = page().length === 0 ? 0 : (unit[0]?.gapBeforeMm ?? 0);
    if (page().length > 0 && y + gap + height > bottom) newPage();
    for (const slice of unit) {
      const before = page().length === 0 ? 0 : slice.gapBeforeMm;
      // A group longer than a page is split where it must be.
      if (page().length > 0 && y + before + slice.heightMm > bottom) newPage();
      y += page().length === 0 ? 0 : slice.gapBeforeMm;
      page().push({ slice, x: frame.margins.left, y });
      y += slice.heightMm;
    }
  }
  /** Two columns, filled left then right, the last page balanced. */
  function flowColumns(run: S[][]): void {
    const heightOf = (unit: S[]): number =>
      unit.reduce((total, slice, i) => total + (i === 0 ? 0 : slice.gapBeforeMm) + slice.heightMm, 0);
    /** Height of units [a, b) stacked in one column. */
    const stack = (a: number, b: number): number => {
      let total = 0;
      for (let i = a; i < b; i++) total += (i === a ? 0 : (run[i]?.[0]?.gapBeforeMm ?? 0)) + heightOf(run[i] ?? []);
      return total;
    };
    const right = frame.margins.left + columnWidth(frame.contentWidthMm ?? 0) + COLUMN_GAP_MM;
    const place = (a: number, b: number, x: number, from: number): number => {
      let at = from;
      for (let i = a; i < b; i++) {
        (run[i] ?? []).forEach((slice, k) => {
          if (i > a || k > 0) at += slice.gapBeforeMm;
          page().push({ slice, x, y: at });
          at += slice.heightMm;
        });
      }
      return at;
    };
    let i = 0;
    while (i < run.length) {
      const gap = page().length === 0 ? 0 : (run[i]?.[0]?.gapBeforeMm ?? 0);
      const columnTop = y + gap;
      const room = bottom - columnTop;
      // Everything left fits in two columns here: the split with the lowest taller column; on a tie, the
      // left column takes more.
      let best: number | undefined;
      let bestHeight = Infinity;
      for (let k = i + 1; k <= run.length; k++) {
        const left = stack(i, k);
        const rest = stack(k, run.length);
        if (left > room + 1e-6 || rest > room + 1e-6) continue;
        const taller = Math.max(left, rest);
        if (taller <= bestHeight + 1e-6) {
          bestHeight = taller;
          best = k;
        }
      }
      if (best !== undefined) {
        const end = Math.max(place(i, best, frame.margins.left, columnTop), place(best, run.length, right, columnTop));
        y = end;
        return;
      }
      // Otherwise fill the left column, then the right, then go on on a new page.
      let k = i + 1;
      while (k < run.length && stack(i, k + 1) <= room + 1e-6) k++;
      if (page().length > 0 && stack(i, k) > room + 1e-6) {
        newPage();
        continue;
      }
      let m = k;
      while (m < run.length && stack(k, m + 1) <= room + 1e-6) m++;
      const leftEnd = place(i, k, frame.margins.left, columnTop);
      const rightEnd = m > k ? place(k, m, right, columnTop) : columnTop;
      i = m;
      if (i < run.length) newPage();
      else y = Math.max(leftEnd, rightEnd);
    }
  }

  // A break at the very end does not add a blank page.
  if (pages.length > 1 && page().length === 0) pages.pop();
  return pages;
}
