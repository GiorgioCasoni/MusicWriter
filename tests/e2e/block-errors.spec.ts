import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openExample } from '../support/documents';
import { laidOut, readDocument } from '../support/score-input';
import { menuCommand, stubSaveDialog } from '../support/stub-dialogs';

/** GEN-7: a block or a part of the window that fails leaves the rest usable, and the work can be saved. */

const blockIds = async (page: Page): Promise<string[]> =>
  ((await readDocument(page)) as unknown as { blocks: { id: string }[] }).blocks.map((b) => b.id);
const drawnBlocks = async (page: Page): Promise<string[]> => {
  await laidOut(page, true);
  const pages = await page.evaluate(() => window.__musicWriterTest.slices());
  return [...new Set(pages.flatMap((p) => p.slices.map((s) => s.blockId)))];
};
const fail = (page: Page, id: string, on: boolean): Promise<void> =>
  page.evaluate(
    ([i, f]) => {
      window.__musicWriterTest.failOnPurpose(i, f);
    },
    [id, on] as [string, boolean],
  );

test('GEN-7: a block that cannot be drawn shows a grey box with its reason; the rest works and saves', async () => {
  const { app, page, userData, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    const ids = await blockIds(page);
    const broken = ids[1] ?? '';
    const before = await drawnBlocks(page);
    await fail(page, broken, true);
    await laidOut(page, true);
    const box = page.locator(`[data-error="${broken}"]`);
    await expect(box).toHaveCount(1);
    await expect(box).toContainText('this block cannot be drawn');
    await expect(box).toContainText('made to fail by the tests');
    await expect(box).toContainText('The rest of the document works; you can save.');
    // Every other block is still on the pages.
    expect(await drawnBlocks(page)).toEqual(before);
    // The rest can be changed, and the document saved whole.
    await page.getByTestId('block-document').click();
    await page.getByTestId('meta-title').fill('Ancora qui');
    await page.getByTestId('meta-title').press('Enter');
    const file = join(userData, 'con-errore.mwr');
    await stubSaveDialog(app, file);
    await menuCommand(app, 'save');
    await expect.poll(() => existsSync(file)).toBe(true);
    const saved = JSON.parse(await readFile(file, 'utf8')) as { meta: { title: string }; blocks: { id: string }[] };
    expect(saved.meta.title).toBe('Ancora qui');
    expect(saved.blocks.map((b) => b.id)).toEqual(ids);
    // Once the cause is gone, the block is drawn again.
    await fail(page, broken, false);
    await laidOut(page, true);
    await expect(box).toHaveCount(0);
  } finally {
    await close();
  }
});

test('GEN-7: a panel that fails shows a box; the pages and the other panel keep working', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await fail(page, 'panel:properties', true);
    const box = page.getByTestId('panel-error-properties');
    await expect(box).toBeVisible();
    await expect(box).toContainText('The document is not lost');
    // The block list and the pages are still there.
    await expect(page.getByTestId('block-list')).toBeVisible();
    await expect(page.getByTestId('page').first()).toBeVisible();
    await page.getByTestId('block-document').click();
    await fail(page, 'panel:properties', false);
    await box.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('document-properties')).toBeVisible();
  } finally {
    await close();
  }
});
