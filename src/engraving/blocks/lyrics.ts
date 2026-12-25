/**
 * Song lyrics with chords (LYR): optional diagrams of the chords used (LYR-9), section labels on a grey
 * band and kept with their first line (LYR-7), every row of a line with its chords one slice (engine
 * § 5.6), one or two columns (LYR-8). Every row is also a click target for the editor.
 */
import type { ChordShape, LyricsBlock } from '../../core/model/schema';
import { columnWidth } from '../composer/compose';
import { layoutLyricLine } from '../lyrics/layout';
import { svgElement, textElement } from '../svg';
import type { Slice } from '../types';
import { BLOCK_GAP_MM, type BlockContext, slice } from './context';
import { diagramRows } from './diagrams';

/** Shapes of the chords used, each once, in order of appearance (LYR-9). */
export function usedShapes(block: LyricsBlock, shapes: readonly ChordShape[]): ChordShape[] {
  const seen = new Set<string>();
  const result: ChordShape[] = [];
  for (const section of block.sections) {
    for (const line of section.lines) {
      for (const chord of [...line.chords].sort((a, b) => a.at - b.at)) {
        if (!chord.shapeId || seen.has(chord.shapeId)) continue;
        seen.add(chord.shapeId);
        const shape = shapes.find((s) => s.id === chord.shapeId);
        if (shape) result.push(shape);
      }
    }
  }
  return result;
}

/** Grey of the band behind a section label: visible in print, light enough for black text. */
const LABEL_FILL = '#e4e4e4';

export function lyricsSlices(block: LyricsBlock, context: BlockContext): Slice[] {
  const { dom, frame, measure } = context;
  const textStyle = { size: frame.textSizeMm };
  const chordStyle = { size: frame.textSizeMm, weight: 'bold' as const };
  const labelStyle = { size: frame.textSizeMm, weight: 'bold' as const };
  const metrics = {
    text: (t: string) => measure(t, textStyle),
    chord: (s: string) => measure(s, chordStyle),
    chordGap: 1.5,
  };
  const chordHeight = chordStyle.size * 1.25;
  const textHeight = textStyle.size * 1.4;
  const spaceMm = measure(' ', textStyle);
  const twoColumns = block.columns === 2;
  const width = twoColumns ? columnWidth(frame.contentWidthMm) : frame.contentWidthMm;
  const slices: Slice[] = [];
  const inColumn = (made: Slice): Slice => (twoColumns ? { ...made, column: block.id } : made);

  if (block.showDiagrams) {
    const shapes = usedShapes(block, context.shapes);
    const items = shapes.map((shape) => ({ shape }));
    slices.push(
      ...diagramRows(
        block.id,
        items,
        8,
        { size: 'small', orientation: 'vertical', showFingers: false },
        context,
        BLOCK_GAP_MM,
      ),
    );
  }

  for (const section of block.sections) {
    const first = slices.length === 0;
    const sectionGap = first ? BLOCK_GAP_MM : textStyle.size * 1.2;
    let gap = sectionGap;
    if (section.label.trim()) {
      const group = svgElement(dom, 'g');
      const labelWidth = measure(section.label, labelStyle);
      const height = labelStyle.size * 1.45;
      const pad = labelStyle.size * 0.3;
      group.append(
        svgElement(dom, 'rect', {
          x: -pad,
          y: 0,
          width: labelWidth + 2 * pad,
          height: height - labelStyle.size * 0.15,
          rx: pad * 0.6,
          fill: LABEL_FILL,
        }),
      );
      group.append(textElement(dom, section.label, 0, labelStyle.size, labelStyle));
      const made = slice(block.id, group, height, gap, true);
      made.hits.push({
        kind: 'lyricLabel',
        blockId: block.id,
        sectionId: section.id,
        bounds: { x: -pad, y: 0, w: labelWidth + 2 * pad, h: height },
      });
      slices.push(inColumn(made));
      gap = 0;
    }
    for (const line of section.lines) {
      const rows = layoutLyricLine(line.text, line.chords, width, metrics);
      rows.forEach((row, r) => {
        const group = svgElement(dom, 'g');
        const top = row.chords.length > 0 ? chordHeight : 0;
        for (const chord of row.chords) {
          group.append(textElement(dom, chord.symbol, chord.x, chordStyle.size, chordStyle));
        }
        const baseline = top + textStyle.size;
        for (const segment of row.segments) {
          group.append(textElement(dom, segment.text, segment.x, baseline, textStyle));
        }
        for (const hyphen of row.hyphens) {
          const length = Math.min(1.6, (hyphen.x2 - hyphen.x1) * 0.6);
          const middle = (hyphen.x1 + hyphen.x2) / 2;
          group.append(
            svgElement(dom, 'line', {
              x1: middle - length / 2,
              x2: middle + length / 2,
              y1: baseline - textStyle.size * 0.28,
              y2: baseline - textStyle.size * 0.28,
              stroke: 'black',
              'stroke-width': textStyle.size * 0.06,
            }),
          );
        }
        const made = slice(block.id, group, top + textHeight, gap);
        made.hits.push({
          kind: 'lyric',
          blockId: block.id,
          sectionId: section.id,
          lineId: line.id,
          bounds: { x: 0, y: 0, w: width, h: top + textHeight },
          textTop: top,
          textHeight,
          chordBand: top,
          carets: row.carets,
          chords: row.chords.map((c) => ({ chordId: c.id, at: c.at, x: c.x, w: c.w })),
          spaceMm,
          lineLength: line.text.length,
          lastRow: r === rows.length - 1,
        });
        // The rows of one line of text stay together, on one page and in one column.
        if (r < rows.length - 1) made.keepWithNext = true;
        slices.push(inColumn(made));
        gap = 0;
      });
    }
  }
  return slices;
}
