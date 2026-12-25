import { useEffect, useRef } from 'react';
import { lyricsLines } from '../../core/commands/lyrics';
import { editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';
import {
  breakTyping,
  deleteText,
  insertText,
  isCollapsed,
  moveCaret,
  newSection,
  selectAllLyrics,
  selectedText,
  songOf,
} from '../lyrics/editing';
import { caretBox, shownLayout } from '../lyrics/geometry';
import {
  breakTextTyping,
  deleteBlockText,
  insertBlockText,
  moveTextCaret,
  selectAllBlockText,
  selectedBlockText,
} from '../text/editing';
import { textCaretBox } from '../text/geometry';
import { caretAction, type CaretMove, isMacPlatform } from './caret-keys';

type Move = CaretMove;

/** The platform decides which modifier goes by word. */
const MAC = isMacPlatform();

/** What the hidden field writes in: a song or a free text block. */
interface CaretTarget {
  testId: string;
  label: string;
  /** Where the caret is on the page: page number, x and y in millimetres. */
  box: () => { page: number; x: number; y: number } | undefined;
  insert: (text: string) => void;
  remove: (step: -1 | 1, word: boolean) => void;
  move: (move: Move, extend: boolean) => void;
  selectAll: () => void;
  selected: () => string;
  hasSelection: () => boolean;
  breakTyping: () => void;
  leave: () => void;
  /** Keys of this kind of block only (a song's chords and sections); true when used. */
  ownKey: (event: React.KeyboardEvent) => boolean;
}

function useCaretTarget(): CaretTarget | null {
  const t = useT();
  const song = useEditor((s) => s.lyricsCaret);
  const text = useEditor((s) => s.textCaret);
  useEditor((s) => s.doc);
  const editor = editorStore.getState();
  if (song) {
    return {
      testId: 'song-input',
      label: t('lyrics.input'),
      box: () => caretBox(shownLayout(), song.blockId, song.focus),
      insert: (value) => {
        insertText(value);
      },
      remove: (step, word) => {
        deleteText(step, word);
      },
      move: moveCaret,
      selectAll: selectAllLyrics,
      selected: () => selectedText(editorStore.getState().doc, song),
      hasSelection: () => !isCollapsed(song),
      breakTyping,
      leave: () => {
        editor.setLyricsCaret(null);
      },
      ownKey: (event) => {
        const control = event.ctrlKey || event.metaKey;
        if (control && event.key.toLowerCase() === 'k') {
          // A chord on the character of the caret (LYR-2 from the keyboard).
          const block = songOf(editor.doc, song.blockId);
          const line = block && lyricsLines(block).find((l) => l.line.id === song.focus.lineId)?.line;
          const existing = line?.chords.find((c) => c.at === song.focus.at);
          editor.setLyricsCaret(null);
          editor.openLyricsChordField({
            blockId: song.blockId,
            lineId: song.focus.lineId,
            at: song.focus.at,
            ...(existing ? { chordId: existing.id } : {}),
          });
          return true;
        }
        if (control && event.key === 'Enter') {
          newSection(t('lyrics.labels.verse'));
          return true;
        }
        return false;
      },
    };
  }
  if (text) {
    return {
      testId: 'text-input',
      label: t('text.input'),
      box: () => textCaretBox(shownLayout(), text.blockId, text.focus),
      insert: (value) => {
        insertBlockText(value);
      },
      remove: (step, word) => {
        deleteBlockText(step, word);
      },
      move: moveTextCaret,
      selectAll: selectAllBlockText,
      selected: () => selectedBlockText(editorStore.getState().doc, text),
      hasSelection: () => text.anchor !== text.focus,
      breakTyping: breakTextTyping,
      leave: () => {
        editor.setTextCaret(null);
      },
      ownKey: () => false,
    };
  }
  return null;
}

/** Where the caret is on the screen, for the input method's window. */
function onScreen(box: { page: number; x: number; y: number } | undefined) {
  if (!box) return undefined;
  const element = document.querySelector(`[data-testid="page"][data-page="${String(box.page)}"]`);
  const rect = element?.getBoundingClientRect();
  const page = shownLayout()?.pages[box.page - 1];
  if (!rect || !page) return undefined;
  return {
    left: rect.left + (box.x / page.widthMm) * rect.width,
    top: rect.top + (box.y / page.heightMm) * rect.height,
  };
}

/**
 * The field that takes the keys of a song or of a free text block: one for the window,
 * there as long as a caret is, so that no key is lost while the pages are laid out again. Letters, accents
 * typed with dead keys or an input method, paste and the menu reach it like any text field; it sits
 * invisible on the caret, which is drawn on the page.
 */
export function CaretInput() {
  const target = useCaretTarget();
  const caretKey = useEditor((s) => s.lyricsCaret ?? s.textCaret);
  const ref = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  useEffect(() => {
    if (caretKey) ref.current?.focus({ preventScroll: true });
  }, [caretKey]);
  if (!target) return null;
  const place = onScreen(target.box()) ?? { left: 0, top: 0 };
  const take = (): void => {
    const area = ref.current;
    if (!area || composing.current || area.value === '') return;
    const value = area.value;
    area.value = '';
    target.insert(value);
  };
  return (
    <textarea
      ref={ref}
      className="caret-input"
      data-testid={target.testId}
      data-caret-input="true"
      aria-label={target.label}
      spellCheck={false}
      autoComplete="off"
      style={{ left: place.left, top: place.top }}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
        take();
      }}
      onInput={take}
      onBeforeInput={(event) => {
        const type = event.nativeEvent.inputType;
        // The menu's Undo and Redo, sent to the focused field, act on the document.
        if (type === 'historyUndo' || type === 'historyRedo') {
          event.preventDefault();
          if (type === 'historyUndo') editorStore.getState().undo();
          else editorStore.getState().redo();
        }
      }}
      onCopy={(event) => {
        event.preventDefault();
        event.clipboardData.setData('text/plain', target.selected());
      }}
      onCut={(event) => {
        event.preventDefault();
        event.clipboardData.setData('text/plain', target.selected());
        if (target.hasSelection()) target.insert('');
      }}
      onPaste={(event) => {
        event.preventDefault();
        target.breakTyping();
        target.insert(event.clipboardData.getData('text/plain'));
        target.breakTyping();
      }}
      onKeyDown={(event) => {
        const control = event.ctrlKey || event.metaKey;
        const editor = editorStore.getState();
        const done = (): void => {
          event.preventDefault();
          event.stopPropagation();
        };
        const lower = event.key.toLowerCase();
        if (control && (lower === 'z' || lower === 'y')) {
          if (lower === 'y' || event.shiftKey) editor.redo();
          else editor.undo();
          done();
          return;
        }
        if (control && lower === 'a') {
          target.selectAll();
          done();
          return;
        }
        if (target.ownKey(event)) {
          done();
          return;
        }
        if (composing.current) return;
        const action = caretAction(event, MAC);
        if (action) {
          if (action.kind === 'move') target.move(action.move, action.extend);
          else if (action.kind === 'remove') target.remove(action.step, action.word);
          else {
            target.move('home', true);
            target.remove(-1, false);
          }
          done();
          return;
        }
        switch (event.key) {
          case 'Enter':
            target.insert('\n');
            done();
            return;
          case 'Escape':
            target.leave();
            done();
            return;
          case 'Tab':
            done();
            return;
        }
        // Letters go through `input`; other shortcuts stay with the menu and the page.
        if (!control) event.stopPropagation();
      }}
    />
  );
}
