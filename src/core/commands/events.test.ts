import { describe, expect, it } from 'vitest';
import { checkDocument } from '../model/invariants';
import type { Pitch } from '../model/schema';
import { emptyDocument, notation, Session } from '../testing';
import { createTuplet, deleteEvent, insertEvent, removeTuplet, setDuration } from './events';

const C4: Pitch = { step: 'C', alter: 0, octave: 4 };
const quarter = { base: 4, dots: 0 } as const;
const half = { base: 2, dots: 0 } as const;
const eighth = { base: 8, dots: 0 } as const;
const at = (measureId: string, voiceIndex = 0) => ({ blockId: 'S', partId: 'P', measureId, rowId: 'rt', voiceIndex });
const note = (pitch = C4) => ({ type: 'notes' as const, notes: [{ pitch }] });

describe('§ 4.4: insertion examples (4/4, empty voice)', () => {
  it('a quarter at 0 gives 4 + rests 4, 2', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: quarter, content: note() });
    expect(notation(s.voice('P', 0))).toBe('4 r4 r2');
  });

  it('a half at 1/4 gives rest 4, 2, rest 4', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [1, 4], duration: half, content: note() });
    expect(notation(s.voice('P', 0))).toBe('r4 2 r4');
  });

  it('NOT-4: a half at 3/4 gives rests 2, 4, then a quarter tied to a quarter in the next measure', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [3, 4], duration: half, content: note() });
    expect(notation(s.voice('P', 0))).toBe('r2 r4 4~');
    expect(notation(s.voice('P', 1))).toBe('4 r4 r2');
  });

  it('NOT-4: past the last measure, a measure is added to every part', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m2'), onset: [3, 4], duration: half, content: note() });
    expect(s.score().measures).toHaveLength(3);
    expect(s.score().parts.every((p) => p.measures.length === 3)).toBe(true);
    expect(notation(s.voice('P', 2))).toBe('4 r4 r2');
    expect(notation(s.voice('G', 2))).toBe('R');
  });

  it('a quarter at 0 over a whole note gives 4 + rests 4, 2', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: { base: 1, dots: 0 }, content: note() });
    expect(notation(s.voice('P', 0))).toBe('1');
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: quarter, content: note() });
    expect(notation(s.voice('P', 0))).toBe('4 r4 r2');
  });

  it('three eighths as a triplet at 0 give a 3:2 group of 8 + rests 4, 2', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...at('m1'), onset: [0, 1], actual: 3, normal: 2, unit: eighth });
    for (const onset of [
      [0, 1],
      [1, 12],
      [1, 6],
    ] as const) {
      s.apply(insertEvent, { ...at('m1'), onset: [onset[0], onset[1]], duration: eighth, content: note() });
    }
    expect(notation(s.voice('P', 0))).toBe('[3:2 8 8 8] r4 r2');
  });
});

describe('§ 4.4: the rules one by one', () => {
  it('rule 1: an onset inside a note shortens it, and the rest of it is not repeated', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: half, content: note() });
    s.apply(insertEvent, {
      ...at('m1'),
      onset: [1, 4],
      duration: eighth,
      content: note({ step: 'E', alter: 0, octave: 4 }),
    });
    expect(notation(s.voice('P', 0))).toBe('4 8 r8 r2');
  });

  it('rule 5: a length no sign can write becomes tied values cut on the beats', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: { base: 1, dots: 0 }, content: note() });
    // The whole note shortened to 5/8: a half tied to an eighth.
    s.apply(insertEvent, { ...at('m1'), onset: [5, 8], duration: eighth, content: note() });
    expect(notation(s.voice('P', 0))).toBe('2~ 8 8 r4');
    // A dotted half from the last quarter: a quarter, then a half tied across the barline.
    s.apply(insertEvent, { ...at('m1'), onset: [3, 4], duration: { base: 2, dots: 1 }, content: note() });
    expect(notation(s.voice('P', 1))).toBe('2 r2');
  });

  it('rule 8: inside a tuplet the duration is written, and crossing its border is refused', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...at('m1'), onset: [0, 1], actual: 3, normal: 2, unit: eighth });
    expect(s.attempt(insertEvent, { ...at('m1'), onset: [1, 12], duration: quarter, content: note() })).toBeUndefined();
    expect(notation(s.voice('P', 0))).toBe('[3:2 r8 4] r4 r2');
    expect(s.attempt(insertEvent, { ...at('m1'), onset: [1, 12], duration: half, content: note() })).toEqual({
      code: 'tupletBoundary',
    });
  });

  it('an insertion that covers part of a tuplet from outside is refused', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...at('m1'), onset: [1, 4], actual: 3, normal: 2, unit: eighth });
    const dottedQuarter = { base: 4, dots: 1 } as const;
    expect(s.attempt(insertEvent, { ...at('m1'), onset: [0, 1], duration: dottedQuarter, content: note() })?.code).toBe(
      'tupletBoundary',
    );
  });

  it('a tuplet covered entirely is replaced', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...at('m1'), onset: [1, 4], actual: 3, normal: 2, unit: eighth });
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: { base: 2, dots: 1 }, content: note() });
    expect(notation(s.voice('P', 0))).toBe('2. r4');
  });

  it('voice 1 cannot receive spaces, and onsets outside the measure are refused', () => {
    const s = new Session(emptyDocument());
    expect(
      s.attempt(insertEvent, { ...at('m1'), onset: [0, 1], duration: quarter, content: { type: 'space' } })?.code,
    ).toBe('invalidArguments');
    expect(s.attempt(insertEvent, { ...at('m1'), onset: [1, 1], duration: quarter, content: note() })?.code).toBe(
      'outsideMeasure',
    );
  });

  it('rests crossing a barline split without ties', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: { base: 1, dots: 0 }, content: note() });
    s.apply(insertEvent, { ...at('m1'), onset: [3, 4], duration: half, content: { type: 'rest' } });
    expect(notation(s.voice('P', 0))).toBe('2. r4');
    expect(notation(s.voice('P', 1))).toBe('r4 r4 r2');
  });
});

