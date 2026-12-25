import { describe, expect, it } from 'vitest';
import { soundingMidi } from '../model/pitch';
import type { MusicDocument } from '../model/schema';
import { emptyDocument, GUITAR, notation, Session } from '../testing';
import { eventAtCursor, noteAtCursor, stepCursor, type TabPosition, tabOnsets, typedFret, writeFret } from './tab';

const quarter = { base: 4, dots: 0 } as const;
const eighth = { base: 8, dots: 0 } as const;

const at = (onset: [number, number], string: number, measureId = 'm1'): TabPosition => ({
  blockId: 'S',
  partId: 'G',
  measureId,
  rowId: 'rg',
  voiceIndex: 0,
  onset,
  string,
});

function sevenStrings(): MusicDocument {
  const doc = emptyDocument();
  const gtr = doc.instruments.find((i) => i.id === GUITAR.id);
  if (gtr?.fretted) gtr.fretted.tuning = [64, 59, 55, 50, 45, 40, 35];
  return doc;
}

const guitar = (doc: MusicDocument) => doc.instruments.find((i) => i.id === GUITAR.id) ?? GUITAR;

describe('tablature input', () => {
  it('TAB-2: 12 on the fifth string at the first beat sounds A3 (MIDI 57) and is written A4', () => {
    const s = new Session(emptyDocument());
    s.apply(writeFret, { ...at([0, 1], 5), fret: 12, duration: quarter });
    const note = noteAtCursor(s.doc, at([0, 1], 5));
    expect(note).toMatchObject({ string: 5, fret: 12, pitch: { step: 'A', alter: 0, octave: 4 } });
    expect(note && soundingMidi(note.pitch, guitar(s.doc))).toBe(57);
    expect(notation(s.voice('G', 0))).toBe('4 r4 r2');
  });

  it('TAB-2: two digits within 800 ms make one number; later, or elsewhere, they do not', () => {
    const first = typedFret(null, 1, 1000, 'a');
    expect(first).toEqual({ fret: 1, combined: false });
    expect(typedFret({ digit: 1, at: 1000, place: 'a' }, 2, 1800, 'a')).toEqual({ fret: 12, combined: true });
    expect(typedFret({ digit: 1, at: 1000, place: 'a' }, 2, 1801, 'a')).toEqual({ fret: 2, combined: false });
    expect(typedFret({ digit: 1, at: 1000, place: 'a' }, 2, 1200, 'b')).toEqual({ fret: 2, combined: false });
  });

  it('TAB-2: a second digit rewrites the note it has just written', () => {
    const s = new Session(emptyDocument());
    s.apply(writeFret, { ...at([0, 1], 2), fret: 1, duration: quarter });
    s.apply(writeFret, { ...at([0, 1], 2), fret: 12, duration: quarter });
    expect(eventAtCursor(s.doc, at([0, 1], 2))?.notes).toHaveLength(1);
    expect(noteAtCursor(s.doc, at([0, 1], 2))?.fret).toBe(12);
  });

  it('TAB-2: frets on other strings of an event make a chord, which keeps its duration', () => {
    const s = new Session(emptyDocument());
    s.apply(writeFret, { ...at([0, 1], 5), fret: 3, duration: quarter });
    s.apply(writeFret, { ...at([0, 1], 4), fret: 2, duration: eighth });
    s.apply(writeFret, { ...at([0, 1], 2), fret: 1, duration: eighth });
    const event = eventAtCursor(s.doc, at([0, 1], 2));
    expect(event?.duration).toEqual(quarter);
    expect(event?.notes.map((n) => n.string)).toEqual([5, 4, 2]);
  });

  it('TAB-3: frets from 0 to the last one; a fret outside the instrument is not written', () => {
    const s = new Session(emptyDocument());
    s.apply(writeFret, { ...at([0, 1], 1), fret: 0, duration: quarter });
    s.apply(writeFret, { ...at([1, 4], 1), fret: 24, duration: quarter });
    const before = s.doc;
    expect(s.attempt(writeFret, { ...at([1, 2], 1), fret: 25, duration: quarter })).toEqual({
      code: 'fretOutOfRange',
      details: { max: 24 },
    });
    expect(s.doc).toBe(before);
  });

  it('TAB-3: with a capo the last fret is counted from the capo', () => {
    const doc = emptyDocument();
    const gtr = doc.instruments.find((i) => i.id === GUITAR.id);
    if (gtr?.fretted) gtr.fretted.capo = 5;
    const s = new Session(doc);
    s.apply(writeFret, { ...at([0, 1], 1), fret: 19, duration: quarter });
    expect(s.attempt(writeFret, { ...at([1, 4], 1), fret: 20, duration: quarter })?.code).toBe('fretOutOfRange');
    // Open string with the capo at 5: E4 + 5 = A4, written A5.
    s.apply(writeFret, { ...at([1, 2], 1), fret: 0, duration: quarter });
    expect(noteAtCursor(s.doc, at([1, 2], 1))?.pitch).toEqual({ step: 'A', alter: 0, octave: 5 });
  });

  it('TAB-4: → goes from event to event and through rests on the grid; ← comes back', () => {
    const s = new Session(emptyDocument());
    s.apply(writeFret, { ...at([0, 1], 1), fret: 0, duration: { base: 2, dots: 0 } });
    expect(tabOnsets(s.voice('G', 0), [1, 1], [1, 4])).toEqual([
      [0, 1],
      [1, 2],
      [3, 4],
    ]);
    let p: TabPosition = at([0, 1], 3);
    const right = (): void => {
      const next = stepCursor(s.doc, p, 1, [1, 4]);
      if (!next || next === 'append') throw new Error(String(next));
      p = next;
    };
    right();
    expect(p).toMatchObject({ onset: [1, 2], string: 3, measureId: 'm1' });
    right();
    right();
    expect(p).toMatchObject({ onset: [0, 1], measureId: 'm2' });
    expect(stepCursor(s.doc, p, -1, [1, 4])).toMatchObject({ onset: [3, 4], measureId: 'm1' });
    expect(stepCursor(s.doc, at([0, 1], 1), -1, [1, 4])).toBeUndefined();
  });

  it('TAB-4: → past the last position of the last measure asks for a new measure', () => {
    const s = new Session(emptyDocument());
    expect(stepCursor(s.doc, at([3, 4], 1, 'm2'), 1, [1, 4])).toBe('append');
  });

  it('TAB-1: with seven strings, the open seventh string sounds B1 (MIDI 35)', () => {
    const s = new Session(sevenStrings());
    s.apply(writeFret, { ...at([0, 1], 7), fret: 0, duration: quarter });
    const note = noteAtCursor(s.doc, at([0, 1], 7));
    expect(note && soundingMidi(note.pitch, guitar(s.doc))).toBe(35);
    expect(s.attempt(writeFret, { ...at([1, 4], 8), fret: 0, duration: quarter })?.code).toBe('invalidArguments');
  });

  it('TAB-1: instruments from 3 to 10 strings take frets on every string', () => {
    for (let strings = 3; strings <= 10; strings++) {
      const doc = emptyDocument();
      const gtr = doc.instruments.find((i) => i.id === GUITAR.id);
      if (gtr?.fretted) gtr.fretted.tuning = Array.from({ length: strings }, (_, k) => 64 - 5 * k);
      const s = new Session(doc);
      s.apply(writeFret, { ...at([0, 1], strings), fret: 1, duration: quarter });
      s.apply(writeFret, { ...at([0, 1], 1), fret: 1, duration: quarter });
      expect(eventAtCursor(s.doc, at([0, 1], 1))?.notes).toHaveLength(2);
    }
  });

  it('TAB-4: the cursor in a voice that does not exist yet; writing there creates the voice of spaces', () => {
    const s = new Session(emptyDocument());
    const second = { ...at([0, 1], 2), voiceIndex: 1 };
    expect(tabOnsets(undefined, [1, 1], [1, 4])).toEqual([
      [0, 1],
      [1, 4],
      [1, 2],
      [3, 4],
    ]);
    expect(noteAtCursor(s.doc, second)).toBeUndefined();
    expect(eventAtCursor(s.doc, second)).toBeUndefined();
    expect(stepCursor(s.doc, second, 1, [1, 2])).toMatchObject({ onset: [1, 2] });
    s.apply(writeFret, { ...second, onset: [1, 4], fret: 3, duration: quarter });
    expect(notation(s.voice('G', 0, 0, 1))).toBe('s4 4 s2');
    expect(stepCursor(s.doc, { ...second, measureId: 'nope' }, 1, [1, 4])).toBeUndefined();
    expect(noteAtCursor(s.doc, { ...second, partId: 'nope' })).toBeUndefined();
  });

  it('TAB-4: inside a tuplet the cursor stops on its events only', () => {
    const voice = {
      events: [
        { id: 'a', type: 'notes' as const, duration: eighth, notes: [] },
        { id: 'b', type: 'rest' as const, duration: eighth, notes: [] },
        { id: 'c', type: 'rest' as const, duration: eighth, notes: [] },
        { id: 'd', type: 'rest' as const, duration: { base: 4, dots: 1 } as const, notes: [] },
      ],
      tuplets: [{ id: 't', firstEventId: 'a', eventCount: 3, actual: 3, normal: 2 }],
    };
    expect(tabOnsets(voice, [5, 8], [1, 8])).toEqual([
      [0, 1],
      [1, 12],
      [1, 6],
      [1, 4],
      [3, 8],
      [1, 2],
    ]);
  });

  it('TAB-3: only fretted parts, only existing strings, only whole frets', () => {
    const s = new Session(emptyDocument());
    const piano = { ...at([0, 1], 1), partId: 'P', rowId: 'rt' };
    expect(s.attempt(writeFret, { ...piano, fret: 1, duration: quarter })?.code).toBe('notFretted');
    expect(s.attempt(writeFret, { ...at([0, 1], 0), fret: 1, duration: quarter })?.code).toBe('invalidArguments');
    expect(s.attempt(writeFret, { ...at([0, 1], 1), fret: 1.5, duration: quarter })?.code).toBe('fretOutOfRange');
    expect(s.attempt(writeFret, { ...at([0, 1], 1), fret: -1, duration: quarter })?.code).toBe('fretOutOfRange');
  });
});
