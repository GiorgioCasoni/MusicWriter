/** Paper sizes, orientation, margins and the usable area of a page (DOC-4). Pure: no DOM. */
import type { MusicDocument } from '../core/model/schema';

type PageSettings = MusicDocument['page'];

/** Portrait width and height in millimetres. Letter is 8.5 × 11 inches. */
export const PAPER_SIZES = {
  A4: { widthMm: 210, heightMm: 297 },
  A5: { widthMm: 148, heightMm: 210 },
  Letter: { widthMm: 215.9, heightMm: 279.4 },
} as const;

/** Millimetres per typographic point. */
export const MM_PER_POINT = 25.4 / 72;

export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Everything the layout needs to know about the page, in millimetres. */
export interface PageFrame {
  widthMm: number;
  heightMm: number;
  margins: Margins;
  contentWidthMm: number;
  contentHeightMm: number;
  /** Height of a five-line staff (four spaces). */
  staffSizeMm: number;
  /** Body text size: lyrics and text blocks. */
  textSizeMm: number;
  showPageNumbers: boolean;
}

/** Smallest usable area: narrower margins are kept, but the content never becomes empty. */
const MIN_CONTENT_MM = 20;

export function pageFrame(page: PageSettings): PageFrame {
  const paper = typeof page.size === 'string' ? PAPER_SIZES[page.size] : page.size;
  // Orientation decides which side is longer, for named and custom sizes alike.
  const short = Math.min(paper.widthMm, paper.heightMm);
  const long = Math.max(paper.widthMm, paper.heightMm);
  const [widthMm, heightMm] = page.orientation === 'landscape' ? [long, short] : [short, long];
  const margins = { ...page.marginsMm };
  return {
    widthMm,
    heightMm,
    margins,
    contentWidthMm: Math.max(MIN_CONTENT_MM, widthMm - margins.left - margins.right),
    contentHeightMm: Math.max(MIN_CONTENT_MM, heightMm - margins.top - margins.bottom),
    staffSizeMm: page.staffSizeMm,
    textSizeMm: page.textSizePt * MM_PER_POINT,
    showPageNumbers: page.showPageNumbers,
  };
}
