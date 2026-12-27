import { expect, type Page } from '@playwright/test';
import { testHook } from './documents';

/** The parts of the document the input tests look at; the rest stays opaque. */
export interface Doc {
  blocks: {
    id: string;
    type: string;
    measures: { id: string }[];
    parts: {
      id: string;
      rows: { id: string }[];
      measures: {
        rows: {
          voices: { events: { id: string; type: string; notes: { id: string }[] }[] }[];
        }[];
      }[];
    }[];
  }[];
}

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Onset = [number, number];

export const readDocument = (page: Page): Promise<Doc> =>
  page.evaluate(() => window.__musicWriterTest.document() as Doc);

/** Waits until the pages show the current document. */
export const laidOut = (page: Page, full = false): Promise<void> =>
  page.evaluate((f) => window.__musicWriterTest.whenLaidOut(f), full);

/** Page millimetres to screen pixels, scrolling the page into view first. */
async function screenPoint(page: Page, pageNumber: number, x: number, y: number, widthMm: number, heightMm: number) {
  const element = page.getByTestId('page').nth(pageNumber - 1);
  await element.scrollIntoViewIfNeeded();
  const box = await element.boundingBox();
  if (!box) throw new Error(`page ${String(pageNumber)} is not on screen`);
  return { x: box.x + (x / widthMm) * box.width, y: box.y + (y / heightMm) * box.height };
}

/** Clicks (or double-clicks) a diagram or a progression measure on the page. */
export async function clickItem(page: Page, itemId: string, double = false): Promise<void> {
  await laidOut(page);
  const items = await page.evaluate(() => window.__musicWriterTest.items());
  const item = items.find((i) => i.itemId === itemId);
  if (!item) throw new Error(`no item ${itemId} on the pages`);
  const point = await screenPoint(page, item.page, item.x, item.y, item.widthMm, item.heightMm);
  if (double) await page.mouse.dblclick(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

export interface StaffTarget {
  part: number;
  row?: number;
  measure: number;
  onset?: Onset;
  pitch?: readonly [Step, number];
  steps?: number;
}

/** Where a click on a staff lands, in screen pixels. */
export async function staffPoint(page: Page, target: StaffTarget) {
  const doc = await readDocument(page);
  const block = doc.blocks.find((b) => b.type === 'score');
  const part = block?.parts[target.part];
  if (!part) throw new Error(`no part ${String(target.part)}`);
  const point = await page.evaluate((t) => window.__musicWriterTest.pointFor(t), {
    partId: part.id,
    rowId: part.rows[target.row ?? 0]?.id ?? '',
    measureIndex: target.measure,
    ...(target.onset ? { onset: target.onset } : {}),
    ...(target.pitch ? { pitch: { step: target.pitch[0], alter: 0, octave: target.pitch[1] } } : {}),
    ...(target.steps !== undefined ? { steps: target.steps } : {}),
  });
  if (!point) throw new Error(`no staff for ${JSON.stringify(target)}`);
  return screenPoint(page, point.page, point.x, point.y, point.widthMm, point.heightMm);
}

/** Moves to a staff point, as a user does before clicking, then clicks: one written note. */
export async function clickStaff(page: Page, target: StaffTarget): Promise<void> {
  const p = await staffPoint(page, target);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await laidOut(page);
}

/** The screen point of a head drawn for an event (and note) of the document. */
export async function headPoint(page: Page, eventId: string, noteIndex = 0) {
  await laidOut(page);
  const heads = await page.evaluate(() => window.__musicWriterTest.heads());
  const head =
    heads.find((h) => h.eventId === eventId && (h.noteIndex ?? 0) === noteIndex && !h.onTab) ??
    heads.find((h) => h.eventId === eventId && !h.onTab);
  if (!head) throw new Error(`no head for ${eventId}`);
  return screenPoint(page, head.page, head.x, head.y, head.widthMm, head.heightMm);
}

/** Clicks a head drawn for an event (and note) of the document. */
export async function clickHead(page: Page, eventId: string, noteIndex = 0, shift = false): Promise<void> {
  const p = await headPoint(page, eventId, noteIndex);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  if (shift) await page.keyboard.up('Shift');
}

/** Selects a measure of a staff by clicking an empty spot of it, in select mode. */
export async function clickMeasure(page: Page, part: number, measure: number, row = 0): Promise<void> {
  await laidOut(page);
  const p = await staffPoint(page, { part, row, measure, steps: 7, onset: [1, 64] });
  await page.mouse.click(p.x - 4, p.y);
}

/** The id of the n-th event of a voice. */
export async function eventId(page: Page, part: number, measure: number, index: number, row = 0, voice = 0) {
  const doc = await readDocument(page);
  const block = doc.blocks.find((b) => b.type === 'score');
  const event = block?.parts[part]?.measures[measure]?.rows[row]?.voices[voice]?.events[index];
  if (!event) throw new Error(`no event ${String(index)} in part ${String(part)} measure ${String(measure)}`);
  return event.id;
}

/** Starts a new score with the given instruments (test ids of the instrument dialog), by mouse. */
export async function newScore(page: Page, instruments: string[]): Promise<void> {
  await testHook(page);
  await page.getByTestId('new-score').click();
  for (const key of instruments) await page.getByTestId(`instrument-${key}`).check();
  await page.getByTestId('instruments-confirm').click();
  await page.getByTestId('page').first().waitFor();
  await laidOut(page, true);
}

/** Types into a properties field and commits it with Enter (text is typed, never music). */
export async function fill(page: Page, testId: string, text: string): Promise<void> {
  const field = page.getByTestId(testId);
  await field.fill(text);
  await field.press('Enter');
  await laidOut(page);
}

export async function expectNotice(page: Page, text: RegExp): Promise<void> {
  await expect(page.getByTestId('notice')).toHaveText(text);
}

export interface TabTarget {
  part: number;
  measure: number;
  /** 1 = the highest string. */
  string: number;
  onset?: Onset;
}

/** Clicks a string of a tablature at a time position: the tablature cursor goes there (interface § 2.4). */
export async function clickTab(page: Page, target: TabTarget): Promise<void> {
  await laidOut(page);
  const doc = await readDocument(page);
  const block = doc.blocks.find((b) => b.type === 'score');
  const part = block?.parts[target.part];
  if (!part) throw new Error(`no part ${String(target.part)}`);
  const point = await page.evaluate((t) => window.__musicWriterTest.pointFor(t), {
    partId: part.id,
    rowId: part.rows[0]?.id ?? '',
    measureIndex: target.measure,
    onset: target.onset ?? [0, 1],
    steps: 2 * (target.string - 1),
    tab: true,
  });
  if (!point) throw new Error(`no tablature for ${JSON.stringify(target)}`);
  const p = await screenPoint(page, point.page, point.x, point.y, point.widthMm, point.heightMm);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('tab-cursor')).toHaveAttribute('data-string', String(target.string));
}

/** Types a fret at the cursor, the digits one after the other as a user does. */
export async function typeFret(page: Page, fret: number): Promise<void> {
  for (const digit of String(fret)) await page.keyboard.press(digit);
  await laidOut(page);
}
