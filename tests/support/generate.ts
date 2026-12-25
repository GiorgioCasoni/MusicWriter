import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * A long score for the timing measures (GEN-4): voice with lyrics, a second voice and piano on two
 * staves, so four staves per system, in 4/4 with quarters, eighths, chords and some accidentals.
 */
export async function generatedScore(measures: number): Promise<string> {
  const base = JSON.parse(await readFile(join(process.cwd(), 'examples', '02-voce-e-pianoforte.mwr'), 'utf8')) as {
    meta: Record<string, unknown>;
    blocks: unknown[];
  };
  let next = 0;
  const id = (prefix: string): string => `${prefix}${(next += 1)}`;
  const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
  const pitch = (raw: number, octave: number) => {
    const index = raw % 14;
    return {
      step: steps[index % 7],
      alter: raw % 11 === 5 ? 1 : 0,
      octave: octave + Math.floor(index / 7),
    };
  };
  const note = (index: number, octave: number) => ({ id: id('n'), pitch: pitch(index, octave) });
  const event = (base: number, notes: { id: string }[], extra: Record<string, unknown> = {}) => ({
    id: id('e'),
    type: 'notes',
    duration: { base, dots: 0 },
    notes,
    ...extra,
  });
  const voice = (events: unknown[]) => ({ voices: [{ events, tuplets: [] }], clefChanges: [] });
  const syllables = ['la', 'ri', 'ga', 'di', 'pro', 'va', 'can', 'to'];

  const melody = (m: number, octave: number, lyrics: boolean) => {
    const at = (k: number) => (m * 3 + k) % 7;
    const sung = (k: number) =>
      lyrics ? { lyrics: [{ verse: 1, text: syllables[(m + k) % 8], continues: 'none' }] } : {};
    return voice([
      event(4, [note(at(0), 4)], sung(0)),
      event(8, [note(at(1), 4)], sung(1)),
      event(8, [note(at(2), 4)], sung(2)),
      event(4, [note(at(3), 4)], sung(3)),
      event(4, [note(at(4), 4)], sung(4)),
    ]);
  };
  const chords = (m: number, octave: number) =>
    voice([0, 1, 2, 3].map((k) => event(4, [note(m + k, octave), note(m + k + 2, octave), note(m + k + 4, octave)])));

  const measureList = Array.from({ length: measures }, (_, m) =>
    m === 0
      ? { id: id('m'), time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }
      : { id: id('m'), ...(m === measures - 1 ? { rightBarline: 'final' } : {}) },
  );
  const part = (
    partId: string,
    instrumentId: string,
    name: string,
    rows: { clef: string }[],
    fill: (m: number, row: number) => unknown,
  ) => ({
    id: partId,
    instrumentId,
    name,
    shortName: name.slice(0, 3),
    view: 'staff',
    showTabRhythm: false,
    visible: true,
    rows: rows.map((r) => ({ id: id('r'), clef: r.clef })),
    measures: Array.from({ length: measures }, (_, m) => ({ rows: rows.map((_, row) => fill(m, row)) })),
  });
  const score = {
    id: 'perf-score',
    type: 'score',
    measures: measureList,
    parts: [
      part('p-voice', 'voc', 'Soprano', [{ clef: 'treble' }], (m) => melody(m, 4, true)),
      part('p-alto', 'voc', 'Contralto', [{ clef: 'treble' }], (m) => melody(m + 2, 4, false)),
      part('p-piano', 'pno', 'Pianoforte', [{ clef: 'treble' }, { clef: 'bass' }], (m, row) =>
        row === 0 ? chords(m, 4) : chords(m, 2),
      ),
    ],
    groups: [],
    spans: [],
    showMeasureNumbers: true,
    showConcertPitch: false,
  };
  return JSON.stringify({
    ...base,
    meta: { ...base.meta, title: `${measures} battute`, subtitle: '' },
    blocks: [score],
  });
}
