import { describe, expect, it } from 'vitest';
import { writeFret } from '../input/tab';
import { checkDocument } from '../model/invariants';
import { soundingMidi } from '../model/pitch';
import { locateNote } from '../model/query';
import type { MusicDocument, Note, Pitch } from '../model/schema';
import { emptyDocument, GUITAR, Session } from '../testing';
import { TUNINGS, tuningName, tuningsFor } from '../theory/tunings';
import { insertEvent } from './events';
import { moveToString, planRetune, setTuning, toggleEventSpan, toggleNoteSpan, toggleNoteTechnique } from './fretted';
import { setNoteProperties } from './notes';

const quarter = { base: 4, dots: 0 } as const;
const STANDARD = [...TUNINGS.standard];

const guitar = (doc: MusicDocument) => {
  const g = doc.instruments.find((i) => i.id === GUITAR.id);
  if (!g?.fretted) throw new Error('no guitar');
  return g;
};

/** Writes frets at quarters of measure 1 (or 2): `[string, fret]` per note of each event. */
function write(s: Session, events: [number, number][][], measureId = 'm1'): void {
  events.forEach((notes, i) => {
    for (const [string, fret] of notes) {
      s.apply(writeFret, {
        blockId: 'S',
        partId: 'G',
        measureId,
        rowId: 'rg',
        voiceIndex: 0,
        onset: [i, 4],
        string,
        fret,
        duration: quarter,
      });
    }
  });
}

const notesOf = (s: Session, measure = 0): Note[][] => s.voice('G', measure).events.map((e) => e.notes);
const stringsFrets = (s: Session, measure = 0) =>
  notesOf(s, measure).map((notes) => notes.map((n) => [n.string, n.fret]));
const sounds = (s: Session, measure = 0) =>
  notesOf(s, measure).map((notes) => notes.map((n) => soundingMidi(n.pitch, guitar(s.doc))));

describe('tunings (TAB-6)', () => {
  it('TAB-6: the tunings of the specification, by number of strings', () => {
    expect(tuningsFor(6)).toEqual(['standard', 'dropD', 'halfStepDown', 'dadgad', 'openG', 'openD']);
    expect(tuningsFor(7)).toEqual(['sevenStandard', 'sevenDropA']);
    expect(TUNINGS.sevenStandard[6]).toBe(35);
    expect(TUNINGS.sevenDropA[6]).toBe(33);
    expect(tuningName([62, 57, 55, 50, 45, 38])).toBe('dadgad');
    expect(tuningName([64, 59, 55, 50, 45, 41])).toBeUndefined();
  });

  it('TAB-6: a custom tuning and a capo; the capo must stay on the neck', () => {
    const s = new Session(emptyDocument());
    s.apply(setTuning, {
      instrumentId: GUITAR.id,
      change: { tuning: [65, 60, 55, 50, 45, 40], capo: 2 },
      mode: 'keepFrets',
    });
    expect(guitar(s.doc).fretted).toMatchObject({ tuning: [65, 60, 55, 50, 45, 40], capo: 2 });
    const bad = { instrumentId: GUITAR.id, mode: 'keepFrets' } as const;
    expect(s.attempt(setTuning, { ...bad, change: { tuning: [64, 59], capo: 0 } })?.code).toBe('invalidArguments');
    expect(s.attempt(setTuning, { ...bad, change: { tuning: STANDARD, capo: 13 } })?.code).toBe('invalidArguments');
    expect(s.attempt(setTuning, { ...bad, change: { tuning: [...STANDARD, 1, 2, 3, 4, 5], capo: 0 } })?.code).toBe(
      'invalidArguments',
    );
  });
});

