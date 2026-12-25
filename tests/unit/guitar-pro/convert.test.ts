/** GPI-2: each element of the list, from the free test file `prova-completa.gp` (alphaTex in fixtures.ts). */
import { describe, expect, it } from 'vitest';
import type { MusicEvent, Part, ScoreBlock } from '../../../src/core/model/schema';
import { FIXTURES, imported, must } from './files';

const { doc, issues } = imported(`${FIXTURES}/prova-completa.gp`);
const block = doc.blocks[0] as ScoreBlock;
const [guitar, seven, drums] = block.parts as [Part, Part, Part];
const voice = (part: Part, measure: number, v = 1): MusicEvent[] =>
  must(part.measures[measure - 1]?.rows[0]?.voices[v - 1], `${part.name} m${String(measure)} v${String(v)}`).events;
const spansOf = (kind: string) => block.spans.filter((s) => s.kind === kind);

describe('GPI-2: what a Guitar Pro file brings', () => {
  it('GPI-2: the complete test file needs no simplification', () => {
    expect(issues).toEqual([]);
  });

  it('GPI-2: title, subtitle and composer', () => {
    expect(doc.meta).toMatchObject({
      title: 'Prova completa',
      subtitle: 'File di prova di Music Writer',
      composer: 'Music Writer',
    });
  });

  it('GPI-2: tracks, tunings and capo', () => {
    expect(block.parts.map((p) => p.name)).toEqual(['Chitarra', 'Sette corde', 'Batteria']);
    expect(doc.instruments.map((i) => i.kind)).toEqual(['fretted', 'fretted', 'percussion']);
    expect(doc.instruments[0]?.fretted).toEqual({ tuning: [64, 59, 55, 50, 45, 40], frets: 24, capo: 2 });
    expect(doc.instruments[1]?.fretted?.tuning).toEqual([64, 59, 55, 50, 45, 40, 33]);
    expect(doc.instruments[0]?.writtenToSounding).toEqual({ semitones: -12, steps: -7 });
    expect(guitar.view).toBe('staff+tab');
    expect(guitar.rows[0]?.clef).toBe('treble8vb');
    expect(seven.view).toBe('tab');
    expect(seven.showTabRhythm).toBe(true);
    expect(drums.rows[0]?.clef).toBe('percussion');
  });

  it('GPI-2: notes take string 1 = the highest, and the pitch includes the capo', () => {
    const chord = must(voice(guitar, 1)[0], 'first chord');
    expect(chord.notes.map((n) => [n.string, n.fret])).toEqual([
      [1, 0],
      [2, 1],
      [3, 2],
      [4, 2],
    ]);
    // String 1 open with the capo at 2 sounds F♯4, written an octave higher.
    expect(chord.notes[0]?.pitch).toEqual({ step: 'F', alter: 1, octave: 5 });
    expect(voice(seven, 1)[0]?.notes[0]).toMatchObject({
      string: 7,
      fret: 0,
      pitch: { step: 'A', alter: 0, octave: 2 },
    });
  });

  it('GPI-2: rests, tuplets and voices', () => {
    expect(voice(guitar, 5).map((e) => e.type)).toEqual(['notes', 'rest']);
    expect(voice(drums, 2)).toMatchObject([{ type: 'rest', fullMeasureRest: true }]);
    const measure1 = must(guitar.measures[0]?.rows[0]?.voices[0], 'measure 1');
    expect(measure1.tuplets).toEqual([
      expect.objectContaining({ eventCount: 3, actual: 3, normal: 2, firstEventId: measure1.events[1]?.id }),
    ]);
    expect(voice(guitar, 6, 2).map((e) => e.notes.map((n) => [n.string, n.fret]))).toEqual([[[1, 7]], [[1, 5]]]);
  });

  it('GPI-2: ties', () => {
    expect(voice(guitar, 4)[0]?.notes[0]?.tieToNext).toBe(true);
    expect(voice(guitar, 4)[1]?.notes[0]).toMatchObject({ string: 1, fret: 5 });
  });

  it('GPI-2: the techniques of TAB-8', () => {
    expect(spansOf('hammerPull')).toHaveLength(2);
    expect(spansOf('slide')).toHaveLength(1);
    expect(spansOf('palmMute')).toEqual([
      expect.objectContaining({ fromEventId: voice(guitar, 2)[0]?.id, toEventId: voice(guitar, 2)[1]?.id }),
    ]);
    expect(spansOf('letRing')).toEqual([
      expect.objectContaining({ fromEventId: voice(guitar, 4)[3]?.id, toEventId: voice(guitar, 4)[3]?.id }),
    ]);
    expect(voice(guitar, 2)[2]?.notes[0]?.dead).toBe(true);
    expect(voice(guitar, 2)[3]?.notes[0]?.ghost).toBe(true);
    expect(voice(guitar, 3).map((e) => e.notes[0]?.bend)).toEqual([
      { kind: 'bend', quarterTones: 4 },
      { kind: 'bendRelease', quarterTones: 4 },
      undefined,
    ]);
    expect(voice(guitar, 5)[0]?.notes[0]?.bend).toEqual({ kind: 'preBend', quarterTones: 4 });
    expect(voice(guitar, 3)[2]?.notes[0]?.harmonic).toBe('natural');
    expect(voice(guitar, 4)[2]?.notes[0]?.harmonic).toBe('artificial');
    expect(voice(guitar, 4)[0]?.notes[0]?.vibrato).toBe(true);
  });

  it('GPI-2: tempo, key, repeats and endings', () => {
    const [m1, m2, m3, m4] = block.measures;
    expect(m1).toMatchObject({ time: { beats: 4, beatType: 4 }, key: { fifths: 1, mode: 'major' }, repeatStart: true });
    expect(m1?.tempo).toEqual({ metronome: { beat: { base: 4, dots: 0 }, bpm: 96 } });
    expect(m2).toMatchObject({ repeatEnd: { times: 2 }, volta: [1] });
    expect(m3).toMatchObject({ volta: [2] });
    expect(m4).toMatchObject({ key: { fifths: 2, mode: 'major' }, tempo: { metronome: { bpm: 120 } } });
  });

  it('GPI-2: a chord with its diagram', () => {
    const chord = voice(guitar, 1)[0]?.chord;
    expect(chord).toMatchObject({ symbol: 'Am', showDiagram: true });
    expect(doc.shapes).toEqual([
      {
        id: chord?.shapeId,
        kind: 'fretted',
        symbol: 'Am',
        tuning: [64, 59, 55, 50, 45, 40],
        frets: [0, 1, 2, 2, 0, 'x'],
        barres: [],
        firstFret: 1,
        visibleFrets: 4,
      },
    ]);
  });

  it('GPI-2: words under the notes, with hyphens', () => {
    const words = voice(guitar, 1).flatMap((e) => e.lyrics ?? []);
    expect(words).toEqual([
      { verse: 1, text: 'Can', continues: 'hyphen' },
      { verse: 1, text: 'to', continues: 'none' },
      { verse: 1, text: 'la', continues: 'none' },
      { verse: 1, text: 'pro', continues: 'hyphen' },
      { verse: 1, text: 'va', continues: 'none' },
    ]);
  });

  it('GPI-2: dynamics where they change, and hairpins', () => {
    expect(voice(guitar, 1)[0]?.dynamic).toBe('mp');
    expect(voice(guitar, 1)[1]?.dynamic).toBeUndefined();
    expect(voice(guitar, 6)[0]?.dynamic).toBe('ff');
    expect(voice(guitar, 7)[0]?.dynamic).toBe('p');
    expect(spansOf('crescendo')).toHaveLength(1);
    expect(spansOf('diminuendo')).toHaveLength(1);
  });

  it('GPI-2: drums on the positions of the drum map', () => {
    expect(voice(drums, 1)[0]?.notes.map((n) => n.percussionKey)).toEqual(['kick', 'hiHat']);
    expect(voice(drums, 1)[1]?.notes.map((n) => n.percussionKey)).toEqual(['snare']);
  });

  it('GPI-1: the .gpx test file holds the same score', () => {
    const gpx = imported(`${FIXTURES}/prova-completa.gpx`).doc;
    // alphaTab reads Guitar Pro 6 tablature-only staves with the notation shown too.
    const sevenOfGpx = must((gpx.blocks[0] as ScoreBlock).parts[1], 'second part');
    expect(sevenOfGpx.view).toBe('staff+tab');
    sevenOfGpx.view = 'tab';
    sevenOfGpx.showTabRhythm = true;
    expect(gpx).toEqual(doc);
  });
});
