/**
 * The box of a selection on the pages, for a cropped PNG and Copy as image (EXP-3, EXP-7).
 * Reads only the layout's slices and click targets, never the drawing.
 *
 * What is cropped: the whole systems that hold the selected notes or measures; a whole block; a single
 * diagram; the row of a progression measure; the selected lines of a song. Systems, blocks and rows take
 * the width of the text column; a diagram and lines of a song take their own.
 */
import type { Box, EngravedDocument, EngravedPage } from '../engraving/types';

export type CropTarget =
  | { kind: 'block'; blockId: string }
  | { kind: 'events'; blockId: string; eventIds: readonly string[] }
  | { kind: 'measures'; blockId: string; from: number; to: number }
  | { kind: 'diagram'; blockId: string; itemId: string }
  | { kind: 'progressionRow'; blockId: string; itemId: string }
  | { kind: 'lines'; blockId: string; lineIds: readonly string[] };

/** A box on one page, in millimetres from its top left corner. */
export interface CropBox extends Box {
  page: number;
}

export const CROP_MARGIN_MM = { min: 0, max: 20, default: 2 } as const;

export interface CropFrame {
  /** Left edge and width of the text column: the margins of the page. */
  contentLeftMm: number;
  contentWidthMm: number;
}

type Placed = EngravedPage['slices'][number];

/** The parts of one page a target covers, before the margin. */
function partsOnPage(page: EngravedPage, target: CropTarget, frame: CropFrame): Box[] {
  const column = (p: Placed): Box => ({ x: frame.contentLeftMm, y: p.y, w: frame.contentWidthMm, h: p.slice.heightMm });
  const own = page.slices.filter((p) => p.slice.blockId === target.blockId);
  switch (target.kind) {
    case 'block':
      return own.map(column);
    case 'events': {
      const ids = new Set(target.eventIds);
      return own
        .filter((p) => p.slice.hits.some((h) => h.kind === 'staff' && h.events.some((e) => ids.has(e.eventId))))
        .map(column);
    }
    case 'measures':
      return own
        .filter((p) =>
          p.slice.hits.some((h) => h.kind === 'staff' && h.measureIndex >= target.from && h.measureIndex <= target.to),
        )
        .map(column);
    case 'progressionRow':
      return own.filter((p) => p.slice.hits.some((h) => h.kind === 'item' && h.itemId === target.itemId)).map(column);
    case 'diagram':
      return own.flatMap((p) =>
        p.slice.hits.flatMap((h) =>
          h.kind === 'item' && h.itemId === target.itemId
            ? [{ x: p.x + h.bounds.x, y: p.y + h.bounds.y, w: h.bounds.w, h: h.bounds.h }]
            : [],
        ),
      );
    case 'lines': {
      const ids = new Set(target.lineIds);
      return own.flatMap((p) =>
        p.slice.hits.flatMap((h) =>
          h.kind === 'lyric' && ids.has(h.lineId)
            ? [{ x: p.x + h.bounds.x, y: p.y + h.bounds.y, w: h.bounds.w, h: h.bounds.h }]
            : [],
        ),
      );
    }
  }
}

const union = (boxes: Box[]): Box => {
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
};

/**
 * One box per page the target reaches, with the margin around it, kept inside the page. Empty when the
 * target is not on the pages.
 */
export function cropBoxes(
  engraved: EngravedDocument,
  target: CropTarget,
  frame: CropFrame,
  marginMm: number,
): CropBox[] {
  const margin = Math.min(CROP_MARGIN_MM.max, Math.max(CROP_MARGIN_MM.min, marginMm));
  return engraved.pages.flatMap((page) => {
    const parts = partsOnPage(page, target, frame);
    if (parts.length === 0) return [];
    const box = union(parts);
    const x = Math.max(0, box.x - margin);
    const y = Math.max(0, box.y - margin);
    const right = Math.min(page.widthMm, box.x + box.w + margin);
    const bottom = Math.min(page.heightMm, box.y + box.h + margin);
    return [{ page: page.number, x, y, w: right - x, h: bottom - y }];
  });
}
