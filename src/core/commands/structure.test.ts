import { describe, expect, it } from 'vitest';
import { checkDocument } from '../model/invariants';
import type { Block } from '../model/schema';
import { emptyDocument, GUITAR, notation, Session } from '../testing';
import { CATALOG } from '../instruments/catalog';
import {
  addBlock,
  addScoreBlock,
  duplicateBlock,
  moveBlock,
  removeBlock,
  setBlockProperties,
  setMeta,
  setPage,
} from './blocks';
import { insertEvent } from './events';
import {
  addGroup,
  addPart,
  addSpan,
  addVoice,
  movePart,
  removeGroup,
  removePart,
  removeSpan,
  removeVoice,
  setClefChange,
  setPartProperties,
  setSpanSide,
} from './structure';

const row = { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt' };
const C4 = { step: 'C', alter: 0, octave: 4 } as const;
const quarter = { base: 4, dots: 0 } as const;

function twoNotes(partId = 'P', rowId = 'rt'): Session {
  const s = new Session(emptyDocument());
  for (const onset of [
    [0, 1],
    [1, 4],
  ] as const) {
    s.apply(insertEvent, {
      blockId: 'S',
      partId,
      measureId: 'm1',
      rowId,
      voiceIndex: 0,
      onset: [onset[0], onset[1]],
      duration: quarter,
      content: { type: 'notes', notes: partId === 'G' ? [{ string: 3, fret: onset[0] * 2 }] : [{ pitch: C4 }] },
    });
  }
  return s;
}
const ids = (s: Session, partId = 'P') => s.voice(partId, 0).events.map((e) => e.id);

describe('voices', () => {
  it('adds voices of spaces up to four, and removes them with their content', () => {
    const s = new Session(emptyDocument());
    s.apply(addVoice, row);
    expect(notation(s.voice('P', 0, 0, 1))).toBe('s2 s2');
    s.apply(addVoice, row);
    s.apply(addVoice, row);
    expect(s.attempt(addVoice, row)?.code).toBe('tooManyVoices');
    s.apply(insertEvent, {
      ...row,
      voiceIndex: 1,
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ pitch: C4 }] },
    });
    expect(notation(s.voice('P', 0, 0, 1))).toBe('4 s4 s2');
    s.apply(removeVoice, { ...row, voiceIndex: 1 });
    expect(s.score().parts[0]?.measures[0]?.rows[0]?.voices).toHaveLength(3);
    expect(s.attempt(removeVoice, { ...row, voiceIndex: 0 })?.code).toBe('firstVoice');
  });

  it('a clef change on a removed voice moves to voice 1', () => {
    const s = new Session(emptyDocument());
    s.apply(addVoice, row);
    const second = s.voice('P', 0, 0, 1).events[1]?.id ?? '';
    s.apply(setClefChange, { eventId: second, clef: 'alto' });
    s.apply(removeVoice, { ...row, voiceIndex: 1 });
    const only = s.voice('P', 0).events[0]?.id;
    expect(s.score().parts[0]?.measures[0]?.rows[0]?.clefChanges).toEqual([{ beforeEventId: only, clef: 'alto' }]);
    s.apply(setClefChange, { eventId: only ?? '', clef: null });
    expect(s.score().parts[0]?.measures[0]?.rows[0]?.clefChanges).toEqual([]);
  });
});

describe('spans (rule 4)', () => {
  it('go forwards inside one part, and disappear with an end', () => {
    const s = twoNotes();
    const [a, b] = ids(s);
    const span = { blockId: 'S', kind: 'slur' as const, side: 'auto' as const };
    expect(s.attempt(addSpan, { ...span, fromEventId: b ?? '', toEventId: a ?? '' })?.code).toBe('spanBackwards');
    const other = s.voice('G', 0).events[0]?.id ?? '';
    expect(s.attempt(addSpan, { ...span, fromEventId: a ?? '', toEventId: other })?.code).toBe('differentParts');
    s.apply(addSpan, { ...span, fromEventId: a ?? '', toEventId: b ?? '' });
    const id = s.score().spans[0]?.id ?? '';
    s.apply(setSpanSide, { blockId: 'S', spanId: id, side: 'below' });
    expect(s.score().spans[0]?.side).toBe('below');
    s.apply(insertEvent, {
      ...row,
      voiceIndex: 0,
      onset: [1, 4],
      duration: { base: 2, dots: 0 },
      content: { type: 'rest' },
    });
    expect(s.score().spans).toEqual([]);
    expect(s.attempt(removeSpan, { blockId: 'S', spanId: id })?.code).toBe('notFound');
  });

  it('hammer-ons link two notes on the same string', () => {
    const s = twoNotes('G', 'rg');
    const [a, b] = s.voice('G', 0).events;
    const base = {
      blockId: 'S',
      kind: 'hammerPull' as const,
      side: 'auto' as const,
      fromEventId: a?.id ?? '',
      toEventId: b?.id ?? '',
    };
    s.apply(addSpan, { ...base, fromNoteId: a?.notes[0]?.id ?? '', toNoteId: b?.notes[0]?.id ?? '' });
    expect(s.score().spans).toHaveLength(1);
    expect(s.attempt(addSpan, base)?.code).toBe('invalidArguments');
    s.apply(removeSpan, { blockId: 'S', spanId: s.score().spans[0]?.id ?? '' });
  });
});

