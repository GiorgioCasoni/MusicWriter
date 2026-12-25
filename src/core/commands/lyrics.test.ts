import { describe, expect, it } from 'vitest';
import type { ChordAnchor } from '../model/schema';
import { emptyDocument, Session } from '../testing';
import {
  addChordAnchor,
  editLyricsText,
  lyricsLines,
  mergeLyricsLines,
  mergeLyricsSection,
  moveLyricsSection,
  newLyricsBlock,
  removeChordsInRange,
  replaceLyricsRange,
  setLyricsSectionLabel,
  splitLyricsSection,
  textLines,
  moveAnchor,
  moveChordAnchor,
  removeChordAnchor,
  setChordAnchor,
  splitLyricsLine,
} from './lyrics';

const line = { blockId: 'L', lineId: 'line' };

function lines(s: Session): { text: string; chords: Pick<ChordAnchor, 'at' | 'symbol'>[] }[] {
  const block = s.doc.blocks.find((b) => b.id === 'L');
  if (block?.type !== 'lyrics') throw new Error('no lyrics');
  return (block.sections[0]?.lines ?? []).map((l) => ({
    text: l.text,
    chords: l.chords.map(({ at, symbol }) => ({ at, symbol })),
  }));
}

function withChords(text: string, chords: [number, string][]): Session {
  const s = new Session(emptyDocument());
  s.apply((doc) => {
    const block = doc.blocks[1];
    const target = block?.type === 'lyrics' ? block.sections[0]?.lines[0] : undefined;
    if (target) {
      target.text = text;
      target.chords = chords.map(([at, symbol], i) => ({ id: `c${String(i)}`, at, symbol }));
    }
    return undefined;
  }, {});
  return s;
}

describe('§ 4.6: anchor rules', () => {
  it('before the edit: unchanged; after: shifted; inside: to the end of the new text', () => {
    expect(moveAnchor(1, 3, 5, 4)).toBe(1);
    expect(moveAnchor(6, 3, 5, 4)).toBe(8);
    expect(moveAnchor(5, 3, 5, 0)).toBe(3);
    expect(moveAnchor(4, 3, 5, 1)).toBe(4);
    expect(moveAnchor(3, 3, 3, 2)).toBe(5);
  });

  it('LYR-3: typing "freddo " after "Il " keeps D over the "v" of "vento"', () => {
    const s = new Session(emptyDocument());
    s.apply(editLyricsText, { ...line, start: 3, end: 3, text: 'freddo ' });
    expect(lines(s)[0]).toEqual({ text: 'Il freddo vento', chords: [{ at: 10, symbol: 'D' }] });
  });

  it('deleting the character under a chord moves it to the next character', () => {
    const s = withChords('abcdef', [[2, 'C']]);
    s.apply(editLyricsText, { ...line, start: 1, end: 4, text: '' });
    expect(lines(s)[0]).toEqual({ text: 'aef', chords: [{ at: 1, symbol: 'C' }] });
  });

  it('two chords that land on the same point stay apart: none is lost', () => {
    const s = withChords('abcdef', [
      [2, 'C'],
      [3, 'G'],
    ]);
    s.apply(editLyricsText, { ...line, start: 1, end: 5, text: '' });
    expect(lines(s)[0]).toEqual({
      text: 'af',
      chords: [
        { at: 1, symbol: 'C' },
        { at: 2, symbol: 'G' },
      ],
    });
  });

  it('indices never fall inside a surrogate pair or a grapheme', () => {
    const s = withChords('ab', [[1, 'C']]);
    s.apply(editLyricsText, { ...line, start: 0, end: 1, text: '😀' });
    expect(lines(s)[0]).toEqual({ text: '😀b', chords: [{ at: 2, symbol: 'C' }] });
    expect(s.attempt(editLyricsText, { ...line, start: 1, end: 1, text: 'x' })?.code).toBe('notAnchorBoundary');
    expect(s.attempt(editLyricsText, { ...line, start: 0, end: 0, text: 'a\nb' })?.code).toBe('lineBreakInText');
    expect(s.attempt(editLyricsText, { ...line, start: 2, end: 9, text: '' })?.code).toBe('invalidArguments');
  });

  it('a chord pushed onto a combining mark moves to the next boundary', () => {
    const s = withChords('ab', [
      [0, 'C'],
      [1, 'G'],
    ]);
    s.apply(editLyricsText, { ...line, start: 1, end: 1, text: 'é' });
    expect(lines(s)[0]?.chords).toEqual([
      { at: 0, symbol: 'C' },
      { at: 3, symbol: 'G' },
    ]);
  });
});

