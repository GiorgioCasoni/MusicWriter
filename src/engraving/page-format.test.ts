import { describe, expect, it } from 'vitest';
import type { MusicDocument } from '../core/model/schema';
import { MM_PER_POINT, pageFrame } from './page-format';

const page = (overrides: Partial<MusicDocument['page']> = {}): MusicDocument['page'] => ({
  size: 'A4',
  orientation: 'portrait',
  marginsMm: { top: 15, right: 14, bottom: 15, left: 14 },
  staffSizeMm: 6.5,
  textSizePt: 11,
  showPageNumbers: true,
  ...overrides,
});

describe('DOC-4: page format', () => {
  it('DOC-4: A4 portrait is 210 × 297 mm and the margins give the content area', () => {
    const frame = pageFrame(page());
    expect([frame.widthMm, frame.heightMm]).toEqual([210, 297]);
    expect([frame.contentWidthMm, frame.contentHeightMm]).toEqual([182, 267]);
  });

  it('DOC-4: A5 landscape is 210 × 148 mm', () => {
    const frame = pageFrame(page({ size: 'A5', orientation: 'landscape' }));
    expect([frame.widthMm, frame.heightMm]).toEqual([210, 148]);
  });

  it('DOC-4: Letter is 8.5 × 11 inches', () => {
    const frame = pageFrame(page({ size: 'Letter' }));
    expect([frame.widthMm, frame.heightMm]).toEqual([215.9, 279.4]);
  });

  it('DOC-4: a custom size follows the orientation', () => {
    const size = { widthMm: 300, heightMm: 200 };
    expect(pageFrame(page({ size })).widthMm).toBe(200);
    expect(pageFrame(page({ size, orientation: 'landscape' })).widthMm).toBe(300);
  });

  it('DOC-4: staff size, text size and page numbers come from the document', () => {
    const frame = pageFrame(page({ staffSizeMm: 8, textSizePt: 12, showPageNumbers: false }));
    expect(frame.staffSizeMm).toBe(8);
    expect(frame.textSizeMm).toBeCloseTo(12 * MM_PER_POINT, 10);
    expect(frame.showPageNumbers).toBe(false);
  });

  it('DOC-4: margins wider than the page leave a minimal content area', () => {
    const frame = pageFrame(page({ size: 'A5', marginsMm: { top: 100, right: 100, bottom: 100, left: 100 } }));
    expect(frame.contentWidthMm).toBeGreaterThan(0);
    expect(frame.contentHeightMm).toBeGreaterThan(0);
  });
});
