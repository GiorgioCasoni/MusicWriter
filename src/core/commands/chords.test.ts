import { describe, expect, it } from 'vitest';
import { libraryPositions, type ShapeDraft } from '../chords/library';
import type { DiagramsBlock, MusicDocument, ProgressionBlock } from '../model/schema';
import { emptyDocument, GUITAR, loadExample, Session } from '../testing';
import { addBlock, removeBlock } from './blocks';
import {
  addDiagram,
  editShape,
  insertProgressionMeasures,
  moveDiagram,
  moveProgressionMeasure,
  newDiagramsBlock,
  newProgressionBlock,
  readMeasureText,
  removeDiagram,
  removeProgressionMeasures,
  setDiagram,
  setEventChord,
  setLyricsChord,
  setProgressionChords,
  setProgressionMeasure,
  setProgressionTime,
  shapeUses,
  splitBeats,
} from './chords';
import { insertEvent } from './events';
import { addChordAnchor } from './lyrics';

const TUNING = GUITAR.fretted?.tuning ?? [];
const draft = (symbol: string, index = 0): ShapeDraft => {
  const shape = libraryPositions(symbol, { kind: 'fretted', tuning: TUNING })[index];
  if (!shape) throw new Error(`no ${symbol}`);
  return shape;
};

function withBlocks(): Session {
  const s = new Session(emptyDocument());
  let n = 0;
  s.apply(addBlock, { block: newDiagramsBlock('D') });
  s.apply(addBlock, { block: newProgressionBlock('R', () => `x${String((n += 1))}`) });
  return s;
}
const diagrams = (doc: MusicDocument): DiagramsBlock => {
  const block = doc.blocks.find((b) => b.type === 'diagrams');
  if (block?.type !== 'diagrams') throw new Error('no diagrams');
  return block;
};
const progression = (doc: MusicDocument): ProgressionBlock => {
  const block = doc.blocks.find((b) => b.type === 'progression');
  if (block?.type !== 'progression') throw new Error('no progression');
  return block;
};

describe('shapes', () => {
  it('an identical shape is stored once, and removed when nothing uses it', () => {
    const s = withBlocks();
    const blockId = diagrams(s.doc).id;
    s.apply(addDiagram, { blockId, shape: { draft: draft('Am7') } });
    s.apply(addDiagram, { blockId, shape: { draft: draft('Am7') }, caption: 'again' });
    expect(s.doc.shapes).toHaveLength(1);
    const [first, second] = diagrams(s.doc).items;
    expect(first?.shapeId).toBe(second?.shapeId);
    expect(second?.caption).toBe('again');
    if (!first || !second) throw new Error('items');
    s.apply(removeDiagram, { blockId, itemId: first.id });
    expect(s.doc.shapes).toHaveLength(1);
    s.apply(removeDiagram, { blockId, itemId: second.id });
    expect(s.doc.shapes).toHaveLength(0);
  });

  it('correcting a shape changes it wherever it is used', () => {
    const s = withBlocks();
    const blockId = diagrams(s.doc).id;
    s.apply(addDiagram, { blockId, shape: { draft: draft('Am7') } });
    const shapeId = diagrams(s.doc).items[0]?.shapeId ?? '';
    s.apply(setEventChord, { eventId: 'm1g', chord: { symbol: 'Am7', shape: { shapeId }, showDiagram: true } });
    expect(shapeUses(s.doc, shapeId)).toBe(2);
    const other = draft('Am7', 1);
    s.apply(editShape, { shapeId, draft: other });
    expect(s.doc.shapes).toEqual([{ ...other, id: shapeId }]);
  });

  it('a shape that breaks the rules is refused before it enters the document', () => {
    const s = withBlocks();
    const blockId = diagrams(s.doc).id;
    const bad = { ...draft('Am7'), frets: [9, 1, 0, 2, 0, 'x'] } as ShapeDraft;
    expect(s.attempt(addDiagram, { blockId, shape: { draft: bad } })?.code).toBe('invalidArguments');
    const barre = { ...draft('Am7'), barres: [{ fret: 1, firstString: 3, lastString: 3 }] } as ShapeDraft;
    expect(s.attempt(addDiagram, { blockId, shape: { draft: barre } })?.code).toBe('invalidArguments');
    expect(s.attempt(addDiagram, { blockId, shape: { shapeId: 'nope' } })?.code).toBe('unknownShape');
    expect(s.attempt(editShape, { shapeId: 'nope', draft: draft('C') })?.code).toBe('unknownShape');
    const keys: ShapeDraft = {
      kind: 'keyboard',
      symbol: 'C',
      notes: [{ step: 'C', alter: 0, octave: 6 }],
      firstOctave: 4,
      octaves: 1,
    };
    expect(s.attempt(addDiagram, { blockId, shape: { draft: keys } })?.code).toBe('invalidArguments');
  });
});

