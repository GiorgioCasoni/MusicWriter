/**
 * The pointer on a free text block: a click puts the caret, a drag or Shift+click
 * selects, a double click selects a word. Each returns true when the pointer is on a text block.
 */
import type { EngravedPage } from '../../engraving/types';
import { editorStore } from '../editor/store';
import { breakTextTyping, selectBlockWord } from './editing';
import { type PlacedTextRow, textCaretAt, textRowAt, textRowsOnPage } from './geometry';

let press: { page: number; blockId: string } | undefined;

export function textPointerDown(page: EngravedPage, x: number, y: number, shift: boolean): boolean {
  const row = textRowAt(page, x, y);
  if (!row) return false;
  const editor = editorStore.getState();
  const { blockId } = row.region;
  const at = textCaretAt(row, x);
  const caret = editor.textCaret;
  breakTextTyping();
  editor.setTextCaret({ blockId, anchor: shift && caret?.blockId === blockId ? caret.anchor : at, focus: at });
  press = { page: page.number, blockId };
  return true;
}

export function textPointerMove(page: EngravedPage, x: number, y: number): boolean {
  if (!press || press.page !== page.number) return false;
  const { blockId } = press;
  // The row under the pointer, or the nearest one of the block on this page.
  const row =
    textRowAt(page, x, y) ??
    textRowsOnPage(page, blockId).reduce<PlacedTextRow | undefined>((best, r) => {
      const d = Math.abs(r.oy + r.region.bounds.h / 2 - y);
      return !best || d < Math.abs(best.oy + best.region.bounds.h / 2 - y) ? r : best;
    }, undefined);
  const editor = editorStore.getState();
  const caret = editor.textCaret;
  if (row && row.region.blockId === blockId && caret) editor.setTextCaret({ ...caret, focus: textCaretAt(row, x) });
  return true;
}

export function textPointerUp(): boolean {
  const had = press !== undefined;
  press = undefined;
  return had;
}

export function textPointerDouble(page: EngravedPage, x: number, y: number): boolean {
  const row = textRowAt(page, x, y);
  if (!row) return false;
  selectBlockWord(row.region.blockId, textCaretAt(row, x));
  return true;
}
