import { expect, type Page, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { laidOut, readDocument } from '../support/score-input';
import { menuCommand } from '../support/stub-dialogs';

/** The whole document (DOC-1, DOC-2, DOC-3). */

interface Doc {
  meta: Record<string, string>;
  blocks: { id: string; type: string; parts?: { name: string; view: string; showTabRhythm: boolean }[] }[];
}
const doc = async (page: Page): Promise<Doc> => (await readDocument(page)) as unknown as Doc;
const blockTypes = async (page: Page): Promise<string[]> => (await doc(page)).blocks.map((b) => b.type);

test('DOC-1: five starting points decide the first blocks', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await expect(page.getByTestId('start-screen')).toBeVisible();
    // The first choice has the focus: the keyboard starts at once.
    await expect(page.getByTestId('new-score')).toBeFocused();
    await page.getByTestId('start-tablature').click();
    await laidOut(page, true);
    const tab = (await doc(page)).blocks[0]?.parts?.[0];
    expect(tab).toMatchObject({ view: 'tab', showTabRhythm: true });

    const choose = async (testId: string): Promise<void> => {
      await menuCommand(app, 'new');
      await expect(page.getByTestId('start-dialog')).toBeVisible();
      await page.getByTestId('start-dialog').getByTestId(testId).click();
      await expect(page.getByTestId('start-dialog')).toHaveCount(0);
      await laidOut(page, true);
    };
    await choose('start-chords');
    expect(await blockTypes(page)).toEqual(['diagrams', 'progression']);
    await choose('start-song');
    expect(await blockTypes(page)).toEqual(['lyrics']);
    // A song starts with the caret in it: typing writes the first line.
    await page.keyboard.type('Prima riga');
    await expect.poll(async () => JSON.stringify(await readDocument(page))).toContain('"text":"Prima riga"');
    await menuCommand(app, 'new');
    // Unsaved changes: the system asks; here the test throws them away.
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = () => Promise.resolve({ response: 1, checkboxChecked: false });
    });
    await page.getByTestId('start-dialog').getByTestId('start-empty').click();
    await expect.poll(() => blockTypes(page)).toEqual([]);
    await choose('new-score');
    await page.getByTestId('instrument-piano').check();
    await page.getByTestId('instruments-confirm').click();
    await expect.poll(() => blockTypes(page)).toEqual(['score']);
    // Cancel leaves the document as it is.
    await menuCommand(app, 'new');
    await expect(page.getByTestId('start-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('start-dialog')).toHaveCount(0);
    expect(await blockTypes(page)).toEqual(['score']);
  } finally {
    await close();
  }
});

const textOf = async (page: Page): Promise<string | undefined> =>
  ((await readDocument(page)) as unknown as { blocks: { type: string; text?: string }[] }).blocks.find(
    (b) => b.type === 'text',
  )?.text;

