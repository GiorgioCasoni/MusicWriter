/**
 * Chord progression (CHD-9): measures in rows, chords spaced by their beats, repeats, section labels,
 * N.C. for a measure without chord, optional diagrams above the symbols. One slice per row.
 */
import type { ProgressionBlock } from '../../core/model/schema';
import { primitivesToSvg } from '../diagrams/to-svg';
import { svgElement, textElement } from '../svg';
import type { Slice } from '../types';
import { BLOCK_GAP_MM, type BlockContext, slice } from './context';
import { drawShape } from './diagrams';

/** Text written for a measure, or a beat, without chord. */
export const NO_CHORD = 'N.C.';

export function progressionSlices(block: ProgressionBlock, context: BlockContext): Slice[] {
  const { dom, frame, shapes, measure } = context;
  const width = frame.contentWidthMm;
  const perRow = block.measuresPerRow;
  const measureWidth = width / perRow;
  const barHeight = frame.staffSizeMm * 1.4;
  const chordStyle = { size: frame.textSizeMm * 1.15, weight: 'bold' as const };
  const labelStyle = { size: frame.textSizeMm * 0.8, weight: 'bold' as const };
  const line = 0.18;
  const thick = 0.7;
  const slices: Slice[] = [];

  for (let start = 0; start < block.measures.length; start += perRow) {
    const row = block.measures.slice(start, start + perRow);
    const group = svgElement(dom, 'g');
    const hasLabel = row.some((m) => m.label);
    const diagrams = block.showDiagrams
      ? row.flatMap((m) => m.chords.flatMap((c) => (c.shapeId ? [shapes.find((s) => s.id === c.shapeId)] : [])))
      : [];
    const diagramHeight = Math.max(
      0,
      ...diagrams.map((shape) =>
        shape ? drawShape(shape, { size: 'small', orientation: 'vertical', showFingers: false }).height : 0,
      ),
    );
    const labelRoom = hasLabel ? labelStyle.size * 1.8 : 0;
    const top = labelRoom + diagramHeight + (diagramHeight > 0 ? 1 : 0);
    const bottom = top + barHeight;
    const add = (name: 'line' | 'rect' | 'circle', attributes: Record<string, number | string>): void => {
      group.append(svgElement(dom, name, attributes));
    };
    const bar = (x: number, w: number): void => {
      add('rect', { x: x - w / 2, y: top, width: w, height: barHeight, fill: 'black' });
    };
    const dots = (x: number): void => {
      for (const y of [top + barHeight * 0.38, top + barHeight * 0.62])
        add('circle', { cx: x, cy: y, r: 0.45, fill: 'black' });
    };

    row.forEach((m, i) => {
      const x = i * measureWidth;
      const last = start + i === block.measures.length - 1;
      if (m.repeatStart) {
        bar(x + thick / 2, thick);
        bar(x + thick + 0.8, line);
        dots(x + thick + 1.9);
      } else if (i === 0 || !row[i - 1]?.repeatEnd) bar(x, line);
      const right = x + measureWidth;
      if (m.repeatEnd) {
        dots(right - thick - 1.9);
        bar(right - thick - 0.8, line);
        bar(right - thick / 2, thick);
        if (m.repeatEnd.times > 2) {
          group.append(textElement(dom, `×${m.repeatEnd.times}`, right - 1, top - 1, { size: labelStyle.size }, 'end'));
        }
      } else if (i === row.length - 1) {
        if (last) {
          bar(right - thick - 0.8, line);
          bar(right - thick / 2, thick);
        } else bar(right, line);
      }
      if (m.label) {
        const textWidth = measure(m.label, labelStyle);
        add('rect', {
          x: x + 0.5,
          y: 0,
          width: textWidth + 2,
          height: labelStyle.size * 1.4,
          fill: 'none',
          stroke: 'black',
          'stroke-width': line,
        });
        group.append(textElement(dom, m.label, x + 1.5, labelStyle.size * 1.05, labelStyle));
      }
      // Chords spread by beats, after the opening bar line.
      const inner = x + (m.repeatStart ? 3.5 : 2);
      const innerWidth = measureWidth - (m.repeatStart ? 3.5 : 2) - (m.repeatEnd ? 3 : 1);
      let beat = 0;
      for (const chord of m.chords) {
        const cx = inner + (beat / block.time.beats) * innerWidth;
        group.append(
          textElement(dom, chord.symbol ?? NO_CHORD, cx, top + barHeight / 2 + chordStyle.size * 0.35, chordStyle),
        );
        const shape = block.showDiagrams && chord.shapeId ? shapes.find((s) => s.id === chord.shapeId) : undefined;
        if (shape) {
          const drawing = drawShape(shape, { size: 'small', orientation: 'vertical', showFingers: false });
          const holder = svgElement(dom, 'g', {
            transform: `translate(${cx} ${labelRoom + diagramHeight - drawing.height})`,
          });
          holder.append(primitivesToSvg(drawing.primitives, dom));
          group.append(holder);
        }
        beat += chord.beats;
      }
    });
    const made = slice(block.id, group, bottom, start === 0 ? BLOCK_GAP_MM : frame.textSizeMm * 0.8);
    row.forEach((m, i) => {
      made.hits.push({
        kind: 'item',
        blockId: block.id,
        itemId: m.id,
        bounds: { x: i * measureWidth, y: 0, w: measureWidth, h: bottom },
      });
    });
    slices.push(made);
  }
  return slices;
}
