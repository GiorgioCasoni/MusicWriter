import { describe, expect, it } from 'vitest';
import { checkDocument } from '../model/invariants';
import type { Duration, Pitch } from '../model/schema';
import { emptyDocument, notation, PIANO, Session } from '../testing';
import { clearMeasures, copyEvents, copyMeasures, pasteEvents, pasteMeasures } from './clipboard';
import { insertEvent } from './events';
import { setTimeSignature } from './measures';
import { addSpan, setClefChange } from './structure';

const quarter: Duration = { base: 4, dots: 0 };
const pitch = (step: Pitch['step'], octave: number): Pitch => ({ step, alter: 0, octave });
const piano = (measureId: string, onset: [number, number], p: Pitch, duration = quarter) => ({
  blockId: 'S',
  partId: 'P',
  measureId,
  rowId: 'rt',
  voiceIndex: 0,
  onset,
  duration,
  content: { type: 'notes' as const, notes: [{ pitch: p }] },
});

function melody(): Session {
  const s = new Session(emptyDocument());
  s.apply(insertEvent, piano('m1', [0, 1], pitch('C', 4)));
  s.apply(insertEvent, piano('m1', [1, 4], pitch('E', 4)));
  s.apply(insertEvent, piano('m1', [3, 4], pitch('G', 4), { base: 2, dots: 0 }));
  return s;
}
const ok = <T>(r: { ok: true; value: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('refused');
  return r.value;
};

describe('NOT-18: measures', () => {
  it('copy and paste whole measures with new ids; measures are added at the end', () => {
    const s = melody();
    const [a, b] = s.voice('P', 0).events;
    s.apply(addSpan, { blockId: 'S', kind: 'slur', side: 'auto', fromEventId: a?.id ?? '', toEventId: b?.id ?? '' });
    s.apply(setClefChange, { eventId: b?.id ?? '', clef: 'alto' });
    const clip = ok(copyMeasures(s.doc, { blockId: 'S', partIds: ['P'], measureId: 'm1', count: 2 }));
    expect(clip.spans).toHaveLength(1);
    s.apply(pasteMeasures, { blockId: 'S', partId: 'P', measureId: 'm2', clip });
    expect(s.score().measures).toHaveLength(3);
    expect(notation(s.voice('P', 1))).toBe('4 4 r4 4~');
    expect(notation(s.voice('P', 2))).toBe('4 r4 r2');
    expect(s.score().spans).toHaveLength(2);
    expect(s.voice('P', 1).events[0]?.id).not.toBe(a?.id);
    expect(checkDocument(s.doc)).toEqual([]);
  });

  it('a paste into measures of another length is refused', () => {
    const s = melody();
    const clip = ok(copyMeasures(s.doc, { blockId: 'S', partIds: ['P'], measureId: 'm1', count: 1 }));
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 3, beatType: 4 } });
    expect(s.attempt(pasteMeasures, { blockId: 'S', partId: 'P', measureId: 'm2', clip })?.code).toBe(
      'measureLengthMismatch',
    );
  });

  it('a paste into a part with another number of staves is refused', () => {
    const s = melody();
    const clip = ok(copyMeasures(s.doc, { blockId: 'S', partIds: ['P'], measureId: 'm1', count: 1 }));
    expect(s.attempt(pasteMeasures, { blockId: 'S', partId: 'G', measureId: 'm1', clip })?.code).toBe(
      'staffCountMismatch',
    );
  });

  it('pasting notes the guitar cannot play is refused, and the reason lists them', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, piano('m1', [0, 1], pitch('C', 2)));
    s.apply(insertEvent, piano('m1', [1, 4], pitch('E', 4)));
    const clip = ok(
      copyEvents(
        s.doc,
        s
          .voice('P', 0)
          .events.slice(0, 2)
          .map((e) => e.id),
      ),
    );
    const target = {
      blockId: 'S',
      partId: 'G',
      measureId: 'm1',
      rowId: 'rg',
      voiceIndex: 0,
      onset: [0, 1] as [number, number],
    };
    expect(s.attempt(pasteEvents, { ...target, clip })).toEqual({
      code: 'unplayableNotes',
      details: { notes: [pitch('C', 2)] },
    });
    // Same sound: the piano's E4 is written E5 for the guitar, an octave-transposing instrument.
    const playable = { ...clip, events: clip.events.slice(1) };
    s.apply(pasteEvents, { ...target, clip: playable });
    expect(s.voice('G', 0).events[0]?.notes[0]).toMatchObject({ pitch: pitch('E', 5), string: 1, fret: 0 });
  });

  it('clearing measures leaves whole-measure rests and keeps the last clef', () => {
    const s = melody();
    s.apply(setClefChange, { eventId: s.voice('P', 0).events[1]?.id ?? '', clef: 'bass' });
    s.apply(clearMeasures, { blockId: 'S', partIds: ['P'], measureId: 'm1', count: 2 });
    expect(notation(s.voice('P', 0))).toBe('R');
    expect(notation(s.voice('P', 1))).toBe('R');
    expect(s.score().parts[0]?.measures[0]?.rows[0]?.clefChanges[0]?.clef).toBe('bass');
    expect(s.attempt(clearMeasures, { blockId: 'S', partIds: ['P'], measureId: 'm2', count: 2 })?.code).toBe(
      'invalidArguments',
    );
  });
});

