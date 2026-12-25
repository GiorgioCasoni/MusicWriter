import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { exampleText } from '../support/documents';
import {
  clickHead,
  clickMeasure,
  clickStaff,
  eventId,
  fill,
  laidOut,
  newScore,
  readDocument,
  type StaffTarget,
} from '../support/score-input';

/**
 * Example 02 written again from an empty window, music by mouse only. The
 * keyboard types text only ("Andante", "A", the syllables, the volta numbers); the title and subtitle
 * (meta) are not part of the comparison.
 */

/** Ids renamed in order of appearance, `tieToNext: false` as absent, meta left out. */
function normalized(doc: unknown): unknown {
  const names = new Map<string, string>();
  const rename = (id: string): string => {
    let name = names.get(id);
    if (!name) {
      name = `#${String(names.size + 1)}`;
      names.set(id, name);
    }
    return name;
  };
  const idKeys = new Set(['id', 'instrumentId', 'fromEventId', 'toEventId', 'firstEventId', 'beforeEventId']);
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(value)) {
        if (key === 'meta') continue;
        if (key === 'tieToNext' && v === false) continue;
        out[key] = idKeys.has(key) && typeof v === 'string' ? rename(v) : walk(v);
      }
      return out;
    }
    return value;
  };
  return walk(doc);
}

let run: RunningApp;
let page: Page;
const history: string[] = [];

/** Every gesture that changes the document leaves one state behind, for the undo check. */
async function record(): Promise<void> {
  const text = JSON.stringify(await readDocument(page));
  if (history[history.length - 1] !== text) history.push(text);
}

const click = (id: string) => page.getByTestId(id).click();

async function write(target: StaffTarget): Promise<void> {
  await clickStaff(page, target);
  await record();
}

async function selectMode(): Promise<void> {
  await click('mode-select');
}

test.beforeAll(async () => {
  run = await launchApp({ language: 'it' });
  page = run.page;
  await page.setViewportSize({ width: 1500, height: 1000 }).catch(() => undefined);
});

test.afterAll(async () => {
  await run.close();
});

