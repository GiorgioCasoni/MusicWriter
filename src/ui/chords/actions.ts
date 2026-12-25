/** Chord gestures from the keyboard and the menu (interface § 2.5). */
import { removeDiagram, removeProgressionMeasures, setEventChord } from '../../core/commands/chords';
import { editorStore } from '../editor/store';

/**
 * Ctrl+K, Insert → Chord: the chord of the selected note; in a diagrams block a new diagram; on a
 * progression measure its first chord.
 */
export function startChord(): void {
  const editor = editorStore.getState();
  const doc = editor.doc;
  if (!doc) return;
  if (editor.lyricsChord) {
    editor.openChordDialog({ kind: 'lyrics', ...editor.lyricsChord });
    return;
  }
  const caret = editor.lyricsCaret;
  if (caret) {
    editor.setLyricsCaret(null);
    editor.openLyricsChordField({ blockId: caret.blockId, lineId: caret.focus.lineId, at: caret.focus.at });
    return;
  }
  const focus = editor.blockFocus;
  if (focus) {
    const block = doc.blocks.find((b) => b.id === focus.blockId);
    if (block?.type === 'diagrams') {
      editor.openChordDialog({ kind: 'newDiagram', blockId: block.id });
      return;
    }
    if (block?.type === 'progression') {
      const measureId = focus.itemId ?? block.measures[0]?.id;
      if (measureId) editor.openChordDialog({ kind: 'progression', blockId: block.id, measureId, chordIndex: 0 });
      return;
    }
  }
  const selection = editor.selection;
  if (selection?.kind !== 'events') {
    editor.setNotice({ key: 'notice.selectNoteForChord' });
    return;
  }
  editor.setMode('select');
  editor.openChordDialog({ kind: 'event', eventId: selection.anchor });
}

/** Removes the chord symbol of the selected event. */
export function removeEventChord(eventId: string): void {
  editorStore.getState().dispatch(setEventChord, { eventId, chord: null });
}

/** Delete on a chosen diagram or progression measure. Returns false when nothing of the kind is chosen. */
export function deleteFocusedItem(): boolean {
  const editor = editorStore.getState();
  const focus = editor.blockFocus;
  const block = focus && editor.doc?.blocks.find((b) => b.id === focus.blockId);
  if (!focus?.itemId || !block) return false;
  if (block.type === 'diagrams') editor.dispatch(removeDiagram, { blockId: block.id, itemId: focus.itemId });
  if (block.type === 'progression')
    editor.dispatch(removeProgressionMeasures, { blockId: block.id, measureIds: [focus.itemId] });
  return true;
}

/**
 * Keys on a chosen diagrams or progression block (GEN-5): ← → go to the diagram or measure before or
 * after, Enter opens a diagram in the chord dialog. True when the key was used.
 */
export function focusedItemKey(key: string): boolean {
  const editor = editorStore.getState();
  const focus = editor.blockFocus;
  const block = focus && editor.doc?.blocks.find((b) => b.id === focus.blockId);
  if (!focus || (block?.type !== 'diagrams' && block?.type !== 'progression')) return false;
  const items: { id: string }[] = block.type === 'diagrams' ? block.items : block.measures;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (items.length === 0) return true;
    const step = key === 'ArrowRight' ? 1 : -1;
    const at = items.findIndex((i) => i.id === focus.itemId);
    const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, at + step));
    const item = items[next];
    if (item) editor.focusBlock({ blockId: block.id, itemId: item.id });
    return true;
  }
  if (key === 'Enter' && block.type === 'diagrams' && focus.itemId) {
    editor.openChordDialog({ kind: 'diagram', blockId: block.id, itemId: focus.itemId });
    return true;
  }
  return false;
}
