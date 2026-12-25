/**
 * Random edits of the lyrics never lose a chord (LYR-3). 1 000 random sequences of
 * 40 commands on a song with accented letters, emoji, flags and combining marks: typing, deleting and
 * pasting across lines, Enter, sections split and joined, chords added and moved. After every command:
 * the document is valid, no chord is lost, a chord outside the edited text stays on its character; undo
 * of the whole sequence gives back the start.
 */
import { describe, expect, it } from 'vitest';
import { serializeDocument } from '../file/document-file';
import { emptyHistory, record, redo, undo } from '../history/history';
import { createIdGenerator } from '../ids';
import type { LyricsBlock, MusicDocument } from '../model/schema';
import { emptyDocument } from '../testing';
import {
  addChordAnchor,
  lyricsLines,
  mergeLyricsSection,
  moveChordAnchor,
  replaceLyricsRange,
  splitLyricsSection,
} from './lyrics';
import { type Command, run } from './run';

const SEQUENCES = 1000;
const LENGTH = 40;

class Random {
  constructor(private state: number) {}
  next(): number {
    this.state = (Math.imul(this.state ^ (this.state >>> 15), 2246822507) + 0x9e3779b9) | 0;
    return (this.state >>> 0) / 2 ** 32;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(items: readonly T[]): T {
    const item = items[this.int(items.length)];
    if (item === undefined) throw new Error('empty choice');
    return item;
  }
}

const PIECES = ['a', 'è', 'ò', 'Ç', ' ', 'vento ', '👍🏽', '🇮🇹', 'é', 'ß', '\n', 'x\ny', ''];
const SYMBOLS = ['C', 'Am7', 'D', 'G/B', 'N.C.', 'F#m'];
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** Grapheme boundaries of a text, end included. */
const boundaries = (text: string): number[] => [...[...graphemes.segment(text)].map((g) => g.index), text.length];
const graphemeAt = (text: string, at: number): string | undefined =>
  [...graphemes.segment(text)].find((g) => g.index === at)?.segment;

const song = (doc: MusicDocument): LyricsBlock => {
  const block = doc.blocks.find((b) => b.id === 'L');
  if (block?.type !== 'lyrics') throw new Error('no song');
  return block;
};
const chordCount = (doc: MusicDocument): number =>
  song(doc).sections.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.chords.length, 0), 0);
/** Where each chord is: line, index, and the character under it. */
function chordPlaces(doc: MusicDocument): Map<string, { lineId: string; at: number; char: string | undefined }> {
  const places = new Map<string, { lineId: string; at: number; char: string | undefined }>();
  for (const { line } of lyricsLines(song(doc)))
    for (const c of line.chords) places.set(c.id, { lineId: line.id, at: c.at, char: graphemeAt(line.text, c.at) });
  return places;
}

function start(): MusicDocument {
  const doc = emptyDocument();
  const block = song(doc);
  block.sections = [
    {
      id: 'sec',
      label: 'Strofa',
      lines: [
        { id: 'l1', text: 'Il vento è forte 👍🏽', chords: [{ id: 'c1', at: 3, symbol: 'D' }] },
        { id: 'l2', text: 'Città 🇮🇹 café́', chords: [{ id: 'c2', at: 0, symbol: 'Am' }] },
        { id: 'l3', text: '', chords: [{ id: 'c3', at: 2, symbol: 'G' }] },
      ],
    },
  ];
  return doc;
}

interface Step {
  command: Command<never>;
  args: unknown;
  /** For a replacement: the range, to check the chords outside it. */
  range?: { from: { lineId: string; at: number }; to: { lineId: string; at: number } };
}

function randomPosition(random: Random, doc: MusicDocument): { lineId: string; at: number; index: number } {
  const lines = lyricsLines(song(doc));
  const index = random.int(lines.length);
  const line = lines[index]?.line;
  if (!line) throw new Error('no line');
  return { lineId: line.id, at: random.pick(boundaries(line.text)), index };
}

