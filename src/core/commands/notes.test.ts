import { describe, expect, it } from 'vitest';
import type { MusicDocument, Pitch } from '../model/schema';
import { emptyDocument, Session } from '../testing';
import { insertEvent } from './events';
import { addNote, removeNote, setEventProperties, setNoteProperties, setPitch, setStringFret } from './notes';

const p = (step: Pitch['step'], octave: number, alter = 0): Pitch => ({ step, alter, octave });
const quarter = { base: 4, dots: 0 } as const;

function withChord(partId: 'P' | 'G', notes: { pitch?: Pitch; string?: number; fret?: number }[]): Session {
  const s = new Session(emptyDocument());
  const rowId = partId === 'P' ? 'rt' : 'rg';
  s.apply(insertEvent, {
    blockId: 'S',
    partId,
    measureId: 'm1',
    rowId,
    voiceIndex: 0,
    onset: [0, 1],
    duration: quarter,
    content: { type: 'notes', notes },
  });
  return s;
}
const firstEvent = (s: Session, partId = 'P') => {
  const e = s.voice(partId, 0).events[0];
  if (!e) throw new Error('no event');
  return e;
};
const docOf = (s: Session): MusicDocument => s.doc;

describe('notes', () => {
  it('NOT-5: adds notes to a chord, kept from low to high, and refuses duplicates', () => {
    const s = withChord('P', [{ pitch: p('E', 4) }]);
    const id = firstEvent(s).id;
    s.apply(addNote, { eventId: id, note: { pitch: p('C', 4) } });
    expect(firstEvent(s).notes.map((n) => n.pitch.step)).toEqual(['C', 'E']);
    expect(s.attempt(addNote, { eventId: id, note: { pitch: p('C', 4) } })?.code).toBe('noteExists');
    const restId = s.voice('P', 0).events[1]?.id ?? '';
    expect(s.attempt(addNote, { eventId: restId, note: { pitch: p('C', 4) } })?.code).toBe('invalidArguments');
  });

  it('removing the last note leaves a rest', () => {
    const s = withChord('P', [{ pitch: p('C', 4) }, { pitch: p('E', 4) }]);
    const [c, e] = firstEvent(s).notes;
    s.apply(removeNote, { noteId: c?.id ?? '' });
    expect(firstEvent(s).notes).toHaveLength(1);
    s.apply(removeNote, { noteId: e?.id ?? '' });
    expect(firstEvent(s).type).toBe('rest');
  });

  it('NOT-19: on a fretted instrument a new pitch keeps the string when it can', () => {
    const s = withChord('G', [{ string: 2, fret: 1 }]);
    const id = firstEvent(s, 'G').notes[0]?.id ?? '';
    s.apply(setPitch, { noteId: id, pitch: p('D', 5) });
    expect(firstEvent(s, 'G').notes[0]).toMatchObject({ string: 2, fret: 3 });
    // B3 written sounds B2: not on string 2, so the placement rule moves it to string 5, fret 2.
    s.apply(setPitch, { noteId: id, pitch: p('B', 3) });
    expect(firstEvent(s, 'G').notes[0]).toMatchObject({ string: 5, fret: 2 });
    expect(s.attempt(setPitch, { noteId: id, pitch: p('C', 1) })?.code).toBe('noPlayableString');
  });

  it('a new pitch equal to another note of the chord is refused', () => {
    const s = withChord('P', [{ pitch: p('C', 4) }, { pitch: p('E', 4) }]);
    const id = firstEvent(s).notes[0]?.id ?? '';
    expect(s.attempt(setPitch, { noteId: id, pitch: p('E', 4) })?.code).toBe('noteExists');
    s.apply(setPitch, { noteId: id, pitch: p('G', 4) });
    expect(firstEvent(s).notes.map((n) => n.pitch.step)).toEqual(['E', 'G']);
  });

  it('string and fret set the pitch; an occupied string or a missing neck is refused', () => {
    const s = withChord('G', [
      { string: 1, fret: 0 },
      { string: 2, fret: 0 },
    ]);
    const id = firstEvent(s, 'G').notes.find((n) => n.string === 2)?.id ?? '';
    s.apply(setStringFret, { noteId: id, string: 3, fret: 2 });
    expect(firstEvent(s, 'G').notes.find((n) => n.id === id)).toMatchObject({ pitch: p('A', 4), string: 3, fret: 2 });
    expect(s.attempt(setStringFret, { noteId: id, string: 1, fret: 3 })?.code).toBe('stringOccupied');
    expect(s.attempt(setStringFret, { noteId: id, string: 3, fret: 40 })?.code).toBe('fretOutOfRange');
    expect(s.attempt(setStringFret, { noteId: id, string: 9, fret: 0 })?.code).toBe('invalidArguments');
    const piano = withChord('P', [{ pitch: p('C', 4) }]);
    expect(
      piano.attempt(setStringFret, { noteId: firstEvent(piano).notes[0]?.id ?? '', string: 1, fret: 0 })?.code,
    ).toBe('notFretted');
  });

  it('a tie needs a target; null removes a property', () => {
    const s = withChord('P', [{ pitch: p('C', 4) }]);
    const id = firstEvent(s).notes[0]?.id ?? '';
    expect(s.attempt(setNoteProperties, { noteId: id, properties: { tieToNext: true } })?.code).toBe('noTieTarget');
    s.apply(setNoteProperties, { noteId: id, properties: { ghost: true, bend: { kind: 'bend', quarterTones: 2 } } });
    expect(firstEvent(s).notes[0]).toMatchObject({ ghost: true, bend: { kind: 'bend', quarterTones: 2 } });
    s.apply(setNoteProperties, { noteId: id, properties: { ghost: null } });
    expect(firstEvent(s).notes[0]?.ghost).toBeUndefined();
    expect(
      s.attempt(setNoteProperties, { noteId: id, properties: { bend: { kind: 'bend', quarterTones: 99 } } })?.code,
    ).toBe('invalidArguments');
  });

  it('event properties: chords need known shapes, articulations need notes', () => {
    const s = withChord('P', [{ pitch: p('C', 4) }]);
    const id = firstEvent(s).id;
    s.apply(setEventProperties, { eventId: id, properties: { articulations: ['staccato'], dynamic: 'mf' } });
    expect(firstEvent(s)).toMatchObject({ articulations: ['staccato'], dynamic: 'mf' });
    expect(
      s.attempt(setEventProperties, {
        eventId: id,
        properties: { chord: { symbol: 'C', shapeId: 'nope', showDiagram: true } },
      })?.code,
    ).toBe('unknownShape');
    const restId = s.voice('P', 0).events[1]?.id ?? '';
    expect(s.attempt(setEventProperties, { eventId: restId, properties: { articulations: ['accent'] } })?.code).toBe(
      'invalidArguments',
    );
    s.apply(setEventProperties, { eventId: restId, properties: { chord: { symbol: 'Am', showDiagram: false } } });
    s.apply(setEventProperties, { eventId: id, properties: { dynamic: null } });
    expect(firstEvent(s).dynamic).toBeUndefined();
    expect(docOf(s).blocks).toHaveLength(2);
  });

  it('percussion notes come from the map', () => {
    const s = new Session(emptyDocument());
    s.apply((doc) => {
      const part = doc.blocks[0]?.type === 'score' ? doc.blocks[0].parts[1] : undefined;
      if (part) {
        part.instrumentId = 'drm';
        part.view = 'staff';
      }
      part?.measures.forEach((m) => {
        m.rows.forEach((r) => (r.clefChanges = []));
      });
      return undefined;
    }, {});
    const args = {
      blockId: 'S',
      partId: 'G',
      measureId: 'm1',
      rowId: 'rg',
      voiceIndex: 0,
      onset: [0, 1] as [number, number],
      duration: quarter,
    };
    s.apply(insertEvent, { ...args, content: { type: 'notes', notes: [{ percussionKey: 'snare' }] } });
    expect(firstEvent(s, 'G').notes[0]).toMatchObject({ percussionKey: 'snare', pitch: p('C', 5) });
    expect(
      s.attempt(insertEvent, { ...args, content: { type: 'notes', notes: [{ percussionKey: 'cowbell' }] } })?.code,
    ).toBe('invalidArguments');
    expect(s.attempt(setPitch, { noteId: firstEvent(s, 'G').notes[0]?.id ?? '', pitch: p('D', 5) })?.code).toBe(
      'invalidArguments',
    );
  });
});