test('DOC-2: every kind of block is added, moved, duplicated and removed', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await page.getByTestId('start-empty').click();
    const add = async (type: string): Promise<void> => {
      await page.getByTestId('add-block').click();
      await page.getByTestId(`add-block-${type}`).click();
    };
    await add('text');
    // A new text block has the caret: typing writes in it.
    await expect(page.getByTestId('text-input')).toBeFocused();
    await page.keyboard.type('Note di regia');
    await expect.poll(() => textOf(page)).toBe('Note di regia');
    await page.keyboard.press('Escape');
    for (const type of ['pageBreak', 'lyrics', 'diagrams', 'progression']) await add(type);
    await page.keyboard.press('Escape');
    await add('score');
    await page.getByTestId('instrument-piano').check();
    await page.getByTestId('instruments-confirm').click();
    await laidOut(page, true);
    await expect
      .poll(() => blockTypes(page))
      .toEqual(['text', 'pageBreak', 'lyrics', 'diagrams', 'progression', 'score']);
    // The text block is listed by its first words.
    await expect(page.getByTestId('block-text')).toHaveText('Note di regia');

    // Alt+↑ on a block's name moves it, and the focus stays with it.
    await page.locator('[data-block-type="score"] .block-name').focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(page.locator('[data-block-type="score"] .block-name')).toBeFocused();
    await page.keyboard.press('Alt+ArrowUp');
    await expect
      .poll(() => blockTypes(page))
      .toEqual(['text', 'pageBreak', 'lyrics', 'score', 'diagrams', 'progression']);
    // The arrows of the list.
    await page.locator('[data-block-type="text"]').getByRole('button', { name: /down/ }).first().click();
    await expect
      .poll(() => blockTypes(page))
      .toEqual(['pageBreak', 'text', 'lyrics', 'score', 'diagrams', 'progression']);
    // Dragging.
    await page.locator('[data-block-type="progression"]').dragTo(page.locator('[data-block-type="pageBreak"]'));
    await expect
      .poll(() => blockTypes(page))
      .toEqual(['progression', 'pageBreak', 'text', 'lyrics', 'score', 'diagrams']);

    // Edit → Duplicate block on the chosen block; the copy follows it.
    await page.getByTestId('block-diagrams').click();
    await menuCommand(app, 'duplicateBlock');
    await expect
      .poll(() => blockTypes(page))
      .toEqual(['progression', 'pageBreak', 'text', 'lyrics', 'score', 'diagrams', 'diagrams']);
    await page.locator('[data-block-type="score"]').getByTestId('block-duplicate').click();
    await expect.poll(async () => (await blockTypes(page)).filter((t) => t === 'score').length).toBe(2);
    // Removing, and Undo bringing it back.
    await page.locator('[data-block-type="text"]').getByTestId('block-remove').click();
    await expect.poll(async () => (await blockTypes(page)).includes('text')).toBe(false);
    await page.keyboard.press('Control+z');
    await expect.poll(() => textOf(page)).toBe('Note di regia');
  } finally {
    await close();
  }
});

test('DOC-2: a text block is written on the page, its style and alignment are in the properties', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await page.getByTestId('start-empty').click();
    await page.getByTestId('add-block').click();
    await page.getByTestId('add-block-text').click();
    await page.keyboard.type('Hello world');
    await page.keyboard.press('Enter');
    await page.keyboard.type('second line');
    await expect.poll(() => textOf(page)).toBe('Hello world\nsecond line');
    await laidOut(page, true);
    await expect(page.getByTestId('page').first().locator('text', { hasText: 'Hello world' })).toHaveCount(1);
    await expect(page.getByTestId('text-caret')).toHaveCount(1);

    // The keys of a text: Home, selection with Shift, replacing, Backspace by word, Undo.
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.type('2nd');
    await expect.poll(() => textOf(page)).toBe('Hello world\n2nd');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('End');
    await page.keyboard.press('Control+Backspace');
    await expect.poll(() => textOf(page)).toBe('Hello \n2nd');
    await page.keyboard.press('Control+z');
    await expect.poll(() => textOf(page)).toBe('Hello world\n2nd');

    // A click on the drawn text puts the caret there.
    await laidOut(page, true);
    await page
      .getByTestId('page')
      .first()
      .locator('text', { hasText: 'Hello world' })
      .click({ position: { x: 1, y: 5 } });
    await page.keyboard.type('>');
    await expect.poll(() => textOf(page)).toBe('>Hello world\n2nd');

    await page.getByTestId('text-style').selectOption('heading');
    await page.getByTestId('text-align').selectOption('center');
    await expect
      .poll(
        async () =>
          ((await readDocument(page)) as unknown as { blocks: { style?: string; align?: string }[] }).blocks[0],
      )
      .toMatchObject({ style: 'heading', align: 'center' });
  } finally {
    await close();
  }
});