describe('changing tuning (TAB-7)', () => {
  const dropD = { tuning: [...TUNINGS.dropD], capo: 0 };

  it('TAB-7: keeping the frets, the sounds change', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 0]], [[6, 3]], [[1, 0]]]);
    s.apply(setTuning, { instrumentId: GUITAR.id, change: dropD, mode: 'keepFrets' });
    expect(stringsFrets(s).slice(0, 3)).toEqual([[[6, 0]], [[6, 3]], [[1, 0]]]);
    expect(sounds(s).slice(0, 3)).toEqual([[38], [41], [64]]);
  });

  it('TAB-7: keeping the sounds, the frets change', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 0]], [[6, 3]], [[1, 0]]]);
    s.apply(setTuning, { instrumentId: GUITAR.id, change: dropD, mode: 'keepSounds' });
    expect(stringsFrets(s).slice(0, 3)).toEqual([[[6, 2]], [[6, 5]], [[1, 0]]]);
    expect(sounds(s).slice(0, 3)).toEqual([[40], [43], [64]]);
  });

  it('TAB-7: keeping the sounds, a note stays on its string when it can, else it cannot be played', () => {
    const s = new Session(emptyDocument());
    // Open E on string 6; string 6 tuned down to C2 plays it at fret 4.
    write(s, [[[6, 0]]]);
    const change = { tuning: [62, 57, 53, 48, 43, 36], capo: 0 };
    const plan = planRetune(s.doc, GUITAR.id, change, 'keepSounds');
    expect(plan.unplayable).toEqual([]);
    s.apply(setTuning, { instrumentId: GUITAR.id, change, mode: 'keepSounds' });
    expect(stringsFrets(s)[0]).toEqual([[6, 4]]);
    expect(sounds(s)[0]).toEqual([40]);
    // Tuned up, the low E is out of reach of string 6 and of every other string.
    const up = { tuning: [66, 61, 57, 52, 47, 42], capo: 0 };
    const plan2 = planRetune(s.doc, GUITAR.id, up, 'keepSounds');
    expect(plan2.unplayable.map((u) => [u.string, u.fret, u.measureIndex])).toEqual([[6, 4, 0]]);
  });

  it('TAB-7: in a chord, a moved note takes a string that no other note of the event uses', () => {
    const s = new Session(emptyDocument());
    // A2 on string 6 at fret 5 cannot stay there once string 6 is tuned to B2. String 5 open would play
    // it, but in this chord string 5 has B2; no other string reaches A2 → unplayable.
    write(s, [
      [
        [6, 5],
        [5, 2],
      ],
    ]);
    const plan = planRetune(s.doc, GUITAR.id, { tuning: [64, 59, 55, 50, 45, 47], capo: 0 }, 'keepSounds');
    expect(plan.unplayable.map((u) => u.string)).toEqual([6]);
    // With string 5 free, the A2 moves there.
    const s2 = new Session(emptyDocument());
    write(s2, [[[6, 5]]]);
    s2.apply(setTuning, {
      instrumentId: GUITAR.id,
      change: { tuning: [64, 59, 55, 50, 45, 47], capo: 0 },
      mode: 'keepSounds',
    });
    expect(stringsFrets(s2)[0]).toEqual([[5, 0]]);
  });

  it('TAB-7: unplayable notes are listed first, then removed; an empty event becomes a rest', () => {
    const s = new Session(emptyDocument());
    write(s, [[[1, 20]], [[1, 0]]]);
    const change = { tuning: STANDARD, capo: 7 };
    const plan = planRetune(s.doc, GUITAR.id, change, 'keepFrets');
    expect(plan.unplayable.map((u) => [u.string, u.fret])).toEqual([[1, 20]]);
    expect(stringsFrets(s)[0]).toEqual([[1, 20]]);
    s.apply(setTuning, { instrumentId: GUITAR.id, change, mode: 'keepFrets' });
    expect(s.voice('G', 0).events[0]?.type).toBe('rest');
    expect(sounds(s)[1]).toEqual([71]);
  });

  it('TAB-7: fewer strings: keeping the frets loses the notes of the strings removed', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 3]], [[5, 3]]]);
    const fiveStrings = { tuning: [64, 59, 55, 50, 45], capo: 0 };
    expect(planRetune(s.doc, GUITAR.id, fiveStrings, 'keepFrets').unplayable.map((u) => u.string)).toEqual([6]);
    // Keeping the sounds, G2 on string 6 cannot go anywhere (string 5 is A2 at best), C3 stays.
    expect(planRetune(s.doc, GUITAR.id, fiveStrings, 'keepSounds').unplayable.map((u) => u.string)).toEqual([6]);
  });

  it('TAB-7: more strings: the notes stay where they are', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 3]]]);
    s.apply(setTuning, {
      instrumentId: GUITAR.id,
      change: { tuning: [...TUNINGS.sevenStandard], capo: 0 },
      mode: 'keepSounds',
    });
    expect(stringsFrets(s)[0]).toEqual([[6, 3]]);
  });

  it('TAB-7: tied notes move together and stay tied', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 1]], [[6, 1]]]);
    const first = notesOf(s)[0]?.[0];
    s.apply(setNoteProperties, { noteId: first?.id ?? '', properties: { tieToNext: true } });
    // String 6 tuned up to F#2: F2 is below every string, so both tied notes are unplayable.
    const up = { tuning: [66, 61, 57, 52, 47, 42], capo: 0 };
    expect(planRetune(s.doc, GUITAR.id, up, 'keepSounds').unplayable).toHaveLength(2);
    // Keeping the frets, both follow the string and the tie stays.
    s.apply(setTuning, { instrumentId: GUITAR.id, change: up, mode: 'keepFrets' });
    expect(notesOf(s)[0]?.[0]?.tieToNext).toBe(true);
    expect(sounds(s).slice(0, 2)).toEqual([[43], [43]]);
  });

  it('TAB-7: tied notes that must leave their string move to the same new string', () => {
    const s = new Session(emptyDocument());
    write(s, [[[5, 0]], [[5, 0]]]);
    const first = notesOf(s)[0]?.[0];
    s.apply(setNoteProperties, { noteId: first?.id ?? '', properties: { tieToNext: true } });
    s.apply(setTuning, {
      instrumentId: GUITAR.id,
      change: { tuning: [64, 59, 55, 50, 47, 40], capo: 0 },
      mode: 'keepSounds',
    });
    expect(stringsFrets(s).slice(0, 2)).toEqual([[[6, 5]], [[6, 5]]]);
    expect(notesOf(s)[0]?.[0]?.tieToNext).toBe(true);
  });

  it('TAB-7: moving the capo asks the same question', () => {
    const s = new Session(emptyDocument());
    write(s, [[[2, 3]]]);
    s.apply(setTuning, { instrumentId: GUITAR.id, change: { tuning: STANDARD, capo: 2 }, mode: 'keepSounds' });
    expect(stringsFrets(s)[0]).toEqual([[2, 1]]);
    expect(sounds(s)[0]).toEqual([62]);
    s.apply(setTuning, { instrumentId: GUITAR.id, change: { tuning: STANDARD, capo: 0 }, mode: 'keepFrets' });
    expect(stringsFrets(s)[0]).toEqual([[2, 1]]);
    expect(sounds(s)[0]).toEqual([60]);
  });

  it('TAB-7: hammer-ons whose notes end on different strings are listed as lost', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 0]], [[6, 2]]]);
    const from = notesOf(s)[0]?.[0]?.id ?? '';
    s.apply(toggleNoteSpan, { noteId: from, kind: 'hammerPull' });
    // String 6 up to F2 and string 5 down to E2: the E2 moves to string 5, the F#2 stays on string 6.
    const change = { tuning: [64, 59, 55, 50, 40, 41], capo: 0 };
    const plan = planRetune(s.doc, GUITAR.id, change, 'keepSounds');
    expect(plan.lostSpans.map((x) => x.kind)).toEqual(['hammerPull']);
  });

  it('TAB-7: every part playing the instrument changes; the document stays valid', () => {
    const s = new Session(emptyDocument());
    write(s, [[[3, 2]]], 'm2');
    s.apply(setTuning, { instrumentId: GUITAR.id, change: { tuning: [...TUNINGS.openG], capo: 0 }, mode: 'keepFrets' });
    expect(checkDocument(s.doc)).toEqual([]);
    expect(sounds(s, 1)[0]).toEqual([57]);
  });
});

