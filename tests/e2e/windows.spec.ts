import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { APP_NAME } from '../../src/shared/app';
import { launchApp, type RunningApp } from '../support/app';
import { readDocument } from '../support/score-input';
import { clickMenuItem, stubOpenDialog } from '../support/stub-dialogs';

/** DOC-11: several documents, each in its own window. */

let run: RunningApp;
test.beforeEach(async () => {
  run = await launchApp({ language: 'en', theme: 'light' });
});
test.afterEach(async () => {
  await run.close();
});

const EXAMPLES = join(process.cwd(), 'examples');
const titleOf = (page: Page): Promise<string> => page.title();
const titles = (): Promise<string[]> =>
  run.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter((w) => w.isVisible())
      .map((w) => w.getTitle())
      .sort(),
  );

async function nextWindow(open: () => Promise<void>): Promise<Page> {
  const coming = run.app.waitForEvent('window');
  await open();
  const page = await coming;
  await page.locator('body[data-ready="true"]').waitFor();
  return page;
}

test('DOC-11: a file opened over unsaved changes gets its own window; the first keeps its changes', async () => {
  const { app, page } = run;
  await page.getByTestId('start-empty').click();
  await page.getByTestId('add-block').click();
  await page.getByTestId('add-block-text').click();
  await expect.poll(async () => JSON.stringify(await readDocument(page))).toContain('"type":"text"');
  const before = await readDocument(page);

  // No question about the unsaved changes: the file opens beside them.
  await stubOpenDialog(app, join(EXAMPLES, '01-documento-misto.mwr'));
  const second = await nextWindow(() => clickMenuItem(app, ['File', 'Open…']));
  await expect.poll(() => titleOf(second)).toBe(`01-documento-misto – ${APP_NAME}`);
  expect(await readDocument(page)).toEqual(before);
  await expect(page.getByTestId('saved-status')).toHaveText('Modified');

  // The new window has no unsaved changes: the next file replaces its document, in the same window.
  await second.bringToFront();
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.getTitle().startsWith('01-'))
      ?.focus();
  });
  await stubOpenDialog(app, join(EXAMPLES, '02-voce-e-pianoforte.mwr'));
  await clickMenuItem(app, ['File', 'Open…']);
  await expect.poll(() => titleOf(second)).toBe(`02-voce-e-pianoforte – ${APP_NAME}`);
  expect((await titles()).length).toBe(2);
});

test('DOC-11: File › New window opens an empty one; closing a window leaves the others', async () => {
  const { app, page } = run;
  expect(await titleOf(page)).toBe(APP_NAME);
  const second = await nextWindow(() => clickMenuItem(app, ['File', 'New window']));
  await expect(second.getByTestId('start-empty')).toBeVisible();
  // The start screen of the new window works on its own.
  await second.getByTestId('start-empty').click();
  await expect.poll(() => titleOf(second)).toBe(`Untitled – ${APP_NAME}`);
  expect(await titleOf(page)).toBe(APP_NAME);
  await expect(page.getByTestId('start-empty')).toBeVisible();
  // Closing the new one leaves the first open.
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.getTitle().startsWith('Untitled'))
      ?.close();
  });
  await expect.poll(titles).toEqual([APP_NAME]);
  // The menu now speaks to the window that is left.
  await stubOpenDialog(app, join(EXAMPLES, '01-documento-misto.mwr'));
  await clickMenuItem(app, ['File', 'Open…']);
  await expect.poll(() => titleOf(page)).toBe(`01-documento-misto – ${APP_NAME}`);
});
