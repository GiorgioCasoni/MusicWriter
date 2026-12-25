/** Refusals and rare paths of the commands, one by one. */
import { describe, expect, it } from 'vitest';
import { createIdGenerator } from '../ids';
import { emptyDocument, notation, PIANO, Session } from '../testing';
import { addBlock, moveBlock, removeBlock, setBlockProperties } from './blocks';
import { copyEvents, copyMeasures, pasteEvents, pasteMeasures } from './clipboard';
import { createTuplet, deleteEvent, insertEvent, removeTuplet, setDuration } from './events';
import { insertMeasures, removeMeasures, setMeasureAttributes, setPickup, setTimeSignature } from './measures';
import { addNote, removeNote, setPitch, setStringFret } from './notes';
import { InvariantError, run } from './run';
import {
  addPart,
  addSpan,
  addVoice,
  movePart,
  removeGroup,
  removePart,
  removeVoice,
  setPartProperties,
} from './structure';

const C4 = { step: 'C', alter: 0, octave: 4 } as const;
const quarter = { base: 4, dots: 0 } as const;
const address = { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt', voiceIndex: 0 };
const notes = { type: 'notes' as const, notes: [{ pitch: C4 }] };

describe('run', () => {
  it('throws when a command breaks a model rule, unless validation is off', () => {
    const doc = emptyDocument();
    const ctx = { ids: createIdGenerator(doc) };
    const breakIt = (d: typeof doc) => {
      d.instruments.push(structuredClone(PIANO));
      return undefined;
    };
    expect(() => run(doc, breakIt, {}, ctx)).toThrow(InvariantError);
    expect(run(doc, breakIt, {}, ctx, { validate: false }).ok).toBe(true);
    expect(() =>
      run(
        doc,
        () => {
          throw new TypeError('bug');
        },
        {},
        ctx,
      ),
    ).toThrow(TypeError);
  });
});

describe('addresses', () => {
  it('refuse what does not exist', () => {
    const s = new Session(emptyDocument());
    const bad = [
      { ...address, blockId: 'L' },
      { ...address, partId: 'X' },
      { ...address, measureId: 'X' },
      { ...address, rowId: 'X' },
      { ...address, voiceIndex: 4 },
      { ...address, voiceIndex: 1 },
    ];
    for (const a of bad) {
      expect(
        s.attempt(insertEvent, { ...a, onset: [0, 1], duration: quarter, content: notes })?.code,
        JSON.stringify(a),
      ).toBe('notFound');
    }
    for (const id of ['x']) {
      expect(s.attempt(setDuration, { eventId: id, duration: quarter })?.code).toBe('notFound');
      expect(s.attempt(removeNote, { noteId: id })?.code).toBe('notFound');
      expect(s.attempt(removeBlock, { blockId: id })?.code).toBe('notFound');
    }
  });

  it('notes need a pitch, or a string and a fret on fretted instruments', () => {
    const s = new Session(emptyDocument());
    const empty = { type: 'notes' as const, notes: [] };
    expect(s.attempt(insertEvent, { ...address, onset: [0, 1], duration: quarter, content: empty })?.code).toBe(
      'invalidArguments',
    );
    expect(
      s.attempt(insertEvent, { ...address, onset: [0, 1], duration: quarter, content: { type: 'notes', notes: [{}] } })
        ?.code,
    ).toBe('invalidArguments');
    expect(
      s.attempt(insertEvent, {
        ...address,
        onset: [0, 1],
        duration: quarter,
        content: { type: 'notes', notes: [{ pitch: C4, string: 1, fret: 1 }] },
      })?.code,
    ).toBe('invalidArguments');
    expect(
      s.attempt(insertEvent, {
        ...address,
        onset: [0, 1],
        duration: quarter,
        content: { type: 'notes', notes: [{ pitch: C4 }, { pitch: C4 }] },
      })?.code,
    ).toBe('noteExists');
    const guitar = { ...address, partId: 'G', rowId: 'rg' };
    expect(
      s.attempt(insertEvent, { ...guitar, onset: [0, 1], duration: quarter, content: { type: 'notes', notes: [{}] } })
        ?.code,
    ).toBe('invalidArguments');
    // A pitch that disagrees with its string and fret.
    expect(
      s.attempt(insertEvent, {
        ...guitar,
        onset: [0, 1],
        duration: quarter,
        content: { type: 'notes', notes: [{ pitch: C4, string: 1, fret: 0 }] },
      })?.code,
    ).toBe('invalidArguments');
    // A preferred string that can play the pitch is kept.
    s.apply(insertEvent, {
      ...guitar,
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ pitch: { step: 'E', alter: 0, octave: 5 }, string: 2 }] },
    });
    expect(s.voice('G', 0).events[0]?.notes[0]).toMatchObject({ string: 2, fret: 5 });
    s.apply(addNote, {
      eventId: s.voice('G', 0).events[0]?.id ?? '',
      note: { string: 1, fret: 3, pitch: { step: 'G', alter: 0, octave: 5 } },
    });
  });
});

