import { describe, expect, it } from 'vitest';
import { wouldAccept } from '../commands/run';
import { addPart } from '../commands/structure';
import { setKey } from '../commands/measures';
import { CATALOG, INSTRUMENT_KEYS, instrumentDefinition } from '../instruments/catalog';
import { checkDocument } from '../model/invariants';
import { createScoreDocument } from '../model/new-document';
import { DocumentSchema, InstrumentSchema, type Pitch } from '../model/schema';
import { emptyDocument, notation, Session } from '../testing';
import { clickOnsets, eventStartingAt, insideTuplet } from './grid';
import {
  deleteItems,
  moveNotes,
  semitonePitch,
  setDurations,
  setSyllable,
  shorterOrLonger,
  stepPitch,
  toggleTie,
} from './edit';
import { adjacentEvent, eventRun, nextNoteEvent, voiceEvents } from './selection';
import { pitchAtPosition, staffPosition, stepsBelowTop } from './staff';
import { writeAt, type WriteArgs } from './write';

const p = (step: Pitch['step'], octave: number, alter = 0): Pitch => ({ step, alter, octave });
const Q = { base: 4 as const, dots: 0 };
const H = { base: 2 as const, dots: 0 };
const E = { base: 8 as const, dots: 0 };

const piano = (over: { [K in keyof WriteArgs]?: WriteArgs[K] | undefined } = {}): WriteArgs =>
  ({
    blockId: 'S',
    partId: 'P',
    measureId: 'm1',
    rowId: 'rt',
    voiceIndex: 0,
    onset: [0, 1],
    duration: Q,
    rest: false,
    pitch: p('G', 4),
    ...over,
  }) as WriteArgs;

describe('staff positions', () => {
  it('NOT-3: the second line of a treble staff is G4, in every clef the top line is known', () => {
    expect(staffPosition('treble', 6)).toEqual({ step: 'G', octave: 4 });
    expect(staffPosition('bass', 0)).toEqual({ step: 'A', octave: 3 });
    expect(staffPosition('alto', 4)).toEqual({ step: 'C', octave: 4 });
    expect(staffPosition('tenor', 2)).toEqual({ step: 'C', octave: 4 });
    expect(staffPosition('treble', -2)).toEqual({ step: 'A', octave: 5 });
    expect(staffPosition('bass', 12)).toEqual({ step: 'C', octave: 2 });
    for (const clef of ['treble', 'treble8vb', 'bass', 'alto', 'tenor', 'percussion'] as const) {
      for (let s = -6; s < 15; s++) {
        const { step, octave } = staffPosition(clef, s);
        expect(stepsBelowTop(clef, p(step, octave))).toBe(s);
      }
    }
  });

  it('NOT-3: in D major the top line writes F sharp; a chosen accidental wins (NOT-6)', () => {
    expect(pitchAtPosition('treble', 0, 2, null)).toEqual(p('F', 5, 1));
    expect(pitchAtPosition('treble', 0, 2, 0)).toEqual(p('F', 5, 0));
    expect(pitchAtPosition('treble', 6, 0, -2)).toEqual(p('G', 4, -2));
  });

  it('NOT-20: on a staff in concert pitch the clicked pitch is stored as written', () => {
    // Clarinet in B flat: a sounding C4 is a written D4.
    const concert = { semitones: -2, steps: -1 };
    expect(pitchAtPosition('treble', 10, -2, null, concert)).toEqual(p('D', 4));
    expect(pitchAtPosition('treble', 10, 0, null, { semitones: 0, steps: 0 })).toEqual(p('C', 4));
  });
});

describe('time grid (interface § 2.3.6)', () => {
  it('offers event starts and a grid inside rests and long notes, never inside tuplets', () => {
    const s = new Session(emptyDocument());
    expect(clickOnsets(s.voice('P', 0), [1, 1], [1, 4])).toEqual([
      [0, 1],
      [1, 4],
      [1, 2],
      [3, 4],
    ]);
    s.apply(writeAt, piano({ duration: H, tuplet: { actual: 3, normal: 2 } }));
    // A half-note triplet takes the whole measure: only its three starts.
    expect(clickOnsets(s.voice('P', 0), [1, 1], [1, 8])).toEqual([
      [0, 1],
      [1, 3],
      [2, 3],
    ]);
    expect(insideTuplet(s.voice('P', 0), [1, 1], [1, 3])).toBe(true);
    expect(clickOnsets(undefined, [3, 4], [1, 4])).toHaveLength(3);
    expect(eventStartingAt(undefined, [1, 1], [0, 1])).toBe(-1);
    expect(insideTuplet(undefined, [1, 1], [0, 1])).toBe(false);
  });
});

