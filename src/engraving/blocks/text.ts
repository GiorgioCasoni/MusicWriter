/**
 * Free text block: one slice per printed line, so a long text flows on to the next page. Each line keeps
 * where it starts in the text and the x of every caret position, for the editor on the page.
 */
import type { TextBlock } from '../../core/model/schema';
import { type TextStyle, textElement, svgElement } from '../svg';
import type { Slice } from '../types';
import { BLOCK_GAP_MM, type BlockContext, slice } from './context';

export function textStyle(style: TextBlock['style'], textSizeMm: number): TextStyle {
  if (style === 'heading') return { size: textSizeMm * 1.45, weight: 'bold' };
  if (style === 'note') return { size: textSizeMm * 0.85, italic: true };
  return { size: textSizeMm };
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** A printed line: the text from `start` to `end` of the block, spaces at a break left out. */
export interface TextRow {
  start: number;
  end: number;
  text: string;
}

/**
 * Breaks a text into printed lines: at each line end, and between words when a line is too wide. The
 * spaces where a line breaks belong to the end of the line before. A word longer than a line stays whole.
 */
export function wrapText(text: string, width: number, measure: (text: string) => number): TextRow[] {
  const rows: TextRow[] = [];
  let offset = 0;
  for (const paragraph of text.split('\n')) {
    let start = 0;
    let fits = 0;
    // Break opportunities: after each run of spaces.
    for (const match of paragraph.matchAll(/ +/g)) {
      const end = match.index;
      const next = end + match[0].length;
      if (measure(paragraph.slice(start, end)) > width && fits > start) {
        rows.push({ start: offset + start, end: offset + fits, text: paragraph.slice(start, fits).trimEnd() });
        start = fits;
      }
      fits = next;
    }
    if (measure(paragraph.slice(start)) > width && fits > start && fits < paragraph.length) {
      rows.push({ start: offset + start, end: offset + fits, text: paragraph.slice(start, fits).trimEnd() });
      start = fits;
    }
    rows.push({ start: offset + start, end: offset + paragraph.length, text: paragraph.slice(start) });
    offset += paragraph.length + 1;
  }
  return rows;
}

export function textSlices(block: TextBlock, context: BlockContext): Slice[] {
  const { dom, frame, measure } = context;
  const style = textStyle(block.style, frame.textSizeMm);
  const lineHeight = style.size * 1.35;
  const width = frame.contentWidthMm;
  const rows = wrapText(block.text, width, (t) => measure(t, style));
  const anchor = block.align === 'center' ? 'middle' : block.align === 'right' ? 'end' : 'start';
  return rows.map((row, i) => {
    const group = svgElement(dom, 'g');
    const rowWidth = measure(row.text, style);
    const left = block.align === 'center' ? (width - rowWidth) / 2 : block.align === 'right' ? width - rowWidth : 0;
    const x = block.align === 'center' ? width / 2 : block.align === 'right' ? width : 0;
    group.append(textElement(dom, row.text, x, style.size * 1.0, style, anchor));
    const made = slice(block.id, group, lineHeight, i === 0 ? BLOCK_GAP_MM : 0, block.style === 'heading');
    // A caret before each character of the row and after the last; the spaces of a break sit at its end.
    const visible = row.start + row.text.length;
    const carets = [...graphemes.segment(row.text)].map((g) => ({
      at: row.start + g.index,
      x: left + measure(row.text.slice(0, g.index), style),
    }));
    carets.push({ at: visible, x: left + rowWidth });
    for (let at = visible + 1; at <= row.end; at += 1) carets.push({ at, x: left + rowWidth });
    made.hits.push({
      kind: 'textLine',
      blockId: block.id,
      bounds: { x: 0, y: 0, w: width, h: lineHeight },
      textTop: 0,
      textHeight: lineHeight,
      carets,
      start: row.start,
      end: row.end,
      lastRow: i === rows.length - 1,
    });
    return made;
  });
}
