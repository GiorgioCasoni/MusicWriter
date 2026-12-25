/**
 * Typing in a song (LYR-1): the caret, the selection and every edit, through the commands of
 * `src/core/commands/lyrics`. Consecutive letters on one line are one undo step, until the caret moves,
 * a line breaks or the typing pauses.
 */
import {
  lyricsLines,
  type LyricsPosition,
  replaceLyricsRange,
  splitLyricsSection,
  textLines,
} from '../../core/commands/lyrics';
import type { LyricsBlock, MusicDocument } from '../../core/model/schema';
import { editorStore, type LyricsCaret } from '../editor/store';
import { caretBox, shownLayout, verticalMove } from './geometry';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

/** Grapheme boundaries of a text, from 0 to its length. */
export function boundaries(text: string): number[] {
  return [...[...graphemes.segment(text)].map((g) => g.index), text.length];
}
const previousBoundary = (text: string, at: number): number => [...boundaries(text)].reverse().find((b) => b < at) ?? 0;
const nextBoundary = (text: string, at: number): number => boundaries(text).find((b) => b > at) ?? text.length;

/** Start of the word before `at`, or of the next word after `at` (Ctrl + arrows, Tab in the chord field). */
export function wordStart(text: string, at: number, step: -1 | 1): number {
  const starts = [...words.segment(text)].filter((w) => w.isWordLike).map((w) => w.index);
  if (step < 0) return [...starts].reverse().find((s) => s < at) ?? 0;
  return starts.find((s) => s > at) ?? text.length;
}

/** The word around `at`: double click. */
export function wordAround(text: string, at: number): [number, number] {
  for (const w of words.segment(text)) {
    const end = w.index + w.segment.length;
    if (at >= w.index && at < end && w.isWordLike) return [w.index, end];
  }
  return [at, at];
}

export function songOf(doc: MusicDocument | undefined, blockId: string): LyricsBlock | undefined {
  const block = doc?.blocks.find((b) => b.id === blockId);
  return block?.type === 'lyrics' ? block : undefined;
}

const lineIndex = (block: LyricsBlock, lineId: string): number =>
  lyricsLines(block).findIndex((l) => l.line.id === lineId);

/** The selection in reading order. */
export function ordered(block: LyricsBlock, caret: LyricsCaret): { from: LyricsPosition; to: LyricsPosition } {
  const a = lineIndex(block, caret.anchor.lineId);
  const f = lineIndex(block, caret.focus.lineId);
  const anchorFirst = a < f || (a === f && caret.anchor.at <= caret.focus.at);
  return anchorFirst ? { from: caret.anchor, to: caret.focus } : { from: caret.focus, to: caret.anchor };
}

export const isCollapsed = (caret: LyricsCaret): boolean =>
  caret.anchor.lineId === caret.focus.lineId && caret.anchor.at === caret.focus.at;

/** The selected text, lines joined with line breaks: what Copy puts on the clipboard. */
export function selectedText(doc: MusicDocument | undefined, caret: LyricsCaret): string {
  const block = songOf(doc, caret.blockId);
  if (!block) return '';
  const { from, to } = ordered(block, caret);
  const lines = lyricsLines(block);
  const first = lineIndex(block, from.lineId);
  const last = lineIndex(block, to.lineId);
  return lines
    .slice(first, last + 1)
    .map(({ line }, i) => {
      const start = i === 0 ? from.at : 0;
      const end = first + i === last ? to.at : line.text.length;
      return line.text.slice(start, end);
    })
    .join('\n');
}

let typing = 0;
let lastTyped = 0;
let typingLine = '';
/** A new undo step for the next letters. */
export const breakTyping = (): void => {
  typing += 1;
};

const setCaret = (blockId: string, position: LyricsPosition, anchor: LyricsPosition = position): void => {
  editorStore.getState().setLyricsCaret({ blockId, anchor, focus: position });
};

/**
 * Text pasted or typed: tabs become spaces, other control characters go (they cannot be drawn), every kind
 * of line break is one.
 */
export function cleanText(text: string): string {
  return textLines(text)
    .map((line) => line.replace(/\t/g, ' ').replace(/\p{Cc}/gu, ''))
    .join('\n');
}

/** Replaces the selection with a text (typing, paste, Enter); the caret goes after it. */
export function insertText(raw: string): boolean {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return false;
  const text = cleanText(raw);
  const { from, to } = ordered(block, caret);
  const pieces = textLines(text);
  const now = Date.now();
  const letters = pieces.length === 1 && text.length > 0 && isCollapsed(caret);
  if (!letters || now - lastTyped > 1500 || typingLine !== from.lineId) breakTyping();
  lastTyped = now;
  typingLine = from.lineId;
  const gesture = letters ? `lyrics-typing-${String(typing)}` : undefined;
  const index = lineIndex(block, from.lineId);
  if (!editor.dispatch(replaceLyricsRange, { blockId: block.id, from, to, text }, gesture)) return false;
  if (pieces.length > 1) breakTyping();
  const after = songOf(editorStore.getState().doc, block.id);
  if (!after) return true;
  const last = pieces[pieces.length - 1] ?? '';
  const lineId = lyricsLines(after)[index + pieces.length - 1]?.line.id ?? from.lineId;
  setCaret(block.id, { lineId, at: pieces.length === 1 ? from.at + last.length : last.length });
  return true;
}