describe('writeAt (interface § 2.3)', () => {
  it('NOT-3: a quarter on the second line writes G4 followed by the rests that complete the measure', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    expect(notation(s.voice('P', 0))).toBe('4 r4 r2');
    expect(s.voice('P', 0).events[0]?.notes[0]?.pitch).toEqual(p('G', 4));
  });

  it('NOT-3: in D major the written F is sharp, with no sign of its own', () => {
    const s = new Session(emptyDocument(2));
    s.apply(writeAt, piano({ pitch: pitchAtPosition('treble', 0, 2, null) }));
    expect(s.voice('P', 0).events[0]?.notes[0]).toMatchObject({ pitch: p('F', 5, 1) });
    expect(s.voice('P', 0).events[0]?.notes[0]?.accidentalDisplay).toBeUndefined();
  });

  it('NOT-4: a half on the last quarter of the last measure becomes two tied quarters in a new measure', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano({ measureId: 'm2', onset: [3, 4], duration: H }));
    expect(s.score().measures).toHaveLength(3);
    expect(notation(s.voice('P', 1))).toBe('r2 r4 4~');
    expect(notation(s.voice('P', 2))).toBe('4 r4 r2');
  });

  it('NOT-5: a click on an event of the same duration adds the note, a second click removes it', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    s.apply(writeAt, piano({ pitch: p('B', 4) }));
    expect(s.voice('P', 0).events[0]?.notes.map((n) => n.pitch.step)).toEqual(['G', 'B']);
    s.apply(writeAt, piano({ pitch: p('B', 4) }));
    expect(s.voice('P', 0).events[0]?.notes).toHaveLength(1);
    s.apply(writeAt, piano());
    expect(notation(s.voice('P', 0))).toBe('r4 r4 r2');
  });

  it('interface § 2.3.5: a different duration replaces what it covers', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    s.apply(writeAt, piano({ duration: H, pitch: p('C', 5) }));
    expect(notation(s.voice('P', 0))).toBe('2 r2');
  });

  it('NOT-4: rests are written from the palette', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano({ rest: true, duration: E }));
    expect(notation(s.voice('P', 0))).toBe('r8 r8 r4 r2');
  });

  it('NOT-7: a chosen tuplet is created at the click, then the note is written into it', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano({ duration: E, tuplet: { actual: 3, normal: 2 } }));
    expect(notation(s.voice('P', 0))).toBe('[3:2 8 r8 r8] r4 r2');
    // Inside the tuplet the choice does not make a second one.
    s.apply(writeAt, piano({ duration: E, onset: [1, 12], tuplet: { actual: 3, normal: 2 }, pitch: p('A', 4) }));
    expect(notation(s.voice('P', 0))).toBe('[3:2 8 8 r8] r4 r2');
  });

  it('NOT-2: writing in voice 2 creates it, made of spaces', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano({ voiceIndex: 1, pitch: p('E', 4) }));
    expect(notation(s.voice('P', 0, 0, 1))).toBe('4 s4 s2');
    expect(s.attempt(writeAt, piano({ voiceIndex: 1, rest: false, pitch: undefined }))).toEqual({
      code: 'invalidArguments',
    });
  });

  it('NOT-6: a courtesy accidental is kept on the written note and on an added one', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano({ courtesy: true }));
    expect(s.voice('P', 0).events[0]?.notes[0]?.accidentalDisplay).toBe('courtesy');
    s.apply(writeAt, piano({ courtesy: true, pitch: p('D', 5) }));
    expect(s.voice('P', 0).events[0]?.notes.every((n) => n.accidentalDisplay === 'courtesy')).toBe(true);
  });

  it('NOT-1, NOT-24: on drums the staff position chooses the sound; an empty position is refused', () => {
    const s = new Session(emptyDocument());
    s.apply(addPart, {
      blockId: 'S',
      instrument: { id: 'drm' },
      name: 'Drums',
      shortName: 'Dr.',
      view: 'staff',
      clefs: ['percussion'],
    });
    const part = s.score().parts[2];
    if (!part) throw new Error('no drums');
    const args = { ...piano(), partId: part.id, rowId: part.rows[0]?.id ?? '' };
    s.apply(writeAt, { ...args, pitch: p('C', 5) });
    expect(s.voice(part.id, 0).events[0]?.notes[0]?.percussionKey).toBe('snare');
    s.apply(writeAt, { ...args, pitch: p('F', 4) });
    expect(s.voice(part.id, 0).events[0]?.notes.map((n) => n.percussionKey)).toEqual(['kick', 'snare']);
    s.apply(writeAt, { ...args, pitch: p('F', 4) });
    expect(s.attempt(writeAt, { ...args, pitch: p('G', 4) })).toEqual({ code: 'noPercussionSound' });
  });

  it('NOT-22: with a grace note chosen, a click on a note adds one before it; a second click takes it away', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    s.apply(writeAt, piano({ pitch: p('A', 4), grace: 'acciaccatura' }));
    expect(s.voice('P', 0).events[0]?.grace).toEqual({ slash: true, notes: [{ pitch: p('A', 4) }] });
    // The rhythm does not change: a grace note takes no time.
    expect(notation(s.voice('P', 0))).toBe('4 r4 r2');
    s.apply(writeAt, piano({ pitch: p('B', 4), grace: 'acciaccatura' }));
    expect(s.voice('P', 0).events[0]?.grace?.notes.map((n) => n.pitch.step)).toEqual(['A', 'B']);
    s.apply(writeAt, piano({ pitch: p('A', 4), grace: 'acciaccatura' }));
    s.apply(writeAt, piano({ pitch: p('B', 4), grace: 'acciaccatura' }));
    expect(s.voice('P', 0).events[0]?.grace).toBeUndefined();
    s.apply(writeAt, piano({ pitch: p('A', 4), grace: 'appoggiatura' }));
    expect(s.voice('P', 0).events[0]?.grace?.slash).toBe(false);
  });

  it('NOT-22: a grace note needs a written note; on a guitar it gets a string and fret', () => {
    const s = new Session(emptyDocument());
    expect(s.attempt(writeAt, piano({ onset: [1, 4], grace: 'acciaccatura' }))).toEqual({ code: 'graceNeedsNote' });
    s.apply(writeAt, { ...piano(), partId: 'G', rowId: 'rg', pitch: p('E', 5) });
    s.apply(writeAt, { ...piano(), partId: 'G', rowId: 'rg', pitch: p('D', 5), grace: 'acciaccatura' });
    expect(s.voice('G', 0).events[0]?.grace?.notes[0]).toMatchObject({ pitch: p('D', 5), string: 2, fret: 3 });
    expect(checkDocument(s.doc)).toEqual([]);
  });

  it('TAB-10: a note written on the staff of a guitar gets its string and fret', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, { ...piano(), partId: 'G', rowId: 'rg', pitch: p('E', 5) });
    expect(s.voice('G', 0).events[0]?.notes[0]).toMatchObject({ string: 1, fret: 0 });
  });

  it('interface § 2.3: the ghost note asks whether a click would be accepted, without changing the document', () => {
    const doc = emptyDocument();
    const ids = { next: (prefix: string) => `${prefix}?` };
    const before = JSON.stringify(doc);
    expect(wouldAccept(doc, writeAt, piano(), { ids })).toBeUndefined();
    expect(
      wouldAccept(doc, writeAt, piano({ onset: [3, 4], duration: H, tuplet: { actual: 3, normal: 2 } }), { ids }),
    ).toEqual({
      code: 'tupletAcrossBarline',
    });
    expect(() =>
      wouldAccept(
        doc,
        () => {
          throw new Error('bug');
        },
        piano(),
        { ids },
      ),
    ).toThrow('bug');
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('refuses a tuplet that would cross the barline, with the reason', () => {
    const s = new Session(emptyDocument());
    expect(s.attempt(writeAt, piano({ onset: [3, 4], duration: H, tuplet: { actual: 3, normal: 2 } }))).toEqual({
      code: 'tupletAcrossBarline',
    });
  });
});