describe('techniques (TAB-8)', () => {
  const p = (step: Pitch['step'], octave: number): Pitch => ({ step, alter: 0, octave });

  it('TAB-8: dead note, ghost note, vibrato on and off; harmonics natural, artificial, none; bend', () => {
    const s = new Session(emptyDocument());
    write(s, [[[3, 5]]]);
    const noteId = notesOf(s)[0]?.[0]?.id ?? '';
    const note = () => locateNote(s.doc, noteId)?.note;
    for (const technique of ['dead', 'ghost', 'vibrato'] as const) {
      s.apply(toggleNoteTechnique, { noteId, technique });
      expect(note()?.[technique]).toBe(true);
      s.apply(toggleNoteTechnique, { noteId, technique });
      expect(note()?.[technique]).toBeUndefined();
    }
    s.apply(toggleNoteTechnique, { noteId, technique: 'harmonic' });
    expect(note()?.harmonic).toBe('natural');
    s.apply(toggleNoteTechnique, { noteId, technique: 'harmonic' });
    expect(note()?.harmonic).toBe('artificial');
    s.apply(toggleNoteTechnique, { noteId, technique: 'harmonic' });
    expect(note()?.harmonic).toBeUndefined();
    s.apply(toggleNoteTechnique, { noteId, technique: 'bend' });
    expect(note()?.bend).toEqual({ kind: 'bend', quarterTones: 4 });
    s.apply(setNoteProperties, { noteId, properties: { bend: { kind: 'preBend', quarterTones: 2 } } });
    s.apply(setNoteProperties, { noteId, properties: { bend: { kind: 'bendRelease', quarterTones: 6 } } });
    expect(note()?.bend).toEqual({ kind: 'bendRelease', quarterTones: 6 });
    s.apply(toggleNoteTechnique, { noteId, technique: 'bend' });
    expect(note()?.bend).toBeUndefined();
  });

  it('TAB-8: techniques are for fretted instruments only', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, {
      blockId: 'S',
      partId: 'P',
      measureId: 'm1',
      rowId: 'rt',
      voiceIndex: 0,
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ pitch: p('C', 4) }] },
    });
    const noteId = s.voice('P', 0).events[0]?.notes[0]?.id ?? '';
    expect(s.attempt(toggleNoteTechnique, { noteId, technique: 'dead' })?.code).toBe('notFretted');
  });

  it('TAB-8: hammer-on/pull-off and slide go to the note on the same string in the next event', () => {
    const s = new Session(emptyDocument());
    write(s, [[[2, 1]], [[2, 3]], [[3, 5]]]);
    const [a, b] = notesOf(s).map((n) => n[0]?.id ?? '');
    s.apply(toggleNoteSpan, { noteId: a ?? '', kind: 'hammerPull' });
    expect(s.score().spans).toMatchObject([{ kind: 'hammerPull', fromNoteId: a, toNoteId: b }]);
    s.apply(toggleNoteSpan, { noteId: a ?? '', kind: 'hammerPull' });
    expect(s.score().spans).toEqual([]);
    s.apply(toggleNoteSpan, { noteId: a ?? '', kind: 'slide' });
    expect(s.score().spans).toMatchObject([{ kind: 'slide' }]);
    // The third note is on another string: nothing to link to.
    expect(s.attempt(toggleNoteSpan, { noteId: b ?? '', kind: 'slide' })?.code).toBe('noNoteOnString');
  });

  it('TAB-8: palm mute and let ring grow note by note, shrink, split and join', () => {
    const s = new Session(emptyDocument());
    write(s, [[[6, 0]], [[6, 0]], [[6, 0]], [[6, 0]]]);
    const ids = s.voice('G', 0).events.map((e) => e.id);
    const pm = () => s.score().spans.map((x) => [ids.indexOf(x.fromEventId), ids.indexOf(x.toEventId)]);
    const press = (i: number): void => {
      s.apply(toggleEventSpan, { eventId: ids[i] ?? '', kind: 'palmMute' });
    };
    press(0);
    expect(pm()).toEqual([[0, 0]]);
    press(1);
    press(2);
    press(3);
    expect(pm()).toEqual([[0, 3]]);
    press(1);
    expect(pm()).toEqual([
      [0, 0],
      [2, 3],
    ]);
    press(1);
    expect(pm()).toEqual([[0, 3]]);
    press(3);
    press(0);
    expect(pm()).toEqual([[1, 2]]);
    s.apply(toggleEventSpan, { eventId: ids[0] ?? '', kind: 'letRing' });
    expect(
      s
        .score()
        .spans.map((x) => x.kind)
        .sort(),
    ).toEqual(['letRing', 'palmMute']);
    expect(checkDocument(s.doc)).toEqual([]);
  });
});