describe('§ 4.6: lines', () => {
  it('Enter moves the chords after the cut to the new line; joining adds the offsets back', () => {
    const s = withChords('Il vento soffia', [
      [3, 'D'],
      [9, 'A'],
    ]);
    s.apply(splitLyricsLine, { ...line, at: 9 });
    expect(lines(s)).toEqual([
      { text: 'Il vento ', chords: [{ at: 3, symbol: 'D' }] },
      { text: 'soffia', chords: [{ at: 0, symbol: 'A' }] },
    ]);
    s.apply(mergeLyricsLines, line);
    expect(lines(s)).toEqual([
      {
        text: 'Il vento soffia',
        chords: [
          { at: 3, symbol: 'D' },
          { at: 9, symbol: 'A' },
        ],
      },
    ]);
    expect(s.attempt(mergeLyricsLines, line)?.code).toBe('notFound');
  });

  it('a chord past the end of the first line is not lost when lines join', () => {
    const s = withChords('ab', [[5, 'E']]);
    s.apply(splitLyricsLine, { ...line, at: 1 });
    expect(lines(s)[1]).toEqual({ text: 'b', chords: [{ at: 4, symbol: 'E' }] });
    s.apply(editLyricsText, {
      blockId: 'L',
      lineId: (s.doc.blocks[1]?.type === 'lyrics' && s.doc.blocks[1].sections[0]?.lines[1]?.id) || '',
      start: 0,
      end: 0,
      text: '',
    });
    s.apply(mergeLyricsLines, line);
    expect(lines(s)[0]?.chords).toEqual([{ at: 5, symbol: 'E' }]);
  });
});

describe('chord anchors', () => {
  it('are added in order, moved, changed and removed', () => {
    const s = new Session(emptyDocument());
    s.apply(addChordAnchor, { ...line, at: 0, symbol: 'Am' });
    expect(lines(s)[0]?.chords.map((c) => c.symbol)).toEqual(['Am', 'D']);
    expect(s.attempt(addChordAnchor, { ...line, at: 3, symbol: 'E' })?.code).toBe('chordExists');
    expect(s.attempt(addChordAnchor, { ...line, at: 1, symbol: 'E', shapeId: 'missing' })?.code).toBe('unknownShape');
    s.apply(moveChordAnchor, { blockId: 'L', chordId: 'cD', at: 12 });
    expect(s.attempt(moveChordAnchor, { blockId: 'L', chordId: 'cD', at: 0 })?.code).toBe('chordExists');
    s.apply(setChordAnchor, { blockId: 'L', chordId: 'cD', symbol: 'D7', shapeId: null });
    expect(lines(s)[0]?.chords).toEqual([
      { at: 0, symbol: 'Am' },
      { at: 12, symbol: 'D7' },
    ]);
    s.apply(removeChordAnchor, { blockId: 'L', chordId: 'cD' });
    expect(s.attempt(removeChordAnchor, { blockId: 'L', chordId: 'cD' })?.code).toBe('notFound');
    expect(s.attempt(addChordAnchor, { blockId: 'S', lineId: 'line', at: 0, symbol: 'C' })?.code).toBe('notFound');
  });
});

