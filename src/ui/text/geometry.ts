/**
 * Where the printed lines of a free text block are on the pages. Reads only the layout's click
 * targets, never the drawing.
 */
import type { EngravedDocument, EngravedPage, TextLineRegion } from '../../engraving/types';

export interface PlacedTextRow {
  page: number;
  ox: number;
  oy: number;
  region: TextLineRegion;
}

export function textRowsOnPage(page: EngravedPage, blockId?: string): PlacedTextRow[] {
  return page.slices.flatMap(({ slice, x, y }) =>
    slice.hits.flatMap((h) =>
      h.kind === 'textLine' && (blockId === undefined || h.blockId === blockId)
        ? [{ page: page.number, ox: x, oy: y, region: h }]
        : [],
    ),
  );
}

export function textRowsOf(engraved: EngravedDocument | undefined, blockId: string): PlacedTextRow[] {
  return (engraved?.pages ?? []).flatMap((page) => textRowsOnPage(page, blockId));
}

export function textRowAt(page: EngravedPage, x: number, y: number): PlacedTextRow | undefined {
  return textRowsOnPage(page).find(({ ox, oy, region: { bounds: b } }) => {
    return x >= ox + b.x && x <= ox + b.x + b.w && y >= oy + b.y && y <= oy + b.y + b.h;
  });
}

/** The nearest caret position of a row to an x on the page. */
export function textCaretAt(row: PlacedTextRow, x: number): number {
  let best = row.region.start;
  let distance = Infinity;
  for (const caret of row.region.carets) {
    const d = Math.abs(row.ox + caret.x - x);
    if (d < distance) {
      distance = d;
      best = caret.at;
    }
  }
  return best;
}

/**
 * The row that shows an offset. Where a line breaks, the offset after its spaces is the start of the
 * next line: the caret goes there, as in every text editor.
 */
export function textRowOf(rows: PlacedTextRow[], at: number): PlacedTextRow | undefined {
  return rows.find((r) => r.region.start === at) ?? rows.find((r) => r.region.carets.some((c) => c.at === at));
}

/** The caret on the page: page, x, top and height. */
export function textCaretBox(engraved: EngravedDocument | undefined, blockId: string, at: number) {
  const rows = textRowsOf(engraved, blockId);
  const row = textRowOf(rows, at);
  const caret = row?.region.carets.find((c) => c.at === at);
  if (!row || !caret) return undefined;
  return { page: row.page, x: row.ox + caret.x, y: row.oy + row.region.textTop, h: row.region.textHeight, row };
}

/** Up and down: the same x on the line before or after, if there is one. */
export function textVerticalMove(
  engraved: EngravedDocument | undefined,
  blockId: string,
  at: number,
  step: -1 | 1,
  goalX: number,
): number | undefined {
  const rows = textRowsOf(engraved, blockId);
  const row = textRowOf(rows, at);
  const next = row ? rows[rows.indexOf(row) + step] : undefined;
  return next ? textCaretAt(next, next.ox + goalX) : undefined;
}