describe('edits', () => {
  it('NOT-19: arrows move by a step in the key, by an octave or by a semitone', () => {
    expect(stepPitch(p('E', 5), 1, 2)).toEqual(p('F', 5, 1));
    expect(stepPitch(p('C', 4), -1, 0)).toEqual(p('B', 3));
    expect(semitonePitch(p('E', 4), 1, 0)).toEqual(p('F', 4));
    expect(semitonePitch(p('F', 4), 1, -1)).toEqual(p('G', 4, -1));
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    s.apply(writeAt, piano({ pitch: p('A', 4) }));
    const ids = s.voice('P', 0).events[0]?.notes.map((n) => n.id) ?? [];
    s.apply(moveNotes, { noteIds: ids, move: 'step', delta: 1 });
    expect(s.voice('P', 0).events[0]?.notes.map((n) => n.pitch.step)).toEqual(['A', 'B']);
    s.apply(moveNotes, { noteIds: ids, move: 'step', delta: -1 });
    s.apply(moveNotes, { noteIds: ids, move: 'octave', delta: 1 });
    expect(s.voice('P', 0).events[0]?.notes.map((n) => n.pitch.octave)).toEqual([5, 5]);
    s.apply(moveNotes, { noteIds: ids, move: 'semitone', delta: -1 });
    expect(s.voice('P', 0).events[0]?.notes[0]?.pitch).toEqual(p('F', 5, 1));
    expect(s.attempt(moveNotes, { noteIds: ids, move: 'octave', delta: 9 })).toEqual({ code: 'invalidArguments' });
    expect(s.attempt(moveNotes, { noteIds: [], move: 'step', delta: 1 })).toEqual({ code: 'invalidArguments' });
  });

  it('NOT-19: the palette changes the duration of the selected events; + and − step through the values', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    const id = s.voice('P', 0).events[0]?.id ?? '';
    s.apply(setDurations, { eventIds: [id], duration: H });
    expect(notation(s.voice('P', 0))).toBe('2 r2');
    expect(s.attempt(setDurations, { eventIds: [], duration: H })).toEqual({ code: 'invalidArguments' });
    expect(shorterOrLonger({ base: 4, dots: 1 }, 1)).toEqual({ base: 8, dots: 1 });
    expect(shorterOrLonger({ base: 1, dots: 0 }, -1)).toBeUndefined();
    expect(shorterOrLonger({ base: 64, dots: 0 }, 1)).toBeUndefined();
  });

  it('NOT-8: T ties to the same note in the next event, unties, and never writes the target', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    const first = s.voice('P', 0).events[0]?.id ?? '';
    expect(s.attempt(toggleTie, { eventId: first })).toEqual({ code: 'nothingToTie' });
    s.apply(writeAt, piano({ onset: [1, 4] }));
    s.apply(toggleTie, { eventId: first });
    expect(s.voice('P', 0).events[0]?.notes[0]?.tieToNext).toBe(true);
    s.apply(toggleTie, { eventId: first });
    expect(s.voice('P', 0).events[0]?.notes[0]?.tieToNext).toBeUndefined();
    const note = s.voice('P', 0).events[0]?.notes[0]?.id ?? '';
    s.apply(toggleTie, { eventId: first, noteId: note });
    expect(s.voice('P', 0).events[0]?.notes[0]?.tieToNext).toBe(true);
    expect(s.attempt(toggleTie, { eventId: first, noteId: 'nope' })).toEqual({ code: 'invalidArguments' });
  });

  it('NOT-16: syllables per verse, with hyphen or extender; empty text removes the syllable', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    const id = s.voice('P', 0).events[0]?.id ?? '';
    s.apply(setSyllable, { eventId: id, verse: 2, text: 'tu', continues: 'none' });
    s.apply(setSyllable, { eventId: id, verse: 1, text: ' ri ', continues: 'hyphen' });
    expect(s.voice('P', 0).events[0]?.lyrics).toEqual([
      { verse: 1, text: 'ri', continues: 'hyphen' },
      { verse: 2, text: 'tu', continues: 'none' },
    ]);
    s.apply(setSyllable, { eventId: id, verse: 1, text: '', continues: 'none' });
    s.apply(setSyllable, { eventId: id, verse: 2, text: '', continues: 'none' });
    expect(s.voice('P', 0).events[0]?.lyrics).toBeUndefined();
    const rest = s.voice('P', 0).events[1]?.id ?? '';
    expect(s.attempt(setSyllable, { eventId: rest, verse: 1, text: 'a', continues: 'none' })).toEqual({
      code: 'invalidArguments',
    });
    expect(s.attempt(setSyllable, { eventId: id, verse: 0, text: 'a', continues: 'none' })).toEqual({
      code: 'invalidArguments',
    });
  });

  it('NOT-18: deleting notes and events leaves complete measures', () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    s.apply(writeAt, piano({ pitch: p('B', 4) }));
    s.apply(writeAt, piano({ onset: [1, 4], pitch: p('C', 5) }));
    const [a, b] = s.voice('P', 0).events;
    s.apply(deleteItems, { noteIds: [a?.notes[1]?.id ?? ''], eventIds: [b?.id ?? ''] });
    expect(notation(s.voice('P', 0))).toBe('4 r4 r2');
    expect(s.attempt(deleteItems, { noteIds: [], eventIds: [] })).toEqual({ code: 'invalidArguments' });
    expect(checkDocument(s.doc)).toEqual([]);
  });

  it('NOT-3 with a key change: the key of the measure decides the accidental of a step', () => {
    const s = new Session(emptyDocument());
    s.apply(setKey, { blockId: 'S', measureId: 'm2', key: { fifths: -1, mode: 'major' } });
    s.apply(writeAt, piano({ measureId: 'm2', pitch: p('B', 4, -1) }));
    expect(s.voice('P', 1).events[0]?.notes[0]?.pitch.alter).toBe(-1);
  });
});

