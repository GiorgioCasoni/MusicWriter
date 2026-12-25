import { describe, expect, it } from 'vitest';
import type { Duration } from '../model/schema';
import { emptyDocument, notation, Session } from '../testing';
import { createTuplet, insertEvent } from './events';
import { insertMeasures, removeMeasures, setKey, setMeasureAttributes, setPickup, setTimeSignature } from './measures';
import { setClefChange } from './structure';

const C4 = { step: 'C', alter: 0, octave: 4 } as const;
const write = (s: Session, measureId: string, onset: [number, number], duration: Duration) =>
  s.apply(insertEvent, {
    blockId: 'S',
    partId: 'P',
    measureId,
    rowId: 'rt',
    voiceIndex: 0,
    onset,
    duration,
    content: { type: 'notes', notes: [{ pitch: C4 }] },
  });
const quarter: Duration = { base: 4, dots: 0 };
const half: Duration = { base: 2, dots: 0 };
const treble = (s: Session) =>
  s.score().parts[0]?.measures.map((m) => notation(m.rows[0]?.voices[0] ?? { events: [], tuplets: [] })) ?? [];

describe('inserting and removing measures', () => {
  it('adds empty measures to every part, keeping time and key on the first one', () => {
    const s = new Session(emptyDocument());
    s.apply(insertMeasures, { blockId: 'S', index: 0, count: 2 });
    const block = s.score();
    expect(block.measures).toHaveLength(4);
    expect(block.measures[0]?.time).toEqual({ beats: 4, beatType: 4 });
    expect(block.measures[2]?.time).toBeUndefined();
    expect(block.parts.every((p) => p.measures.length === 4)).toBe(true);
    expect(s.attempt(insertMeasures, { blockId: 'S', index: 9, count: 1 })?.code).toBe('invalidArguments');
  });

  it('removing measures keeps the time of the measures that follow, and never removes the last one', () => {
    const s = new Session(emptyDocument());
    s.apply(insertMeasures, { blockId: 'S', index: 2, count: 1 });
    const third = s.score().measures[2]?.id ?? '';
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 3, beatType: 4 } });
    s.apply(removeMeasures, { blockId: 'S', index: 1, count: 1 });
    expect(s.score().measures.map((m) => m.id)).toEqual(['m1', third]);
    expect(s.score().measures[1]?.time).toEqual({ beats: 3, beatType: 4 });
    s.apply(removeMeasures, { blockId: 'S', index: 0, count: 1 });
    expect(s.score().measures[0]).toMatchObject({ time: { beats: 3, beatType: 4 }, key: { fifths: 0, mode: 'major' } });
    expect(s.attempt(removeMeasures, { blockId: 'S', index: 0, count: 1 })?.code).toBe('lastMeasure');
  });

  it('ties into a removed measure disappear', () => {
    const s = new Session(emptyDocument());
    write(s, 'm1', [3, 4], half);
    s.apply(removeMeasures, { blockId: 'S', index: 1, count: 1 });
    expect(treble(s)).toEqual(['r2 r4 4']);
  });
});

describe('measure attributes and key', () => {
  it('sets and removes attributes, refusing invalid ones', () => {
    const s = new Session(emptyDocument());
    s.apply(setMeasureAttributes, {
      blockId: 'S',
      measureId: 'm2',
      attributes: { repeatEnd: { times: 2 }, rehearsalMark: 'A' },
    });
    expect(s.score().measures[1]).toMatchObject({ repeatEnd: { times: 2 }, rehearsalMark: 'A' });
    s.apply(setMeasureAttributes, { blockId: 'S', measureId: 'm2', attributes: { repeatEnd: null } });
    expect(s.score().measures[1]?.repeatEnd).toBeUndefined();
    expect(
      s.attempt(setMeasureAttributes, { blockId: 'S', measureId: 'm2', attributes: { repeatEnd: { times: 1 } } })?.code,
    ).toBe('invalidArguments');
  });

  it('a key change never changes stored pitches; the first measure keeps a key', () => {
    const s = new Session(emptyDocument());
    write(s, 'm2', [0, 1], quarter);
    s.apply(setKey, { blockId: 'S', measureId: 'm2', key: { fifths: -3, mode: 'minor' } });
    expect(s.voice('P', 1).events[0]?.notes[0]?.pitch).toEqual(C4);
    s.apply(setKey, { blockId: 'S', measureId: 'm2', key: null });
    expect(s.attempt(setKey, { blockId: 'S', measureId: 'm1', key: null })?.code).toBe('firstMeasureNeedsTimeAndKey');
  });
});

