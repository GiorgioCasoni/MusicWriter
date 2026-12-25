import { describe, expect, it } from 'vitest';
import { wrapText } from './text';

// One millimetre per character: the widths are easy to follow.
const measure = (text: string): number => text.length;

describe('lines of a free text block', () => {
  it('breaks at line ends and between words, the spaces of a break at the end of the line', () => {
    expect(wrapText('uno due tre', 7, measure)).toEqual([
      { start: 0, end: 8, text: 'uno due' },
      { start: 8, end: 11, text: 'tre' },
    ]);
    expect(wrapText('ab\n\ncd  ef', 4, measure)).toEqual([
      { start: 0, end: 2, text: 'ab' },
      { start: 3, end: 3, text: '' },
      { start: 4, end: 8, text: 'cd' },
      { start: 8, end: 10, text: 'ef' },
    ]);
  });

  it('keeps a word longer than the line whole, and an empty text as one empty line', () => {
    expect(wrapText('lunghissima x', 4, measure)).toEqual([
      { start: 0, end: 12, text: 'lunghissima' },
      { start: 12, end: 13, text: 'x' },
    ]);
    expect(wrapText('', 10, measure)).toEqual([{ start: 0, end: 0, text: '' }]);
  });

  it('every character of the text is in exactly one line', () => {
    const text = 'Il vento soffia  forte\nsulle colline lontane di sera';
    const rows = wrapText(text, 9, measure);
    expect(rows[0]?.start).toBe(0);
    rows.slice(1).forEach((row, i) => {
      const before = rows[i];
      // A new paragraph skips its line end; a break inside one does not.
      expect(row.start === before?.end || row.start === (before?.end ?? 0) + 1).toBe(true);
    });
    expect(rows.at(-1)?.end).toBe(text.length);
    for (const row of rows) expect(text.slice(row.start, row.end).trimEnd()).toBe(row.text);
  });
});
