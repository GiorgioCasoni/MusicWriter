/** The chord field over lyrics (LYR-2) and the keys of a chosen chord (interface § 2.6). */
import { addChordAnchor, lyricsLines, moveChordAnchor, removeChordAnchor } from '../../core/commands/lyrics';
import { setLyricsChord } from '../../core/commands/chords';
import { editorStore, type LyricsChordField } from '../editor/store';
import { boundaries, songOf, wordStart } from './editing';

/** The diagram already given to this symbol in the song, so that a new chord gets it too. */
function shapeOfSymbol(blockId: string, symbol: string): string | undefined {
  const block = songOf(editorStore.getState().doc, blockId);
  return block
    ? lyricsLines(block)
        .flatMap((l) => l.line.chords)
        .find((c) => c.symbol === symbol && c.shapeId)?.shapeId
    : undefined;
}

/** Writes the field. An empty field on an existing chord removes it. Returns false when refused. */
export function commitChordField(field: LyricsChordField, text: string): boolean {
  const editor = editorStore.getState();
  const symbol = text.trim();
  if (field.chordId) {
    const block = songOf(editor.doc, field.blockId);
    const chord =
      block &&
      lyricsLines(block)
        .flatMap((l) => l.line.chords)
        .find((c) => c.id === field.chordId);
    if (!chord) return true;
    if (symbol === '') return editor.dispatch(removeChordAnchor, { blockId: field.blockId, chordId: chord.id });
    if (symbol === chord.symbol) return true;
    const shapeId = shapeOfSymbol(field.blockId, symbol);
    return editor.dispatch(setLyricsChord, {
      blockId: field.blockId,
      chordId: chord.id,
      symbol,
      shape: shapeId ? { shapeId } : null,
      everywhere: false,
    });
  }
  if (symbol === '') return true;
  const shapeId = shapeOfSymbol(field.blockId, symbol);
  return editor.dispatch(addChordAnchor, {
    blockId: field.blockId,
    lineId: field.lineId,
    at: field.at,
    symbol,
    ...(shapeId ? { shapeId } : {}),
  });
}

/** Tab and Shift+Tab: the field moves to the start of the next or previous word (LYR-2). */
export function fieldAtNextWord(field: LyricsChordField, step: -1 | 1): LyricsChordField | null {
  const block = songOf(editorStore.getState().doc, field.blockId);
  const lines = block ? lyricsLines(block) : [];
  const index = lines.findIndex((l) => l.line.id === field.lineId);
  const line = lines[index]?.line;
  if (!block || !line) return null;
  let lineId = line.id;
  let at = wordStart(line.text, Math.min(field.at, line.text.length), step);
  // At the end of a line, the first word of the next one (or the last of the one before).
  if ((step > 0 && at >= line.text.length) || (step < 0 && at === field.at)) {
    const other = lines[index + step]?.line;
    if (!other) return null;
    lineId = other.id;
    at = step > 0 ? wordStart(` ${other.text}`, 0, 1) - 1 : wordStart(other.text, other.text.length, -1);
  }
  const target = lines.find((l) => l.line.id === lineId)?.line;
  const existing = target?.chords.find((c) => c.at === at);
  return { blockId: block.id, lineId, at, ...(existing ? { chordId: existing.id } : {}) };
}

/**
 * Keys on a chosen chord: ← → move it one character (past the end of the text one space), Enter edits it,
 * Delete removes it, Esc lets it go. Returns true when the key was used.
 */
export function chordKey(key: string): boolean {
  const editor = editorStore.getState();
  const chosen = editor.lyricsChord;
  const block = songOf(editor.doc, chosen?.blockId ?? '');
  if (!chosen || !block) return false;
  const line = lyricsLines(block).find((l) => l.line.chords.some((c) => c.id === chosen.chordId))?.line;
  const chord = line?.chords.find((c) => c.id === chosen.chordId);
  if (!line || !chord) return false;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const step = key === 'ArrowLeft' ? -1 : 1;
      const stops = boundaries(line.text);
      let at: number;
      if (chord.at >= line.text.length) at = chord.at + step;
      else
        at =
          step < 0
            ? ([...stops].reverse().find((b) => b < chord.at) ?? -1)
            : (stops.find((b) => b > chord.at) ?? chord.at + 1);
      if (at < 0) return true;
      editor.dispatch(moveChordAnchor, { blockId: block.id, chordId: chord.id, at }, `move-chord-${chord.id}`);
      return true;
    }
    case 'Enter':
      editor.openLyricsChordField({ blockId: block.id, lineId: line.id, at: chord.at, chordId: chord.id });
      return true;
    case 'Delete':
    case 'Backspace':
      editor.dispatch(removeChordAnchor, { blockId: block.id, chordId: chord.id });
      return true;
    case 'Escape':
      editor.selectLyricsChord(null);
      return true;
  }
  return false;
}

/** Enter or Esc in the chord field: it closes and the caret goes back to the text, under it. */
export function closeChordField(field: LyricsChordField): void {
  const editor = editorStore.getState();
  editor.openLyricsChordField(null);
  const block = songOf(editor.doc, field.blockId);
  const line = block && lyricsLines(block).find((l) => l.line.id === field.lineId)?.line;
  if (!line) return;
  const at = Math.min(field.at, line.text.length);
  editor.setLyricsCaret({ blockId: field.blockId, anchor: { lineId: line.id, at }, focus: { lineId: line.id, at } });
}