describe('editing across lines (LYR-1, LYR-3)', () => {
  const at = (lineId: string, n: number) => ({ lineId, at: n });
  const blockLines = (s: Session) =>
    s.doc.blocks.flatMap((b) =>
      b.type === 'lyrics'
        ? b.sections.flatMap((sec) =>
            sec.lines.map((l) => ({ text: l.text, chords: l.chords.map((c) => [c.at, c.symbol]) })),
          )
        : [],
    );

  it('LYR-1: pasting three lines in the middle of a line makes three lines; the chords after follow', () => {
    const s = new Session(emptyDocument());
    s.apply(replaceLyricsRange, { blockId: 'L', from: at('line', 3), to: at('line', 3), text: 'uno\ndue\r\ntre ' });
    expect(blockLines(s)).toEqual([
      { text: 'Il uno', chords: [] },
      { text: 'due', chords: [] },
      { text: 'tre vento', chords: [[4, 'D']] },
    ]);
  });

  it('LYR-1: Enter is a line break; Backspace at the start of a line joins it to the one before', () => {
    const s = new Session(emptyDocument());
    s.apply(replaceLyricsRange, { blockId: 'L', from: at('line', 3), to: at('line', 3), text: '\n' });
    expect(blockLines(s)).toEqual([
      { text: 'Il ', chords: [] },
      { text: 'vento', chords: [[0, 'D']] },
    ]);
    const second = lyricsLines(song(s)).at(1)?.line.id ?? '';
    s.apply(replaceLyricsRange, { blockId: 'L', from: at('line', 3), to: at(second, 0), text: '' });
    expect(blockLines(s)).toEqual([{ text: 'Il vento', chords: [[3, 'D']] }]);
  });

  it('LYR-3: chords of a deleted stretch go to the next character, one after the other, none lost', () => {
    const s = withChords('abcdef', [
      [1, 'C'],
      [2, 'D'],
      [5, 'E'],
    ]);
    s.apply(replaceLyricsRange, { blockId: 'L', from: at('line', 1), to: at('line', 5), text: 'X' });
    expect(blockLines(s)).toEqual([
      {
        text: 'aXf',
        chords: [
          [2, 'C'],
          [3, 'D'],
          [4, 'E'],
        ],
      },
    ]);
  });

  it('a range across sections joins them into the first; the lines after the end come along', () => {
    const s = withChords('uno', []);
    s.apply(replaceLyricsRange, { blockId: 'L', from: at('line', 3), to: at('line', 3), text: '\ndue\ntre' });
    const [, two, three] = lyricsLines(song(s)).map((l) => l.line.id);
    s.apply(splitLyricsSection, { blockId: 'L', lineId: two ?? '', label: 'Rit.' });
    expect(song(s).sections.map((x) => x.label)).toEqual(['', 'Rit.']);
    expect(s.attempt(splitLyricsSection, { blockId: 'L', lineId: two ?? '', label: 'X' })).toMatchObject({
      code: 'sectionStartsHere',
    });
    s.apply(replaceLyricsRange, { blockId: 'L', from: at('line', 1), to: at(two ?? '', 1), text: '' });
    expect(song(s).sections).toHaveLength(1);
    expect(blockLines(s).map((l) => l.text)).toEqual(['uue', 'tre']);
    expect(lyricsLines(song(s)).at(1)?.line.id).toBe(three);
  });

  it('refuses positions out of order, past the text or inside a character', () => {
    const s = withChords('e\u0301a', []);
    expect(
      s.attempt(replaceLyricsRange, { blockId: 'L', from: at('line', 2), to: at('line', 0), text: '' }),
    ).toMatchObject({
      code: 'invalidArguments',
    });
    expect(
      s.attempt(replaceLyricsRange, { blockId: 'L', from: at('line', 0), to: at('line', 9), text: '' }),
    ).toMatchObject({
      code: 'invalidArguments',
    });
    expect(
      s.attempt(replaceLyricsRange, { blockId: 'L', from: at('line', 1), to: at('line', 1), text: '' }),
    ).toMatchObject({
      code: 'notAnchorBoundary',
    });
    expect(
      s.attempt(replaceLyricsRange, { blockId: 'L', from: at('x', 0), to: at('line', 0), text: '' }),
    ).toMatchObject({
      code: 'notFound',
    });
  });
});

describe('LYR-4: dragging a chord', () => {
  it('to another line of the song: it keeps its id and lands on the character', () => {
    const s = new Session(emptyDocument());
    s.apply(replaceLyricsRange, {
      blockId: 'L',
      from: { lineId: 'line', at: 8 },
      to: { lineId: 'line', at: 8 },
      text: '\nsecondo',
    });
    const second = lyricsLines(song(s)).at(1)?.line.id ?? '';
    s.apply(moveChordAnchor, { blockId: 'L', chordId: 'cD', at: 2, lineId: second });
    expect(lyricsLines(song(s)).map(({ line }) => line.chords.map((c) => [c.id, c.at]))).toEqual([[], [['cD', 2]]]);
    s.apply(addChordAnchor, { blockId: 'L', lineId: 'line', at: 0, symbol: 'G' });
    const g = lyricsLines(song(s)).at(0)?.line.chords[0]?.id ?? '';
    expect(s.attempt(moveChordAnchor, { blockId: 'L', chordId: g, at: 2, lineId: second })).toMatchObject({
      code: 'chordExists',
    });
    expect(s.attempt(moveChordAnchor, { blockId: 'L', chordId: g, at: 0, lineId: 'nope' })).toMatchObject({
      code: 'notFound',
    });
  });
});

