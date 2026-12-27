import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import {
  clickHead,
  headPoint,
  clickMeasure,
  clickStaff,
  eventId,
  fill,
  laidOut,
  newScore,
  readDocument,
  staffPoint,
} from '../support/score-input';
import { stubSaveDialog } from '../support/stub-dialogs';

/** Writing with the mouse on the page (interface § 2.2–2.3, § 2.7), with real pointer events. */

let run: RunningApp;
test.beforeEach(async () => {
  run = await launchApp({ language: 'it' });
});
test.afterEach(async () => {
  await run.close();
});

interface Pitch {
  step: string;
  alter: number;
  octave: number;
}
const firstEvent = async () => {
  const doc = (await readDocument(run.page)) as unknown as {
    blocks: {
      parts: { measures: { rows: { voices: { events: { type: string; notes: { pitch: Pitch }[] }[] }[] }[] }[] }[];
    }[];
  };
  return doc.blocks[0]?.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[0];
};

test('NOT-3: the ghost note names G4 on the second line, and a click writes it', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('mode-write').click();
  const point = await staffPoint(page, { part: 0, measure: 0, pitch: ['G', 4] });
  await page.mouse.move(point.x, point.y);
  await expect(page.getByTestId('ghost')).toHaveAttribute('data-valid', 'true');
  await expect(page.getByTestId('ghost-label')).toHaveText('Sol4');
  // EXP-5: the ghost lives in a layer over the page, never in the drawing that is exported.
  await expect(page.locator('.page-svg [data-testid="ghost"]')).toHaveCount(0);
  await page.mouse.click(point.x, point.y);
  await laidOut(page);
  expect((await firstEvent())?.notes.map((n) => n.pitch)).toEqual([{ step: 'G', alter: 0, octave: 4 }]);
  await expect(page.getByTestId('saved-status')).toHaveText('Modificato');
});

test('NOT-5: a sharp chosen before the click applies to that note only', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('mode-write').click();
  await page.getByTestId('accidental-1').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['F', 4] });
  await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['F', 4] });
  const doc = (await readDocument(page)) as unknown as {
    blocks: { parts: { measures: { rows: { voices: { events: { notes: { pitch: Pitch }[] }[] }[] }[] }[] }[] }[];
  };
  const events = doc.blocks[0]?.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events ?? [];
  expect(events.slice(0, 2).map((e) => e.notes[0]?.pitch.alter)).toEqual([1, 0]);
});

test('NOT-4: two dots on a half; the measure is completed with rests', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('duration-2').click();
  await page.getByTestId('dot-2').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  const doc = (await readDocument(page)) as unknown as {
    blocks: { parts: { measures: { rows: { voices: { events: { type: string; duration: unknown }[] }[] }[] }[] }[] }[];
  };
  const events = doc.blocks[0]?.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events ?? [];
  expect(events.map((e) => [e.type, e.duration])).toEqual([
    ['notes', { base: 2, dots: 2 }],
    ['rest', { base: 8, dots: 0 }],
  ]);
});

test('NOT-18: a measure is copied and pasted on another, as one undo step', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['C', 5] });
  await page.getByTestId('mode-select').click();
  await clickMeasure(page, 0, 0);
  await page.keyboard.press('Control+C');
  await clickMeasure(page, 0, 2);
  await page.keyboard.press('Control+V');
  await laidOut(page);
  type Voices = {
    blocks: { parts: { measures: { rows: { voices: { events: { notes: { pitch: Pitch }[] }[] }[] }[] }[] }[] }[];
  };
  const pitches = async (measure: number) =>
    ((await readDocument(page)) as unknown as Voices).blocks[0]?.parts[0]?.measures[
      measure
    ]?.rows[0]?.voices[0]?.events.map((e) => e.notes.map((n) => `${n.pitch.step}${String(n.pitch.octave)}`).join());
  expect(await pitches(2)).toEqual(await pitches(0));
  expect(await pitches(2)).toEqual(['G4', 'C5', '']);
  await page.keyboard.press('Control+Z');
  expect(await pitches(2)).toEqual(['']);
});

test('NOT-19: dragging a note moves it by steps, as one undo step', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  await page.getByTestId('mode-select').click();
  const id = await eventId(page, 0, 0, 0);
  await clickHead(page, id);
  // The press starts on the drawn head, as a user's does; the pointer then goes up to the line of D5.
  const from = await headPoint(page, id);
  const g4 = await staffPoint(page, { part: 0, measure: 0, pitch: ['G', 4] });
  const d5 = await staffPoint(page, { part: 0, measure: 0, pitch: ['D', 5] });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + d5.y - g4.y, { steps: 8 });
  await page.mouse.up();
  await laidOut(page);
  expect((await firstEvent())?.notes[0]?.pitch).toEqual({ step: 'D', alter: 0, octave: 5 });
  await page.getByTestId('undo').click();
  expect((await firstEvent())?.notes[0]?.pitch).toEqual({ step: 'G', alter: 0, octave: 4 });
});