describe('events and tuplets', () => {
  it('rejects malformed tuplets and tuplets outside the measure', () => {
    const s = new Session(emptyDocument());
    const t = { ...address, unit: { base: 8, dots: 0 } as const };
    expect(s.attempt(createTuplet, { ...t, onset: [0, 1], actual: 1, normal: 2 })?.code).toBe('invalidArguments');
    expect(s.attempt(createTuplet, { ...t, onset: [0, 1], actual: 3.5, normal: 2 })?.code).toBe('invalidArguments');
    expect(s.attempt(createTuplet, { ...t, onset: [1, 1], actual: 3, normal: 2 })?.code).toBe('outsideMeasure');
  });

  it('tuplets in voice 2 become spaces when removed; a whole-measure rest in voice 2 becomes spaces', () => {
    const s = new Session(emptyDocument());
    s.apply(addVoice, { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt' });
    s.apply(createTuplet, { ...address, voiceIndex: 1, onset: [0, 1], actual: 3, normal: 2, unit: quarter });
    s.apply(removeTuplet, { tupletId: s.voice('P', 0, 0, 1).tuplets[0]?.id ?? '' });
    expect(notation(s.voice('P', 0, 0, 1))).toBe('s2 s2');
    s.apply((doc) => {
      const v = doc.blocks[0]?.type === 'score' ? doc.blocks[0].parts[0]?.measures[0]?.rows[0]?.voices[1] : undefined;
      if (v) v.events = [{ id: 'fm', type: 'rest', duration: { base: 1, dots: 0 }, notes: [], fullMeasureRest: true }];
      return undefined;
    }, {});
    s.apply(deleteEvent, { eventId: 'fm' });
    expect(notation(s.voice('P', 0, 0, 1))).toBe('s2 s2');
    expect(s.voice('P', 0, 0, 1).events[0]?.id).toBe('fm');
    s.apply(deleteEvent, { eventId: 'fm' });
  });

  it('a note tied across the barline continues into a voice the next measure lacks', () => {
    const s = new Session(emptyDocument());
    s.apply(addVoice, { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt' });
    s.apply(insertEvent, { ...address, voiceIndex: 1, onset: [3, 4], duration: { base: 2, dots: 0 }, content: notes });
    expect(notation(s.voice('P', 1, 0, 1))).toBe('4 s4 s2');
  });

  it('writing inside a tuplet that holds a note shortens it like anywhere else', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...address, onset: [0, 1], actual: 3, normal: 2, unit: quarter });
    s.apply(insertEvent, { ...address, onset: [0, 1], duration: { base: 2, dots: 0 }, content: notes });
    s.apply(insertEvent, { ...address, onset: [1, 6], duration: quarter, content: notes });
    expect(notation(s.voice('P', 0))).toBe('[3:2 4 4 r4] r2');
  });
});

describe('notes', () => {
  it('pitch changes on fretted notes may need another free string', () => {
    const s = new Session(emptyDocument());
    const guitar = { ...address, partId: 'G', rowId: 'rg' };
    s.apply(insertEvent, {
      ...guitar,
      onset: [0, 1],
      duration: quarter,
      content: {
        type: 'notes',
        notes: [
          { string: 1, fret: 0 },
          { string: 2, fret: 0 },
        ],
      },
    });
    const [b4, e5] = s.voice('G', 0).events[0]?.notes ?? [];
    expect(s.attempt(setStringFret, { noteId: b4?.id ?? '', string: 1, fret: 0 })?.code).toBe('stringOccupied');
    expect(s.attempt(setStringFret, { noteId: b4?.id ?? '', string: 3, fret: 9 })?.code).toBe('noteExists');
    s.apply(setPitch, { noteId: e5?.id ?? '', pitch: { step: 'B', alter: 0, octave: 3 } });
    expect(s.voice('G', 0).events[0]?.notes.find((n) => n.id === e5?.id)).toMatchObject({ string: 5, fret: 2 });
  });
});

describe('measures', () => {
  it('refuse bad counts, signatures and attributes', () => {
    const s = new Session(emptyDocument());
    expect(s.attempt(insertMeasures, { blockId: 'S', index: 0, count: 0 })?.code).toBe('invalidArguments');
    expect(s.attempt(removeMeasures, { blockId: 'S', index: 1, count: 2 })?.code).toBe('invalidArguments');
    expect(s.attempt(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 65, beatType: 4 } })?.code).toBe(
      'invalidArguments',
    );
    expect(
      s.attempt(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 3, beatType: 3 as 4 } })?.code,
    ).toBe('invalidArguments');
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm2', time: { beats: 3, beatType: 4 } });
    s.apply(setTimeSignature, { blockId: 'S', measureId: 'm2', time: null });
    expect(s.score().measures[1]?.time).toBeUndefined();
    s.apply(setMeasureAttributes, {
      blockId: 'S',
      measureId: 'm1',
      attributes: { repeatStart: true, volta: [1], tempo: { metronome: { beat: quarter, bpm: 90 } } },
    });
    s.apply(setMeasureAttributes, { blockId: 'S', measureId: 'm1', attributes: { repeatStart: false } });
    expect(s.score().measures[0]?.repeatStart).toBeUndefined();
    expect(s.attempt(setPickup, { blockId: 'S', measureId: 'm1', actualDuration: [1.5, 4] })?.code).toBe(
      'invalidArguments',
    );
  });

  it('removing a key change keeps the key on the measure that follows', () => {
    const s = new Session(emptyDocument());
    s.apply(insertMeasures, { blockId: 'S', index: 2, count: 1 });
    s.apply((doc) => {
      const m = doc.blocks[0]?.type === 'score' ? doc.blocks[0].measures[1] : undefined;
      if (m) m.key = { fifths: 3, mode: 'major' };
      return undefined;
    }, {});
    s.apply(removeMeasures, { blockId: 'S', index: 1, count: 1 });
    expect(s.score().measures[1]?.key).toEqual({ fifths: 3, mode: 'major' });
  });
});

