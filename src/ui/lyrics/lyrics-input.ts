/**
 * The mouse over a song (interface § 2.6): a click in the text places the caret, a drag selects, a double
 * click takes a word; over the line the `+` shows where a chord would go and a click opens its field
 * (LYR-2); a chord is chosen with a click and dragged along the line, snapping to characters (LYR-4).
 */
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { lyricsLines, moveChordAnchor } from '../../core/commands/lyrics';
import type { EngravedPage } from '../../engraving/types';
import { editorStore } from '../editor/store';
import { breakTyping, songOf, wordAround } from './editing';
import {
  caretAt,
  chordAt,
  chordPlaceAt,
  chordX,
  inChordZone,
  labelAt,
  type PlacedRow,
  rowAt,
  rowsOnPage,
} from './geometry';

export interface LyricsPointer {
  /** Where a click would put a new chord: the `+` (interface § 2.6). */
  plus: { page: number; x: number; y: number } | null;
  /** A chord being dragged: where it would land. */
  drag: { page: number; x: number; y: number; symbol: string } | null;
}

export const lyricsPointerStore = createStore<LyricsPointer>()(() => ({ plus: null, drag: null }));
export const useLyricsPointer = <T>(selector: (s: LyricsPointer) => T): T => useStore(lyricsPointerStore, selector);

interface LyricsPress {
  page: number;
  x: number;
  kind: 'text' | 'chord';
  blockId: string;
  chordId?: string;
  moved: boolean;
}
let press: LyricsPress | undefined;

function chordSymbol(blockId: string, chordId: string): string {
  const block = songOf(editorStore.getState().doc, blockId);
  for (const { line } of block ? lyricsLines(block) : []) {
    const chord = line.chords.find((c) => c.id === chordId);
    if (chord) return chord.symbol;
  }
  return '';
}

/** A chord field at a place of a row: the chord already there is chosen instead. */
function openField(row: PlacedRow, x: number): void {
  const editor = editorStore.getState();
  const at = chordPlaceAt(row, x);
  const block = songOf(editor.doc, row.region.blockId);
  const line = block && lyricsLines(block).find((l) => l.line.id === row.region.lineId)?.line;
  const existing = line?.chords.find((c) => c.at === at);
  breakTyping();
  editor.setLyricsCaret(null);
  if (existing) {
    editor.selectLyricsChord({ blockId: row.region.blockId, chordId: existing.id });
    return;
  }
  editor.openLyricsChordField({ blockId: row.region.blockId, lineId: row.region.lineId, at });
}

/** Returns true when the press is on a song: the score input then does nothing. */
export function lyricsPointerDown(page: EngravedPage, x: number, y: number, shift: boolean): boolean {
  const editor = editorStore.getState();
  const label = labelAt(page, x, y);
  if (label) {
    // A click on a label puts the caret at the start of its section: the label is in the properties.
    const block = songOf(editor.doc, label.blockId);
    const first = block?.sections.find((s) => s.id === label.sectionId)?.lines[0];
    if (first) {
      breakTyping();
      editor.setLyricsCaret({
        blockId: label.blockId,
        anchor: { lineId: first.id, at: 0 },
        focus: { lineId: first.id, at: 0 },
      });
    }
    press = undefined;
    return true;
  }
  const row = rowAt(page, x, y);
  if (!row) return false;
  const { blockId, lineId } = row.region;
  if (editor.lyricsChordField) editor.openLyricsChordField(null);
  if (inChordZone(row, y)) {
    const chordId = chordAt(row, x);
    if (chordId) {
      editor.selectLyricsChord({ blockId, chordId });
      press = { page: page.number, x, kind: 'chord', blockId, chordId, moved: false };
      return true;
    }
    press = undefined;
    lyricsPointerStore.setState({ plus: null });
    openField(row, x);
    return true;
  }
  breakTyping();
  const position = { lineId, at: caretAt(row, x) };
  const caret = editor.lyricsCaret;
  editor.setLyricsCaret({
    blockId,
    anchor: shift && caret?.blockId === blockId ? caret.anchor : position,
    focus: position,
  });
  press = { page: page.number, x, kind: 'text', blockId, moved: false };
  return true;
}