test('example 02 is written again with clicks only, and every gesture undoes and redoes', async () => {
  test.setTimeout(240_000);
  await newScore(page, ['voice', 'piano']);
  await page.getByTestId('zoom').selectOption('1');
  await record();
  const VOICE = 0;
  const PIANO = 1;

  // Measure 1: 3/4, a quarter pickup, "Andante" at quarter = 84; a fifth measure at the end.
  await clickMeasure(page, VOICE, 0);
  await fill(page, 'time-beats', '3');
  await record();
  await page.getByTestId('pickup').check();
  await record();
  await page.getByTestId('tempo').check();
  await record();
  await fill(page, 'tempo-text', 'Andante');
  await record();
  await fill(page, 'tempo-bpm', '84');
  await record();
  await click('append-measure');
  await record();

  // Measures 2, 4 and 5: repeat, rehearsal mark, endings, final barline.
  await clickMeasure(page, VOICE, 1);
  await page.getByTestId('repeat-start').check();
  await record();
  await fill(page, 'rehearsal', 'A');
  await record();
  await clickMeasure(page, VOICE, 3);
  await page.getByTestId('repeat-end').check();
  await record();
  await fill(page, 'volta', '1');
  await record();
  await clickMeasure(page, VOICE, 4);
  await fill(page, 'volta', '2');
  await record();
  await page.getByTestId('barline').selectOption('final');
  await record();

  // The voice.
  await click('mode-write');
  await click('duration-4');
  await write({ part: VOICE, measure: 0, pitch: ['G', 4] });
  await click('duration-2');
  await write({ part: VOICE, measure: 1, pitch: ['C', 5] });
  await click('duration-4');
  await write({ part: VOICE, measure: 1, onset: [1, 2], pitch: ['D', 5] });
  await click('duration-8');
  await click('tuplet');
  await page.getByTestId('tuplet-ratio').selectOption('3:2');
  await write({ part: VOICE, measure: 2, pitch: ['G', 4] });
  await write({ part: VOICE, measure: 2, onset: [1, 12], pitch: ['A', 4] });
  await write({ part: VOICE, measure: 2, onset: [1, 6], pitch: ['B', 4] });
  await click('duration-2');
  await write({ part: VOICE, measure: 2, onset: [1, 4], pitch: ['E', 5] });
  await write({ part: VOICE, measure: 3, pitch: ['D', 5] });
  await click('duration-4');
  await write({ part: VOICE, measure: 3, onset: [1, 2], pitch: ['D', 5] });
  await click('duration-2');
  await click('dot');
  await write({ part: VOICE, measure: 4, pitch: ['C', 5] });

  // The piano: rests in the pickup, chords, a second voice in measure 3.
  await click('dot');
  await click('duration-4');
  await click('rest');
  await write({ part: PIANO, row: 0, measure: 0, steps: 4 });
  await write({ part: PIANO, row: 1, measure: 0, steps: 4 });
  await click('rest');
  await write({ part: PIANO, measure: 1, pitch: ['E', 4] });
  await write({ part: PIANO, measure: 1, pitch: ['G', 4] });
  await click('duration-2');
  await write({ part: PIANO, measure: 1, onset: [1, 4], pitch: ['F', 4] });
  await write({ part: PIANO, measure: 1, onset: [1, 4], pitch: ['A', 4] });
  await click('dot');
  await write({ part: PIANO, row: 1, measure: 1, pitch: ['C', 3] });
  await write({ part: PIANO, measure: 2, pitch: ['G', 4] });
  await write({ part: PIANO, measure: 3, pitch: ['F', 4] });
  await write({ part: PIANO, measure: 3, pitch: ['B', 4] });
  await write({ part: PIANO, row: 1, measure: 3, pitch: ['G', 2] });
  for (const pitch of [
    ['E', 4],
    ['G', 4],
    ['C', 5],
  ] as const)
    await write({ part: PIANO, measure: 4, pitch });
  for (const pitch of [
    ['C', 2],
    ['C', 3],
  ] as const)
    await write({ part: PIANO, row: 1, measure: 4, pitch });
  await click('dot');
  await click('duration-4');
  for (const [onset, pitch] of [
    [
      [0, 1],
      ['G', 2],
    ],
    [
      [1, 4],
      ['D', 3],
    ],
    [
      [1, 2],
      ['B', 3],
    ],
  ] as const)
    await write({ part: PIANO, row: 1, measure: 2, onset: [onset[0], onset[1]], pitch: [pitch[0], pitch[1]] });
  await click('voice-2');
  await write({ part: PIANO, measure: 2, pitch: ['E', 4] });
  await click('duration-2');
  await write({ part: PIANO, measure: 2, onset: [1, 4], pitch: ['D', 4] });
  await click('voice-1');

  // Marks, by selecting with the mouse.
  await selectMode();
  await clickHead(page, await eventId(page, VOICE, 3, 0));
  await click('tie');
  await record();
  await clickHead(page, await eventId(page, VOICE, 1, 0));
  await clickHead(page, await eventId(page, VOICE, 2, 3), 0, true);
  await click('slur');
  await record();
  await page.getByTestId('span-side-slur').selectOption('above');
  await record();
  const [chordP, chordMf] = [await eventId(page, PIANO, 1, 0), await eventId(page, PIANO, 1, 1)];
  await clickHead(page, chordP);
  await clickHead(page, chordMf, 0, true);
  await click('crescendo');
  await record();
  await clickHead(page, chordP);
  await page.getByTestId('dynamic').selectOption('p');
  await record();
  await clickHead(page, chordMf);
  await page.getByTestId('dynamic').selectOption('mf');
  await record();
  await clickHead(page, await eventId(page, PIANO, 3, 0, 1));
  await page.getByTestId('articulation-tenuto').check();
  await record();
  await clickHead(page, await eventId(page, PIANO, 4, 0));
  await page.getByTestId('articulation-fermata').check();
  await record();
  await clickHead(page, await eventId(page, PIANO, 4, 0, 1));
  await page.getByTestId('articulation-fermata').check();
  await record();

  // The lyrics: one field that walks along the notes.
  await clickHead(page, await eventId(page, VOICE, 0, 0));
  await click('lyrics');
  const field = page.getByTestId('lyrics-editor');
  for (const [text, key] of [
    ['La', ' '],
    ['ri', '-'],
    ['ga', '_'],
    ['di', '-'],
    ['pro', '-'],
    ['va', '_'],
    ['ga', ' '],
    ['pro', '_'],
    ['', ' '],
    ['va.', 'Enter'],
  ] as const) {
    await field.fill(text);
    await field.press(key === ' ' ? 'Space' : key);
    await laidOut(page);
    await record();
  }
  await expect(field).toHaveCount(0);

  await laidOut(page, true);
  const written = await readDocument(page);
  expect(normalized(written)).toEqual(normalized(JSON.parse(await exampleText('02-voce-e-pianoforte'))));

  await page.screenshot({ path: test.info().outputPath('rewritten.png') });
  expect(history.length).toBeGreaterThan(60);

  // DOC-7: every gesture undoes, back to the empty score, and redoes to the end.
  await page.locator('main.pages').focus();
  for (let i = history.length - 2; i >= 0; i--) {
    await page.keyboard.press('Control+Z');
    expect(JSON.stringify(await readDocument(page)), `undo to state ${String(i)}`).toBe(history[i]);
  }
  await expect(page.getByTestId('undo')).toBeDisabled();
  for (let i = 1; i < history.length; i++) {
    await page.keyboard.press(i % 2 ? 'Control+Y' : 'Control+Shift+Z');
    expect(JSON.stringify(await readDocument(page)), `redo to state ${String(i)}`).toBe(history[i]);
  }
  await laidOut(page, true);
  expect(normalized(await readDocument(page))).toEqual(normalized(written));
});