describe('parts and groups', () => {
  it('adds a part with an existing or a new instrument', () => {
    const s = new Session(emptyDocument());
    s.apply(addPart, {
      blockId: 'S',
      instrument: { id: 'pno' },
      name: 'Piano 2',
      shortName: '',
      view: 'staff',
      clefs: ['treble'],
      index: 0,
    });
    expect(s.score().parts[0]?.name).toBe('Piano 2');
    const bass = {
      name: 'Bass',
      shortName: 'B.',
      kind: 'fretted' as const,
      midiProgram: 33,
      writtenToSounding: GUITAR.writtenToSounding,
      fretted: { tuning: [43, 38, 33, 28], frets: 20, capo: 0 },
    };
    s.apply(addPart, {
      blockId: 'S',
      instrument: { definition: bass },
      name: 'Bass',
      shortName: 'B.',
      view: 'tab',
      clefs: ['bass'],
    });
    expect(s.doc.instruments).toHaveLength(4);
    expect(
      s.attempt(addPart, {
        blockId: 'S',
        instrument: { id: 'pno' },
        name: 'x',
        shortName: '',
        view: 'tab',
        clefs: ['treble'],
      })?.code,
    ).toBe('notFretted');
    expect(
      s.attempt(addPart, {
        blockId: 'S',
        instrument: { id: 'gtr' },
        name: 'x',
        shortName: '',
        view: 'tab',
        clefs: ['treble', 'bass'],
      })?.code,
    ).toBe('tabNeedsOneStaff');
    expect(checkDocument(s.doc)).toEqual([]);
  });

  it('groups follow parts that move or disappear', () => {
    const s = new Session(emptyDocument());
    s.apply(addPart, {
      blockId: 'S',
      instrument: { id: 'pno' },
      name: 'Piano 2',
      shortName: '',
      view: 'staff',
      clefs: ['treble'],
    });
    const third = s.score().parts[2]?.id ?? '';
    s.apply(addGroup, { blockId: 'S', firstPartId: 'P', lastPartId: third, symbol: 'bracket' });
    expect(s.attempt(addGroup, { blockId: 'S', firstPartId: third, lastPartId: 'P', symbol: 'brace' })?.code).toBe(
      'invalidArguments',
    );
    s.apply(removePart, { blockId: 'S', partId: 'P' });
    expect(s.score().groups).toEqual([{ firstPartId: 'G', lastPartId: third, symbol: 'bracket' }]);
    s.apply(movePart, { blockId: 'S', partId: 'G', index: 1 });
    expect(s.score().groups).toEqual([]);
    s.apply(addGroup, { blockId: 'S', firstPartId: third, lastPartId: 'G', symbol: 'brace' });
    s.apply(removeGroup, { blockId: 'S', index: 0 });
    s.apply(removePart, { blockId: 'S', partId: 'G' });
    expect(s.attempt(removePart, { blockId: 'S', partId: third })?.code).toBe('lastPart');
  });

  it('part properties: tablature only for fretted single-staff parts', () => {
    const s = new Session(emptyDocument());
    s.apply(setPartProperties, {
      blockId: 'S',
      partId: 'G',
      properties: { view: 'tab', showTabRhythm: true, name: 'Chitarra' },
    });
    expect(s.score().parts[1]).toMatchObject({ view: 'tab', showTabRhythm: true, name: 'Chitarra' });
    expect(s.attempt(setPartProperties, { blockId: 'S', partId: 'P', properties: { view: 'tab' } })?.code).toBe(
      'notFretted',
    );
    s.apply(setPartProperties, { blockId: 'S', partId: 'P', properties: { visible: false } });
  });
});

