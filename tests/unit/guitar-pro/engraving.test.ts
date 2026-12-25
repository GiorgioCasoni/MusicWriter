import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { MusicDocument, ScoreBlock } from '../../../src/core/model/schema';
import { buildScoreSpec } from '../../../src/engraving/vexflow/spec';
import { FIXTURES, imported, must } from './files';

/**
 * What the imported files brought to light in the engraver: a tuplet in a tablature without the rhythm,
 * a tie from a dead note, a key signature on a drum staff, a stem on a whole note in the rhythm under the tablature.
 */

interface SpecNote {
  id?: string;
  tab?: { positions: unknown[] };
  drawStem?: boolean;
}
interface SpecVoice {
  notes: SpecNote[];
  tuplets?: { start: number; count: number }[];
}
interface SpecStave {
  id: string;
  key?: string;
  measures: { key?: string; voices: SpecVoice[] }[];
}

const docOf = (name: string): MusicDocument => structuredClone(imported(join(FIXTURES, name)).doc);
const blockOf = (doc: MusicDocument): ScoreBlock =>
  must(
    doc.blocks.find((b) => b.type === 'score'),
    'score block',
  );
const specOf = (doc: MusicDocument) => buildScoreSpec(doc, blockOf(doc));
const staves = (doc: MusicDocument): SpecStave[] => specOf(doc).spec.staves as unknown as SpecStave[];

describe('engraving of imported scores', () => {
  test('NOT-7, TAB-5: a tuplet in staff and tablature view gives its length to the tablature, without drawing it', () => {
    const doc = docOf('prova-completa.gp');
    const spec = specOf(doc);
    const tab = must(
      (spec.spec.staves as unknown as SpecStave[]).find((s) => s.id.endsWith('~tab')),
      'tablature of the guitar',
    );
    const voice = must(tab.measures[0]?.voices[0], 'first voice');
    expect(voice.tuplets).toEqual([{ start: 1, count: 3, options: { numNotes: 3, notesOccupied: 2 } }]);
    const first = must(voice.notes[1]?.id, 'first note of the triplet');
    expect(spec.extras).toContainEqual({ kind: 'hiddenTuplet', note: first });
  });

  test('NOT-8, TAB-8: no tie joins a dead note to a sounding one', () => {
    const doc = docOf('prova-completa.gp');
    const block = blockOf(doc);
    const tied = must(
      block.parts
        .flatMap((p) => p.measures.flatMap((m) => m.rows.flatMap((r) => r.voices.flatMap((v) => v.events))))
        .flatMap((e) => e.notes)
        .find((n) => n.tieToNext),
      'a tied note',
    );
    expect(specOf(doc).spec.continuous?.spans?.some((s) => s.id === `tie-${tied.id}`)).toBe(true);
    tied.dead = true;
    expect(specOf(doc).spec.continuous?.spans?.some((s) => s.id.startsWith(`tie-${tied.id}`))).toBe(false);
  });

  test('NOT-24: a drum staff has no key signature, whatever the key of the score', () => {
    const doc = docOf('prova-completa.gp');
    const drums = must(
      staves(doc).find((s) => s.id.startsWith(must(blockOf(doc).parts[2]?.rows[0]?.id, 'drum row'))),
      'drum staff',
    );
    expect(drums.key).toBe('C');
    expect(drums.measures.every((m) => m.key === undefined)).toBe(true);
    // The guitar keeps its keys: G, then D in measure 4.
    const guitar = must(staves(doc)[0], 'guitar staff');
    expect([guitar.key, guitar.measures[3]?.key]).toEqual(['G', 'D']);
  });

  test('TAB-9: in the rhythm under the tablature a whole note has no stem', () => {
    const doc = docOf('prova-completa.gp');
    const seven = must(
      staves(doc).find((s) => s.id.startsWith(must(blockOf(doc).parts[1]?.rows[0]?.id, 'seven-string row'))),
      'seven-string tablature',
    );
    const whole = must(seven.measures[0]?.voices[0]?.notes[0], 'whole note');
    expect(whole.drawStem).toBe(false);
    const half = must(seven.measures[1]?.voices[0]?.notes[0], 'half note');
    expect(half.drawStem).toBe(true);
  });
});