describe('NOT-17: chord symbols above the staff, with or without diagram', () => {
  it('a symbol alone, then with its diagram, then removed', () => {
    const s = new Session(emptyDocument());
    s.apply(setEventChord, { eventId: 'm1g', chord: { symbol: ' Lam7 ', showDiagram: false } });
    expect(s.voice('G', 0).events[0]?.chord).toEqual({ symbol: 'Lam7', showDiagram: false });
    s.apply(setEventChord, {
      eventId: 'm1g',
      chord: { symbol: 'Lam7', shape: { draft: draft('Lam7') }, showDiagram: true },
    });
    const chord = s.voice('G', 0).events[0]?.chord;
    expect(chord?.showDiagram).toBe(true);
    expect(s.doc.shapes.map((x) => x.id)).toEqual([chord?.shapeId]);
    s.apply(setEventChord, { eventId: 'm1g', chord: null });
    expect(s.voice('G', 0).events[0]?.chord).toBeUndefined();
    expect(s.doc.shapes).toEqual([]);
  });

  it('a symbol may sit on a note or on a rest; an empty symbol or a diagram without shape is refused', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, {
      blockId: 'S',
      partId: 'P',
      rowId: 'rt',
      voiceIndex: 0,
      measureId: 'm1',
      onset: [0, 1],
      duration: { base: 4, dots: 0 },
      content: { type: 'notes', notes: [{ pitch: { step: 'C', alter: 0, octave: 4 } }] },
    });
    const eventId = s.voice('P', 0).events[0]?.id ?? '';
    s.apply(setEventChord, { eventId, chord: { symbol: 'C', showDiagram: false } });
    expect(s.attempt(setEventChord, { eventId, chord: { symbol: '  ', showDiagram: false } })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(setEventChord, { eventId, chord: { symbol: 'C', showDiagram: true } })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(setEventChord, { eventId: 'nope', chord: null })?.code).toBe('notFound');
  });

  it('a symbol that the app does not recognise is kept as typed', () => {
    const s = new Session(emptyDocument());
    s.apply(setEventChord, { eventId: 'm1g', chord: { symbol: 'C7(b9,#11)', showDiagram: false } });
    expect(s.voice('G', 0).events[0]?.chord?.symbol).toBe('C7(b9,#11)');
  });
});

describe('CHD-8: diagrams block', () => {
  it('add, caption, change the shape of one diagram only, move, remove', () => {
    const s = withBlocks();
    const blockId = diagrams(s.doc).id;
    s.apply(addDiagram, { blockId, shape: { draft: draft('C') } });
    s.apply(addDiagram, { blockId, shape: { draft: draft('G') }, index: 0 });
    expect(diagrams(s.doc).items.map((i) => s.doc.shapes.find((x) => x.id === i.shapeId)?.symbol)).toEqual(['G', 'C']);
    const [g, c] = diagrams(s.doc).items;
    if (!g || !c) throw new Error('items');
    s.apply(setDiagram, { blockId, itemId: g.id, caption: ' Strofa ' });
    expect(diagrams(s.doc).items[0]?.caption).toBe('Strofa');
    s.apply(setDiagram, { blockId, itemId: g.id, caption: '' });
    expect(diagrams(s.doc).items[0]).not.toHaveProperty('caption');
    s.apply(setDiagram, { blockId, itemId: g.id, shape: { draft: draft('G', 1) } });
    expect(s.doc.shapes).toHaveLength(2);
    s.apply(moveDiagram, { blockId, itemId: g.id, index: 1 });
    expect(diagrams(s.doc).items.map((i) => i.id)).toEqual([c.id, g.id]);
    expect(s.attempt(moveDiagram, { blockId, itemId: g.id, index: 2 })?.code).toBe('invalidArguments');
    expect(s.attempt(addDiagram, { blockId, shape: { draft: draft('C') }, index: 5 })?.code).toBe('invalidArguments');
    expect(s.attempt(removeDiagram, { blockId, itemId: 'nope' })?.code).toBe('notFound');
    expect(s.attempt(removeDiagram, { blockId: 'S', itemId: g.id })?.code).toBe('notFound');
  });

  it('removing the block removes the shapes it alone used', () => {
    const s = withBlocks();
    const blockId = diagrams(s.doc).id;
    s.apply(addDiagram, { blockId, shape: { draft: draft('C') } });
    s.apply(removeBlock, { blockId });
    expect(s.doc.shapes).toEqual([]);
  });
});

