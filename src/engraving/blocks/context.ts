import type { ChordShape } from '../../core/model/schema';
import type { PageFrame } from '../page-format';
import type { MeasureText } from '../svg';
import type { Slice } from '../types';

/** What every block layout needs. */
export interface BlockContext {
  dom: Document;
  frame: PageFrame;
  measure: MeasureText;
  shapes: readonly ChordShape[];
}

/** Space between two blocks. */
export const BLOCK_GAP_MM = 7;

export function slice(
  blockId: string,
  svg: SVGGElement,
  heightMm: number,
  gapBeforeMm: number,
  keepWithNext = false,
): Slice {
  return { blockId, svg, heightMm, gapBeforeMm, keepWithNext, hits: [] };
}