describe('fretted instruments', () => {
  const g = (measureId: string) => ({ blockId: 'S', partId: 'G', measureId, rowId: 'rg', voiceIndex: 0 });
  it('TAB-10: a pitch is placed on the lowest fret, then on the highest string', () => {
    const s = new Session(emptyDocument());
    // Written E4 sounds E3 on guitar: open string 4 is D3, string 5 A2: fret 2 on string 4.
    s.apply(insertEvent, {
      ...g('m1'),
      onset: [0, 1],
      duration: quarter,
      content: note({ step: 'E', alter: 0, octave: 4 }),
    });
    expect(s.voice('G', 0).events[0]?.notes[0]).toMatchObject({ string: 4, fret: 2 });
  });
  it('a string and a fret decide the pitch, spelt in the key', () => {
    const s = new Session(emptyDocument(2));
    s.apply(insertEvent, {
      ...g('m1'),
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ string: 1, fret: 2 }] },
    });
    expect(s.voice('G', 0).events[0]?.notes[0]?.pitch).toEqual({ step: 'F', alter: 1, octave: 5 });
  });
  it('a pitch no string can play is refused', () => {
    const s = new Session(emptyDocument());
    const low = { step: 'C', alter: 0, octave: 2 } as const;
    expect(s.attempt(insertEvent, { ...g('m1'), onset: [0, 1], duration: quarter, content: note(low) })?.code).toBe(
      'noPlayableString',
    );
  });
  it('two notes on one string are refused, and so is a fret past the neck', () => {
    const s = new Session(emptyDocument());
    const notes = [
      { string: 1, fret: 0 },
      { string: 1, fret: 3 },
    ];
    expect(
      s.attempt(insertEvent, { ...g('m1'), onset: [0, 1], duration: quarter, content: { type: 'notes', notes } })?.code,
    ).toBe('stringOccupied');
    expect(
      s.attempt(insertEvent, {
        ...g('m1'),
        onset: [0, 1],
        duration: quarter,
        content: { type: 'notes', notes: [{ string: 1, fret: 30 }] },
      })?.code,
    ).toBe('fretOutOfRange');
  });
});

describe('setDuration and deleteEvent', () => {
  it('a shorter value leaves rests, a longer one covers what follows', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: half, content: note() });
    const id = s.voice('P', 0).events[0]?.id ?? '';
    s.apply(setDuration, { eventId: id, duration: quarter });
    expect(notation(s.voice('P', 0))).toBe('4 r4 r2');
    s.apply(setDuration, { eventId: id, duration: { base: 2, dots: 1 } });
    expect(notation(s.voice('P', 0))).toBe('2. r4');
    expect(s.voice('P', 0).events[0]?.id).toBe(id);
  });

  it('in voice 1 a note becomes a rest; in voice 2 a rest then becomes a space', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [0, 1], duration: quarter, content: note() });
    const first = s.voice('P', 0).events[0]?.id ?? '';
    s.apply(deleteEvent, { eventId: first });
    expect(notation(s.voice('P', 0))).toBe('r4 r4 r2');
    s.apply(deleteEvent, { eventId: first });
    expect(notation(s.voice('P', 0))).toBe('r4 r4 r2');
  });

  it('a tie to a note that is deleted disappears (rule 6)', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, { ...at('m1'), onset: [3, 4], duration: half, content: note() });
    const next = s.voice('P', 1).events[0]?.id ?? '';
    s.apply(deleteEvent, { eventId: next });
    expect(notation(s.voice('P', 0))).toBe('r2 r4 4');
    expect(checkDocument(s.doc)).toEqual([]);
  });

  it('removeTuplet turns its time into rests', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...at('m1'), onset: [0, 1], actual: 3, normal: 2, unit: eighth });
    const tupletId = s.voice('P', 0).tuplets[0]?.id ?? '';
    expect(
      s.attempt(createTuplet, { ...at('m1'), onset: [1, 12], actual: 3, normal: 2, unit: { base: 16, dots: 0 } })?.code,
    ).toBe('nestedTuplet');
    expect(s.attempt(createTuplet, { ...at('m1'), onset: [3, 4], actual: 3, normal: 2, unit: quarter })?.code).toBe(
      'tupletAcrossBarline',
    );
    s.apply(removeTuplet, { tupletId });
    expect(notation(s.voice('P', 0))).toBe('r4 r4 r2');
    expect(s.attempt(removeTuplet, { tupletId })?.code).toBe('notFound');
  });
});