describe('CHD-9: progression block', () => {
  it('chords typed in a measure share its beats: 2 + 2, 2 + 1 + 1', () => {
    expect(splitBeats(1, 4)).toEqual([4]);
    expect(splitBeats(2, 4)).toEqual([2, 2]);
    expect(splitBeats(3, 4)).toEqual([2, 1, 1]);
    expect(splitBeats(2, 3)).toEqual([2, 1]);
    expect(splitBeats(5, 4)).toBeUndefined();
    expect(readMeasureText(' D7  G7 ')).toEqual(['D7', 'G7']);
    expect(readMeasureText('N.C. Am')).toEqual([null, 'Am']);
    expect(readMeasureText('nc')).toEqual([null]);
    expect(readMeasureText('')).toEqual([null]);
  });

  it('chords, N.C., ids kept for the same place, shapes kept only for the same symbol', () => {
    const s = withBlocks();
    const block = progression(s.doc);
    const measureId = block.measures[0]?.id ?? '';
    const oldId = block.measures[0]?.chords[0]?.id;
    s.apply(setProgressionChords, {
      blockId: block.id,
      measureId,
      chords: [
        { symbol: 'Am7', beats: 2, shape: { draft: draft('Am7') } },
        { symbol: 'D7', beats: 2 },
      ],
    });
    let chords = progression(s.doc).measures[0]?.chords ?? [];
    expect(chords.map((c) => [c.symbol, c.beats])).toEqual([
      ['Am7', 2],
      ['D7', 2],
    ]);
    expect(chords[0]?.id).toBe(oldId);
    expect(chords[0]?.shapeId).toBeDefined();
    s.apply(setProgressionChords, {
      blockId: block.id,
      measureId,
      chords: [
        { symbol: 'Am7', beats: 1 },
        { symbol: null, beats: 3 },
      ],
    });
    chords = progression(s.doc).measures[0]?.chords ?? [];
    expect(chords[0]?.shapeId).toBeDefined();
    s.apply(setProgressionChords, {
      blockId: block.id,
      measureId,
      chords: [
        { symbol: 'Am7', beats: 1, shape: null },
        { symbol: null, beats: 3 },
      ],
    });
    expect(progression(s.doc).measures[0]?.chords[0]?.shapeId).toBeUndefined();
    s.apply(setProgressionChords, { blockId: block.id, measureId, chords: [{ symbol: 'Am', beats: 4 }] });
    expect(progression(s.doc).measures[0]?.chords[0]?.shapeId).toBeUndefined();
    expect(s.doc.shapes).toEqual([]);
    expect(
      s.attempt(setProgressionChords, { blockId: block.id, measureId, chords: [{ symbol: 'C', beats: 3 }] })?.code,
    ).toBe('measureLengthMismatch');
    expect(s.attempt(setProgressionChords, { blockId: block.id, measureId, chords: [] })?.code).toBe(
      'invalidArguments',
    );
    expect(
      s.attempt(setProgressionChords, {
        blockId: block.id,
        measureId,
        chords: [{ symbol: null, beats: 4, shape: { draft: draft('C') } }],
      })?.code,
    ).toBe('invalidArguments');
  });

  it('measures: insert, move, remove (one always stays), labels and repeats', () => {
    const s = withBlocks();
    const blockId = progression(s.doc).id;
    s.apply(insertProgressionMeasures, { blockId, index: 4, count: 2 });
    expect(progression(s.doc).measures).toHaveLength(6);
    expect(progression(s.doc).measures[5]?.chords).toEqual([expect.objectContaining({ symbol: null, beats: 4 })]);
    const ids = progression(s.doc).measures.map((m) => m.id);
    s.apply(moveProgressionMeasure, { blockId, measureId: ids[0] ?? '', index: 5 });
    expect(progression(s.doc).measures.at(-1)?.id).toBe(ids[0]);
    s.apply(removeProgressionMeasures, { blockId, measureIds: ids.slice(0, 2) });
    expect(progression(s.doc).measures).toHaveLength(4);
    expect(s.attempt(removeProgressionMeasures, { blockId, measureIds: ids.slice(2) })?.code).toBe('lastMeasure');
    expect(s.attempt(removeProgressionMeasures, { blockId, measureIds: ['nope'] })?.code).toBe('notFound');
    const measureId = ids[2] ?? '';
    s.apply(setProgressionMeasure, { blockId, measureId, label: ' A ', repeatStart: true, repeatEnd: { times: 3 } });
    expect(progression(s.doc).measures[0]).toMatchObject({ label: 'A', repeatStart: true, repeatEnd: { times: 3 } });
    s.apply(setProgressionMeasure, { blockId, measureId, label: null, repeatStart: false, repeatEnd: null });
    expect(Object.keys(progression(s.doc).measures[0] ?? {})).toEqual(['id', 'chords']);
    expect(s.attempt(setProgressionMeasure, { blockId, measureId, repeatEnd: { times: 1 } })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(insertProgressionMeasures, { blockId, index: 9, count: 1 })?.code).toBe('invalidArguments');
  });

  it('changing the time: the last chord of each measure takes the difference; a chord that would not fit stops it', () => {
    const s = withBlocks();
    const block = progression(s.doc);
    const measureId = block.measures[0]?.id ?? '';
    s.apply(setProgressionChords, {
      blockId: block.id,
      measureId,
      chords: [
        { symbol: 'C', beats: 2 },
        { symbol: 'G', beats: 2 },
      ],
    });
    s.apply(setProgressionTime, { blockId: block.id, beats: 3, beatType: 4 });
    expect(progression(s.doc).measures[0]?.chords.map((c) => c.beats)).toEqual([2, 1]);
    expect(progression(s.doc).measures[1]?.chords.map((c) => c.beats)).toEqual([3]);
    expect(s.attempt(setProgressionTime, { blockId: block.id, beats: 2, beatType: 4 })?.code).toBe(
      'progressionChordsLost',
    );
    s.apply(setProgressionTime, { blockId: block.id, beats: 6, beatType: 8 });
    expect(progression(s.doc).time).toEqual({ beats: 6, beatType: 8 });
    expect(progression(s.doc).measures[0]?.chords.map((c) => c.beats)).toEqual([2, 4]);
  });

  it('example 01: its progression keeps working', () => {
    const s = new Session(loadExample('01-documento-misto.mwr'));
    const block = progression(s.doc);
    s.apply(setProgressionChords, {
      blockId: block.id,
      measureId: 'pm24',
      chords: readMeasureText('D7 G7 C').map((symbol, i) => ({ symbol, beats: splitBeats(3, 4)?.[i] ?? 1 })),
    });
    expect(progression(s.doc).measures[1]?.chords.map((c) => c.symbol)).toEqual(['D7', 'G7', 'C']);
  });
});

