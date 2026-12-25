import { describe, expect, it } from 'vitest';
import { compose, PAGE_BREAK, type Stackable } from './compose';

interface TestSlice extends Stackable {
  name: string;
}

const frame = { margins: { top: 10, right: 10, bottom: 10, left: 12 }, contentHeightMm: 100 };
const slice = (name: string, heightMm: number, extra: Partial<Stackable> = {}): TestSlice => ({
  name,
  heightMm,
  gapBeforeMm: 5,
  keepWithNext: false,
  ...extra,
});
const names = (pages: ReturnType<typeof compose<TestSlice>>): string[][] =>
  pages.map((page) => page.map((p) => p.slice.name));

describe('composer', () => {
  it('stacks slices with their gaps, from the top margin', () => {
    const pages = compose([slice('a', 20), slice('b', 30)], frame);
    expect(pages[0]?.map(({ x, y }) => [x, y])).toEqual([
      [12, 10],
      [12, 35],
    ]);
  });

  it('starts a new page when a slice does not fit, without the gap at the top', () => {
    const pages = compose([slice('a', 60), slice('b', 40)], frame);
    expect(names(pages)).toEqual([['a'], ['b']]);
    expect(pages[1]?.[0]?.y).toBe(10);
  });

  it('a slice that fits exactly stays on the page', () => {
    expect(names(compose([slice('a', 55), slice('b', 40)], frame))).toEqual([['a', 'b']]);
  });

  it('LYR-7: a slice kept with the next one moves with it', () => {
    const items = [slice('a', 70), slice('label', 5, { keepWithNext: true }), slice('line', 20)];
    expect(names(compose(items, frame))).toEqual([['a'], ['label', 'line']]);
  });

  it('a kept group longer than a page splits where it must', () => {
    const items = [slice('a', 60, { keepWithNext: true }), slice('b', 60)];
    expect(names(compose(items, frame))).toEqual([['a'], ['b']]);
  });

  it('a page break block starts a new page, but never an empty one', () => {
    expect(names(compose([slice('a', 10), PAGE_BREAK, slice('b', 10)], frame))).toEqual([['a'], ['b']]);
    expect(names(compose([PAGE_BREAK, slice('a', 10), PAGE_BREAK, PAGE_BREAK], frame))).toEqual([['a']]);
  });

  it('NOT-21: a page break after a system starts a new page', () => {
    const items = [slice('a', 10, { breakAfter: 'page' }), slice('b', 10)];
    expect(names(compose(items, frame))).toEqual([['a'], ['b']]);
  });

  it('a slice taller than the page is placed alone, and an empty document has one page', () => {
    expect(names(compose([slice('a', 10), slice('huge', 300), slice('b', 10)], frame))).toEqual([
      ['a'],
      ['huge'],
      ['b'],
    ]);
    expect(compose([], frame)).toEqual([[]]);
  });
});

describe('LYR-8: two columns', () => {
  const wide = { ...frame, contentWidthMm: 108 };
  const line = (name: string, heightMm = 10, extra: Partial<Stackable> = {}) =>
    slice(name, heightMm, { gapBeforeMm: 2, column: 'S', ...extra });
  const where = (pages: ReturnType<typeof compose<TestSlice>>) =>
    pages.map((page) => page.map((p) => `${p.slice.name}@${String(p.x)},${String(p.y)}`));

  it('a short song is balanced on two columns, the left one taller', () => {
    const pages = compose([line('a'), line('b'), line('c')], wide);
    // Columns 50 mm wide with 8 mm between: the right one starts at 12 + 50 + 8.
    expect(where(pages)).toEqual([['a@12,10', 'b@12,22', 'c@70,10']]);
  });

  it('a long song fills the left column, then the right, then the next page', () => {
    const items = Array.from({ length: 20 }, (_, i) => line(`l${String(i)}`, 10));
    const pages = compose(items, wide);
    // 100 mm: eight lines of 10 with gaps of 2 fit in a column (94 mm).
    expect(pages.map((p) => p.length)).toEqual([16, 4]);
    expect(pages[0]?.[8]).toMatchObject({ x: 70, y: 10 });
    expect(pages[1]?.map((p) => p.x)).toEqual([12, 12, 70, 70]);
  });

  it('a label stays with its first line across the columns; after the song the page goes on below', () => {
    const pages = compose([line('a'), line('label', 5, { keepWithNext: true }), line('b'), slice('after', 10)], wide);
    expect(where(pages)).toEqual([['a@12,10', 'label@70,10', 'b@70,17', 'after@12,32']]);
  });

  it('the song starts below what is already on the page; a column that does not fit goes to a new page', () => {
    const pages = compose([slice('top', 90), line('a', 20), line('b', 20)], wide);
    expect(where(pages)).toEqual([['top@12,10'], ['a@12,10', 'b@70,10']]);
  });
});
