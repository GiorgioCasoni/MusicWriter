import { readFile } from 'node:fs/promises';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { pngInfo } from '../../src/export/png-chunks';
import { launchApp } from '../support/app';
import { openExample } from '../support/documents';
import { laidOut } from '../support/score-input';
import { confirmExport, menuCommand, openExportDialog, stubSaveDialog } from '../support/stub-dialogs';

/** The cropped selection (EXP-3), Copy as image (EXP-7) and Print (EXP-6). */

const POINTS_PER_MM = 72 / 25.4;

/** The size the export window shows: millimetres and pixels. */
async function shownSize(page: Page) {
  const text = (await page.getByTestId('export-size').textContent()) ?? '';
  const [w = 0, h = 0, px = 0, py = 0] = [...text.matchAll(/[\d.,]+(?= ×| mm| pixel)|(?<=× )[\d.,]+/g)].map((m) =>
    Number(m[0].replace(/,/g, '')),
  );
  return { w, h, px, py };
}

/** Clicks the centre of a diagram of the first diagrams block. */
async function chooseDiagram(page: Page, index: number): Promise<void> {
  await laidOut(page, true);
  const pages = await page.evaluate(() => window.__musicWriterTest.slices());
  const first = pages[0];
  const item = first?.items.filter((i) => i.blockId === first.items[0]?.blockId)[index];
  if (!first || !item) throw new Error('no diagram');
  const element = page.getByTestId('page').first();
  const box = await element.boundingBox();
  if (!box) throw new Error('no page');
  await page.mouse.click(
    box.x + ((item.x + item.w / 2) / first.widthMm) * box.width,
    box.y + ((item.y + item.h / 2) / first.heightMm) * box.height,
  );
}

test('EXP-3: a block chosen in the list is exported cropped, with the margin; the choices are remembered', async () => {
  const { app, page, userData, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await openExportDialog(app, page);
    // Nothing chosen: the selection cannot be picked.
    await expect(page.getByTestId('export-selection')).toBeDisabled();
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByTestId('block-progression').click();
    await openExportDialog(app, page);
    await page.getByTestId('export-selection').check();
    await page.getByLabel('PNG image').check();
    await page.getByTestId('export-margin').fill('0');
    const tight = await shownSize(page);
    await page.getByTestId('export-margin').fill('5');
    const loose = await shownSize(page);
    expect(loose.w - tight.w).toBeCloseTo(10, 0);
    expect(loose.h - tight.h).toBeCloseTo(10, 0);
    // Much smaller than the page.
    expect(loose.h).toBeLessThan(80);
    await expect(page.getByTestId('export-preview')).toBeVisible();
    await page.getByLabel('300 dpi').check();
    const size = await shownSize(page);
    const path = join(userData, 'progression.png');
    await stubSaveDialog(app, path);
    await confirmExport(page);
    const info = pngInfo(new Uint8Array(await readFile(path)));
    expect(info).toMatchObject({ width: size.px, height: size.py, pixelsPerMetre: Math.round(300 / 0.0254) });

    // The window opens again with the same choices.
    await openExportDialog(app, page);
    await expect(page.getByTestId('export-selection')).toBeChecked();
    await expect(page.getByTestId('export-margin')).toHaveValue('5');
    await expect(page.getByLabel('300 dpi')).toBeChecked();
  } finally {
    await close();
  }
});

test('EXP-3, EXP-7: a single diagram is cropped alone and copied as an image at 300 dpi', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    // Nothing chosen: a message, nothing copied.
    await menuCommand(app, 'copyAsImage');
    await expect(page.getByTestId('notice')).toContainText('Nothing chosen');

    await chooseDiagram(page, 1);
    await openExportDialog(app, page);
    await page.getByTestId('export-selection').check();
    await page.getByLabel('PNG image').check();
    await page.getByTestId('export-margin').fill('2');
    await page.getByLabel('300 dpi').check();
    const diagram = await shownSize(page);
    // A diagram, not the whole row.
    expect(diagram.w).toBeLessThan(60);
    await page.getByRole('button', { name: 'Cancel' }).click();

    await menuCommand(app, 'copyAsImage');
    await expect(page.getByTestId('notice')).toContainText('Image copied to the clipboard', { timeout: 15_000 });
    const bytes = await app.evaluate(async ({ clipboard }) => {
      const [item] = await clipboard.read();
      const blob = item ? await item.getType('image/png') : undefined;
      return blob instanceof Blob ? [...new Uint8Array(await blob.arrayBuffer())] : [];
    });
    const info = pngInfo(new Uint8Array(bytes));
    expect(info).toMatchObject({ width: diagram.px, height: diagram.py });
  } finally {
    await close();
  }
});

test('EXP-8: the selection as PDF is one page of the cropped size, vector, with its words', async () => {
  const { app, page, userData, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await page.getByTestId('block-progression').click();
    await openExportDialog(app, page);
    await page.getByTestId('export-selection').check();
    await page.getByLabel('PDF document').check();
    await page.getByTestId('export-margin').fill('3');
    const size = await shownSize(page);
    expect(size.h).toBeLessThan(80);
    await expect(page.getByTestId('export-preview')).toBeVisible();
    const path = join(userData, 'progression.pdf');
    await stubSaveDialog(app, path);
    await confirmExport(page);

    const loading = getDocument({ data: new Uint8Array(await readFile(path)), useSystemFonts: false });
    const pdf = await loading.promise;
    expect(pdf.numPages).toBe(1);
    const pdfPage = await pdf.getPage(1);
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = pdfPage.view;
    expect((x1 - x0) / POINTS_PER_MM).toBeCloseTo(size.w, 0);
    expect((y1 - y0) / POINTS_PER_MM).toBeCloseTo(size.h, 0);
    const operators = await pdfPage.getOperatorList();
    expect(operators.fnArray).not.toContain(OPS.paintImageXObject);
    const text = (await pdfPage.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join(' ');
    // The chords of the progression are there; the title of the document, outside the box, is not.
    expect(text).toMatch(/[A-G]/);
    expect(text).not.toContain('Documento');
    await loading.destroy();
  } finally {
    await close();
  }
});

test('EXP-6: File › Print sends every page, at the paper size, to the system dialog', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await laidOut(page, true);
    await menuCommand(app, 'print');
    await expect
      .poll(() => app.evaluate(() => (globalThis as { __musicWriterPrintLog?: unknown[] }).__musicWriterPrintLog))
      .toEqual([{ pages: 2, widthMm: 210, heightMm: 297 }]);
    await expect(page.getByTestId('notice')).toContainText('Sent to the printer');
  } finally {
    await close();
  }
});
