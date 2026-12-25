import { describe, expect, it } from 'vitest';
import { exactMediaBox, POINTS_PER_MM, printSizeInches } from './pdf-box';

const pdf = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'latin1'));
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');
const boxes = (bytes: Uint8Array): number[][] =>
  [...text(bytes).matchAll(/\/MediaBox\s*\[([^\]]*)\]/g)].map((m) => (m[1] ?? '').trim().split(/\s+/).map(Number));

describe('EXP-1: exact PDF page size', () => {
  it('EXP-1: asks Chromium for the nearest page size on its grid that is not smaller', () => {
    expect(printSizeInches(210) * 25.4).toBeGreaterThanOrEqual(210);
    expect(printSizeInches(210) * 25.4 - 210).toBeLessThan(25.4 / 75);
    expect(printSizeInches(279.4)).toBeCloseTo(11, 9);
  });

  it('EXP-1: rewrites every media box to A4 without moving a byte', () => {
    const source = pdf(
      '%PDF-1.4\n1 0 obj <</MediaBox [0 0 595.91998 841.91998]>>\n2 0 obj <</MediaBox [0 0 595.91998 841.91998]>>\nxref',
    );
    const fixed = exactMediaBox(source, 210, 297);
    expect(fixed.length).toBe(source.length);
    expect(text(fixed).indexOf('xref')).toBe(text(source).indexOf('xref'));
    for (const [, , w, h] of boxes(fixed)) {
      expect(w).toBeCloseTo(210 * POINTS_PER_MM, 3);
      expect(h).toBeCloseTo(297 * POINTS_PER_MM, 3);
    }
    expect(boxes(fixed)).toHaveLength(2);
  });

  it('EXP-1: keeps short integer boxes when the exact size needs more digits than they have room for', () => {
    const source = pdf('<</MediaBox [0 0 612 792]>>');
    const fixed = exactMediaBox(source, 215.9, 279.4);
    expect(fixed.length).toBe(source.length);
    expect(boxes(fixed)[0]).toEqual([0, 0, 612, 792]);
  });

  it('EXP-1: leaves a file without media boxes alone', () => {
    const source = pdf('%PDF-1.4\n%%EOF');
    expect(exactMediaBox(source, 210, 297)).toBe(source);
  });
});