describe('string of a note (TAB-10)', () => {
  const p = (step: Pitch['step'], octave: number): Pitch => ({ step, alter: 0, octave });

  it('TAB-10: a note from the staff goes to the free string with the lowest fret', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, {
      blockId: 'S',
      partId: 'G',
      measureId: 'm1',
      rowId: 'rg',
      voiceIndex: 0,
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ pitch: p('B', 4) }, { pitch: p('E', 5) }] },
    });
    // Written B4 and E5 sound B3 and E4: open strings 2 and 1.
    expect(stringsFrets(s)[0]).toEqual([
      [2, 0],
      [1, 0],
    ]);
  });

  it('TAB-10: Alt + arrows move the same sound to the next string that can play it', () => {
    const s = new Session(emptyDocument());
    write(s, [[[1, 5]]]);
    const noteId = notesOf(s)[0]?.[0]?.id ?? '';
    s.apply(moveToString, { noteId, direction: 1 });
    expect(stringsFrets(s)[0]).toEqual([[2, 10]]);
    s.apply(moveToString, { noteId, direction: 1 });
    expect(stringsFrets(s)[0]).toEqual([[3, 14]]);
    s.apply(moveToString, { noteId, direction: -1 });
    s.apply(moveToString, { noteId, direction: -1 });
    expect(stringsFrets(s)[0]).toEqual([[1, 5]]);
    expect(s.attempt(moveToString, { noteId, direction: -1 })?.code).toBe('noPlayableString');
  });

  it('TAB-10: a string taken in the event is skipped', () => {
    const s = new Session(emptyDocument());
    write(s, [
      [
        [1, 5],
        [2, 5],
      ],
    ]);
    const a = notesOf(s)[0]?.find((n) => n.string === 1)?.id ?? '';
    s.apply(moveToString, { noteId: a, direction: 1 });
    expect(notesOf(s)[0]?.map((n) => [n.string, n.fret])).toEqual([
      [2, 5],
      [3, 14],
    ]);
    expect(checkDocument(s.doc)).toEqual([]);
  });

  it('TAB-10: only notes of fretted instruments change string', () => {
    const s = new Session(emptyDocument());
    s.apply(insertEvent, {
      blockId: 'S',
      partId: 'P',
      measureId: 'm1',
      rowId: 'rt',
      voiceIndex: 0,
      onset: [0, 1],
      duration: quarter,
      content: { type: 'notes', notes: [{ pitch: p('C', 4) }] },
    });
    const noteId = s.voice('P', 0).events[0]?.notes[0]?.id ?? '';
    expect(s.attempt(moveToString, { noteId, direction: 1 })?.code).toBe('notFretted');
    expect(s.attempt(toggleNoteSpan, { noteId, kind: 'slide' })?.code).toBe('notFretted');
    expect(() => planRetune(s.doc, 'pno', { tuning: STANDARD, capo: 0 }, 'keepFrets')).toThrow();
    expect(() => planRetune(s.doc, 'nope', { tuning: STANDARD, capo: 0 }, 'keepFrets')).toThrow();
    const restId = s.voice('G', 0).events[0]?.id ?? '';
    expect(s.attempt(toggleEventSpan, { eventId: restId, kind: 'palmMute' })?.code).toBe('invalidArguments');
  });
});
