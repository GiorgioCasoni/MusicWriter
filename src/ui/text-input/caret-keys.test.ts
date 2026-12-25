import { describe, expect, it } from 'vitest';
import { caretAction } from './caret-keys';

const key = (name: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('the keys of the caret field', () => {
  it('Windows and Linux: Ctrl goes by word', () => {
    expect(caretAction(key('ArrowLeft', { ctrlKey: true }), false)).toEqual({
      kind: 'move',
      move: 'wordLeft',
      extend: false,
    });
    expect(caretAction(key('ArrowRight', { ctrlKey: true, shiftKey: true }), false)).toEqual({
      kind: 'move',
      move: 'wordRight',
      extend: true,
    });
    expect(caretAction(key('Backspace', { ctrlKey: true }), false)).toEqual({ kind: 'remove', step: -1, word: true });
    expect(caretAction(key('Home'), false)).toEqual({ kind: 'move', move: 'home', extend: false });
    expect(caretAction(key('a'), false)).toBeUndefined();
  });

  it('macOS: Option goes by word, Cmd to the ends of the line', () => {
    expect(caretAction(key('ArrowLeft', { altKey: true }), true)).toEqual({
      kind: 'move',
      move: 'wordLeft',
      extend: false,
    });
    expect(caretAction(key('ArrowLeft', { metaKey: true }), true)).toEqual({
      kind: 'move',
      move: 'home',
      extend: false,
    });
    expect(caretAction(key('ArrowRight', { metaKey: true, shiftKey: true }), true)).toEqual({
      kind: 'move',
      move: 'end',
      extend: true,
    });
    expect(caretAction(key('Backspace', { altKey: true }), true)).toEqual({ kind: 'remove', step: -1, word: true });
    expect(caretAction(key('Backspace', { metaKey: true }), true)).toEqual({ kind: 'removeToLineStart' });
    // Ctrl on a Mac does not go by word.
    expect(caretAction(key('ArrowLeft', { ctrlKey: true }), true)).toEqual({
      kind: 'move',
      move: 'left',
      extend: false,
    });
  });
});