describe('selection runs (NOT-18, interface § 2.7)', () => {
  const written = () => {
    const s = new Session(emptyDocument());
    s.apply(writeAt, piano());
    s.apply(writeAt, piano({ onset: [1, 4], pitch: p('A', 4) }));
    s.apply(writeAt, piano({ measureId: 'm2', pitch: p('B', 4) }));
    s.apply(writeAt, piano({ voiceIndex: 1, onset: [1, 2], pitch: p('E', 4) }));
    return s;
  };

  it('a run goes from anchor to focus in time order, across measures, in one voice only', () => {
    const s = written();
    const first = s.voice('P', 0).events;
    const second = s.voice('P', 0, 0, 1).events;
    const [a, b] = [first[0]?.id ?? '', first[1]?.id ?? ''];
    const c = second[0]?.id ?? '';
    expect(eventRun(s.doc, b, a).map((e) => e.id)).toEqual([a, b]);
    expect(eventRun(s.doc, a, c).map((e) => e.id)).toEqual([c]);
    expect(eventRun(s.doc, 'missing', a).map((e) => e.id)).toEqual([a]);
    expect(eventRun(s.doc, a, 'missing')).toEqual([]);
    const part = s.score().parts[0];
    if (!part) throw new Error('no part');
    expect(voiceEvents(part, 0, 0).map((x) => x.measureIndex)).toContain(1);
  });

  it('← → step over spaces and stop at the ends; the syllable editor goes to the next note', () => {
    const s = written();
    const voice2 = s.voice('P', 0, 0, 1).events;
    const note = voice2.find((e) => e.type === 'notes');
    const space = voice2.find((e) => e.type === 'space');
    expect(note && space).toBeTruthy();
    expect(adjacentEvent(s.doc, note?.id ?? '', -1)).toBeUndefined();
    expect(adjacentEvent(s.doc, space?.id ?? '', 1)?.id).toBe(note?.id);
    const first = s.voice('P', 0).events[0]?.id ?? '';
    expect(adjacentEvent(s.doc, first, -1)).toBeUndefined();
    expect(adjacentEvent(s.doc, 'missing', 1)).toBeUndefined();
    const rest = s.voice('P', 0).events.find((e) => e.type === 'rest');
    expect(nextNoteEvent(s.doc, first)?.notes[0]?.pitch).toEqual(p('A', 4));
    expect(nextNoteEvent(s.doc, rest?.id ?? '')?.notes[0]?.pitch).toEqual(p('B', 4));
  });
});

