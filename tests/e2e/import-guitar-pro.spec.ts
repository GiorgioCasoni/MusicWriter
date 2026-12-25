import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { laidOut, readDocument } from '../support/score-input';
import { clickMenuItem, lastOpenFilters, menuCommand, stubOpenDialog } from '../support/stub-dialogs';
import { allFiles, FIXTURES } from '../unit/guitar-pro/files';

/** Guitar Pro files through the interface (GPI-1, GPI-3, GPI-4). */

let run: RunningApp;
test.beforeEach(async () => {
  run = await launchApp({ language: 'en', theme: 'light' });
});
test.afterEach(async () => {
  await run.close();
});

const partNames = async (page: Page): Promise<string[]> => {
  const doc = (await readDocument(page)) as unknown as { blocks: { parts?: { name: string }[] }[] };
  return doc.blocks[0]?.parts?.map((p) => p.name) ?? [];
};

/** Opens a file with File › Open and waits until the status bar names it: the import has ended. */
async function openFile(path: string): Promise<void> {
  await stubOpenDialog(run.app, path);
  await menuCommand(run.app, 'open');
  await expect(run.page.getByTestId('notice')).toContainText(`“${basename(path)}”`, { timeout: 30_000 });
  await expect(run.page.getByTestId('import-progress')).toHaveCount(0);
}

test('GPI-1: File › Import Guitar Pro offers only Guitar Pro files, and the file becomes a new document', async () => {
  const { app, page } = run;
  await stubOpenDialog(app, join(FIXTURES, 'prova-completa.gp'));
  await clickMenuItem(app, ['File', 'Import Guitar Pro…']);
  await expect(page.getByTestId('notice')).toHaveText('“prova-completa.gp” imported without simplifications.');
  expect(await lastOpenFilters(app)).toEqual([
    { name: 'Guitar Pro files', extensions: ['gp3', 'gp4', 'gp5', 'gpx', 'gp'] },
  ]);
  expect(await partNames(page)).toEqual(['Chitarra', 'Sette corde', 'Batteria']);
  await laidOut(page, true);
  // Every part is drawn: a tuplet in staff and tablature view used to overfill the tablature measure.
  await expect(page.locator('[data-error]')).toHaveCount(0);
  await expect(page.getByTestId('page').first()).toBeVisible();
  // The tablature numbers are on the page: the score was drawn by our engraver.
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible();
  // No report: nothing was simplified.
  await expect(page.getByTestId('import-report')).toHaveCount(0);
  // The document has no file of its own: Save asks where, suggesting the name of the Guitar Pro file.
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = (...args: unknown[]) => {
      const options = args.find(
        (a): a is Electron.SaveDialogOptions => !!a && typeof a === 'object' && 'defaultPath' in a,
      );
      (globalThis as { __savePath?: string }).__savePath = options?.defaultPath ?? '';
      return Promise.resolve({ canceled: true, filePath: '' });
    };
  });
  await menuCommand(app, 'save');
  await expect
    .poll(() => app.evaluate(() => (globalThis as { __savePath?: string }).__savePath))
    .toMatch(/prova-completa\.mwr$/);
});

test('GPI-1: File › Open reads every Guitar Pro format', async () => {
  test.setTimeout(120_000);
  const { app, page } = run;
  for (const path of allFiles()) {
    await openFile(path);
    await expect(page.getByTestId('notice'), path).toContainText(`“${basename(path)}” imported`);
    await page
      .getByTestId('import-report-close')
      .click({ timeout: 2_000 })
      .catch(() => undefined);
    await laidOut(page, true);
    expect((await partNames(page)).length, path).toBeGreaterThan(0);
    await expect(page.locator('[data-error]'), path).toHaveCount(0);
  }
  const filters = await lastOpenFilters(app);
  expect(filters[0]).toEqual({
    name: 'Documents and Guitar Pro files',
    extensions: ['mwr', 'gp3', 'gp4', 'gp5', 'gpx', 'gp'],
  });
});

test('GPI-3: the report lists the simplifications by part and measure, copies and opens again', async () => {
  const { app, page } = run;
  await openFile(join(FIXTURES, 'semplificazioni.gp'));
  const report = page.getByTestId('import-report');
  await expect(report).toBeVisible();
  await expect(report.getByTestId('import-report-part')).toHaveText([/^Whole score/, /^Chitarra/, /^Batteria/]);
  await expect(report.locator('li[data-code="whammy"]')).toHaveText('Whammy bar left out: measure 1');
  await expect(report.locator('li[data-code="tempoInsideMeasure"]')).toHaveText(
    'Metronome changes inside a measure left out: measure 3',
  );
  await page.getByTestId('import-report-copy').click();
  await expect(page.getByTestId('notice')).toHaveText('Report copied to the clipboard.');
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect(copied).toContain('“semplificazioni.gp” became a new document.');
  expect(copied).toContain('  Drum sounds the app lacks: written with the nearest one, or left out: measure 1');
  await page.getByTestId('import-report-close').click();
  await expect(report).toHaveCount(0);
  await clickMenuItem(app, ['File', 'Import report']);
  await expect(report).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(report).toHaveCount(0);
});

test('GPI-4: a damaged file and a file that is not Guitar Pro leave the open document as it was', async () => {
  const { app, page } = run;
  const folder = await mkdtemp(join(tmpdir(), 'music-writer-gp-'));
  try {
    await openFile(join(FIXTURES, 'prova-completa.gp'));
    const before = await readDocument(page);
    const bytes = await readFile(join(FIXTURES, 'prova-completa.gp'));
    const damaged = join(folder, 'damaged.gp');
    await writeFile(damaged, bytes.subarray(0, Math.floor(bytes.length / 2)));
    const notGuitarPro = join(folder, 'notes.gp5');
    await writeFile(notGuitarPro, 'These are not tablature notes.');

    await openFile(damaged);
    await expect(page.getByTestId('notice')).toHaveText(
      'Cannot import “damaged.gp”. The file is damaged or incomplete. The open document has not changed.',
    );
    expect(await readDocument(page)).toEqual(before);

    await openFile(notGuitarPro);
    await expect(page.getByTestId('notice')).toHaveText(
      'Cannot import “notes.gp5”. It is not a Guitar Pro file the app can read (.gp3, .gp4, .gp5, .gpx, .gp). The open document has not changed.',
    );
    expect(await readDocument(page)).toEqual(before);

    // The app goes on working: the report of the last import is still there, and another import works.
    await clickMenuItem(app, ['File', 'Import report']);
    await expect(page.getByTestId('import-report')).toBeVisible();
    await page.getByTestId('import-report-close').click();
    await openFile(join(FIXTURES, 'semplificazioni.gp'));
    await expect(page.getByTestId('import-report')).toBeVisible();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
