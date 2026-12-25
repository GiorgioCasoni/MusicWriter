import { describe, expect, it } from 'vitest';
import { crc32, pixelsPerMetre, pngInfo, readChunks, withDensity, writeChunks } from './png-chunks';

/** A 1×1 transparent PNG. */
const PIXEL = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

describe('EXP-2: PNG density', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('reading and writing the chunks gives the same bytes', () => {
    expect(writeChunks(readChunks(PIXEL))).toEqual(PIXEL);
  });

  it.each([150, 300, 600])('EXP-2: %i dpi is written in a pHYs chunk after the header', (dpi) => {
    const result = withDensity(PIXEL, dpi);
    expect(readChunks(result).map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(pngInfo(result)).toEqual({ width: 1, height: 1, pixelsPerMetre: pixelsPerMetre(dpi) });
    // A second density replaces the first.
    expect(readChunks(withDensity(result, 72)).filter((c) => c.type === 'pHYs')).toHaveLength(1);
  });

  it('300 dpi is 11 811 pixels per metre', () => {
    expect(pixelsPerMetre(300)).toBe(11811);
  });

  it('refuses what is not a PNG', () => {
    expect(() => readChunks(new Uint8Array([1, 2, 3]))).toThrow();
  });
});
