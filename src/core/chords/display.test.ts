import { describe, expect, it } from 'vitest';
import type { DiagramsBlock, LyricsBlock, ProgressionBlock, ScoreBlock } from '../model/schema';
import { loadExample } from '../testing';
import { displayedDocument } from './display';

const doc = loadExample('01-documento-misto.mwr');

describe('CHD-11: the pages show the chosen names, the file keeps what was typed', () => {
  it('every symbol is shown in Italian: progression, lyrics, shapes, chords above the staff', () => {
    const shown = displayedDocument(doc, 'italian');
    const progression = shown.blocks.find((b): b is ProgressionBlock => b.type === 'progression');
    expect(progression?.measures.flatMap((m) => m.chords.map((c) => c.symbol))).toEqual([
      'Lam7',
      'Re7',
      'Sol7',
      'Domaj7',
      null,
    ]);
    const lyrics = shown.blocks.find((b): b is LyricsBlock => b.type === 'lyrics');
    expect(lyrics?.sections[0]?.lines[0]?.chords.map((c) => c.symbol)).toEqual(['Lam7', 'Do#m']);
    expect(shown.shapes.map((s) => s.symbol)).toEqual(['Lam7', 'Do#m', 'Domaj7']);
    expect(JSON.stringify(shown.blocks)).toContain('"symbol":"Lam7","shapeId":"am7","showDiagram":true');
    expect(JSON.stringify(doc)).not.toContain('Lam7');
  });

  it('the same objects come back while nothing changes; untouched blocks are shared', () => {
    const a = displayedDocument(doc, 'italian');
    expect(displayedDocument(doc, 'italian')).toBe(a);
    const diagrams = doc.blocks.find((b): b is DiagramsBlock => b.type === 'diagrams');
    expect(a.blocks).toContain(diagrams);
    const changed = { ...doc, blocks: [...doc.blocks] };
    const b = displayedDocument(changed, 'italian');
    expect(b).not.toBe(a);
    expect(b.blocks).toEqual(a.blocks);
    b.blocks.forEach((block, i) => {
      expect(block).toBe(a.blocks[i]);
    });
    expect(displayedDocument(doc, 'international').shapes.map((s) => s.symbol)).toEqual(['Am7', 'C#m', 'Cmaj7']);
  });

  it('a change in one measure leaves the other measures the same objects when drawn (quick layout)', () => {
    const score = doc.blocks.find((b): b is ScoreBlock => b.type === 'score');
    if (!score) throw new Error('no score in example 01');
    const part = score.parts[0];
    if (!part) throw new Error('no part');
    const touched = { ...part, measures: part.measures.map((m, i) => (i === 1 ? { ...m } : m)) };
    const after = {
      ...doc,
      blocks: doc.blocks.map((b) => (b === score ? { ...score, parts: [touched, ...score.parts.slice(1)] } : b)),
    };
    for (const names of ['international', 'italian'] as const) {
      const before = displayedDocument(doc, names).blocks.find((b): b is ScoreBlock => b.type === 'score');
      const now = displayedDocument(after, names).blocks.find((b): b is ScoreBlock => b.type === 'score');
      const changed = now?.parts[0]?.measures.flatMap((m, i) => (m === before?.parts[0]?.measures[i] ? [] : [i]));
      expect(changed, names).toEqual([1]);
      expect(now?.measures, names).toBe(before?.measures);
    }
  });
});
