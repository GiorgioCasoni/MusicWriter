/** Song gestures from the menu, the toolbar and the panels. */
import { setBlockProperties } from '../../core/commands/blocks';
import { removeChordsInRange } from '../../core/commands/lyrics';
import { editorStore } from '../editor/store';
import { deleteText, isCollapsed, ordered, selectAllLyrics, songOf } from './editing';
import { chordKey } from './chord-field';

/** The song the caret or the chosen chord is in. */
export function currentSongId(): string | undefined {
  const editor = editorStore.getState();
  return editor.lyricsCaret?.blockId ?? editor.lyricsChord?.blockId;
}

/** Edit › Remove the chords of the selection. */
export function removeSelectedChords(): void {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block || isCollapsed(caret)) {
    editor.setNotice({ key: 'notice.selectTextForChords' });
    return;
  }
  editor.dispatch(removeChordsInRange, { blockId: block.id, ...ordered(block, caret) });
}

/**
 * The menu's edit commands with the caret in a song. Cut, copy and paste go through the clipboard events
 * of the song's field; these do not. Returns true when the song took the command.
 */
export function songMenuCommand(command: string): boolean {
  const editor = editorStore.getState();
  if (editor.lyricsChord && command === 'delete') return chordKey('Delete');
  if (!editor.lyricsCaret) return false;
  switch (command) {
    case 'selectAll':
      selectAllLyrics();
      return true;
    case 'delete':
      deleteText(1, false);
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

export function setSongColumns(blockId: string, columns: 1 | 2): void {
  editorStore.getState().dispatch(setBlockProperties, { blockId, properties: { columns } });
}
