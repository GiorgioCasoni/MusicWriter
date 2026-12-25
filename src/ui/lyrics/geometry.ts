/**
 * Where the rows of a song are on the pages, and what a point or a caret position means there.
 * Reads only the layout's click targets, never the drawing.
 */
import type { LyricsPosition } from '../../core/commands/lyrics';
import type { EngravedDocument, EngravedPage, LyricLabelRegion, LyricRegion } from '../../engraving/types';

/** The layout last shown, for the moves that leave the page under the pointer (arrows up and down). */
let current: EngravedDocument | undefined;
export const setShownLayout = (engraved: EngravedDocument | undefined): void => {
  current = engraved;
};
export const shownLayout = (): EngravedDocument | undefined => current;

export interface PlacedRow {
  page: number;
  /** Top left corner of the slice on the page. */
  ox: number;
  oy: number;
  region: LyricRegion;
}

/** Every row of a song, in reading order (two columns: the left one first, as the composer places them). */
export function rowsOf(engraved: EngravedDocument | undefined, blockId: string): PlacedRow[] {
  return (engraved?.pages ?? []).flatMap((page) => rowsOnPage(page, blockId));
}

export function rowsOnPage(page: EngravedPage, blockId?: string): PlacedRow[] {
  return page.slices.flatMap(({ slice, x, y }) =>
    slice.hits.flatMap((h) =>
      h.kind === 'lyric' && (blockId === undefined || h.blockId === blockId)
        ? [{ page: page.number, ox: x, oy: y, region: h }]
        : [],
    ),
  );
}

const inside = (row: { ox: number; oy: number }, box: LyricRegion['bounds'], x: number, y: number): boolean =>
  x >= row.ox + box.x && x <= row.ox + box.x + box.w && y >= row.oy + box.y && y <= row.oy + box.y + box.h;

/** The row under a point, if any. */
export function rowAt(page: EngravedPage, x: number, y: number): PlacedRow | undefined {
  return rowsOnPage(page).find((row) => inside(row, row.region.bounds, x, y));
}

/** The section label under a point, if any. */
export function labelAt(page: EngravedPage, x: number, y: number): LyricLabelRegion | undefined {
  for (const { slice, x: ox, y: oy } of page.slices) {
    for (const h of slice.hits) {
      if (h.kind === 'lyricLabel' && inside({ ox, oy }, h.bounds, x, y)) return h;
    }
  }
  return undefined;
}

/** The nearest caret position of a row to an x on the page. */
export function caretAt(row: PlacedRow, x: number): number {
  let best = row.region.carets[0]?.at ?? 0;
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
 * Where a chord placed at x goes: the nearest character, or past the end of the text one space at a time
 * (LYR-5) on the last row of the line.
 */
export function chordPlaceAt(row: PlacedRow, x: number): number {
  const at = caretAt(row, x);
  const { region } = row;
  const end = region.carets[region.carets.length - 1];
  if (!region.lastRow || !end || at < region.lineLength) return at;
  const beyond = Math.round((x - row.ox - end.x) / region.spaceMm);
  return region.lineLength + Math.max(0, beyond);
}

/** x of a chord placed at `at` on its row, past the end of the text too. */
export function chordX(row: PlacedRow, at: number): number {
  const { region } = row;
  const caret = region.carets.find((c) => c.at === at);
  if (caret) return row.ox + caret.x;
  const end = region.carets[region.carets.length - 1];
  return row.ox + (end?.x ?? 0) + (at - region.lineLength) * region.spaceMm;
}

/** The part of a row where a click places a chord: its chords, or the top of the text when it has none. */
export function inChordZone(row: PlacedRow, y: number): boolean {
  const { region } = row;
  const top = row.oy + region.bounds.y;
  return region.chordBand > 0 ? y < top + region.chordBand : y < top + region.textHeight * 0.25;
}

/** The chord drawn under a point of the chord zone. */
export function chordAt(row: PlacedRow, x: number): string | undefined {
  return row.region.chords.find((c) => x >= row.ox + c.x - 0.5 && x <= row.ox + c.x + c.w + 0.5)?.chordId;
}

/** The row that shows a caret position: the one whose carets hold its index. */
export function rowOfPosition(
  engraved: EngravedDocument | undefined,
  blockId: string,
  position: LyricsPosition,
): PlacedRow | undefined {
  const rows = rowsOf(engraved, blockId).filter((r) => r.region.lineId === position.lineId);
  return rows.find((r) => r.region.carets.some((c) => c.at === position.at)) ?? rows[rows.length - 1];
}

/** The caret drawn for a position: page, x, top and height of the text. */
export function caretBox(engraved: EngravedDocument | undefined, blockId: string, position: LyricsPosition) {
  const row = rowOfPosition(engraved, blockId, position);
  if (!row) return undefined;
  const caret = row.region.carets.find((c) => c.at === position.at) ?? row.region.carets[row.region.carets.length - 1];
  return {
    page: row.page,
    x: row.ox + (caret?.x ?? 0),
    y: row.oy + row.region.textTop,
    h: row.region.textHeight,
    row,
  };
}

/**
 * Arrow up or down: the row before or after in reading order, at the caret nearest to `goalX` (the x
 * where vertical moves started). Undefined at the first or last row.
 */
export function verticalMove(
  engraved: EngravedDocument | undefined,
  blockId: string,
  position: LyricsPosition,
  step: -1 | 1,
  goalX: number,
): LyricsPosition | undefined {
  const rows = rowsOf(engraved, blockId);
  const row = rowOfPosition(engraved, blockId, position);
  const index = row ? rows.indexOf(row) : -1;
  const next = rows[index + step];
  if (index < 0 || !next) return undefined;
  return { lineId: next.region.lineId, at: caretAt({ ...next, ox: next.ox }, next.ox + goalX) };
}
