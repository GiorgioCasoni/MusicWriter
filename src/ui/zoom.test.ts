import { describe, expect, it } from 'vitest';
import { PX_PER_MM, VIEW_PADDING, wheelZoom, zoomFactor, zoomIn, zoomOut } from './zoom';

const a4 = { widthMm: 210, heightMm: 297 };

describe('DOC-5: zoom', () => {
  it('DOC-5: a fixed zoom stays between 25% and 400%', () => {
    const viewport = { width: 1000, height: 800 };
    expect(zoomFactor({ kind: 'fixed', value: 0.1 }, viewport, a4)).toBe(0.25);
    expect(zoomFactor({ kind: 'fixed', value: 9 }, viewport, a4)).toBe(4);
    expect(zoomFactor({ kind: 'fixed', value: 1.5 }, viewport, a4)).toBe(1.5);
  });

  it('DOC-5: fit width makes the page as wide as the view', () => {
    const viewport = { width: 2 * VIEW_PADDING + 210 * PX_PER_MM * 1.3, height: 500 };
    expect(zoomFactor({ kind: 'fitWidth' }, viewport, a4)).toBeCloseTo(1.3, 10);
  });

  it('DOC-5: fit page makes the whole page visible', () => {
    const viewport = { width: 2000, height: 2 * VIEW_PADDING + 297 * PX_PER_MM * 0.6 };
    expect(zoomFactor({ kind: 'fitPage' }, viewport, a4)).toBeCloseTo(0.6, 10);
  });

  it('zoom in and out move by steps and stop at the limits', () => {
    expect(zoomIn(1)).toBe(1.25);
    expect(zoomIn(1.1)).toBe(1.25);
    expect(zoomIn(4)).toBe(4);
    expect(zoomOut(1)).toBe(0.75);
    expect(zoomOut(0.25)).toBe(0.25);
  });

  it('Ctrl + wheel zooms smoothly within the limits', () => {
    expect(wheelZoom(1, -100)).toBeCloseTo(1.1, 10);
    expect(wheelZoom(1, 100)).toBeCloseTo(1 / 1.1, 10);
    expect(wheelZoom(4, -500)).toBe(4);
  });
});
