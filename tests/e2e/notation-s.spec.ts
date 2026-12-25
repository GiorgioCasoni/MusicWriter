import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { clickHead, clickMeasure, clickStaff, eventId, laidOut, newScore, readDocument } from '../support/score-input';
import { clickMenuItem, menuCommand } from '../support/stub-dialogs';

/** The S requirements of notation (NOT-22…25, TAB-11), written with the interface. */

let run: RunningApp;
test.beforeEach(async () => {
  run = await launchApp({ language: 'en' });
});
test.afterEach(async () => {
  await run.close();
});

interface Event {
  id: string;
  type: string;
  grace?: { slash: boolean; notes: { pitch: { step: string; octave: number } }[] };
  ornament?: string;
  strum?: string;
  articulations?: string[];
  notes: { percussionKey?: string; string?: number; fret?: number }[];
}
interface Score {
  type: string;
  parts: {
    id: string;
    name: string;
    visible: boolean;
    rows: { id: string }[];
    measures: { rows: { voices: { events: Event[] }[] }[] }[];
  }[];
  measures: { navigation?: string[] }[];
  spans: { kind: string; fromEventId: string; toEventId: string }[];
}
const scoreOf = async (page: Page): Promise<Score> =>
  (await readDocument(page)).blocks.find((b) => b.type === 'score') as unknown as Score;
const events = async (page: Page, part = 0, measure = 0): Promise<Event[]> =>
  (await scoreOf(page)).parts[part]?.measures[measure]?.rows[0]?.voices[0]?.events ?? [];
const drawnWithoutErrors = async (page: Page): Promise<void> => {
  await laidOut(page, true);
  await expect(page.locator('[data-error]')).toHaveCount(0);
};

/** Two quarters, G4 and B4, at the start of the first measure. */
async function twoNotes(page: Page, instrument: string): Promise<void> {
  await newScore(page, [instrument]);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['B', 4] });
}

test('NOT-22: grace notes by clicking a note; ornaments, bows, arpeggio; octave and pedal on a range', async () => {
  const { app, page } = run;
  await twoNotes(page, 'piano');
  await page.getByTestId('grace-acciaccatura').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['A', 4] });
  await page.getByTestId('grace-acciaccatura').click();
  await page.getByTestId('grace-appoggiatura').click();
  await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['C', 5] });
  await page.getByTestId('grace-appoggiatura').click();
  const [first, second] = await events(page);
  expect(first?.grace).toEqual({ slash: true, notes: [{ pitch: { step: 'A', alter: 0, octave: 4 } }] });
  expect(second?.grace?.slash).toBe(false);
  // Grace notes take no time: the rhythm is the same.
  expect((await events(page)).map((e) => e.type)).toEqual(['notes', 'notes', 'rest']);

  await page.getByTestId('mode-select').click();
  await clickHead(page, await eventId(page, 0, 0, 0));
  await page.getByTestId('ornament').selectOption('trill');
  await page.getByTestId('strum').selectOption('arpeggio');
  await page.getByTestId('articulation-upBow').check();
  await expect(page.getByTestId('articulation-upBow')).toHaveAccessibleName('Up bow');
  expect((await events(page))[0]).toMatchObject({ ornament: 'trill', strum: 'arpeggio', articulations: ['upBow'] });

  await clickHead(page, await eventId(page, 0, 0, 1), 0, true);
  await clickMenuItem(app, ['Insert', 'Octave up (8va)']);
  await clickMenuItem(app, ['Insert', 'Pedal']);
  const ids = [await eventId(page, 0, 0, 0), await eventId(page, 0, 0, 1)];
  expect((await scoreOf(page)).spans.map((s) => [s.kind, s.fromEventId, s.toEventId])).toEqual([
    ['ottavaUp', ...ids],
    ['pedal', ...ids],
  ]);
  await drawnWithoutErrors(page);
});

test('TAB-11: on a guitar the bow signs are the down and up pick strokes', async () => {
  const { page } = run;
  await twoNotes(page, 'acousticGuitar');
  await page.getByTestId('mode-select').click();
  await clickHead(page, await eventId(page, 0, 0, 0));
  await expect(page.getByTestId('articulation-downBow')).toHaveAccessibleName('Downstroke');
  await page.getByTestId('articulation-downBow').check();
  await clickHead(page, await eventId(page, 0, 0, 1));
  await page.getByTestId('articulation-upBow').check();
  expect((await events(page)).slice(0, 2).map((e) => e.articulations)).toEqual([['downBow'], ['upBow']]);
  await drawnWithoutErrors(page);
});

test('NOT-23: segno, coda, fine and the jumps are set on a measure', async () => {
  const { app, page } = run;
  await twoNotes(page, 'voice');
  await page.getByTestId('mode-select').click();
  await clickMeasure(page, 0, 1);
  await menuCommand(app, 'appendMeasure');
  await expect.poll(async () => (await scoreOf(page)).measures.length).toBe(5);
  await clickMeasure(page, 0, 0);
  await page.getByTestId('navigation-segno').check();
  await clickMeasure(page, 0, 1);
  await page.getByTestId('navigation-toCoda').check();
  await page.getByTestId('navigation-dalSegnoAlCoda').check();
  await clickMeasure(page, 0, 2);
  await page.getByTestId('navigation-coda').check();
  const measures = (await scoreOf(page)).measures;
  expect(measures.slice(0, 3).map((m) => m.navigation)).toEqual([['segno'], ['toCoda', 'dalSegnoAlCoda'], ['coda']]);
  await page.getByTestId('navigation-coda').uncheck();
  expect((await scoreOf(page)).measures[2]?.navigation).toBeUndefined();
  await drawnWithoutErrors(page);
});

test('NOT-24: on drums each line and space is a sound of the drum map', async () => {
  const { page } = run;
  await newScore(page, ['drums']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['F', 4] });
  await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['C', 5] });
  await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['G', 5] });
  expect((await events(page)).slice(0, 2).map((e) => e.notes.map((n) => n.percussionKey))).toEqual([
    ['kick'],
    ['snare', 'hiHat'],
  ]);
  await drawnWithoutErrors(page);
});

test('NOT-25: an instrument can be hidden from the page and the exports; one stays shown', async () => {
  const { page } = run;
  await newScore(page, ['voice', 'piano']);
  /** Whether the first staff of a part is on the pages. */
  const drawn = async (part: number): Promise<boolean> => {
    await laidOut(page, true);
    const target = (await scoreOf(page)).parts[part];
    return page.evaluate(
      (t) => window.__musicWriterTest.pointFor({ partId: t.id, rowId: t.rowId, measureIndex: 0 }) !== undefined,
      { id: target?.id ?? '', rowId: target?.rows[0]?.id ?? '' },
    );
  };
  expect([await drawn(0), await drawn(1)]).toEqual([true, true]);
  const shown = page.getByTestId('part-shown');
  await shown.nth(1).uncheck();
  expect((await scoreOf(page)).parts.map((p) => p.visible)).toEqual([true, false]);
  expect([await drawn(0), await drawn(1)]).toEqual([true, false]);
  // The last instrument shown cannot be hidden.
  await expect(shown.nth(0)).toBeDisabled();
  await shown.nth(1).check();
  expect([await drawn(0), await drawn(1)]).toEqual([true, true]);
});
