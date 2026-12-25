import { describe, expect, it } from 'vitest';
import type { ChordAnchor } from '../../core/model/schema';
import { layoutLyricLine, layoutRow, type LyricsMetrics } from './layout';

/** One millimetre per character of text, two per character of a chord symbol. */
const metrics: LyricsMetrics = { text: (t) => t.length, chord: (s) => 2 * s.length, chordGap: 1.5 };
const chord = (id: string, at: number, symbol: string): ChordAnchor => ({ id, at, symbol });
const joined = (row: ReturnType<typeof layoutRow>): string => row.segments.map((s) => s.text).join('');

describe('lyrics with chords (engine § 5.6)', () => {
  it('LYR-3: a chord stands over its character', () => {
    const row = layoutRow('Il vento', [chord('a', 3, 'D')], metrics);
    expect(row.chords).toEqual([{ id: 'a', symbol: 'D', x: 3, w: 2, at: 3 }]);
    expect(row.segments).toEqual([{ text: 'Il vento', x: 0 }]);
  });

  it('LYR-6: close chords widen the text on the space between two words; anchors do not change', () => {
    // "Am7" ends at 6 mm + 1.5 mm gap; the next chord would be at 3 mm.
    const row = layoutRow('Il vento', [chord('a', 0, 'Am7'), chord('b', 3, 'D')], metrics);
    const [first, second] = row.chords;
    expect(second?.x).toBeCloseTo((first?.x ?? 0) + 6 + 1.5, 10);
    expect(joined(row)).toBe('Il vento');
    // The space before "vento" carries the extra room, so "vento" starts under its chord.
    const vento = row.segments.find((s) => s.text.includes('vento'));
    expect((vento?.x ?? 0) + (vento?.text.startsWith(' ') ? 1 : 0)).toBeCloseTo(second?.x ?? 0, 10);
    expect(row.hyphens).toEqual([]);
  });

  it('LYR-6: inside a word the text widens with a drawn hyphen', () => {
    const row = layoutRow('cammino', [chord('a', 0, 'Cmaj7'), chord('b', 3, 'G')], metrics);
    expect(row.hyphens).toHaveLength(1);
    expect(row.segments.map((s) => s.text)).toEqual(['cam', 'mino']);
    const [first, second] = row.chords;
    expect(second?.x).toBeCloseTo((first?.x ?? 0) + 10 + 1.5, 10);
    expect(row.segments[1]?.x).toBeCloseTo(second?.x ?? 0, 10);
  });

  it('LYR-5: chords past the end of the text and on an empty line', () => {
    const row = layoutRow('fine', [chord('a', 6, 'E')], metrics);
    expect(row.chords[0]?.x).toBe(6);
    const empty = layoutRow('', [chord('a', 0, 'A'), chord('b', 4, 'D')], metrics);
    expect(empty.chords.map((c) => c.x)).toEqual([0, 4]);
  });

  it('LYR-6: no two chords ever overlap', () => {
    const chords = [chord('a', 0, 'Am7'), chord('b', 1, 'D7'), chord('c', 2, 'Gmaj7'), chord('d', 3, 'C')];
    const row = layoutRow('abcdef', chords, metrics);
    for (let i = 1; i < row.chords.length; i++) {
      const previous = row.chords[i - 1];
      const current = row.chords[i];
      expect(current?.x).toBeGreaterThanOrEqual(
        (previous?.x ?? 0) + metrics.chord(previous?.symbol ?? '') + 1.5 - 1e-9,
      );
    }
  });

  it('LYR-8: a long line breaks between two words and the chords follow their characters', () => {
    const text = 'uno due tre quattro';
    const rows = layoutLyricLine(text, [chord('a', 0, 'A'), chord('b', 12, 'D')], 10, metrics);
    expect(rows.map(joined)).toEqual(['uno due', 'tre', 'quattro']);
    expect(rows[0]?.chords.map((c) => c.symbol)).toEqual(['A']);
    // The index stays the one in the line: the editor finds the chord by it.
    expect(rows[2]?.chords).toEqual([{ id: 'b', symbol: 'D', x: 0, w: 2, at: 12 }]);
    expect(rows.map((r) => r.start)).toEqual([0, 8, 12]);
  });

  it('LYR-8: a single word longer than the line stays whole', () => {
    expect(layoutLyricLine('precipitevolissimevolmente', [], 10, metrics).map(joined)).toEqual([
      'precipitevolissimevolmente',
    ]);
  });

  it('a caret before every character and after the last, by index in the line', () => {
    const rows = layoutLyricLine('uno due tre quattro', [], 10, metrics);
    expect(rows[0]?.carets.map((c) => [c.at, c.x])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
      [7, 7],
    ]);
    expect(rows[1]?.carets.map((c) => c.at)).toEqual([8, 9, 10, 11]);
    // A widened space moves the carets after it; a grapheme of two code units is one step.
    const row = layoutRow('a b', [chord('a', 0, 'Am7'), chord('b', 2, 'D')], metrics);
    expect(row.carets.map((c) => c.at)).toEqual([0, 1, 2, 3]);
    expect(row.carets[2]?.x).toBeCloseTo(row.chords[1]?.x ?? 0, 10);
    expect(layoutRow('😀x', [], metrics).carets.map((c) => c.at)).toEqual([0, 2, 3]);
  });
});
