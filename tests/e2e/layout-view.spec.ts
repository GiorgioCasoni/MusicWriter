import { expect, type Page, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openExample, openText } from '../support/documents';
import { clickMeasure, laidOut, readDocument } from '../support/score-input';

/**
 * GEN-4, measure 4: after a change, the full layout lays out the changed blocks in the
 * layout view, off the window's thread, and the pages are the same as a layout made in the window.
 */

/** The pages' markup; VexFlow's ids are counters, unique but not the same from one page to another. */
const pages = async (page: Page) => {
  const { markup, ids } = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll('.page-svg svg')];
    return {
      markup: svgs.map((svg) => svg.outerHTML),
      ids: svgs.flatMap((svg) => [...svg.querySelectorAll('[id]')].map((e) => e.id)),
    };
  });
  expect(new Set(ids).size, 'ids are unique').toBe(ids.length);
  return markup.map((m) => m.replace(/ (id|data-vf-id)="[^"]*"/g, ''));
};
const where = (page: Page) => page.evaluate(() => window.__musicWriterTest.lastLayoutWhere());

test('GEN-4: the full layout after a change runs in the layout view and draws the same pages', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    expect(await where(page)).toBe('window');
    await clickMeasure(page, 0, 1);
    await page.getByTestId('repeat-start').check();
    await laidOut(page, true);
    expect(await where(page)).toBe('view');
    // The layout view is a page of its own, never shown, not a window.
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    const fromView = await pages(page);
    // The same document opened again: new blocks, nothing in the cache, all laid out in the window.
    await openText(page, JSON.stringify(await readDocument(page)), 'again.mwr');
    await laidOut(page, true);
    expect(await where(page)).toBe('window');
    expect(await pages(page)).toEqual(fromView);
  } finally {
    await close();
  }
});

test('GEN-4: after the layout view is gone, the next change makes a new one', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await clickMeasure(page, 0, 1);
    await page.getByTestId('repeat-start').check();
    await laidOut(page, true);
    expect(await where(page)).toBe('view');
    // A crash of the view: every page but the window's goes.
    await app.evaluate(({ webContents, BrowserWindow }) => {
      const own = BrowserWindow.getAllWindows()[0]?.webContents.id;
      for (const contents of webContents.getAllWebContents())
        if (contents.id !== own) contents.forcefullyCrashRenderer();
    });
    await page.getByTestId('repeat-start').uncheck();
    await laidOut(page, true);
    await page.getByTestId('repeat-start').check();
    await laidOut(page, true);
    expect(await where(page)).toBe('view');
  } finally {
    await close();
  }
});
