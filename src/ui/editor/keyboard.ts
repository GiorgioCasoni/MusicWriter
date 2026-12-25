/**
 * Keys of interface § 2.7. Single letters and arrows never act while a text field has the focus; the
 * edit shortcuts are left to the page by the menu, so text fields keep their own.
 */
import { deleteFocusedItem, focusedItemKey } from '../chords/actions';
import { chordKey } from '../lyrics/chord-field';
import { songKey } from '../lyrics/editing';
import type { MenuCommand } from '../../shared/ipc';
import { deleteSelection, moveSelection, movePitch, spanOnSelection, stepDuration, tie, toggleDot } from './actions';
import { editorStore } from './store';
import { pointerStore } from '../score/pointer';
import {
  changeString,
  deleteAtCursor,
  moveCursor,
  moveNoteToString,
  placeCursor,
  TECHNIQUE_KEYS,
  technique,
  tieAtCursor,
  typeDigit,
} from './tab-actions';

/**
 * Keys of the tablature cursor (interface § 2.4). Returns true when the key was used. Shortcuts with
 * Ctrl or Cmd keep their meaning everywhere.
 */
function handleTabKey(event: KeyboardEvent): boolean {
  if (!editorStore.getState().tabCursor || event.ctrlKey || event.metaKey) return false;
  const key = event.key;
  if (event.altKey) {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return false;
    moveNoteToString(key === 'ArrowUp' ? -1 : 1);
    return true;
  }
  if (/^[0-9]$/.test(key)) {
    typeDigit(Number(key));
    return true;
  }
  editorStore.getState().setCursorRefused(false);
  const kind = TECHNIQUE_KEYS[key.toLowerCase()];
  if (kind) {
    technique(kind);
    return true;
  }
  switch (key) {
    case 'ArrowUp':
    case 'ArrowDown':
      changeString(key === 'ArrowUp' ? -1 : 1);
      return true;
    case 'ArrowLeft':
    case 'ArrowRight':
      moveCursor(key === 'ArrowRight' ? 1 : -1);
      return true;
    case 'Delete':
    case 'Backspace':
      deleteAtCursor();
      return true;
    case 't':
    case 'T':
      tieAtCursor();
      return true;
    case 'Escape':
      placeCursor(null);
      return true;
  }
  return false;
}

export const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** The menu commands that keys also give; `run` is the same function the menu calls. */
export function handleKey(event: KeyboardEvent, run: (command: MenuCommand) => void): void {
  // Copy as image (EXP-7) works everywhere, a song or a text caret included: no text field uses it.
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
    if (!(event.target instanceof Element && event.target.closest('dialog[open]'))) run('copyAsImage');
    event.preventDefault();
    return;
  }
  if (isTextField(event.target)) return;
  // A modal window has its own keys: Esc closes it, Enter confirms.
  if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
  const editor = editorStore.getState();
  if (!editor.doc) return;
  if (handleTabKey(event)) {
    event.preventDefault();
    return;
  }
  if (!(event.ctrlKey || event.metaKey) && chordKey(event.key)) {
    event.preventDefault();
    return;
  }
  if (editor.lyricsCaret && songKey(event)) {
    event.preventDefault();
    return;
  }
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key;
  const lower = key.toLowerCase();
  const done = (): void => {
    event.preventDefault();
  };

  if (mod) {
    if (lower === 'z') {
      run(event.shiftKey ? 'redo' : 'undo');
      done();
    } else if (lower === 'y' && !event.metaKey) {
      run('redo');
      done();
    } else if (lower === 'x' || lower === 'c' || lower === 'v' || lower === 'a') {
      run(({ x: 'cut', c: 'copy', v: 'paste', a: 'selectAll' } as const)[lower]);
      done();
    } else if (lower === 'l') {
      run('lyrics');
      done();
    } else if (lower === 'k') {
      run('chord');
      done();
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      movePitch('octave', key === 'ArrowUp' ? 1 : -1);
      done();
    }
    return;
  }
  if (event.altKey) {
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      movePitch('semitone', key === 'ArrowUp' ? 1 : -1);
      done();
    }
    return;
  }
  // PLY-1: Space plays or pauses, Shift+Space stops; on a button or a box Space keeps its own meaning.
  if (key === ' ' && !(event.target instanceof HTMLElement && event.target.closest('button, input, select, a'))) {
    run(event.shiftKey ? 'stop' : 'playPause');
    done();
    return;
  }
  if (focusedItemKey(key)) {
    done();
    return;
  }
  switch (key) {
    case 'Escape':
      editor.setMode('select');
      pointerStore.setState({ ghost: null });
      done();
      return;
    case 'n':
    case 'N':
      editor.setMode('write');
      done();
      return;
    case 'ArrowLeft':
    case 'ArrowRight':
      moveSelection(key === 'ArrowRight' ? 1 : -1, event.shiftKey);
      done();
      return;
    case 'ArrowUp':
    case 'ArrowDown':
      movePitch('step', key === 'ArrowUp' ? 1 : -1);
      done();
      return;
    case '+':
      stepDuration(1);
      done();
      return;
    case '-':
      stepDuration(-1);
      done();
      return;
    case '.':
      toggleDot(1);
      done();
      return;
    case 't':
    case 'T':
      tie();
      done();
      return;
    case 's':
    case 'S':
      spanOnSelection('slur');
      done();
      return;
    case '<':
      spanOnSelection('crescendo');
      done();
      return;
    case '>':
      spanOnSelection('diminuendo');
      done();
      return;
    case 'Delete':
    case 'Backspace':
      if (!deleteFocusedItem()) deleteSelection();
      done();
      return;
    case 'Enter': {
      // A progression measure: its chords are typed on the page (CHD-9).
      const focus = editor.blockFocus;
      const block = focus && editor.doc.blocks.find((b) => b.id === focus.blockId);
      if (focus?.itemId && block?.type === 'progression') {
        editor.editProgression({ blockId: block.id, measureId: focus.itemId });
        done();
      }
      return;
    }
  }
}
