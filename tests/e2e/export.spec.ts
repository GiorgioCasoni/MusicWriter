import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pngInfo } from '../../src/export/png-chunks';
import { launchApp, type RunningApp } from '../support/app';
import { openExample } from '../support/documents';
import { confirmExport, openExportDialog, stubSaveDialog } from '../support/stub-dialogs';

const POINTS_PER_MM = 72 / 25.4;

let running: RunningApp;
let folder: string;

test.beforeEach(async () => {
  running = await launchApp({ theme: 'light', language: 'en' });
  folder = await mkdtemp(join(tmpdir(), 'music-writer-export-'));
});

test.afterEach(async () => {
  await running.close();
  await rm(folder, { recursive: true, force: true });
});

/** All the text drawn on the pages, as the page view has it: words, numbers, chord names. */
async function screenWords(): Promise<string[][]> {
  return running.page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="page"] svg')].map((svg) =>
      [...svg.querySelectorAll('text')]
        .flatMap((t) => t.textContent.split(/\s+/))
        .filter((w) => /^[\p{L}\p{N}#.]+$/u.test(w)),
    ),
  );
}

test('EXP-1, DOC-4: the A4 PDF is 210 × 297 mm, vector, with embedded fonts and selectable text', async () => {
  const { app, page } = running;
  await openExample(page, '01-documento-misto');
  const path = join(folder, 'mixed.pdf');
  await stubSaveDialog(app, path);
  await openExportDialog(app, page);
  await confirmExport(page);

  const loading = getDocument({ data: new Uint8Array(await readFile(path)), useSystemFonts: false });
  const pdf = await loading.promise;
  const pageCount = await page.locator('[data-testid="page"]').count();
  expect(pdf.numPages).toBe(pageCount);
  expect(pdf.numPages).toBe(2);
  const words = await screenWords();
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const pdfPage = await pdf.getPage(number);
    const [x0, y0, x1, y1] = pdfPage.view;
    expect((x1 ?? 0) - (x0 ?? 0)).toBeCloseTo(210 * POINTS_PER_MM, 1);
    expect((y1 ?? 0) - (y0 ?? 0)).toBeCloseTo(297 * POINTS_PER_MM, 1);

    // Vector: no raster image is painted.
    const operators = await pdfPage.getOperatorList();
    expect(operators.fnArray).not.toContain(OPS.paintImageXObject);

    // Every font is embedded.
    const fontNames = new Set<string>();
    operators.fnArray.forEach((fn, i) => {
      if (fn === OPS.setFont) fontNames.add(String((operators.argsArray[i] as unknown[])[0]));
    });
    expect(fontNames.size).toBeGreaterThan(0);
    for (const name of fontNames) {
      const font = pdfPage.commonObjs.get(name) as { missingFile: boolean; name: string };
      expect(font.missingFile, `${font.name} is embedded`).toBe(false);
    }

    // EXP-5: the PDF carries the same words as the page on screen.
    const content = await pdfPage.getTextContent();
    const pdfWords = content.items
      .flatMap((item) => ('str' in item ? item.str.split(/\s+/) : []))
      .filter((w) => w.length > 0);
    for (const word of words[number - 1] ?? []) expect(pdfWords, `page ${number}`).toContain(word);
  }
  expect(words[0]).toContain('Documento');
  await loading.destroy();
});

test('EXP-2, EXP-4: two pages at 300 dpi give two numbered PNGs with their density', async () => {
  const { app, page } = running;
  await openExample(page, '01-documento-misto');
  await stubSaveDialog(app, join(folder, 'mixed.png'));
  await openExportDialog(app, page);
  await page.getByLabel('PNG image').check();
  await page.getByLabel('300 dpi').check();
  await expect(page.getByTestId('export-size')).toContainText('2480 × 3508');
  await confirmExport(page);

  for (const name of ['mixed-1.png', 'mixed-2.png']) {
    const info = pngInfo(new Uint8Array(await readFile(join(folder, name))));
    expect(info).toMatchObject({ width: 2480, height: 3508, pixelsPerMetre: Math.round(300 / 0.0254) });
  }
});

test('EXP-2, EXP-4: one page at 150 dpi with a transparent background', async () => {
  const { app, page } = running;
  await openExample(page, '02-voce-e-pianoforte');
  const path = join(folder, 'voice.png');
  await stubSaveDialog(app, path);
  await openExportDialog(app, page);
  await page.getByLabel('PNG image').check();
  await page.getByLabel('150 dpi').check();
  await page.getByLabel('Transparent').check();
  await page.getByLabel('Only page', { exact: true }).first().check();
  await confirmExport(page);

  const bytes = new Uint8Array(await readFile(path));
  expect(pngInfo(bytes)).toMatchObject({ width: 1240, height: 1754 });
  // The corner of the page has no ink: with a transparent background its alpha is zero.
  const alpha = await page.evaluate(
    async (data) => {
      const blob = new Blob([new Uint8Array(data)], { type: 'image/png' });
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      context?.drawImage(bitmap, 0, 0);
      return context?.getImageData(2, 2, 1, 1).data[3];
    },
    [...bytes],
  );
  expect(alpha).toBe(0);
});