describe('instruments and new documents (NOT-1)', () => {
  it('every instrument of the list is a valid instrument', () => {
    expect(INSTRUMENT_KEYS).toHaveLength(26);
    for (const key of INSTRUMENT_KEYS) {
      const entry = CATALOG[key];
      const instrument = { id: 'x', ...instrumentDefinition(entry, { name: key, shortName: key }) };
      expect(InstrumentSchema.safeParse(instrument).success, key).toBe(true);
    }
    expect(CATALOG.sevenStringGuitar.fretted?.tuning[6]).toBe(35);
  });

  it('a new score has the chosen instruments, four empty measures in 4/4 and the page of the examples', () => {
    const doc = createScoreDocument([
      { entry: CATALOG.voice, name: 'Voce', shortName: 'V.' },
      { entry: CATALOG.piano, name: 'Pianoforte', shortName: 'Pf.' },
      { entry: CATALOG.classicalGuitar, name: 'Chitarra', shortName: 'Ch.' },
      { entry: CATALOG.drums, name: 'Batteria', shortName: 'Batt.' },
    ]);
    expect(DocumentSchema.safeParse(doc).success).toBe(true);
    expect(checkDocument(doc)).toEqual([]);
    const block = doc.blocks[0];
    expect(block?.type === 'score' && block.parts.map((part) => part.rows.length)).toEqual([1, 2, 1, 1]);
    expect(() => createScoreDocument([])).toThrow(RangeError);
  });
});