/** Backspace and Delete: the selection, or one character (one word with Ctrl), across line ends too. */
export function deleteText(step: -1 | 1, word: boolean): boolean {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return false;
  breakTyping();
  if (!isCollapsed(caret)) return insertText('');
  const lines = lyricsLines(block);
  const index = lineIndex(block, caret.focus.lineId);
  const line = lines[index]?.line;
  if (!line) return false;
  const at = caret.focus.at;
  let other: LyricsPosition | undefined;
  if (step < 0) {
    if (at > 0) other = { lineId: line.id, at: word ? wordStart(line.text, at, -1) : previousBoundary(line.text, at) };
    else {
      const previous = lines[index - 1]?.line;
      if (previous) other = { lineId: previous.id, at: previous.text.length };
    }
  } else if (at < line.text.length) {
    other = { lineId: line.id, at: word ? wordStart(line.text, at, 1) : nextBoundary(line.text, at) };
  } else {
    const next = lines[index + 1]?.line;
    if (next) other = { lineId: next.id, at: 0 };
  }
  if (!other) return false;
  editor.setLyricsCaret({ blockId: block.id, anchor: caret.focus, focus: other });
  return insertText('');
}

/** x where up and down started, kept while they repeat (as in every text editor). */
let goalX: number | undefined;

export type CaretMove = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'wordLeft' | 'wordRight';

/** Moves the caret; with `extend` the selection grows (Shift). */
export function moveCaret(move: CaretMove, extend: boolean): void {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return;
  breakTyping();
  const lines = lyricsLines(block);
  const index = lineIndex(block, caret.focus.lineId);
  const line = lines[index]?.line;
  if (!line) return;
  const { at } = caret.focus;
  // Without Shift, left and right first close the selection on its side.
  if (!extend && !isCollapsed(caret) && (move === 'left' || move === 'right')) {
    const { from, to } = ordered(block, caret);
    setCaret(block.id, move === 'left' ? from : to);
    return;
  }
  let target: LyricsPosition | undefined;
  if (move !== 'up' && move !== 'down') goalX = undefined;
  switch (move) {
    case 'left': {
      const previous = lines[index - 1]?.line;
      target =
        at > 0
          ? { lineId: line.id, at: previousBoundary(line.text, at) }
          : previous && { lineId: previous.id, at: previous.text.length };
      break;
    }
    case 'right': {
      const next = lines[index + 1]?.line;
      target =
        at < line.text.length
          ? { lineId: line.id, at: nextBoundary(line.text, at) }
          : next && { lineId: next.id, at: 0 };
      break;
    }
    case 'wordLeft':
      target = { lineId: line.id, at: wordStart(line.text, at, -1) };
      break;
    case 'wordRight':
      target = { lineId: line.id, at: wordStart(line.text, at, 1) };
      break;
    case 'home':
      target = { lineId: line.id, at: 0 };
      break;
    case 'end':
      target = { lineId: line.id, at: line.text.length };
      break;
    case 'up':
    case 'down': {
      const box = caretBox(shownLayout(), block.id, caret.focus);
      if (!box) {
        // The pages do not show this line yet (typed faster than the layout): the line next to it, same place.
        const other = lines[index + (move === 'up' ? -1 : 1)]?.line;
        target = other && { lineId: other.id, at: [...boundaries(other.text)].reverse().find((b) => b <= at) ?? 0 };
        break;
      }
      goalX ??= box.x - box.row.ox;
      target = verticalMove(shownLayout(), block.id, caret.focus, move === 'up' ? -1 : 1, goalX);
      break;
    }
  }
  if (!target) return;
  setCaret(block.id, target, extend ? caret.anchor : target);
}

/** Ctrl+A in a song: all of it. */
export function selectAllLyrics(): void {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return;
  const lines = lyricsLines(block);
  const first = lines[0]?.line;
  const last = lines[lines.length - 1]?.line;
  if (first && last) setCaret(block.id, { lineId: last.id, at: last.text.length }, { lineId: first.id, at: 0 });
}

/** A new section from the line of the caret (LYR-7). */
export function newSection(label: string): boolean {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return false;
  breakTyping();
  return editor.dispatch(splitLyricsSection, { blockId: block.id, lineId: caret.focus.lineId, label });
}

/** The section of the caret. */
export function caretSection(doc: MusicDocument | undefined, caret: LyricsCaret | null) {
  const block = songOf(doc, caret?.blockId ?? '');
  return block?.sections.find((s) => s.lines.some((l) => l.id === caret?.focus.lineId));
}

/**
 * A key that reached the page instead of the song's field (it had not taken the focus yet): letters,
 * Enter and the erase keys still write. Returns true when used.
 */
export function songKey(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key === 'Enter') return insertText('\n');
  if (event.key === 'Backspace') return deleteText(-1, false);
  if (event.key === 'Delete') return deleteText(1, false);
  if ([...graphemes.segment(event.key)].length === 1) return insertText(event.key);
  return false;
}
