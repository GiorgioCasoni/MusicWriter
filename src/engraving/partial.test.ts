import { describe, expect, it } from 'vitest';
import { insertMeasures, setKey, setMeasureAttributes, setTimeSignature } from '../core/commands/measures';
import { addSpan, setClefChange, setPartProperties } from '../core/commands/structure';
import { writeAt, type WriteArgs } from '../core/input/write';
import type { ScoreBlock } from '../core/model/schema';
import { emptyDocument, Session } from '../core/testing';
import { changedMeasures, systemBlock } from './partial';

const Q = { base: 4 as const, dots: 0 };
const note = (over: Partial<WriteArgs> = {}): WriteArgs => ({
  blockId: 'S',
  partId: 'P',
  measureId: 'm1',
  rowId: 'rt',
  voiceIndex: 0,
  onset: [0, 1],
  duration: Q,
  rest: false,
  pitch: { step: 'G', alter: 0, octave: 4 },
  ...over,
});

/** Four measures, so that a change can stay inside some of them. */
function session(): Session {
  const s = new Session(emptyDocument());
  s.apply(insertMeasures, { blockId: 'S', index: 2, count: 2 });
  return s;
}

/** The measures a command changes, as the partial layout sees them. */
function changedBy(s: Session, apply: () => void): number[] | undefined {
  const docBefore = s.doc;
  const before = s.score();
  apply();
  return changedMeasures(docBefore, before, s.doc, s.score());
}

describe('changed measures (architecture § 3.5, measure 3)', () => {
  it('a note written in a measure changes that measure only', () => {
    const s = session();
    expect(changedBy(s, () => s.apply(writeAt, note({ measureId: 'm2' })))).toEqual([1]);
  });

  it('a span changes the measures of both ends', () => {
    const s = session();
    s.apply(writeAt, note());
    s.apply(writeAt, note({ measureId: 'm2' }));
    const from = s.voice('P', 0).events[0]?.id ?? '';
    const to = s.voice('P', 1).events[0]?.id ?? '';
    expect(
      changedBy(s, () =>
        s.apply(addSpan, { blockId: 'S', kind: 'slur', fromEventId: from, toEventId: to, side: 'auto' }),
      ),
    ).toEqual([0, 1]);
  });

  it('a rehearsal mark changes its measure; time, key, breaks and new measures reflow everything', () => {
    const s = session();
    expect(
      changedBy(s, () =>
        s.apply(setMeasureAttributes, { blockId: 'S', measureId: 'm2', attributes: { rehearsalMark: 'A' } }),
      ),
    ).toEqual([1]);
    expect(
      changedBy(s, () => s.apply(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 3, beatType: 4 } })),
    ).toBeUndefined();
    expect(
      changedBy(s, () => s.apply(setKey, { blockId: 'S', measureId: 'm2', key: { fifths: 2, mode: 'major' } })),
    ).toBeUndefined();
    expect(
      changedBy(s, () =>
        s.apply(setMeasureAttributes, { blockId: 'S', measureId: 'm2', attributes: { breakAfter: 'system' } }),
      ),
    ).toBeUndefined();
    expect(changedBy(s, () => s.apply(insertMeasures, { blockId: 'S', index: 0, count: 1 }))).toBeUndefined();
  });

  it('a renamed part reflows everything: names change the width of the first system', () => {
    const s = session();
    expect(
      changedBy(s, () => s.apply(setPartProperties, { blockId: 'S', partId: 'P', properties: { name: 'Pf.' } })),
    ).toBeUndefined();
  });

  it('nothing changed gives an empty list', () => {
    const s = session();
    expect(changedBy(s, () => undefined)).toEqual([]);
  });
});

describe('one system as a block of its own', () => {
  it('carries the time, key and clefs in force, the short names, and only the spans inside', () => {
    const s = session();
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 3, beatType: 4 } });
    s.apply(setKey, { blockId: 'S', measureId: 'm2', key: { fifths: -1, mode: 'major' } });
    s.apply(writeAt, note({ measureId: 'm2' }));
    const event = s.voice('P', 1).events[0]?.id ?? '';
    s.apply(setClefChange, { eventId: event, clef: 'bass' });
    const third = s.score().measures[2]?.id ?? '';
    const fourth = s.score().measures[3]?.id ?? '';
    s.apply(writeAt, note({ measureId: third, duration: { base: 2, dots: 1 } }));
    s.apply(writeAt, note({ measureId: fourth, duration: { base: 2, dots: 1 } }));
    const [a, b, c] = [event, s.voice('P', 2).events[0]?.id ?? '', s.voice('P', 3).events[0]?.id ?? ''];
    s.apply(addSpan, { blockId: 'S', kind: 'slur', fromEventId: a, toEventId: b, side: 'auto' });
    s.apply(addSpan, { blockId: 'S', kind: 'slur', fromEventId: b, toEventId: c, side: 'auto' });
    s.apply(setMeasureAttributes, { blockId: 'S', measureId: fourth, attributes: { breakAfter: 'page' } });

    const system: ScoreBlock = systemBlock(s.score(), 2, 3);
    expect(system.measures.map((m) => m.id)).toEqual([third, fourth]);
    expect(system.measures[0]).toMatchObject({ time: { beats: 3, beatType: 4 }, key: { fifths: -1, mode: 'major' } });
    expect(system.measures[1]?.breakAfter).toBeUndefined();
    expect(system.parts[0]?.name).toBe('Pno.');
    expect(system.parts[0]?.rows.map((r) => r.clef)).toEqual(['bass', 'bass']);
    expect(system.spans.map((sp) => [sp.fromEventId, sp.toEventId])).toEqual([[b, c]]);
    expect(system.showMeasureNumbers).toBe(false);

    const first = systemBlock(s.score(), 0, 1);
    expect(first.parts[0]?.name).toBe('Piano');
    expect(first.parts[0]?.rows.map((r) => r.clef)).toEqual(['treble', 'bass']);
  });
});
