/** Every message of checkDocument, each from a valid document broken on purpose. */
import { describe, expect, it } from 'vitest';
import { emptyDocument, loadExample } from '../testing';
import { checkDocument } from './invariants';
import type { MusicDocument, ScoreBlock } from './schema';

const messages = (doc: MusicDocument): string[] => checkDocument(doc).map((i) => i.message);
const score = (doc: MusicDocument): ScoreBlock => {
  const block = doc.blocks.find((b) => b.type === 'score');
  if (block?.type !== 'score') throw new Error('no score');
  return block;
};
function broken(change: (doc: MusicDocument) => void, from: () => MusicDocument = emptyDocument): string[] {
  const doc = from();
  change(doc);
  return messages(doc);
}
const mixed = () => loadExample('01-documento-misto.mwr');

describe('checkDocument, rule by rule', () => {
  it('instruments match their kind', () => {
    expect(
      broken((d) => {
        const guitar = d.instruments[1];
        if (guitar) delete guitar.fretted;
        const drums = d.instruments[2];
        if (drums) delete drums.percussionMap;
      }),
    ).toEqual(
      expect.arrayContaining([
        "'fretted' is for fretted instruments only, and they need it",
        "'percussionMap' is for percussion only, and percussion needs it",
      ]),
    );
  });

  it('chord shapes have one value per string and frets in view', () => {
    const found = broken((d) => {
      const shape = d.shapes.find((s) => s.kind === 'fretted');
      if (shape?.kind !== 'fretted') throw new Error('no shape');
      shape.frets = [...shape.frets.slice(0, -1), 30];
      shape.fingers = [1];
      shape.barres = [{ firstString: 3, lastString: 2, fret: 1 }];
      d.shapes.push({ ...shape, id: 'short', frets: [0] });
    }, mixed);
    expect(found).toEqual(
      expect.arrayContaining([
        'one value per string is needed',
        'fret 30 outside the visible frets',
        'invalid barre strings',
      ]),
    );
  });

  it('blocks refer to shapes that exist, and progressions fill their measures', () => {
    const found = broken((d) => {
      for (const block of d.blocks) {
        if (block.type === 'diagrams' && block.items[0]) block.items[0].shapeId = 'missing';
        if (block.type === 'progression' && block.measures[0]?.chords[0]) block.measures[0].chords[0].beats += 1;
        const chord = block.type === 'lyrics' ? block.sections[0]?.lines[0]?.chords : undefined;
        if (chord?.[0] && chord[1]) chord[1].at = chord[0].at;
      }
    }, mixed);
    expect(found).toEqual(
      expect.arrayContaining([
        'missing chord shape: missing',
        'chord beats do not fill the measure',
        'chords out of order or overlapping',
      ]),
    );
  });

  it('scores: time and key first, instruments, tablature, measure and staff counts, clef changes', () => {
    const found = broken((d) => {
      const s = score(d);
      delete s.measures[0]?.key;
      const [piano, guitar] = s.parts;
      if (!piano || !guitar) throw new Error('parts');
      piano.view = 'tab';
      guitar.rows.push({ id: 'extra', clef: 'bass' });
      piano.measures[0]?.rows[0]?.clefChanges.push({ beforeEventId: 'nowhere', clef: 'alto' });
      piano.measures.pop();
      s.parts.push({ ...piano, id: 'ghost', instrumentId: 'nothing', measures: [] });
      s.groups.push({ firstPartId: 'G', lastPartId: 'P', symbol: 'brace' });
    });
    expect(found).toEqual(
      expect.arrayContaining([
        'the first measure must declare time and key',
        'tablature needs a fretted instrument',
        'tablature allows one logical staff',
        'measure count differs from the block',
        'staff count differs from the part',
        'clef change without event',
        'missing instrument: nothing',
        'invalid part range',
      ]),
    );
  });

  it('voices: length, voice 1 never empty nor made of spaces, events and notes agree', () => {
    const found = broken((d) => {
      const rows = score(d).parts[0]?.measures[0]?.rows;
      const voice = rows?.[0]?.voices[0];
      const bass = rows?.[1]?.voices[0];
      if (!voice || !bass) throw new Error('voices');
      voice.events = [
        {
          id: 'sp',
          type: 'space',
          duration: { base: 1, dots: 0 },
          notes: [{ id: 'nn', pitch: { step: 'C', alter: 0, octave: 4 } }],
        },
      ];
      bass.events = [];
      const second = score(d).parts[0]?.measures[1]?.rows[0]?.voices[0];
      if (second)
        second.tuplets = [{ id: 'tt', firstEventId: second.events[0]?.id ?? '', eventCount: 1, actual: 1, normal: 1 }];
    });
    expect(found).toEqual(
      expect.arrayContaining([
        "voice 1 cannot contain 'space'",
        "only 'notes' events contain notes, at least one",
        'voice 1 cannot be empty',
        'length 0/1 instead of 1/1',
        'tuplet tt needs at least two notes',
      ]),
    );
  });

  it('notes fit their instrument', () => {
    let counter = 0;
    const note = (extra: object) => ({
      id: `nn${String(++counter)}`,
      pitch: { step: 'E' as const, alter: 0, octave: 5 },
      ...extra,
    });
    const found = broken((d) => {
      const s = score(d);
      const piano = s.parts[0]?.measures[0]?.rows[0]?.voices[0];
      const guitar = s.parts[1]?.measures[0]?.rows[0]?.voices[0];
      const second = s.parts[1]?.measures[1]?.rows[0]?.voices[0];
      if (!piano || !guitar || !second) throw new Error('voices');
      piano.events = [
        { id: 'p1', type: 'notes', duration: { base: 1, dots: 0 }, notes: [note({ string: 1, fret: 0 })] },
      ];
      guitar.events = [
        {
          id: 'g1',
          type: 'notes',
          duration: { base: 1, dots: 0 },
          notes: [
            note({ string: 9, fret: 0 }),
            note({ string: 1, fret: 0 }),
            note({ string: 1, fret: 0, ghost: true }),
          ],
        },
      ];
      second.events = [
        { id: 'g2', type: 'notes', duration: { base: 1, dots: 0 }, notes: [note({ string: 2, fret: 5 })] },
      ];
      s.spans.push(
        { id: 'h1', kind: 'hammerPull', fromEventId: 'g1', toEventId: 'g2', side: 'auto' },
        {
          id: 'h2',
          kind: 'slide',
          fromEventId: 'g1',
          toEventId: 'g2',
          fromNoteId: guitar.events[0]?.notes[1]?.id ?? '',
          toNoteId: second.events[0]?.notes[0]?.id ?? '',
          side: 'auto',
        },
        { id: 'h3', kind: 'slur', fromEventId: 'g2', toEventId: 'g1', side: 'auto' },
      );
      const drums = s.parts[1];
      if (drums) drums.instrumentId = 'drm';
    });
    expect(found).toEqual(
      expect.arrayContaining(['string and fret not allowed on this instrument', 'missing or unknown percussionKey']),
    );
    const fretted = broken((d) => {
      const s = score(d);
      const guitar = s.parts[1]?.measures[0]?.rows[0]?.voices[0];
      const second = s.parts[1]?.measures[1]?.rows[0]?.voices[0];
      if (!guitar || !second) throw new Error('voices');
      guitar.events = [
        {
          id: 'g1',
          type: 'notes',
          duration: { base: 1, dots: 0 },
          notes: [
            note({ string: 9, fret: 0 }),
            note({ string: 1, fret: 0 }),
            note({ string: 1, fret: 0, ghost: true }),
          ],
        },
      ];
      second.events = [
        { id: 'g2', type: 'notes', duration: { base: 1, dots: 0 }, notes: [note({ string: 2, fret: 5 })] },
      ];
      s.spans.push(
        { id: 'h1', kind: 'hammerPull', fromEventId: 'g1', toEventId: 'g2', side: 'auto' },
        {
          id: 'h2',
          kind: 'slide',
          fromEventId: 'g1',
          toEventId: 'g2',
          fromNoteId: guitar.events[0]?.notes[1]?.id ?? '',
          toNoteId: second.events[0]?.notes[0]?.id ?? '',
          side: 'auto',
        },
        { id: 'h3', kind: 'slur', fromEventId: 'g2', toEventId: 'g1', side: 'auto' },
      );
    });
    expect(fretted).toEqual(
      expect.arrayContaining([
        'string or fret outside the instrument',
        'two notes on string 1',
        'the two linked notes are needed',
        'the two notes must be on the same string',
        'a span must go forwards in time',
      ]),
    );
  });
});
