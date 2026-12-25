import { describe, expect, it } from 'vitest';
import { parseDocument, serializeDocument } from '../file/document-file';
import { CATALOG } from '../instruments/catalog';
import { createStartingDocument, STARTING_POINTS } from './starting-points';

const words = { guitar: { name: 'Chitarra', shortName: 'Ch.' }, verse: 'Strofa' };
const piano = [{ entry: CATALOG.piano, name: 'Pianoforte', shortName: 'Pf.' }];

describe('DOC-1: five starting points', () => {
  it.each(STARTING_POINTS)('%s gives a valid document that saves and opens again', (start) => {
    const doc = createStartingDocument(start, words, piano);
    const again = parseDocument(serializeDocument(doc));
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.doc).toEqual(doc);
    // The choice decides only the blocks: page and title fields are the same for all.
    expect(doc.meta).toEqual({ title: '', subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '' });
    expect(doc.page).toEqual(createStartingDocument('empty', words).page);
  });

  it('decides the first blocks', () => {
    const blocks = (start: (typeof STARTING_POINTS)[number]) =>
      createStartingDocument(start, words, piano).blocks.map((b) => b.type);
    expect(blocks('score')).toEqual(['score']);
    expect(blocks('tablature')).toEqual(['score']);
    expect(blocks('chords')).toEqual(['diagrams', 'progression']);
    expect(blocks('song')).toEqual(['lyrics']);
    expect(blocks('empty')).toEqual([]);
  });

  it('a tablature is a six-string guitar, tablature only with its rhythm, 4/4, four measures', () => {
    const doc = createStartingDocument('tablature', words);
    const block = doc.blocks[0];
    if (block?.type !== 'score') throw new Error('no score');
    expect(block.measures).toHaveLength(4);
    expect(block.measures[0]?.time).toEqual({ beats: 4, beatType: 4 });
    expect(block.parts.map((p) => [p.name, p.view, p.showTabRhythm])).toEqual([['Chitarra', 'tab', true]]);
    expect(doc.instruments[0]?.fretted?.tuning).toHaveLength(6);
  });

  it('a song has a verse with an empty line and its diagrams on top', () => {
    const block = createStartingDocument('song', words).blocks[0];
    if (block?.type !== 'lyrics') throw new Error('no song');
    expect(block.showDiagrams).toBe(true);
    expect(block.sections.map((s) => [s.label, s.lines.map((l) => l.text)])).toEqual([['Strofa', ['']]]);
  });

  it('a score needs its instruments', () => {
    expect(() => createStartingDocument('score', words)).toThrow(RangeError);
  });
});
