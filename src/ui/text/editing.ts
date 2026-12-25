/**
 * Writing in a free text block: the same keys as in a song. The block's text changes
 * with `setBlockProperties`; letters typed in a row are one undo step, as in songs.
 */
import { setBlockProperties } from '../../core/commands/blocks';
import type { MusicDocument, TextBlock } from '../../core/model/schema';
import { editorStore, type TextCaret } from '../editor/store';
import { shownLayout } from '../lyrics/geometry';
import { boundaries, cleanText, wordAround, wordStart } from '../lyrics/editing';
import { textCaretBox, textVerticalMove } from './geometry';

export function textBlockOf(doc: MusicDocument | undefined, blockId: string): TextBlock | undefined {
  const block = doc?.blocks.find((b) => b.id === blockId);
  return block?.type === 'text' ? block : undefined;
}

export const orderedText = (caret: TextCaret): [number, number] =>
  caret.anchor <= caret.focus ? [caret.anchor, caret.focus] : [caret.focus, caret.anchor];

export function selectedBlockText(doc: MusicDocument | undefined, caret: TextCaret): string {
  const [from, to] = orderedText(caret);
  return textBlockOf(doc, caret.blockId)?.text.slice(from, to) ?? '';
}

let typing = 0;
let lastTyped = 0;
export const breakTextTyping = (): void => {
  typing += 1;
};

const setCaret = (blockId: string, focus: number, anchor = focus): void => {
  editorStore.getState().setTextCaret({ blockId, anchor, focus });
};

/** Replaces the selection with a text (typing, paste, Enter); the caret goes after it. */
export function insertBlockText(raw: string): boolean {
  const editor = editorStore.getState();
  const caret = editor.textCaret;
  const block = textBlockOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return false;
  const text = cleanText(raw);
  const [from, to] = orderedText(caret);
  const now = Date.now();
  const letters = text.length > 0 && !text.includes('\n') && from === to;
  if (!letters || now - lastTyped > 1500) breakTextTyping();
  lastTyped = now;
  const gesture = letters ? `text-typing-${String(typing)}` : undefined;
  const next = block.text.slice(0, from) + text + block.text.slice(to);
  if (
    next !== block.text &&
    !editor.dispatch(setBlockProperties, { blockId: block.id, properties: { text: next } }, gesture)
  )
    return false;
  if (text.includes('\n')) breakTextTyping();
  setCaret(block.id, from + text.length);
  return true;
}

const previous = (text: string, at: number): number => [...boundaries(text)].reverse().find((b) => b < at) ?? 0;
const following = (text: string, at: number): number => boundaries(text).find((b) => b > at) ?? text.length;

/** Backspace and Delete: the selection, or one character (one word with Ctrl). */
export function deleteBlockText(step: -1 | 1, word: boolean): boolean {
  const editor = editorStore.getState();
  const caret = editor.textCaret;
  const block = textBlockOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return false;
  breakTextTyping();
  if (caret.anchor === caret.focus) {
    const at = caret.focus;
    const other =
      step < 0
        ? word
          ? wordStart(block.text, at, -1)
          : previous(block.text, at)
        : word
          ? wordStart(block.text, at, 1)
          : following(block.text, at);
    if (other === at) return false;
    editor.setTextCaret({ blockId: block.id, anchor: at, focus: other });
  }
  return insertBlockText('');
}

let goalX: number | undefined;

export type TextMove = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'wordLeft' | 'wordRight';

export function moveTextCaret(move: TextMove, extend: boolean): void {
  const editor = editorStore.getState();
  const caret = editor.textCaret;
  const block = textBlockOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block) return;
  breakTextTyping();
  const text = block.text;
  const at = caret.focus;
  if (!extend && caret.anchor !== caret.focus && (move === 'left' || move === 'right')) {
    const [from, to] = orderedText(caret);
    setCaret(block.id, move === 'left' ? from : to);
    return;
  }
  if (move !== 'up' && move !== 'down') goalX = undefined;
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  const lineEnd = ((end) => (end < 0 ? text.length : end))(text.indexOf('\n', at));
  let target: number | undefined;
  switch (move) {
    case 'left':
      target = previous(text, at);
      break;
    case 'right':
      target = following(text, at);
      break;
    case 'wordLeft':
      target = wordStart(text, at, -1);
      break;
    case 'wordRight':
      target = wordStart(text, at, 1);
      break;
    case 'home':
      target = lineStart;
      break;
    case 'end':
      target = lineEnd;
      break;
    case 'up':
    case 'down': {
      const box = textCaretBox(shownLayout(), block.id, at);
      if (!box) {
        // Not laid out yet: the paragraph next to it, at the same column.
        const column = at - lineStart;
        if (move === 'up') {
          const start = text.lastIndexOf('\n', lineStart - 2) + 1;
          target = lineStart === 0 ? undefined : Math.min(start + column, lineStart - 1);
        } else target = lineEnd === text.length ? undefined : Math.min(lineEnd + 1 + column, text.length);
        break;
      }
      goalX ??= box.x - box.row.ox;
      target = textVerticalMove(shownLayout(), block.id, at, move === 'up' ? -1 : 1, goalX);
      break;
    }
  }
  if (target === undefined) return;
  setCaret(block.id, target, extend ? caret.anchor : target);
}

export function selectAllBlockText(): void {
  const editor = editorStore.getState();
  const caret = editor.textCaret;
  const block = textBlockOf(editor.doc, caret?.blockId ?? '');
  if (block) editor.setTextCaret({ blockId: block.id, anchor: 0, focus: block.text.length });
}

/** Double click: the word under the caret. */
export function selectBlockWord(blockId: string, at: number): void {
  const block = textBlockOf(editorStore.getState().doc, blockId);
  if (!block) return;
  const [from, to] = wordAround(block.text, at);
  editorStore.getState().setTextCaret({ blockId, anchor: from, focus: to });
}

/** Menu commands while the caret is in a text block: the field takes cut, copy and paste itself. */
export function textMenuCommand(command: string): boolean {
  const editor = editorStore.getState();
  if (!editor.textCaret) return false;
  switch (command) {
    case 'selectAll':
      selectAllBlockText();
      return true;
    case 'delete':
      deleteBlockText(1, false);
      return true;
    case 'undo':
      editor.undo();
      return true;
    case 'redo':
      editor.redo();
      return true;
  }
  return false;
}