describe('NOT-18: events', () => {
  it('copies a run of events across the barline and pastes it as insertions', () => {
    const s = melody();
    const first = s.voice('P', 0).events;
    const tied = [first[3]?.id ?? '', s.voice('P', 1).events[0]?.id ?? ''];
    const clip = ok(copyEvents(s.doc, [first[0]?.id ?? '', first[1]?.id ?? '']));
    expect(clip.events.map((e) => e.length)).toEqual([
      [1, 4],
      [1, 4],
    ]);
    s.apply(pasteEvents, {
      blockId: 'S',
      partId: 'P',
      measureId: 'm2',
      rowId: 'rt',
      voiceIndex: 0,
      onset: [1, 4],
      clip,
    });
    expect(notation(s.voice('P', 1))).toBe('4 4 4 r4');
    const across = ok(copyEvents(s.doc, tied));
    expect(across.events).toHaveLength(2);
  });

  it('refuses selections that are not one run of one voice', () => {
    const s = melody();
    const events = s.voice('P', 0).events;
    expect(copyEvents(s.doc, [events[0]?.id ?? '', events[2]?.id ?? '']).ok).toBe(false);
    expect(copyEvents(s.doc, [events[0]?.id ?? '', s.voice('G', 0).events[0]?.id ?? '']).ok).toBe(false);
    expect(copyEvents(s.doc, ['missing']).ok).toBe(false);
    expect(copyEvents(s.doc, []).ok).toBe(false);
    expect(copyMeasures(s.doc, { blockId: 'S', partIds: [], measureId: 'm1', count: 1 }).ok).toBe(false);
    const empty = {
      kind: 'events' as const,
      instrument: PIANO,
      events: [],
    };
    expect(
      s.attempt(pasteEvents, {
        blockId: 'S',
        partId: 'P',
        measureId: 'm1',
        rowId: 'rt',
        voiceIndex: 0,
        onset: [0, 1],
        clip: empty,
      })?.code,
    ).toBe('nothingToPaste');
  });

  it('percussion and pitched parts do not exchange notes', () => {
    const s = melody();
    const clip = ok(copyEvents(s.doc, [s.voice('P', 0).events[0]?.id ?? '']));
    const drums = { ...clip, instrument: s.doc.instruments.find((i) => i.kind === 'percussion') ?? clip.instrument };
    expect(
      s.attempt(pasteEvents, {
        blockId: 'S',
        partId: 'P',
        measureId: 'm2',
        rowId: 'rt',
        voiceIndex: 0,
        onset: [0, 1],
        clip: drums,
      })?.code,
    ).toBe('instrumentKindMismatch');
  });
});
