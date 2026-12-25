import { describe, expect, it } from 'vitest';
import type { EngravedDocument, HitRegion, Slice } from '../engraving/types';
import { cropBoxes } from './crop';

const frame = { contentLeftMm: 14, contentWidthMm: 182 };

function placed(blockId: string, y: number, heightMm: number, hits: HitRegion[], x = 14) {
  const slice = { blockId, heightMm, gapBeforeMm: 0, keepWithNext: false, hits } as unknown as Slice;
  return { slice, x, y };
}

const staff = (blockId: string, measureIndex: number, eventIds: string[]): HitRegion =>
  ({ kind: 'staff', blockId, measureIndex, events: eventIds.map((eventId) => ({ eventId })) }) as unknown as HitRegion;

function engraved(): EngravedDocument {
  return {
    pages: [
      {
        number: 1,
        widthMm: 210,
        heightMm: 297,
        slices: [
          placed('S', 40, 20, [staff('S', 0, ['e1']), staff('S', 1, ['e2'])]),
          placed('S', 70, 20, [staff('S', 2, ['e3'])]),
          placed('D', 100, 30, [
            { kind: 'item', blockId: 'D', itemId: 'd1', bounds: { x: 0, y: 2, w: 20, h: 26 } },
            { kind: 'item', blockId: 'D', itemId: 'd2', bounds: { x: 30, y: 2, w: 20, h: 26 } },
          ]),
        ],
      },
      {
        number: 2,
        widthMm: 210,
        heightMm: 297,
        slices: [placed('S', 15, 20, [staff('S', 3, ['e4'])])],
      },
    ],
  } as unknown as EngravedDocument;
}

describe('EXP-3: the box of a selection', () => {
  it('selected notes give their whole systems, across the column, with the margin', () => {
    expect(cropBoxes(engraved(), { kind: 'events', blockId: 'S', eventIds: ['e2', 'e3'] }, frame, 2)).toEqual([
      { page: 1, x: 12, y: 38, w: 186, h: 54 },
    ]);
  });

  it('a block over two pages gives one box per page', () => {
    const boxes = cropBoxes(engraved(), { kind: 'block', blockId: 'S' }, frame, 0);
    expect(boxes.map((b) => b.page)).toEqual([1, 2]);
    expect(boxes[1]).toEqual({ page: 2, x: 14, y: 15, w: 182, h: 20 });
  });

  it('a diagram gives only its own box; measures only their systems', () => {
    expect(cropBoxes(engraved(), { kind: 'diagram', blockId: 'D', itemId: 'd2' }, frame, 1)).toEqual([
      { page: 1, x: 43, y: 101, w: 22, h: 28 },
    ]);
    expect(cropBoxes(engraved(), { kind: 'measures', blockId: 'S', from: 3, to: 3 }, frame, 0)).toEqual([
      { page: 2, x: 14, y: 15, w: 182, h: 20 },
    ]);
  });

  it('the margin stays between 0 and 20 mm and inside the page', () => {
    const [box] = cropBoxes(engraved(), { kind: 'block', blockId: 'S' }, frame, 50);
    expect(box).toEqual({ page: 1, x: 0, y: 20, w: 210, h: 90 });
    expect(cropBoxes(engraved(), { kind: 'block', blockId: 'X' }, frame, 2)).toEqual([]);
  });
});
