import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { exampleText } from '../support/documents';
import {
  clickHead,
  clickMeasure,
  clickTab,
  eventId,
  fill,
  laidOut,
  newScore,
  readDocument,
  typeFret,
} from '../support/score-input';

/**
 * The guitar part of example 01 written again from an empty window. The notes go in
 * with clicks on the tablature, digits and the technique letters of interface § 2.4; measures, key, tempo
 * and barline with the properties panel.
 * The chord symbol Am7 with its diagram goes in with Ctrl+K and the chord dialog (NOT-17): the
 * comparison looks at the shape it points to, not at its id. Left out: the parts of the instrument
 * definition that no command changes (clef, MIDI program, name).
 */

interface ScoreBlock {
  type: string;
  measures: unknown[];
  parts: { instrumentId: string; rows: { clef?: string }[]; measures: unknown }[];
  spans: unknown[];
  groups: unknown[];
  showMeasureNumbers: boolean;
  showConcertPitch: boolean;
}
interface Doc {
  shapes: { id: string }[];
  instruments: { kind: string; writtenToSounding: unknown; fretted?: unknown }[];
  blocks: ScoreBlock[];
}

/** The music of the score block, ids renamed in order of appearance, chord shapes in place of their ids. */
function music(doc: Doc): unknown {
  const block = doc.blocks.find((b) => b.type === 'score');
  const instrument = doc.instruments[0];
  if (!block || !instrument) throw new Error('no score');
  const names = new Map<string, string>();
  const rename = (id: string): string => {
    const known = names.get(id);
    if (known) return known;
    const name = `#${String(names.size + 1)}`;
    names.set(id, name);
    return name;
  };
  const idKeys = new Set(['id', 'fromEventId', 'toEventId', 'fromNoteId', 'toNoteId', 'firstEventId', 'beforeEventId']);
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(value)) {
        if (key === 'instrumentId' || key === 'clef') continue;
        if (key === 'chord' && v && typeof v === 'object') {
          const { shapeId, ...chord } = v as { shapeId?: string };
          const shape = doc.shapes.find((x) => x.id === shapeId);
          out[key] = { ...chord, shape: shape ? { ...shape, id: undefined } : undefined };
          continue;
        }
        if (key === 'tieToNext' && v === false) continue;
        out[key] = idKeys.has(key) && typeof v === 'string' ? rename(v) : walk(v);
      }
      return out;
    }
    return value;
  };
  return {
    instrument: { kind: instrument.kind, writtenToSounding: instrument.writtenToSounding, fretted: instrument.fretted },
    score: walk({
      measures: block.measures,
      parts: block.parts,
      groups: block.groups,
      spans: block.spans,
      showMeasureNumbers: block.showMeasureNumbers,
      showConcertPitch: block.showConcertPitch,
    }),
  };
}

let run: RunningApp;
test.beforeEach(async () => {
  run = await launchApp({ language: 'it' });
});
test.afterEach(async () => {
  await run.close();
});

const press = async (page: Page, ...keys: string[]): Promise<void> => {
  for (const key of keys) await page.keyboard.press(key);
};

test('the guitar part of example 01, written with the tablature cursor', async () => {
  const { page } = run;
  const expected = music(JSON.parse(await exampleText('01-documento-misto')) as Doc);

  await newScore(page, ['sevenStringGuitar']);
  // Two measures: the new score has four.
  await clickMeasure(page, 0, 2);
  await page.getByTestId('delete-measures').click();
  await laidOut(page);
  await clickMeasure(page, 0, 2);
  await page.getByTestId('delete-measures').click();
  await laidOut(page);
  // Measure 1: A minor, ♩ = 96.
  await clickMeasure(page, 0, 0);
  await page.getByTestId('key-mode').selectOption('minor');
  await page.getByTestId('tempo').check();
  await laidOut(page);
  // Measure 2: final barline.
  await clickMeasure(page, 0, 1);
  await page.getByTestId('barline').selectOption('final');
  await laidOut(page);
  await fill(page, 'part-name', 'Chitarra');

  // Write mode: the palette chooses the duration of new events.
  await page.getByTestId('mode-write').click();

  // Measure 1: open E, then four eighths, then A on string 4 with vibrato.
  await clickTab(page, { part: 0, measure: 0, string: 1 });
  await typeFret(page, 0);
  await page.getByTestId('duration-8').click();
  await press(page, 'ArrowRight', 'ArrowDown');
  await typeFret(page, 1);
  await press(page, 'ArrowRight');
  await typeFret(page, 3);
  await press(page, 'ArrowRight', 'ArrowDown');
  await typeFret(page, 5);
  await press(page, 'ArrowRight');
  await typeFret(page, 7);
  await page.getByTestId('duration-4').click();
  await press(page, 'ArrowRight', 'ArrowDown');
  await typeFret(page, 7);
  await press(page, 'v');
  // Hammer-on from fret 1 to 3 on string 2, slide from 5 to 7 on string 3.
  await clickTab(page, { part: 0, measure: 0, string: 2, onset: [1, 4] });
  await press(page, 'h');
  await clickTab(page, { part: 0, measure: 0, string: 3, onset: [1, 2] });
  await press(page, 's');

  // Measure 2: two chords under palm mute, a bend on fret 15, a dead note.
  await clickTab(page, { part: 0, measure: 1, string: 7 });
  await typeFret(page, 0);
  await press(page, 'ArrowUp');
  await typeFret(page, 2);
  await press(page, 'p', 'ArrowRight');
  await typeFret(page, 5);
  await press(page, 'ArrowDown');
  await typeFret(page, 3);
  await press(page, 'p', 'ArrowRight');
  for (let i = 0; i < 5; i++) await press(page, 'ArrowUp');
  await typeFret(page, 15);
  await press(page, 'b', 'ArrowRight', 'ArrowUp');
  await typeFret(page, 0);
  await press(page, 'x');
  // The chord symbol over the first note, with the open position for a six-string guitar (NOT-17).
  await page.getByTestId('mode-select').click();
  await clickHead(page, await eventId(page, 0, 0, 0));
  await press(page, 'Control+k');
  await page.getByTestId('chord-symbol').fill('Am7');
  await page.getByTestId('chord-instrument').selectOption('preset:standard');
  await page.getByTestId('proposal-library-0').click();
  await page.getByTestId('chord-insert').click();
  await laidOut(page, true);

  expect(music((await readDocument(page)) as unknown as Doc)).toEqual(expected);

  // Every gesture undoes, down to the empty score, and comes back.
  const undo = page.getByTestId('undo');
  let steps = 0;
  while (await undo.isEnabled()) {
    await undo.click();
    steps += 1;
  }
  await laidOut(page);
  const empty = (await readDocument(page)) as unknown as Doc;
  expect(JSON.stringify(empty.blocks.find((b) => b.type === 'score')?.parts)).not.toContain('"fret"');
  // One step per gesture: 6 for measures, key, tempo, barline and name; 12 frets (both digits of 15 are one);
  // 7 technique letters; 1 chord.
  expect(steps).toBe(26);
  const redo = page.getByTestId('redo');
  while (await redo.isEnabled()) await redo.click();
  await laidOut(page, true);
  expect(music((await readDocument(page)) as unknown as Doc)).toEqual(expected);
});