describe('removing the chords of a selection', () => {
  it('takes the chords on the selected characters, and past the end when the selection reaches it', () => {
    const s = withChords('abcdef', [
      [0, 'A'],
      [2, 'B'],
      [4, 'C'],
      [8, 'D'],
    ]);
    s.apply(removeChordsInRange, { blockId: 'L', from: { lineId: 'line', at: 1 }, to: { lineId: 'line', at: 4 } });
    expect(lines(s)[0]?.chords.map((c) => c.symbol)).toEqual(['A', 'C', 'D']);
    s.apply(removeChordsInRange, { blockId: 'L', from: { lineId: 'line', at: 3 }, to: { lineId: 'line', at: 6 } });
    expect(lines(s)[0]?.chords.map((c) => c.symbol)).toEqual(['A']);
    expect(
      s.attempt(removeChordsInRange, { blockId: 'L', from: { lineId: 'line', at: 1 }, to: { lineId: 'line', at: 6 } }),
    ).toMatchObject({ code: 'noChordsSelected' });
    expect(
      s.attempt(removeChordsInRange, { blockId: 'L', from: { lineId: 'line', at: 3 }, to: { lineId: 'line', at: 1 } }),
    ).toMatchObject({ code: 'invalidArguments' });
    expect(
      s.attempt(removeChordsInRange, { blockId: 'L', from: { lineId: 'x', at: 0 }, to: { lineId: 'line', at: 1 } }),
    ).toMatchObject({ code: 'notFound' });
  });
});

describe('sections (LYR-7)', () => {
  it('splits, labels, moves and joins sections', () => {
    const s = withChords('uno', []);
    s.apply(replaceLyricsRange, {
      blockId: 'L',
      from: { lineId: 'line', at: 3 },
      to: { lineId: 'line', at: 3 },
      text: '\ndue',
    });
    const two = lyricsLines(song(s)).at(1)?.line.id ?? '';
    s.apply(splitLyricsSection, { blockId: 'L', lineId: two, label: 'Ritornello' });
    const [first, second] = song(s).sections;
    s.apply(setLyricsSectionLabel, { blockId: 'L', sectionId: first?.id ?? '', label: 'Strofa' });
    s.apply(moveLyricsSection, { blockId: 'L', sectionId: second?.id ?? '', index: 0 });
    expect(song(s).sections.map((x) => x.label)).toEqual(['Ritornello', 'Strofa']);
    expect(s.attempt(moveLyricsSection, { blockId: 'L', sectionId: first?.id ?? '', index: 5 })).toMatchObject({
      code: 'invalidArguments',
    });
    expect(s.attempt(mergeLyricsSection, { blockId: 'L', sectionId: second?.id ?? '' })).toMatchObject({
      code: 'firstSection',
    });
    s.apply(mergeLyricsSection, { blockId: 'L', sectionId: first?.id ?? '' });
    expect(song(s).sections.map((x) => [x.label, x.lines.map((l) => l.text)])).toEqual([
      ['Ritornello', ['due', 'uno']],
    ]);
    expect(s.attempt(splitLyricsSection, { blockId: 'L', lineId: 'nope', label: '' })).toMatchObject({
      code: 'notFound',
    });
    expect(s.attempt(setLyricsSectionLabel, { blockId: 'L', sectionId: 'nope', label: '' })).toMatchObject({
      code: 'notFound',
    });
    expect(s.attempt(mergeLyricsSection, { blockId: 'L', sectionId: 'nope' })).toMatchObject({ code: 'notFound' });
    expect(s.attempt(moveLyricsSection, { blockId: 'L', sectionId: 'nope', index: 0 })).toMatchObject({
      code: 'notFound',
    });
  });

  it('a new song has one section with its label and one empty line', () => {
    let n = 0;
    const block = newLyricsBlock('S', () => `s${String((n += 1))}`, 'Strofa');
    expect(block.sections).toEqual([{ id: 's1', label: 'Strofa', lines: [{ id: 's2', text: '', chords: [] }] }]);
    expect(textLines('a\r\nb\rc\u2028d')).toEqual(['a', 'b', 'c', 'd']);
  });
});

function song(s: Session) {
  const block = s.doc.blocks.find((b) => b.id === 'L');
  if (block?.type !== 'lyrics') throw new Error('no lyrics');
  return block;
}