describe('structure and blocks', () => {
  it('refuse unknown voices, parts, instruments and indices', () => {
    const s = new Session(emptyDocument());
    const row = { blockId: 'S', partId: 'P', measureId: 'm1', rowId: 'rt' };
    expect(s.attempt(removeVoice, { ...row, voiceIndex: 2 })?.code).toBe('notFound');
    expect(s.attempt(addVoice, { ...row, rowId: 'x' })?.code).toBe('notFound');
    const part = { blockId: 'S', name: 'x', shortName: '', view: 'staff' as const, clefs: ['treble' as const] };
    expect(s.attempt(addPart, { ...part, instrument: { id: 'none' } })?.code).toBe('notFound');
    expect(s.attempt(addPart, { ...part, instrument: { id: 'pno' }, index: 9 })?.code).toBe('invalidArguments');
    expect(s.attempt(addPart, { ...part, instrument: { id: 'pno' }, clefs: [] })?.code).toBe('invalidArguments');
    const definition = {
      name: 'Piano',
      shortName: '',
      kind: 'keyboard' as const,
      midiProgram: 0,
      writtenToSounding: { semitones: 0, steps: 0 },
    };
    expect(s.attempt(addPart, { ...part, instrument: { definition: { ...definition, kind: 'fretted' } } })?.code).toBe(
      'instrumentKindMismatch',
    );
    expect(
      s.attempt(addPart, { ...part, instrument: { definition: { ...definition, kind: 'percussion' } } })?.code,
    ).toBe('instrumentKindMismatch');
    expect(s.attempt(addPart, { ...part, instrument: { definition: { ...definition, midiProgram: 300 } } })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(removePart, { blockId: 'S', partId: 'x' })?.code).toBe('notFound');
    expect(s.attempt(movePart, { blockId: 'S', partId: 'x', index: 0 })?.code).toBe('notFound');
    expect(s.attempt(movePart, { blockId: 'S', partId: 'P', index: 5 })?.code).toBe('invalidArguments');
    expect(s.attempt(removeGroup, { blockId: 'S', index: 0 })?.code).toBe('notFound');
    expect(s.attempt(setPartProperties, { blockId: 'S', partId: 'x', properties: {} })?.code).toBe('notFound');
    expect(
      s.attempt(setPartProperties, { blockId: 'S', partId: 'G', properties: { name: 3 as unknown as string } })?.code,
    ).toBe('invalidArguments');
    // NOT-25: instruments can be hidden, but not all of them.
    s.apply(setPartProperties, { blockId: 'S', partId: 'G', properties: { visible: false } });
    expect(s.attempt(setPartProperties, { blockId: 'S', partId: 'P', properties: { visible: false } })?.code).toBe(
      'lastShownPart',
    );
    s.apply(setPartProperties, { blockId: 'S', partId: 'G', properties: { visible: true } });
    expect(
      s.attempt(addSpan, { blockId: 'S', kind: 'slur', side: 'auto', fromEventId: 'x', toEventId: 'y' })?.code,
    ).toBe('notFound');
    expect(s.attempt(moveBlock, { blockId: 'S', index: 5 })?.code).toBe('invalidArguments');
    expect(s.attempt(setBlockProperties, { blockId: 'x', properties: {} })?.code).toBe('notFound');
    const score = s.score();
    expect(
      s.attempt(addBlock, { block: { ...score, parts: score.parts.map((p) => ({ ...p, instrumentId: 'none' })) } })
        ?.code,
    ).toBe('notFound');
    s.apply(addBlock, { block: { id: 'pb', type: 'pageBreak' } });
  });

  it('tablature parts need one staff', () => {
    const s = new Session(emptyDocument());
    s.apply((doc) => {
      const p = doc.blocks[0]?.type === 'score' ? doc.blocks[0].parts[0] : undefined;
      if (p) p.instrumentId = 'gtr';
      return undefined;
    }, {});
    expect(s.attempt(setPartProperties, { blockId: 'S', partId: 'P', properties: { view: 'tab' } })?.code).toBe(
      'tabNeedsOneStaff',
    );
  });
});

