/**
 * What a key does in the caret field of a song or a text. Windows and Linux: Ctrl+arrows
 * by word, Ctrl+Backspace/Delete by word. macOS: Option+arrows by word, Cmd+←/→ to the start and end of
 * the line, Option+Backspace/Delete by word, Cmd+Backspace to the start of the line. Shift extends.
 * The macOS keys follow the system's conventions; they are still to be tried on a Mac.
 */
export type CaretMove = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'wordLeft' | 'wordRight';

export type CaretAction =
  | { kind: 'move'; move: CaretMove; extend: boolean }
  | { kind: 'remove'; step: -1 | 1; word: boolean }
  /** Removes from the caret to the start of the line (Cmd+Backspace on macOS). */
  | { kind: 'removeToLineStart' };

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export const isMacPlatform = (): boolean => /Mac/i.test(navigator.platform || navigator.userAgent);

export function caretAction(event: KeyLike, mac: boolean): CaretAction | undefined {
  const { key, shiftKey: extend } = event;
  // The modifier that goes by word, and on macOS the one that goes to the ends of the line.
  const byWord = mac ? event.altKey : event.ctrlKey;
  const toLineEnd = mac && event.metaKey;
  switch (key) {
    case 'ArrowLeft':
      return { kind: 'move', move: toLineEnd ? 'home' : byWord ? 'wordLeft' : 'left', extend };
    case 'ArrowRight':
      return { kind: 'move', move: toLineEnd ? 'end' : byWord ? 'wordRight' : 'right', extend };
    case 'ArrowUp':
      return { kind: 'move', move: 'up', extend };
    case 'ArrowDown':
      return { kind: 'move', move: 'down', extend };
    case 'Home':
      return { kind: 'move', move: 'home', extend };
    case 'End':
      return { kind: 'move', move: 'end', extend };
    case 'Backspace':
      return toLineEnd ? { kind: 'removeToLineStart' } : { kind: 'remove', step: -1, word: byWord };
    case 'Delete':
      return { kind: 'remove', step: 1, word: byWord };
    default:
      return undefined;
  }
}