function randomStep(random: Random, doc: MusicDocument): Step {
  const block = song(doc);
  const lines = lyricsLines(block);
  const kind = random.int(10);
  if (kind < 6) {
    let a = randomPosition(random, doc);
    let b = random.int(3) === 0 ? randomPosition(random, doc) : a;
    if (b.index < a.index || (b.index === a.index && b.at < a.at)) [a, b] = [b, a];
    const text = Array.from({ length: random.int(3) }, () => random.pick(PIECES)).join('');
    const range = { from: { lineId: a.lineId, at: a.at }, to: { lineId: b.lineId, at: b.at } };
    return { command: replaceLyricsRange, args: { blockId: 'L', ...range, text }, range };
  }
  if (kind === 6) {
    const p = randomPosition(random, doc);
    const at = random.int(2) === 0 ? p.at : (lines[p.index]?.line.text.length ?? 0) + random.int(3);
    return {
      command: addChordAnchor,
      args: { blockId: 'L', lineId: p.lineId, at, symbol: random.pick(SYMBOLS) },
    };
  }
  if (kind === 7) {
    const chords = lines.flatMap(({ line }) => line.chords.map((c) => ({ line, c })));
    const target = chords.length > 0 ? random.pick(chords) : undefined;
    if (target) {
      return {
        command: moveChordAnchor,
        args: { blockId: 'L', chordId: target.c.id, at: random.pick(boundaries(target.line.text)) },
      };
    }
  }
  if (kind === 8) {
    const p = randomPosition(random, doc);
    return { command: splitLyricsSection, args: { blockId: 'L', lineId: p.lineId, label: 'Rit.' } };
  }
  const section = random.pick(block.sections);
  return { command: mergeLyricsSection, args: { blockId: 'L', sectionId: section.id } };
}

describe('random edits never lose a chord (LYR-3)', () => {
  it(`${String(SEQUENCES)} sequences of ${String(LENGTH)} commands`, () => {
    let commands = 0;
    for (let seed = 1; seed <= SEQUENCES; seed++) {
      const random = new Random(seed);
      const initial = start();
      let doc = initial;
      let history = emptyHistory();
      const ctx = { ids: createIdGenerator(doc) };
      for (let i = 0; i < LENGTH; i++) {
        const step = randomStep(random, doc);
        const before = chordPlaces(doc);
        const result = run(doc, step.command, step.args as never, ctx);
        if (!result.ok) continue;
        commands += 1;
        const after = result.value.doc;
        const where = `seed ${String(seed)}, step ${String(i)}`;
        expect(chordCount(after), where).toBeGreaterThanOrEqual(chordCount(doc));
        const places = chordPlaces(after);
        for (const id of before.keys()) expect(places.has(id), `${where}: chord ${id}`).toBe(true);
        // A replacement that touches no chord leaves every chord on its own character.
        const range = step.range;
        if (range) {
          const lines = lyricsLines(song(doc)).map(({ line }) => line.id);
          const fromIndex = lines.indexOf(range.from.lineId);
          const toIndex = lines.indexOf(range.to.lineId);
          const inside = (lineId: string, at: number): boolean => {
            const k = lines.indexOf(lineId);
            if (k < fromIndex || k > toIndex) return false;
            if (k === fromIndex && at < range.from.at) return false;
            if (k === toIndex && at >= range.to.at) return false;
            return true;
          };
          const touched = [...before.values()].some((p) => inside(p.lineId, p.at));
          if (!touched) {
            for (const [id, place] of before) {
              if (place.char === undefined) continue;
              expect(places.get(id)?.char, `${where}: chord ${id} left its character`).toBe(place.char);
            }
          }
        }
        history = record(history, result.value);
        doc = after;
      }
      const end = serializeDocument(doc);
      let back = { history, doc };
      for (let u = undo(back.history, back.doc); u; u = undo(back.history, back.doc)) back = u;
      expect(serializeDocument(back.doc), `seed ${String(seed)}: undo`).toBe(serializeDocument(initial));
      for (let r = redo(back.history, back.doc); r; r = redo(back.history, back.doc)) back = r;
      expect(serializeDocument(back.doc), `seed ${String(seed)}: redo`).toBe(end);
    }
    expect(commands).toBeGreaterThan(SEQUENCES * LENGTH * 0.6);
  }, 600_000);
});
