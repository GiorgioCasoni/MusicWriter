/**
 * Title, subtitle and credits at the top of the first page. Empty fields take no room
 * (DOC-3). The copyright line is drawn at the foot of the first page by the page builder.
 */
import type { MusicDocument } from '../../core/model/schema';
import { MM_PER_POINT } from '../page-format';
import { svgElement, textElement } from '../svg';
import type { Slice } from '../types';
import { type BlockContext, slice } from './context';

export const TITLE_SIZE_MM = 20 * MM_PER_POINT;
export const SUBTITLE_SIZE_MM = 13 * MM_PER_POINT;

export function headerSlice(meta: MusicDocument['meta'], context: BlockContext): Slice | undefined {
  const { dom, frame } = context;
  const width = frame.contentWidthMm;
  const credit = { size: frame.textSizeMm * 0.95 };
  const group = svgElement(dom, 'g');
  let y = 0;
  const title = meta.title.trim();
  const subtitle = meta.subtitle.trim();
  if (title) {
    y += TITLE_SIZE_MM;
    group.append(textElement(dom, title, width / 2, y, { size: TITLE_SIZE_MM, weight: 'bold' }, 'middle'));
    y += TITLE_SIZE_MM * 0.3;
  }
  if (subtitle) {
    y += SUBTITLE_SIZE_MM * 1.1;
    group.append(textElement(dom, subtitle, width / 2, y, { size: SUBTITLE_SIZE_MM }, 'middle'));
    y += SUBTITLE_SIZE_MM * 0.3;
  }
  // Composer and arranger on the right, lyricist on the left.
  const right = [meta.composer.trim(), meta.arranger.trim()].filter(Boolean);
  const left = [meta.lyricist.trim()].filter(Boolean);
  const lines = Math.max(right.length, left.length);
  if (lines > 0) y += credit.size * 0.8;
  for (let i = 0; i < lines; i++) {
    y += credit.size * 1.25;
    const r = right[i];
    const l = left[i];
    if (r) group.append(textElement(dom, r, width, y, credit, 'end'));
    if (l) group.append(textElement(dom, l, 0, y, credit));
  }
  if (y === 0) return undefined;
  return slice('header', group, y + credit.size * 0.3, 0);
}
