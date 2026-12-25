/**
 * Blocks from the list, the menu and the keyboard (DOC-2): add after the current block, move,
 * duplicate, remove. The current block is the chosen one, or the one with the caret or the selection.
 */
import { addBlock, addScoreBlock, duplicateBlock, moveBlock, removeBlock } from '../../core/commands/blocks';
import { newDiagramsBlock, newProgressionBlock } from '../../core/commands/chords';
import { newLyricsBlock } from '../../core/commands/lyrics';
import type { NewPart } from '../../core/model/new-document';
import type { Block, MusicDocument } from '../../core/model/schema';
import { editorStore, type EditorState } from '../editor/store';

export const NEW_BLOCK_TYPES = ['score', 'lyrics', 'diagrams', 'progression', 'text', 'pageBreak'] as const;
export type NewBlockType = (typeof NEW_BLOCK_TYPES)[number];

export function currentBlockId(
  editor: Pick<EditorState, 'blockFocus' | 'lyricsCaret' | 'textCaret' | 'lyricsChord' | 'selection'>,
): string | undefined {
  return (
    editor.blockFocus?.blockId ??
    editor.lyricsCaret?.blockId ??
    editor.textCaret?.blockId ??
    editor.lyricsChord?.blockId ??
    editor.selection?.blockId
  );
}

const indexAfterCurrent = (doc: MusicDocument): number => {
  const at = doc.blocks.findIndex((b) => b.id === currentBlockId(editorStore.getState()));
  return at >= 0 ? at + 1 : doc.blocks.length;
};

/** A block of the given kind, with ids that `addBlock` replaces anyway. */
function template(type: Exclude<NewBlockType, 'score'>, verse: string): Block {
  let n = 0;
  const id = (): string => `new${String((n += 1))}`;
  switch (type) {
    case 'lyrics':
      return newLyricsBlock('new', id, verse);
    case 'diagrams':
      return newDiagramsBlock('new');
    case 'progression':
      return newProgressionBlock('new', id);
    case 'text':
      return { id: 'new', type: 'text', style: 'body', align: 'left', text: '' };
    case 'pageBreak':
      return { id: 'new', type: 'pageBreak' };
  }
}

/**
 * Adds a block after the current one, or at the end. A new song or text gets the caret, a new diagrams or
 * progression block is chosen, so that typing goes on where the block is.
 */
export function addNewBlock(type: Exclude<NewBlockType, 'score'>, verse: string): boolean {
  const editor = editorStore.getState();
  const doc = editor.doc;
  if (!doc) return false;
  const index = indexAfterCurrent(doc);
  if (!editor.dispatch(addBlock, { block: template(type, verse), index })) return false;
  chooseCreated(index);
  return true;
}

export function addNewScoreBlock(parts: NewPart[]): boolean {
  const editor = editorStore.getState();
  const doc = editor.doc;
  if (!doc) return false;
  const index = indexAfterCurrent(doc);
  if (!editor.dispatch(addScoreBlock, { parts, index })) return false;
  chooseCreated(index);
  return true;
}

function chooseCreated(index: number): void {
  const editor = editorStore.getState();
  const created = editor.doc?.blocks[index];
  if (!created) return;
  if (created.type === 'lyrics') {
    const line = created.sections[0]?.lines[0];
    if (line)
      editor.setLyricsCaret({
        blockId: created.id,
        anchor: { lineId: line.id, at: 0 },
        focus: { lineId: line.id, at: 0 },
      });
  } else if (created.type === 'text') editor.setTextCaret({ blockId: created.id, anchor: 0, focus: 0 });
  else editor.focusBlock({ blockId: created.id });
}

/** Up (-1) or down (+1) by one place; false at the top or the bottom. */
export function moveBlockBy(blockId: string, step: -1 | 1): boolean {
  const editor = editorStore.getState();
  const index = editor.doc?.blocks.findIndex((b) => b.id === blockId) ?? -1;
  const target = index + step;
  if (index < 0 || target < 0 || target >= (editor.doc?.blocks.length ?? 0)) return false;
  return editor.dispatch(moveBlock, { blockId, index: target });
}

export function moveBlockTo(blockId: string, index: number): boolean {
  return editorStore.getState().dispatch(moveBlock, { blockId, index });
}

/** Edit → Duplicate block (Ctrl+D): the copy follows the original and becomes the chosen block. */
export function duplicateCurrentBlock(): boolean {
  const editor = editorStore.getState();
  const blockId = currentBlockId(editor);
  if (!blockId) {
    editor.setNotice({ key: 'notice.chooseBlock' });
    return false;
  }
  const index = editor.doc?.blocks.findIndex((b) => b.id === blockId) ?? -1;
  if (!editor.dispatch(duplicateBlock, { blockId })) return false;
  const copy = editorStore.getState().doc?.blocks[index + 1];
  if (copy) editorStore.getState().focusBlock({ blockId: copy.id });
  return true;
}

export function removeBlockById(blockId: string): boolean {
  return editorStore.getState().dispatch(removeBlock, { blockId });
}
