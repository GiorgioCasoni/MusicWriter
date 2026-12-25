/** Grid of chord diagrams (CHD-8): one slice per row. Also used above songs (LYR-9). */
import type { ChordShape, DiagramsBlock } from '../../core/model/schema';
import { drawFretboard } from '../diagrams/fretboard';
import { drawKeyboard } from '../diagrams/keyboard';
import { type DiagramSize, type Drawing, STRING_SPACING_MM } from '../diagrams/primitives';
import { primitivesToSvg } from '../diagrams/to-svg';
import { svgElement, textElement } from '../svg';
import type { ItemRegion, Slice } from '../types';
import { BLOCK_GAP_MM, type BlockContext, slice } from './context';

export interface DiagramOptions {
  size: DiagramSize;
  orientation: 'vertical' | 'horizontal';
  showFingers: boolean;
}

export function drawShape(shape: ChordShape, options: DiagramOptions): Drawing {
  const spacing = STRING_SPACING_MM[options.size];
  return shape.kind === 'fretted'
    ? drawFretboard(shape, {
        spacing,
        orientation: options.orientation,
        showFingers: options.showFingers,
        showName: true,
      })
    : drawKeyboard(shape, { spacing, showName: true });
}

export interface DiagramItem {
  shape: ChordShape;
  caption?: string;
  /** The item of a diagrams block: the drawing becomes a click target. */
  id?: string;
}

/** Least room between two diagrams that are wider than their cell, in millimetres. */
const MIN_GAP_MM = 3;

/**
 * Rows of diagrams, each centred in its cell: at most `perRow` in a row, the width divided equally. A
 * diagram wider than its cell (a keyboard of two octaves, a ten-string neck) takes the room it needs,
 * and the row ends earlier when the next one would not fit.
 */
export function diagramRows(
  blockId: string,
  items: readonly DiagramItem[],
  perRow: number,
  options: DiagramOptions,
  context: BlockContext,
  gapBeforeMm: number,
): Slice[] {
  const { dom, frame } = context;
  const cell = frame.contentWidthMm / perRow;
  const captionStyle = { size: frame.textSizeMm * 0.85 };
  const drawn = items.map((item) => {
    const drawing = drawShape(item.shape, options);
    return { item, drawing, width: Math.max(cell, drawing.width + MIN_GAP_MM) };
  });
  const rows: (typeof drawn)[] = [];
  let current: typeof drawn = [];
  let used = 0;
  for (const entry of drawn) {
    const full = current.length === perRow || used + entry.width > frame.contentWidthMm + 1e-6;
    if (current.length > 0 && full) {
      rows.push(current);
      current = [];
      used = 0;
    }
    current.push(entry);
    used += entry.width;
  }
  if (current.length > 0) rows.push(current);

  return rows.map((row, r) => {
    const group = svgElement(dom, 'g');
    let height = 0;
    let left = 0;
    const hits: ItemRegion[] = [];
    for (const { item, drawing, width } of row) {
      const x = left + (width - drawing.width) / 2;
      const holder = svgElement(dom, 'g', { transform: `translate(${x} 0)` });
      holder.append(primitivesToSvg(drawing.primitives, dom));
      let bottom = drawing.height;
      if (item.caption) {
        bottom += captionStyle.size * 1.3;
        holder.append(textElement(dom, item.caption, drawing.width / 2, bottom, captionStyle, 'middle'));
      }
      group.append(holder);
      height = Math.max(height, bottom);
      if (item.id)
        hits.push({ kind: 'item', blockId, itemId: item.id, bounds: { x: left, y: 0, w: width, h: bottom } });
      left += width;
    }
    const made = slice(blockId, group, height, r === 0 ? gapBeforeMm : frame.textSizeMm);
    made.hits.push(...hits);
    return made;
  });
}

export function diagramsSlices(block: DiagramsBlock, context: BlockContext): Slice[] {
  const items = block.items.flatMap((item): DiagramItem[] => {
    const shape = context.shapes.find((s) => s.id === item.shapeId);
    if (!shape) return [];
    return [item.caption ? { shape, caption: item.caption, id: item.id } : { shape, id: item.id }];
  });
  return diagramRows(block.id, items, block.perRow, block, context, BLOCK_GAP_MM);
}
