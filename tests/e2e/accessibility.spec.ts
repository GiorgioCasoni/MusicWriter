import { expect, type Page, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { axeViolations, describeViolations } from '../support/axe';
import { openExample } from '../support/documents';
import { readDocument } from '../support/score-input';
import { menuCommand, openExportDialog, stubOpenDialog } from '../support/stub-dialogs';

/** GEN-5: keyboard, visible focus, WCAG AA contrast, accessible names. */

const clean = async (page: Page, state: string): Promise<void> => {
  expect(describeViolations(await axeViolations(page)), state).toEqual([]);
};

for (const theme of ['light', 'dark'] as const) {
  test(`GEN-5: no WCAG 2.1 A or AA violation in the main states, ${theme} theme`, async () => {
    const { app, page, close } = await launchApp({ language: 'it', theme });
    try {
      await clean(page, 'start screen');
      await openExample(page, '01-documento-misto');
      await clean(page, 'document');
      await page.getByTestId('block-document').click();
      await clean(page, 'document properties');
      await page.getByTestId('block-diagrams').click();
      await clean(page, 'diagrams chosen');
      await page.getByTestId('diagram-add').click();
      await expect(page.getByTestId('chord-dialog')).toBeVisible();
      await clean(page, 'chord dialog');
      await page.getByTestId('chord-cancel').click();
      await page.getByTestId('block-lyrics').click();
      await clean(page, 'song caret');
      await page.keyboard.press('Escape');
      await page.getByTestId('block-text').first().click();
      await clean(page, 'text caret');
      await page.keyboard.press('Escape');
      await page.getByTestId('add-instrument').click();
      await clean(page, 'instrument dialog');
      await page.keyboard.press('Escape');
      await openExportDialog(app, page);
      await clean(page, 'export dialog');
      await page.keyboard.press('Escape');
      await stubOpenDialog(app, 'tests/fixtures/guitar-pro/semplificazioni.gp');
      await menuCommand(app, 'importGuitarPro');
      await expect(page.getByTestId('import-report')).toBeVisible({ timeout: 30_000 });
      await clean(page, 'import report');
      await page.getByTestId('import-report-close').click();
      await menuCommand(app, 'quickGuide');
      await expect(page.getByTestId('quick-guide')).toBeVisible();
      await clean(page, 'quick guide');
      await page.getByTestId('guide-close').click();
      await menuCommand(app, 'about');
      await expect(page.getByTestId('about-component').first()).toBeVisible();
      await page.getByTestId('about-component').first().locator('summary').click();
      await clean(page, 'about and licences');
      await page.getByTestId('about-close').click();
      await menuCommand(app, 'new');
      await expect(page.getByTestId('start-dialog')).toBeVisible();
      await clean(page, 'start dialog');
    } finally {
      await close();
    }
  });
}

test('GEN-5: the focus is visible on controls and on the pages', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    const outline = (testId: string) =>
      page.getByTestId(testId).evaluate((element) => getComputedStyle(element).outlineStyle);
    await page.getByTestId('block-diagrams').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    expect(await outline('block-diagrams')).not.toBe('none');
    // The pages scroll from the keyboard: they are in the Tab order.
    expect(await page.getByRole('main').getAttribute('tabindex')).toBe('0');
  } finally {
    await close();
  }
});

test('GEN-5: a chord is drawn in the grid with the keyboard only', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    // Chosen from the list with Enter; → chooses its diagrams; Ctrl+K a new one.
    await page.getByTestId('block-diagrams').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('main').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('chord-dialog')).toBeVisible();
    await page.getByTestId('chord-symbol').fill('E');
    await page.getByTestId('chord-grid').focus();
    await expect(page.getByTestId('chord-grid-cursor')).toHaveCount(1);
    // Every string open, then the fifth and fourth strings on fret 2, the third on fret 1.
    for (let s = 6; s >= 1; s -= 1) {
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowDown');
      if (s > 1) await page.keyboard.press('ArrowRight');
    }
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await expect(page.getByTestId('chord-grid-where')).toContainText('String 3, fret 1: dot');
    await page.getByTestId('chord-insert').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('chord-dialog')).toHaveCount(0);
    const doc = (await readDocument(page)) as unknown as {
      shapes: { id: string; frets: unknown[] }[];
      blocks: { type: string; items?: { shapeId: string }[] }[];
    };
    const items = doc.blocks.find((b) => b.type === 'diagrams')?.items ?? [];
    const shape = doc.shapes.find((s) => s.id === items.at(-1)?.shapeId);
    expect(shape?.frets).toEqual([0, 0, 1, 2, 2, 0]);
  } finally {
    await close();
  }
});

test('GEN-5: Copy as image from the keyboard; the panels close and open from View', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await page.getByTestId('block-progression').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('main').focus();
    await page.keyboard.press('Control+Shift+C');
    await expect(page.getByTestId('notice')).toContainText('Image copied to the clipboard', { timeout: 15_000 });

    await expect(page.getByTestId('panel-properties')).toBeVisible();
    await menuCommand(app, 'togglePanelProperties');
    await expect(page.getByTestId('panel-properties')).toHaveCount(0);
    await menuCommand(app, 'togglePanelDocument');
    await expect(page.getByTestId('panel-document')).toHaveCount(0);
    await menuCommand(app, 'togglePanelDocument');
    await menuCommand(app, 'togglePanelProperties');
    await expect(page.getByTestId('panel-document')).toBeVisible();
    await expect(page.getByTestId('panel-properties')).toBeVisible();

    // Below 1280 px the properties start closed.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1100, 760));
    await page.reload();
    await expect(page.getByTestId('panel-document')).toBeVisible();
    await expect(page.getByTestId('panel-properties')).toHaveCount(0);
  } finally {
    await close();
  }
});