describe('time signature and pickup changes move the content', () => {
  it('4/4 to 3/4: content flows, notes crossing the barline are tied, measures are added', () => {
    const s = new Session(emptyDocument());
    write(s, 'm1', [0, 1], { base: 1, dots: 0 });
    write(s, 'm2', [0, 1], { base: 1, dots: 0 });
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 3, beatType: 4 } });
    expect(treble(s)).toEqual(['2.~', '4 2~', '2 r4']);
    expect(
      s.score().parts[1]?.measures.map((m) => notation(m.rows[0]?.voices[0] ?? { events: [], tuplets: [] })),
    ).toEqual(['R', 'R', 'R']);
  });

  it('3/4 back to 4/4 keeps every note, and leaves the spare measure empty', () => {
    const s = new Session(emptyDocument());
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 3, beatType: 4 } });
    write(s, 'm1', [0, 1], quarter);
    write(s, 'm2', [2, 4], quarter);
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 4, beatType: 4 } });
    expect(treble(s)).toEqual(['4 r4 r2', 'r4 4 r2']);
  });

  it('only the measures up to the next time change move', () => {
    const s = new Session(emptyDocument());
    s.apply(insertMeasures, { blockId: 'S', index: 2, count: 1 });
    const third = s.score().measures[2]?.id ?? '';
    s.apply(setTimeSignature, { blockId: 'S', measureId: third, time: { beats: 2, beatType: 4 } });
    write(s, third, [0, 1], half);
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 2, beatType: 4 } });
    expect(s.score().measures).toHaveLength(3);
    expect(treble(s)).toEqual(['R', 'R', '2']);
  });

  it('a tuplet that would cross the new barline refuses the change', () => {
    const s = new Session(emptyDocument());
    const address = { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt', voiceIndex: 0 };
    s.apply(createTuplet, { ...address, onset: [1, 2], actual: 3, normal: 2, unit: quarter });
    expect(s.attempt(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 3, beatType: 4 } })?.code).toBe(
      'tupletAcrossBarline',
    );
    expect(notation(s.voice('P', 0))).toBe('r2 [3:2 r4 r4 r4]');
  });

  it('a pickup shortens the first measure and pushes the content on', () => {
    const s = new Session(emptyDocument());
    write(s, 'm1', [0, 1], half);
    s.apply(setPickup, { blockId: 'S', measureId: 'm1', actualDuration: [1, 4] });
    expect(treble(s)).toEqual(['4~', '4 r4 r2']);
    s.apply(setPickup, { blockId: 'S', measureId: 'm1', actualDuration: null });
    expect(treble(s)).toEqual(['4~ 4 r2', 'R']);
    expect(s.attempt(setPickup, { blockId: 'S', measureId: 'm1', actualDuration: [0, 4] })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(setPickup, { blockId: 'S', measureId: 'm1', actualDuration: [1, 256] })?.code).toBe(
      'unwritableDuration',
    );
  });

  it('a clef change stays at its place in time', () => {
    const s = new Session(emptyDocument());
    write(s, 'm2', [1, 4], quarter);
    const target = s.voice('P', 1).events[1]?.id ?? '';
    s.apply(setClefChange, { eventId: target, clef: 'bass' });
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 2, beatType: 4 } });
    const rows = s.score().parts[0]?.measures.map((m) => m.rows[0]);
    expect(rows?.[2]?.clefChanges).toEqual([{ beforeEventId: target, clef: 'bass' }]);
    expect(s.attempt(setTimeSignature, { blockId: 'S', measureId: 'm1', time: null })?.code).toBe(
      'firstMeasureNeedsTimeAndKey',
    );
  });

  it('voices 2–4 flow too, as spaces where they are empty', () => {
    const s = new Session(emptyDocument());
    s.apply((doc) => {
      const row = doc.blocks[0]?.type === 'score' ? doc.blocks[0].parts[0]?.measures[1]?.rows[0] : undefined;
      row?.voices.push({
        events: [
          { id: 'v2a', type: 'notes', duration: { base: 2, dots: 0 }, notes: [{ id: 'v2n', pitch: C4 }] },
          { id: 'v2b', type: 'space', duration: { base: 2, dots: 0 }, notes: [] },
        ],
        tuplets: [],
      });
      return undefined;
    }, {});
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm1', time: { beats: 3, beatType: 4 } });
    const second = s.score().parts[0]?.measures[1]?.rows[0]?.voices;
    expect(second?.map(notation)).toEqual(['R', 's4 2']);
  });
});
