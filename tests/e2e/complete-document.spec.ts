import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pngInfo } from '../../src/export/png-chunks';
import { launchApp, type RunningApp } from '../support/app';
import { clickItem, clickStaff, laidOut, newScore, readDocument } from '../support/score-input';
import { writeChord } from '../support/song-input';
import { clickMenuItem, confirmExport, menuCommand, openExportDialog, stubSaveDialog } from '../support/stub-dialogs';

/**
 * The whole path: a document with every kind of block, written with the interface, saved, opened
 * again from the recent files after a restart, and exported as PDF, PNG and a cropped PNG.
 */

interface Block {
  id: string;
  type: string;
  text?: string;
  items?: unknown[];
  measures?: { id: string; chords?: { symbol: string }[] }[];
}
const blocks = async (page: Page): Promise<Block[]> =>
  ((await readDocument(page)) as unknown as { blocks: Block[] }).blocks;

const addBlock = async (page: Page, type: string): Promise<void> => {
  await page.getByTestId('add-block').click();
  await page.getByTestId(`add-block-${type}`).click();
};

/** The words of a page of a PDF. */
async function pdfWords(bytes: Uint8Array): Promise<{ pages: number; words: string[] }> {
  const loading = getDocument({ data: bytes, useSystemFonts: false });
  const pdf = await loading.promise;
  const words: string[] = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const content = await (await pdf.getPage(n)).getTextContent();
    for (const item of content.items) if ('str' in item) words.push(...item.str.split(/\s+/).filter(Boolean));
  }
  const pages = pdf.numPages;
  await loading.destroy();
  return { pages, words };
}

test('every kind of block, saved, opened again from the recent files, exported as PDF, PNG and cropped PNG', async () => {
  test.setTimeout(180_000);
  const first = await launchApp({ language: 'en', theme: 'light' }, { keep: true });
  const { userData } = first;
  let second: RunningApp | undefined;
  try {
    const { app, page } = first;
    // A score with a voice, and a note in its second measure.
    await newScore(page, ['voice']);
    await page.getByTestId('mode-write').click();
    await clickStaff(page, { part: 0, measure: 1, pitch: ['G', 4] });
    await page.keyboard.press('Escape');

    // A text, typed on the page.
    await addBlock(page, 'text');
    await page.keyboard.type('Note di regia');
    await page.keyboard.press('Escape');

    // Diagrams: Am7 from the library.
    await addBlock(page, 'diagrams');
    await page.getByTestId('diagram-add').click();
    await page.getByTestId('chord-symbol').fill('Am7');
    await page.getByTestId('proposal-library-0').click();
    await page.getByTestId('chord-insert').click();
    await expect(page.getByTestId('chord-dialog')).toHaveCount(0);

    // A progression: two chords in its first measure.
    await addBlock(page, 'progression');
    const progression = (await blocks(page)).findLast((b) => b.type === 'progression');
    const measure = progression?.measures?.[0];
    if (!measure) throw new Error('no progression');
    await clickItem(page, measure.id, true);
    await page.getByTestId('progression-editor').fill('C G');
    await page.getByTestId('progression-editor').press('Enter');

    // A song with a chord over its first word.
    await addBlock(page, 'lyrics');
    await page.keyboard.type('Sole che sorgi');
    await laidOut(page, true);
    await writeChord(page, 0, 0, 'Dm');
    await page.keyboard.press('Escape');

    // A page break, and a last text on the second page.
    await addBlock(page, 'pageBreak');
    await addBlock(page, 'text');
    await page.keyboard.type('Fine');
    await page.keyboard.press('Escape');

    await laidOut(page, true);
    const written = await blocks(page);
    expect(written.map((b) => b.type)).toEqual([
      'score',
      'text',
      'diagrams',
      'progression',
      'lyrics',
      'pageBreak',
      'text',
    ]);
    expect(written[1]?.text).toBe('Note di regia');
    expect(written[2]?.items).toHaveLength(1);
    expect(written[3]?.measures?.[0]?.chords?.map((c) => c.symbol)).toEqual(['C', 'G']);
    const saved = JSON.stringify(await readDocument(page));
    expect(saved).toContain('"text":"Sole che sorgi"');
    expect(saved).toContain('"symbol":"Dm"');

    // Saved, then the app ends.
    const file = join(userData, 'completo.mwr');
    await stubSaveDialog(app, file);
    await menuCommand(app, 'saveAs');
    await expect.poll(() => existsSync(file)).toBe(true);
    await expect(page.getByTestId('saved-status')).toHaveText('Saved');
    await first.close();

    // Opened again from File › Open recent: the same document.
    second = await launchApp({ language: 'en', theme: 'light' }, { userData, keep: true });
    await clickMenuItem(second.app, ['File', 'Open recent', 'completo.mwr']);
    await expect(second.page.getByTestId('document-name')).toHaveText('completo');
    await laidOut(second.page, true);
    // The same document; the file writes the keys in the schema's order.
    expect(await readDocument(second.page)).toEqual(JSON.parse(saved));
    expect(await second.page.getByTestId('page').count()).toBe(2);

    // PDF: two pages, with the words of every block.
    const pdf = join(userData, 'completo.pdf');
    await stubSaveDialog(second.app, pdf);
    await openExportDialog(second.app, second.page);
    await second.page.getByLabel('PDF document').check();
    await confirmExport(second.page);
    const { pages, words } = await pdfWords(new Uint8Array(await readFile(pdf)));
    expect(pages).toBe(2);
    for (const word of ['Note', 'regia', 'Am7', 'C', 'G', 'Sole', 'sorgi', 'Dm', 'Fine']) expect(words).toContain(word);

    // PNG of every page, at 150 dpi: one A4 sheet per file, numbered.
    const png = join(userData, 'completo.png');
    await stubSaveDialog(second.app, png);
    await openExportDialog(second.app, second.page);
    await second.page.getByLabel('PNG image').check();
    await second.page.getByLabel('150 dpi').check();
    await confirmExport(second.page);
    const sheet = pngInfo(new Uint8Array(await readFile(join(userData, 'completo-1.png'))));
    expect(pngInfo(new Uint8Array(await readFile(join(userData, 'completo-2.png'))))).toEqual(sheet);
    expect(sheet.width).toBe(Math.round((210 / 25.4) * 150));
    expect(sheet.height).toBe(Math.round((297 / 25.4) * 150));

    // The diagrams block alone, cropped: much smaller than the sheet.
    await second.page.getByTestId('block-diagrams').click();
    const cropped = join(userData, 'diagrammi.png');
    await stubSaveDialog(second.app, cropped);
    await openExportDialog(second.app, second.page);
    await second.page.getByTestId('export-selection').check();
    await second.page.getByLabel('150 dpi').check();
    await confirmExport(second.page);
    const crop = pngInfo(new Uint8Array(await readFile(cropped)));
    expect(crop.width).toBeLessThan(sheet.width);
    expect(crop.height).toBeLessThan(sheet.height / 4);
  } finally {
    if (second) await second.close();
    else await first.close().catch(() => undefined);
    await rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
});
