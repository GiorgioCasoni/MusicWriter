/**
 * What «the selection» is for a cropped PNG and Copy as image (EXP-3, EXP-7): selected notes
 * or measures, a block chosen in the list, a diagram, a progression measure, lines of a song, a text.
 */
import { lyricsLines } from '../core/commands/lyrics';
import type { MusicDocument } from '../core/model/schema';
import type { CropFrame, CropTarget } from '../export/crop';
import type { EngravedDocument } from '../engraving/types';
import { selectedEvents } from './editor/actions';
import type { EditorState } from './editor/store';
import { ordered } from './lyrics/editing';

type Chosen = Pick<EditorState, 'selection' | 'blockFocus' | 'lyricsCaret' | 'lyricsChord' | 'textCaret'>;

export function cropTargetOf(doc: MusicDocument | undefined, editor: Chosen): CropTarget | undefined {
  if (!doc) return undefined;
  const { selection, blockFocus, lyricsCaret, lyricsChord, textCaret } = editor;
  if (selection?.kind === 'events') {
    const eventIds = selectedEvents(doc, selection).map((e) => e.id);
    return eventIds.length > 0 ? { kind: 'events', blockId: selection.blockId, eventIds } : undefined;
  }
  if (selection?.kind === 'measures')
    return { kind: 'measures', blockId: selection.blockId, from: selection.from, to: selection.to };
  if (blockFocus) {
    const block = doc.blocks.find((b) => b.id === blockFocus.blockId);
    if (!block) return undefined;
    if (blockFocus.itemId && block.type === 'diagrams')
      return { kind: 'diagram', blockId: block.id, itemId: blockFocus.itemId };
    if (blockFocus.itemId && block.type === 'progression')
      return { kind: 'progressionRow', blockId: block.id, itemId: blockFocus.itemId };
    return { kind: 'block', blockId: block.id };
  }
  if (lyricsCaret) {
    const block = doc.blocks.find((b) => b.id === lyricsCaret.blockId);
    if (block?.type !== 'lyrics') return undefined;
    const { from, to } = ordered(block, lyricsCaret);
    const ids = lyricsLines(block).map((l) => l.line.id);
    const lineIds = ids.slice(ids.indexOf(from.lineId), ids.indexOf(to.lineId) + 1);
    return { kind: 'lines', blockId: block.id, lineIds };
  }
  if (lyricsChord) return { kind: 'block', blockId: lyricsChord.blockId };
  if (textCaret) return { kind: 'block', blockId: textCaret.blockId };
  return undefined;
}

/** The text column of the pages: the same on every page of a document. */
export function cropFrameOf(doc: MusicDocument, engraved: EngravedDocument): CropFrame {
  const width = engraved.pages[0]?.widthMm ?? 0;
  const { left, right } = doc.page.marginsMm;
  return { contentLeftMm: left, contentWidthMm: width - left - right };
}