describe('clipboard', () => {
  it('pasting events runs across measures, adding one at the end', () => {
    const s = new Session(emptyDocument());
    for (const n of [0, 1, 2, 3]) {
      s.apply(insertEvent, { ...address, onset: [n, 4], duration: quarter, content: notes });
    }
    const clip = copyEvents(
      s.doc,
      s.voice('P', 0).events.map((e) => e.id),
    );
    if (!clip.ok) throw new Error('refused');
    s.apply(pasteEvents, { ...address, measureId: 'm2', onset: [1, 2], clip: clip.value });
    expect(s.score().measures).toHaveLength(3);
    expect(notation(s.voice('P', 2))).toBe('4 4 r2');
  });

  it('refuses tuplets in an event copy, missing parts and unknown drums', () => {
    const s = new Session(emptyDocument());
    s.apply(createTuplet, { ...address, onset: [0, 1], actual: 3, normal: 2, unit: quarter });
    expect(copyEvents(s.doc, [s.voice('P', 0).events[0]?.id ?? '']).ok).toBe(false);
    const clip = copyMeasures(s.doc, { blockId: 'S', partIds: ['P', 'G'], measureId: 'm1', count: 1 });
    if (!clip.ok) throw new Error('refused');
    expect(s.attempt(pasteMeasures, { blockId: 'S', partId: 'G', measureId: 'm1', clip: clip.value })?.code).toBe(
      'invalidArguments',
    );
    expect(s.attempt(pasteMeasures, { blockId: 'S', partId: 'X', measureId: 'm1', clip: clip.value })?.code).toBe(
      'notFound',
    );
    expect(copyMeasures(s.doc, { blockId: 'S', partIds: ['X'], measureId: 'm1', count: 1 }).ok).toBe(false);
    const drums = s.doc.instruments.find((i) => i.kind === 'percussion');
    if (!drums) throw new Error('no drums');
    const drumClip = {
      kind: 'events' as const,
      instrument: drums,
      events: [
        {
          event: {
            id: 'd',
            type: 'notes' as const,
            duration: quarter,
            notes: [{ id: 'dn', pitch: C4, percussionKey: 'cowbell' }],
          },
          length: [1, 4] as [number, number],
        },
      ],
    };
    s.apply((doc) => {
      const p = doc.blocks[0]?.type === 'score' ? doc.blocks[0].parts[1] : undefined;
      if (p) {
        p.instrumentId = 'drm';
        p.view = 'staff';
      }
      return undefined;
    }, {});
    expect(s.attempt(pasteEvents, { ...address, partId: 'G', rowId: 'rg', clip: drumClip, onset: [0, 1] })?.code).toBe(
      'unplayableNotes',
    );
  });
});
