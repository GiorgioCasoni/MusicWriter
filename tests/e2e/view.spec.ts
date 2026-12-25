import { expect, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openExample } from '../support/documents';

const PX_PER_MM = 96 / 25.4;

test('DOC-5: zoom from the menu, from the toolbar and with Ctrl + wheel', async () => {
  const { app, page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    const first = page.locator('[data-testid="page"]').first();
    const width = async (): Promise<number> => (await first.boundingBox())?.width ?? 0;
    const send = (command: string) =>
      app.evaluate(({ BrowserWindow }, c) => {
        BrowserWindow.getAllWindows()[0]?.webContents.send('menu:command', c);
      }, command);

    await send('zoomActual');
    await expect.poll(width).toBeCloseTo(210 * PX_PER_MM, 0);

    await page.getByTestId('zoom').selectOption('4');
    await expect.poll(width).toBeCloseTo(210 * PX_PER_MM * 4, 0);
    await send('zoomIn');
    await expect.poll(width).toBeCloseTo(210 * PX_PER_MM * 4, 0);

    await page.getByTestId('zoom').selectOption('0.25');
    await expect.poll(width).toBeCloseTo(210 * PX_PER_MM * 0.25, 0);
    await send('zoomOut');
    await expect.poll(width).toBeCloseTo(210 * PX_PER_MM * 0.25, 0);

    // Fit width: the page fills the view but for its padding.
    await send('zoomFitWidth');
    const view = page.locator('main.pages');
    const viewWidth = await view.evaluate((el) => el.clientWidth);
    await expect.poll(width).toBeCloseTo(viewWidth - 48, 0);

    // Fit page: the whole page is visible.
    await send('zoomFitPage');
    const viewHeight = await view.evaluate((el) => el.clientHeight);
    await expect.poll(async () => (await first.boundingBox())?.height ?? 0).toBeLessThanOrEqual(viewHeight - 47);

    // Ctrl + wheel zooms in.
    const before = await width();
    await view.hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await expect.poll(width).toBeGreaterThan(before * 1.2);
  } finally {
    await close();
  }
});

test('DOC-5: the status bar shows the page in view', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await expect(page.getByTestId('page-status')).toHaveText('Page 1 of 2');
    await page.locator('[data-testid="page"]').nth(1).scrollIntoViewIfNeeded();
    await page.locator('main.pages').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.getByTestId('page-status')).toHaveText('Page 2 of 2');
  } finally {
    await close();
  }
});

test('Open: a damaged file is refused with a message and nothing opens', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await page.locator('body[data-test-hook="true"]').waitFor();
    const opened = await page.evaluate(() => window.__musicWriterTest.open('{"formatVersion":1}', 'broken.mwr'));
    expect(opened).toBe(false);
    await expect(page.getByRole('alert')).toContainText('broken.mwr');
    await expect(page.locator('[data-testid="page"]')).toHaveCount(0);
  } finally {
    await close();
  }
});