export function lyricsPointerMove(page: EngravedPage, x: number, y: number): boolean {
  const editor = editorStore.getState();
  if (press && press.page === page.number) {
    if (Math.abs(x - press.x) > 0.6) press.moved = true;
    if (press.kind === 'text') {
      // A drag selects: the row under the pointer, or the nearest one of the song on this page.
      const rows = rowsOnPage(page, press.blockId);
      const row =
        rowAt(page, x, y) ??
        rows.reduce<PlacedRow | undefined>((best, r) => {
          const d = Math.abs(r.oy + r.region.bounds.h / 2 - y);
          return !best || d < Math.abs(best.oy + best.region.bounds.h / 2 - y) ? r : best;
        }, undefined);
      const caret = editor.lyricsCaret;
      if (row && row.region.blockId === press.blockId && caret) {
        editor.setLyricsCaret({ ...caret, focus: { lineId: row.region.lineId, at: caretAt(row, x) } });
      }
      return true;
    }
    if (press.chordId && press.moved) {
      const row = rowAt(page, x, y);
      if (row && row.region.blockId === press.blockId) {
        const at = chordPlaceAt(row, x);
        lyricsPointerStore.setState({
          drag: { page: page.number, x: chordX(row, at), y: row.oy, symbol: chordSymbol(press.blockId, press.chordId) },
        });
      }
      return true;
    }
  }
  const row = rowAt(page, x, y);
  const over = row && inChordZone(row, y) && !chordAt(row, x);
  const plus = over ? { page: page.number, x: chordX(row, chordPlaceAt(row, x)), y: row.oy } : null;
  const old = lyricsPointerStore.getState().plus;
  if (plus?.x !== old?.x || plus?.y !== old?.y) lyricsPointerStore.setState({ plus });
  return row !== undefined;
}

export function lyricsPointerUp(page: EngravedPage, x: number, y: number): boolean {
  const current = press;
  press = undefined;
  lyricsPointerStore.setState({ drag: null });
  if (!current) return false;
  if (current.kind === 'chord' && current.chordId && current.moved) {
    const row = rowAt(page, x, y);
    if (row && row.region.blockId === current.blockId) {
      editorStore.getState().dispatch(moveChordAnchor, {
        blockId: current.blockId,
        chordId: current.chordId,
        at: chordPlaceAt(row, x),
        lineId: row.region.lineId,
      });
    }
  }
  return true;
}

/** Double click: the word under the pointer; on a chord, its field. */
export function lyricsPointerDouble(page: EngravedPage, x: number, y: number): boolean {
  const row = rowAt(page, x, y);
  if (!row) return false;
  const editor = editorStore.getState();
  const { blockId, lineId } = row.region;
  if (inChordZone(row, y)) {
    const chordId = chordAt(row, x);
    const block = songOf(editor.doc, blockId);
    const chord =
      chordId && block
        ? lyricsLines(block)
            .flatMap((l) => l.line.chords)
            .find((c) => c.id === chordId)
        : undefined;
    if (chord) editor.openLyricsChordField({ blockId, lineId, at: chord.at, chordId: chord.id });
    return true;
  }
  const block = songOf(editor.doc, blockId);
  const text = block ? (lyricsLines(block).find((l) => l.line.id === lineId)?.line.text ?? '') : '';
  const [start, end] = wordAround(text, caretAt(row, x));
  editor.setLyricsCaret({ blockId, anchor: { lineId, at: start }, focus: { lineId, at: end } });
  return true;
}

export function lyricsPointerLeave(): void {
  if (!press) lyricsPointerStore.setState({ plus: null });
}