describe('the diagram of a chord over lyrics (LYR-9)', () => {
  it('a diagram chosen for one chord goes to every chord of the block with the same symbol', () => {
    const s = new Session(emptyDocument());
    s.apply(addChordAnchor, { blockId: 'L', lineId: 'line', at: 0, symbol: 'Am' });
    s.apply(addChordAnchor, { blockId: 'L', lineId: 'line', at: 9, symbol: 'D' });
    const chords = () => {
      const block = s.doc.blocks.find((b) => b.id === 'L');
      return block?.type === 'lyrics' ? block.sections.flatMap((x) => x.lines.flatMap((l) => l.chords)) : [];
    };
    s.apply(setLyricsChord, {
      blockId: 'L',
      chordId: 'cD',
      symbol: 'D',
      shape: { draft: draft('D') },
      everywhere: true,
    });
    const ds = chords().filter((c) => c.symbol === 'D');
    expect(ds).toHaveLength(2);
    expect(new Set(ds.map((c) => c.shapeId)).size).toBe(1);
    expect(ds[0]?.shapeId).toBeDefined();
    expect(chords().find((c) => c.symbol === 'Am')?.shapeId).toBeUndefined();
    // Only this one: the symbol changes and the diagram goes, the other D keeps its diagram.
    s.apply(setLyricsChord, { blockId: 'L', chordId: 'cD', symbol: 'Dm', shape: null, everywhere: false });
    expect(chords().map((c) => [c.symbol, c.shapeId !== undefined])).toEqual([
      ['Am', false],
      ['Dm', false],
      ['D', true],
    ]);
    expect(
      s.attempt(setLyricsChord, { blockId: 'L', chordId: 'cD', symbol: ' ', shape: null, everywhere: false }),
    ).toMatchObject({
      code: 'invalidArguments',
    });
    expect(
      s.attempt(setLyricsChord, { blockId: 'X', chordId: 'cD', symbol: 'D', shape: null, everywhere: false }),
    ).toMatchObject({
      code: 'notFound',
    });
  });
});