const laid = async (page: Page) => {
  await laidOut(page, true);
  return { pages: await page.evaluate(() => window.__musicWriterTest.slices()) };
};
/** Top of the first slice of the first block, under the header if there is one. */
const firstBlockTop = async (page: Page): Promise<number | undefined> =>
  (await laid(page)).pages[0]?.slices.find((s) => s.blockId !== 'header')?.y;

test('DOC-3, DOC-4: header fields and page settings from the document properties; empty fields take no room', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    await page.getByTestId('start-song').click();
    await page.keyboard.press('Escape');
    const top = await firstBlockTop(page);
    expect((await laid(page)).pages[0]?.slices.some((s) => s.blockId === 'header')).toBe(false);

    // From the list: Title and page.
    await page.getByTestId('block-document').click();
    await expect(page.getByTestId('document-properties')).toBeVisible();
    await page.getByTestId('meta-title').fill('La canzone del sole');
    await page.getByTestId('meta-title').press('Enter');
    await expect.poll(async () => (await doc(page)).meta.title).toBe('La canzone del sole');
    await expect(page.getByTestId('page').first().locator('text', { hasText: 'La canzone del sole' })).toHaveCount(1);
    const withTitle = (await firstBlockTop(page)) ?? 0;
    expect(withTitle).toBeGreaterThan(top ?? 0);
    await page.getByTestId('meta-composer').fill('G. C.');
    await page.getByTestId('meta-composer').press('Tab');
    expect((await firstBlockTop(page)) ?? 0).toBeGreaterThan(withTitle);
    // An empty field gives its room back.
    await page.getByTestId('meta-composer').fill('');
    await page.getByTestId('meta-composer').press('Tab');
    expect(await firstBlockTop(page)).toBe(withTitle);

    // Page settings.
    await page.getByTestId('page-size').selectOption('A5');
    await page.getByTestId('page-orientation').selectOption('landscape');
    await expect.poll(async () => (await laid(page)).pages[0]).toMatchObject({ widthMm: 210, heightMm: 148 });
    await page.getByTestId('page-size').selectOption('custom');
    await page.getByTestId('page-width').fill('200');
    await page.getByTestId('page-width').press('Enter');
    await expect.poll(async () => (await laid(page)).pages[0]?.heightMm).toBe(200);
    await page.getByTestId('margin-left').fill('30');
    await page.getByTestId('margin-left').press('Enter');
    await expect.poll(async () => (await laid(page)).pages[0]?.slices[0]?.x).toBe(30);
    await page.getByTestId('page-staff-size').fill('8');
    await page.getByTestId('page-staff-size').press('Enter');
    await page.getByTestId('page-text-size').fill('14');
    await page.getByTestId('page-text-size').press('Enter');
    await page.getByTestId('page-numbers').uncheck();
    const settings = ((await readDocument(page)) as unknown as { page: Record<string, unknown> }).page;
    expect(settings).toMatchObject({
      size: { widthMm: 200, heightMm: 210 },
      orientation: 'landscape',
      staffSizeMm: 8,
      textSizePt: 14,
      showPageNumbers: false,
    });
    // A value out of range is refused, and the field shows the document again.
    await page.getByTestId('page-staff-size').fill('40');
    await page.getByTestId('page-staff-size').press('Enter');
    expect(((await readDocument(page)) as unknown as { page: { staffSizeMm: number } }).page.staffSizeMm).toBe(8);

    // File › Document properties, and a click on the header, show the same panel.
    await page.getByTestId('block-document').click();
    await expect(page.getByTestId('document-properties')).toHaveCount(0);
    await menuCommand(app, 'documentProperties');
    await expect(page.getByTestId('document-properties')).toBeVisible();
    await page.getByTestId('block-document').click();
    await page.getByTestId('page').first().locator('text', { hasText: 'La canzone del sole' }).click();
    await expect(page.getByTestId('document-properties')).toBeVisible();
  } finally {
    await close();
  }
});