test('interface § 2.7: arrows move the selected note, Delete leaves a rest, Ctrl+Z undoes each', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  await page.getByTestId('mode-select').click();
  await clickHead(page, await eventId(page, 0, 0, 0));
  await page.keyboard.press('ArrowUp');
  expect((await firstEvent())?.notes[0]?.pitch).toEqual({ step: 'A', alter: 0, octave: 4 });
  await page.keyboard.press('Control+ArrowUp');
  expect((await firstEvent())?.notes[0]?.pitch).toEqual({ step: 'A', alter: 0, octave: 5 });
  await page.keyboard.press('Delete');
  expect((await firstEvent())?.type).toBe('rest');
  for (const expected of [
    { step: 'A', alter: 0, octave: 5 },
    { step: 'A', alter: 0, octave: 4 },
    { step: 'G', alter: 0, octave: 4 },
  ]) {
    await page.keyboard.press('Control+Z');
    expect((await firstEvent())?.notes[0]?.pitch).toEqual(expected);
  }
});

test('drums: a line or space without a sound is refused with a message', async () => {
  const { page } = run;
  await newScore(page, ['drums']);
  await page.getByTestId('mode-write').click();
  const point = await staffPoint(page, { part: 0, measure: 0, pitch: ['B', 4] });
  await page.mouse.move(point.x, point.y);
  await expect(page.getByTestId('ghost')).toHaveAttribute('data-valid', 'false');
  await page.mouse.click(point.x, point.y);
  await expect(page.getByTestId('notice')).toContainText('batteria');
  await clickStaff(page, { part: 0, measure: 0, pitch: ['C', 5] });
  expect((await firstEvent())?.type).toBe('notes');
});

test('GEN-4: after an edit the quick layout of one system places the notes as the full layout does', async () => {
  const { page } = run;
  await newScore(page, ['voice', 'piano']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 1, pitch: ['G', 4] });
  await laidOut(page, true);
  await clickStaff(page, { part: 0, measure: 1, onset: [1, 4], pitch: ['C', 5] });
  const kind = () => page.evaluate(() => window.__musicWriterTest.lastLayoutKind());
  const heads = () =>
    page.evaluate(() =>
      window.__musicWriterTest.heads().map((h) => [h.eventId, Math.round(h.x * 10), Math.round(h.y * 10)]),
    );
  expect(await kind()).toBe('partial');
  const quick = await heads();
  await laidOut(page, true);
  expect(await kind()).toBe('full');
  expect(await heads()).toEqual(quick);
});

test('NOT-12: a repeat played three times says so over its end barline', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await clickMeasure(page, 0, 1);
  await page.getByTestId('repeat-end').check();
  await laidOut(page);
  await expect(page.locator('.page-svg text').filter({ hasText: '×' })).toHaveCount(0);
  await fill(page, 'repeat-times', '3');
  await expect(page.locator('.page-svg text').filter({ hasText: '×3' })).toHaveCount(1);
});

test('NOT-15: a tempo can be only a text; the metronome mark is optional', async () => {
  const { page } = run;
  await newScore(page, ['voice']);
  await clickMeasure(page, 0, 0);
  await page.getByTestId('tempo').check();
  // Without a text the metronome is all the tempo has: it cannot be taken away.
  await expect(page.getByTestId('tempo-metronome')).toBeChecked();
  await expect(page.getByTestId('tempo-metronome')).toBeDisabled();
  await fill(page, 'tempo-text', 'Adagio');
  await page.getByTestId('tempo-metronome').uncheck();
  await expect(page.getByTestId('tempo-bpm')).toHaveCount(0);
  const doc = (await readDocument(page)) as unknown as { blocks: { measures: { tempo?: unknown }[] }[] };
  expect(doc.blocks[0]?.measures[0]?.tempo).toEqual({ text: 'Adagio' });
  await laidOut(page);
  await expect(page.locator('.page-svg text').filter({ hasText: 'Adagio' })).toHaveCount(1);
  await expect(page.locator('.page-svg text').filter({ hasText: /^= / })).toHaveCount(0);
});

test('NOT-1: instruments are added, reordered and removed in the block list', async () => {
  const { page } = run;
  await newScore(page, ['voice', 'piano']);
  await page.getByTestId('add-instrument').click();
  await page.getByTestId('instrument-violin').check();
  await page.getByTestId('instruments-confirm').click();
  const names = page.getByTestId('part').locator('.part-name');
  await expect(names).toHaveText(['Voce', 'Pianoforte', 'Violino']);
  await page.getByRole('button', { name: 'Sposta Violino in su' }).click();
  await expect(names).toHaveText(['Voce', 'Violino', 'Pianoforte']);
  await page.getByRole('button', { name: 'Togli Voce' }).click();
  await expect(names).toHaveText(['Violino', 'Pianoforte']);
  await page.getByTestId('undo').click();
  await expect(names).toHaveText(['Voce', 'Violino', 'Pianoforte']);
});

test('DOC-6, DOC-9: Save writes the document and the window no longer counts as modified', async () => {
  const { app, page, userData } = run;
  await newScore(page, ['voice']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  await expect(page.getByTestId('saved-status')).toHaveText('Modificato');

  // Closing with unsaved changes asks first; Cancel keeps the window and the work.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = () => Promise.resolve({ response: 2, checkboxChecked: false });
  });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await expect(page.getByTestId('saved-status')).toHaveText('Modificato');
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);

  const file = join(userData, 'saved.mwr');
  await stubSaveDialog(app, file);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send('menu:command', 'save');
  });
  await expect(page.getByTestId('saved-status')).toHaveText('Salvato');
  await expect(page.getByTestId('document-name')).toHaveText('saved');
  const saved = JSON.parse(await readFile(file, 'utf8')) as unknown;
  expect(saved).toEqual(await readDocument(page));
});
