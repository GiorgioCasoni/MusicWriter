/** Rare paths: clef changes that follow their place in time, spans broken by edits, tiny values. */
import { newDiagramsBlock } from './chords';
import { describe, expect, it } from 'vitest';
import { restDurations } from '../model/time';
import { emptyDocument, Session } from '../testing';
import { insertEvent } from './events';
import { setChordAnchor } from './lyrics';
import { setStringFret } from './notes';
import { addSpan, setClefChange } from './structure';

const C4 = { step: 'C', alter: 0, octave: 4 } as const;
const quarter = { base: 4, dots: 0 } as const;
const address = { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt', voiceIndex: 0 };
const notes = { type: 'notes' as const, notes: [{ pitch: C4 }] };
const clefs = (s: Session) => s.score().parts[0]?.measures[0]?.rows[0]?.clefChanges;

describe('clef changes follow their place in time', () => {
  it('a clef before an event that an insertion removes moves to the event now there', () => {
    const s = new Session(emptyDocument());
    s.apply(setClefChange, { eventId: 'm1t', clef: 'bass' });
    s.apply(insertEvent, { ...address, onset: [0, 1], duration: quarter, content: notes });
    const first = s.voice('P', 0).events[0]?.id;
    expect(clefs(s)).toEqual([{ beforeEventId: first, clef: 'bass' }]);
    s.apply(insertEvent, { ...address, onset: [1, 4], duration: quarter, content: notes });
    const second = s.voice('P', 0).events[1]?.id ?? '';
    s.apply(setClefChange, { eventId: second, clef: 'alto' });
    s.apply(insertEvent, { ...address, onset: [0, 1], duration: { base: 1, dots: 0 }, content: notes });
    // Both clef changes now land on the whole note: the later one wins.
    const whole = s.voice('P', 0).events[0]?.id;
    expect(clefs(s)).toEqual([{ beforeEventId: whole, clef: 'alto' }]);
  });
});

describe('spans broken by edits disappear (rule 4)', () => {
  it('a hammer-on whose notes end up on different strings', () => {
    const s = new Session(emptyDocument());
    const guitar = { ...address, partId: 'G', rowId: 'rg' };
    s.apply(insertEvent, {
      ...guitar,
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ string: 3, fret: 2 }] },
    });
    s.apply(insertEvent, {
      ...guitar,
      onset: [1, 4],
      duration: quarter,
      content: { type: 'notes', notes: [{ string: 3, fret: 4 }] },
    });
    const [a, b] = s.voice('G', 0).events;
    s.apply(addSpan, {
      blockId: 'S',
      kind: 'slide',
      side: 'auto',
      fromEventId: a?.id ?? '',
      toEventId: b?.id ?? '',
      fromNoteId: a?.notes[0]?.id ?? '',
      toNoteId: b?.notes[0]?.id ?? '',
    });
    s.apply(addSpan, { blockId: 'S', kind: 'letRing', side: 'auto', fromEventId: a?.id ?? '', toEventId: b?.id ?? '' });
    s.apply(setStringFret, { noteId: b?.notes[0]?.id ?? '', string: 2, fret: 0 });
    expect(s.score().spans.map((x) => x.kind)).toEqual(['letRing']);
  });
});

describe('chord anchors', () => {
  it('take a shape that exists, and refuse unknown lines', () => {
    const s = new Session(emptyDocument());
    s.apply((doc) => {
      doc.shapes.push({
        id: 'shD',
        kind: 'fretted',
        symbol: 'D',
        tuning: [64, 59, 55, 50, 45, 40],
        frets: [2, 3, 2, 0, 'x', 'x'],
        firstFret: 1,
        visibleFrets: 4,
        barres: [],
      });
      // A shape that nothing uses is removed after every command: a diagram keeps it.
      doc.blocks.push({ ...newDiagramsBlock('Dg'), items: [{ id: 'iD', shapeId: 'shD' }] });
      return undefined;
    }, {});
    s.apply(setChordAnchor, { blockId: 'L', chordId: 'cD', symbol: 'D', shapeId: 'shD' });
    expect(s.attempt(setChordAnchor, { blockId: 'L', chordId: 'cD', symbol: '', shapeId: null })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(setChordAnchor, { blockId: 'L', chordId: 'none', symbol: 'D', shapeId: null })?.code).toBe(
      'notFound',
    );
  });
});

describe('time', () => {
  it('values below an aligned sign still find the fewest signs', () => {
    expect(restDurations([1, 64], [5, 128])).toEqual([{ base: 64, dots: 1 }]);
    expect(restDurations([0, 1], [5, 128])).toHaveLength(2);
  });
});
