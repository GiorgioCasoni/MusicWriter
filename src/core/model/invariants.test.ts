import { describe, expect, it } from 'vitest';
import { emptyDocument, EXAMPLES, loadExample } from '../testing';
import { checkDocument, eventDurations, isAnchorBoundary } from './invariants';
import type { MusicDocument, ScoreBlock } from './schema';

const scoreOf = (doc: MusicDocument): ScoreBlock => {
  const block = doc.blocks.find((b) => b.type === 'score');
  if (block?.type !== 'score') throw new Error('no score');
  return block;
};
const messages = (doc: MusicDocument): string[] => checkDocument(doc).map((i) => i.message);

/** A document with C4 quarter, then a whole-measure rest in the second measure of the treble staff. */
function withNote(): MusicDocument {
  const doc = emptyDocument();
  const voice = scoreOf(doc).parts[0]?.measures[0]?.rows[0]?.voices[0];
  if (!voice) throw new Error('no voice');
  voice.events = [
    {
      id: 'q',
      type: 'notes',
      duration: { base: 4, dots: 0 },
      notes: [{ id: 'n', pitch: { step: 'C', alter: 0, octave: 4 } }],
    },
    { id: 'r1', type: 'rest', duration: { base: 4, dots: 0 }, notes: [] },
    { id: 'r2', type: 'rest', duration: { base: 2, dots: 0 }, notes: [] },
  ];
  return doc;
}

describe('checkDocument', () => {
  it('accepts both examples and the empty test document', () => {
    for (const name of Object.keys(EXAMPLES)) expect(checkDocument(loadExample(name))).toEqual([]);
    expect(checkDocument(emptyDocument())).toEqual([]);
    expect(checkDocument(withNote())).toEqual([]);
  });

  it('rule 6: a tie needs the same pitch in the next event of the voice', () => {
    const doc = withNote();
    const note = scoreOf(doc).parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[0]?.notes[0];
    if (!note) throw new Error('no note');
    note.tieToNext = true;
    expect(messages(doc)).toContain('tie without the same pitch on the same string in the next event');
    const voice = scoreOf(doc).parts[0]?.measures[0]?.rows[0]?.voices[0];
    const next = voice?.events[1];
    if (!next) throw new Error('no event');
    next.type = 'notes';
    next.notes = [{ id: 'n2', pitch: { step: 'C', alter: 0, octave: 4 } }];
    expect(checkDocument(doc)).toEqual([]);
    next.notes = [{ id: 'n2', pitch: { step: 'C', alter: 1, octave: 4 } }];
    expect(messages(doc)).toContain('tie without the same pitch on the same string in the next event');
  });

  it('rule 6 also looks into the next measure', () => {
    const doc = withNote();
    const block = scoreOf(doc);
    const last = block.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[2];
    const first = block.parts[0]?.measures[1]?.rows[0]?.voices[0];
    if (!last || !first) throw new Error('missing');
    last.type = 'notes';
    last.notes = [{ id: 'n3', pitch: { step: 'D', alter: 0, octave: 4 }, tieToNext: true }];
    first.events = [
      {
        id: 'w',
        type: 'notes',
        duration: { base: 1, dots: 0 },
        notes: [{ id: 'n4', pitch: { step: 'D', alter: 0, octave: 4 } }],
      },
    ];
    expect(checkDocument(doc)).toEqual([]);
  });

  it('tuplets may not overlap, nor leave the voice', () => {
    const doc = withNote();
    const voice = scoreOf(doc).parts[0]?.measures[0]?.rows[0]?.voices[0];
    if (!voice) throw new Error('no voice');
    voice.events = ['a', 'b', 'c', 'd'].map((id) => ({ id, type: 'rest', duration: { base: 4, dots: 0 }, notes: [] }));
    voice.tuplets = [
      { id: 't1', firstEventId: 'a', eventCount: 2, actual: 2, normal: 2 },
      { id: 't2', firstEventId: 'b', eventCount: 2, actual: 2, normal: 2 },
    ];
    expect(messages(doc)).toContain('tuplets overlap on b');
    voice.tuplets = [{ id: 't3', firstEventId: 'd', eventCount: 2, actual: 3, normal: 2 }];
    expect(messages(doc)).toContain('tuplet t3 outside the voice');
  });

  it('a whole-measure rest lasts the measure in any time signature', () => {
    const doc = emptyDocument();
    const block = scoreOf(doc);
    block.measures[0] = { id: 'm1', time: { beats: 5, beatType: 8 }, key: { fifths: 0, mode: 'major' } };
    expect(checkDocument(doc)).toEqual([]);
    const voice = block.parts[0]?.measures[0]?.rows[0]?.voices[0];
    if (!voice) throw new Error('no voice');
    expect(eventDurations(voice, [5, 8])).toEqual([[5, 8]]);
    block.measures[0].actualDuration = [1, 8];
    expect(checkDocument(doc)).toEqual([]);
  });

  it('a whole-measure rest is alone in its voice and stored as a whole note', () => {
    const doc = withNote();
    const voice = scoreOf(doc).parts[0]?.measures[0]?.rows[0]?.voices[0];
    const rest = voice?.events[2];
    if (!rest) throw new Error('no rest');
    rest.fullMeasureRest = true;
    expect(messages(doc)).toContain('a whole-measure rest is the only event of its voice');
    expect(messages(doc)).toContain('a whole-measure rest is stored as a whole note');
  });

  it('chords are never anchored inside a character', () => {
    const doc = emptyDocument();
    const lyrics = doc.blocks[1];
    if (lyrics?.type !== 'lyrics') throw new Error('no lyrics');
    const line = lyrics.sections[0]?.lines[0];
    if (!line) throw new Error('no line');
    line.text = 'a😀b';
    line.chords = [{ id: 'c', at: 2, symbol: 'G' }];
    expect(messages(doc)).toContain('chord anchored inside a character');
    line.chords = [{ id: 'c', at: 3, symbol: 'G' }];
    expect(checkDocument(doc)).toEqual([]);
  });

  it('knows grapheme boundaries, combining marks included', () => {
    expect(isAnchorBoundary('éx', 1)).toBe(false);
    expect(isAnchorBoundary('éx', 2)).toBe(true);
    expect(isAnchorBoundary('ab', 7)).toBe(true);
  });

  it('reports duplicate ids, missing references and broken fretted notes', () => {
    const doc = withNote();
    const block = scoreOf(doc);
    block.spans.push({ id: 'q', kind: 'slur', fromEventId: 'q', toEventId: 'zz', side: 'auto' });
    const guitar = block.parts[1]?.measures[0]?.rows[0]?.voices[0];
    if (!guitar) throw new Error('no guitar');
    guitar.events = [
      {
        id: 'g1',
        type: 'notes',
        duration: { base: 1, dots: 0 },
        notes: [
          { id: 'gn1', pitch: { step: 'E', alter: 0, octave: 5 }, string: 1, fret: 1 },
          { id: 'gn2', pitch: { step: 'E', alter: 0, octave: 4 } },
        ],
      },
    ];
    const found = messages(doc);
    expect(found).toContain('duplicate id: q');
    expect(found).toContain('both ends must exist in the same part');
    expect(found).toContain('pitch and fret disagree (64 and 65)');
    expect(found).toContain('string and fret are required');
  });
});