describe('blocks and document', () => {
  const text: Block = { id: 'x', type: 'text', style: 'heading', align: 'center', text: 'Title' };
  it('adds, moves, duplicates and removes blocks with new ids', () => {
    const s = twoNotes();
    s.apply(addBlock, { block: text, index: 0 });
    expect(s.doc.blocks[0]).toMatchObject({ type: 'text', text: 'Title' });
    expect(s.doc.blocks[0]?.id).not.toBe('x');
    s.apply(moveBlock, { blockId: s.doc.blocks[0]?.id ?? '', index: 2 });
    expect(s.doc.blocks.map((b) => b.type)).toEqual(['score', 'lyrics', 'text']);
    const [a, b] = ids(s);
    s.apply(addSpan, { blockId: 'S', kind: 'slur', side: 'auto', fromEventId: a ?? '', toEventId: b ?? '' });
    s.apply(duplicateBlock, { blockId: 'S' });
    const copy = s.doc.blocks[1];
    if (copy?.type !== 'score') throw new Error('no copy');
    const copied = copy.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events.map((e) => e.id) ?? [];
    expect(copy.spans[0]).toMatchObject({ fromEventId: copied[0], toEventId: copied[1] });
    expect(checkDocument(s.doc)).toEqual([]);
    s.apply(removeBlock, { blockId: copy.id });
    expect(s.doc.blocks).toHaveLength(3);
  });

  it('DOC-2: a new score block brings its own instruments, with new ids', () => {
    const s = new Session(emptyDocument());
    const before = s.doc.instruments.length;
    const parts = [{ entry: CATALOG.piano, name: 'Pianoforte', shortName: 'Pf.' }];
    s.apply(addScoreBlock, { parts, index: 0 });
    s.apply(addScoreBlock, { parts });
    expect(s.doc.blocks.map((b) => b.type)).toEqual(['score', 'score', 'lyrics', 'score']);
    expect(s.doc.instruments).toHaveLength(before + 2);
    const first = s.doc.blocks[0];
    const last = s.doc.blocks.at(-1);
    if (first?.type !== 'score' || last?.type !== 'score') throw new Error('no score');
    expect(first.parts[0]?.instrumentId).not.toBe(last.parts[0]?.instrumentId);
    expect(first.measures).toHaveLength(4);
    expect(checkDocument(s.doc)).toEqual([]);
    expect(s.attempt(addScoreBlock, { parts: [] })?.code).toBe('invalidArguments');
  });

  it('refuses blocks that are invalid or refer to missing shapes', () => {
    const s = new Session(emptyDocument());
    expect(s.attempt(addBlock, { block: { ...text, align: 'justify' } as unknown as Block })?.code).toBe(
      'invalidArguments',
    );
    const diagrams: Block = {
      id: 'd',
      type: 'diagrams',
      perRow: 4,
      size: 'small',
      orientation: 'vertical',
      showFingers: false,
      items: [{ id: 'i', shapeId: 'none' }],
    };
    expect(s.attempt(addBlock, { block: diagrams })?.code).toBe('unknownShape');
    expect(s.attempt(addBlock, { block: text, index: 7 })?.code).toBe('invalidArguments');
  });

  it('sets block properties, metadata and page within the schema', () => {
    const s = new Session(emptyDocument());
    s.apply(setBlockProperties, { blockId: 'L', properties: { columns: 2 } });
    expect(s.attempt(setBlockProperties, { blockId: 'L', properties: { columns: 3 } })?.code).toBe('invalidArguments');
    expect(s.attempt(setBlockProperties, { blockId: 'L', properties: { type: 'text' } })?.code).toBe(
      'invalidArguments',
    );
    s.apply(setMeta, { meta: { title: 'Song', composer: 'Giorgio' } });
    expect(s.doc.meta).toMatchObject({ title: 'Song', composer: 'Giorgio', subtitle: '' });
    s.apply(setPage, { page: { size: 'A5', staffSizeMm: 6 } });
    expect(s.attempt(setPage, { page: { staffSizeMm: 50 } })?.code).toBe('invalidArguments');
    expect(s.attempt(setMeta, { meta: { title: 3 as unknown as string } })?.code).toBe('invalidArguments');
  });
});
