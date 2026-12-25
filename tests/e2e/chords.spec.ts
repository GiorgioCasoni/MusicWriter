import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openExample } from '../support/documents';
import { clickHead, clickItem, eventId, expectNotice, laidOut, readDocument } from '../support/score-input';

/** Chords and progressions (CHD-1…11, NOT-17). */

interface Shape {
  id: string;
  kind: string;
  symbol: string;
  frets?: (number | 'x')[];
  barres?: { fret: number; firstString: number; lastString: number }[];
  notes?: unknown[];
}
interface ChordDoc {
  shapes: Shape[];
  blocks: {
    id: string;
    type: string;
    items?: { id: string; shapeId: string }[];
    measures: { id: string; chords?: { symbol: string | null; beats: number; shapeId?: string }[] }[];
    parts?: {
      measures: { rows: { voices: { events: { id: string; chord?: { symbol: string; shapeId?: string } }[] }[] }[] }[];
    }[];
  }[];
}

const chordDoc = async (page: Page): Promise<ChordDoc> => (await readDocument(page)) as unknown as ChordDoc;
const blockOf = async (page: Page, type: string) => {
  const block = (await chordDoc(page)).blocks.find((b) => b.type === type);
  if (!block) throw new Error(`no ${type} block`);
  return block;
};
const shapeOf = async (page: Page, shapeId: string | undefined): Promise<Shape | undefined> =>
  (await chordDoc(page)).shapes.find((s) => s.id === shapeId);

/** Drags across the grid from one cell to another, as a hand on the mouse would. */
async function drag(page: Page, from: string, to: string): Promise<void> {
  const a = await page.getByTestId(from).boundingBox();
  const b = await page.getByTestId(to).boundingBox();
  if (!a || !b) throw new Error('cell not on screen');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
}

/** The text drawn on the first page. */
const pageText = (page: Page): Promise<string> =>
  page
    .getByTestId('page')
    .first()
    .evaluate((el) => [...el.querySelectorAll('text')].map((t) => t.textContent).join(' '));

test('CHD-1, CHD-6: Am7 typed in a diagrams block, no position chosen for the user, the open one inserted', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await page.getByTestId('block-diagrams').click();
    const before = (await blockOf(page, 'diagrams')).items?.length ?? 0;
    await page.getByTestId('diagram-add').click();
    await page.getByTestId('chord-symbol').fill('Am7');
    // CHD-6: the proposals are there, none is chosen, nothing can be inserted yet.
    await expect(page.getByTestId('proposal-library-0')).toBeVisible();
    await expect(page.locator('[data-testid^="proposal-library-"][aria-pressed="true"]')).toHaveCount(0);
    await expect(page.getByTestId('chord-insert')).toBeDisabled();
    await page.getByTestId('proposal-library-0').click();
    await page.getByTestId('chord-insert').click();
    await expect(page.getByTestId('chord-dialog')).toHaveCount(0);
    const items = (await blockOf(page, 'diagrams')).items ?? [];
    expect(items).toHaveLength(before + 1);
    const shape = await shapeOf(page, items.at(-1)?.shapeId);
    // ×, ○, 2, ○, 1, ○ from the lowest string: string 1 (the highest) first in the document.
    expect(shape?.frets).toEqual([0, 1, 0, 2, 0, 'x']);
    expect(shape?.symbol).toBe('Am7');
  } finally {
    await close();
  }
});

test('CHD-2: a click puts a dot, a click above the string opens or mutes it, a drag makes a barre', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await page.getByTestId('block-diagrams').click();
    await page.getByTestId('diagram-add').click();
    await page.getByTestId('chord-symbol').fill('F');
    // Above a muted string: open; a dot put and taken away: the string is not played again.
    await page.getByTestId('chord-marker-1').click();
    await expect(page.getByTestId('chord-insert')).toBeEnabled();
    await page.getByTestId('chord-cell-1-2').click();
    await page.getByTestId('chord-cell-1-2').click();
    // F with the barre: a drag along fret 1, then three dots.
    await drag(page, 'chord-cell-6-1', 'chord-cell-1-1');
    await page.getByTestId('chord-cell-3-2').click();
    await page.getByTestId('chord-cell-4-3').click();
    await page.getByTestId('chord-cell-5-3').click();
    await page.getByTestId('chord-insert').click();
    const items = (await blockOf(page, 'diagrams')).items ?? [];
    const shape = await shapeOf(page, items.at(-1)?.shapeId);
    expect(shape?.frets).toEqual([1, 1, 2, 3, 3, 1]);
    expect(shape?.barres).toEqual([{ fret: 1, firstString: 1, lastString: 6 }]);
  } finally {
    await close();
  }
});

test('CHD-7: a position saved among mine is still there after a restart, before the library', async () => {
  const first = await launchApp({ language: 'en' }, { keep: true });
  try {
    await openExample(first.page, '01-documento-misto');
    await first.page.getByTestId('block-diagrams').click();
    await first.page.getByTestId('diagram-add').click();
    await first.page.getByTestId('chord-symbol').fill('G');
    await first.page.getByTestId('proposal-library-2').click();
    await first.page.getByTestId('chord-save-personal').click();
    await expect(first.page.getByTestId('proposal-personal-0')).toBeVisible();
  } finally {
    await first.close();
  }
  const second = await launchApp({ language: 'en' }, { userData: first.userData });
  try {
    await openExample(second.page, '01-documento-misto');
    await second.page.getByTestId('block-diagrams').click();
    await second.page.getByTestId('diagram-add').click();
    await second.page.getByTestId('chord-symbol').fill('G');
    await second.page.getByTestId('proposal-personal-0').click();
    await second.page.getByTestId('chord-insert').click();
    const items = (await blockOf(second.page, 'diagrams')).items ?? [];
    const shape = await shapeOf(second.page, items.at(-1)?.shapeId);
    expect(shape?.symbol).toBe('G');
    // Not the first position of the library: the one saved.
    expect(shape?.frets).not.toEqual([3, 0, 0, 0, 2, 3]);
  } finally {
    await second.close();
  }
});

test('CHD-8: a diagrams block added, filled, resized, a diagram removed with Delete', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    const blocks = (await chordDoc(page)).blocks.length;
    await page.getByTestId('add-block').click();
    await page.getByTestId('add-block-diagrams').click();
    expect((await chordDoc(page)).blocks).toHaveLength(blocks + 1);
    for (const symbol of ['C', 'G']) {
      await page.getByTestId('diagram-add').click();
      await page.getByTestId('chord-symbol').fill(symbol);
      await page.getByTestId('proposal-library-0').click();
      await page.getByTestId('chord-insert').click();
    }
    const added = (await chordDoc(page)).blocks.find((b) => b.type === 'diagrams' && b.items?.length === 2);
    expect(added).toBeDefined();
    await page.getByTestId('diagrams-size').selectOption('large');
    await laidOut(page);
    const first = added?.items?.[0]?.id ?? '';
    await clickItem(page, first);
    await expect(page.getByTestId('diagram-properties')).toBeVisible();
    await page.keyboard.press('Delete');
    const after = (await chordDoc(page)).blocks.find((b) => b.id === added?.id);
    expect(after?.items?.map((i) => i.id)).toEqual([added?.items?.[1]?.id]);
  } finally {
    await close();
  }
});

test('CHD-9: chords typed in a progression share the beats; N.C.; too many chords refused', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    await page.getByTestId('add-block').click();
    await page.getByTestId('add-block-progression').click();
    const block = (await chordDoc(page)).blocks.find((b) => b.type === 'progression' && b.id.startsWith('new'));
    const [m1, m2, m3] = block?.measures ?? [];
    if (!block || !m1 || !m2 || !m3) throw new Error('no new progression');
    const measure = async (id: string) =>
      (await chordDoc(page)).blocks.find((b) => b.id === block.id)?.measures.find((m) => m.id === id)?.chords;

    await clickItem(page, m1.id, true);
    await page.getByTestId('progression-editor').fill('D7 G7');
    await page.getByTestId('progression-editor').press('Tab');
    await page.getByTestId('progression-editor').fill('C D E');
    await page.getByTestId('progression-editor').press('Tab');
    await page.getByTestId('progression-editor').fill('N.C.');
    await page.getByTestId('progression-editor').press('Enter');
    expect(await measure(m1.id)).toMatchObject([
      { symbol: 'D7', beats: 2 },
      { symbol: 'G7', beats: 2 },
    ]);
    expect(await measure(m2.id)).toMatchObject([
      { symbol: 'C', beats: 2 },
      { symbol: 'D', beats: 1 },
      { symbol: 'E', beats: 1 },
    ]);
    expect(await measure(m3.id)).toMatchObject([{ symbol: null, beats: 4 }]);

    // The beats of a chord are changed in the properties: the next chord gives them.
    await clickItem(page, m1.id);
    await page.getByTestId('progression-beats-0').fill('3');
    expect(await measure(m1.id)).toMatchObject([
      { symbol: 'D7', beats: 3 },
      { symbol: 'G7', beats: 1 },
    ]);

    // Five chords do not fit four beats: the field stays open and the measure as it was.
    await clickItem(page, m2.id);
    await page.keyboard.press('Enter');
    await page.getByTestId('progression-editor').fill('A B C D E');
    await page.getByTestId('progression-editor').press('Enter');
    await expectNotice(page, /at most 4 chords/);
    await expect(page.getByTestId('progression-editor')).toBeVisible();
    await page.getByTestId('progression-editor').press('Escape');
    expect(await measure(m2.id)).toHaveLength(3);
  } finally {
    await close();
  }
});

test('CHD-11: the note names preference changes the chord symbols on the page', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  const en = JSON.parse(readFileSync('src/shared/i18n/en.json', 'utf8')) as {
    menu: { noteNames: string };
    noteNames: { italian: string; international: string };
  };
  /** Clicks View › Note names › the given item in the real menu. */
  const choose = (label: string) =>
    app.evaluate(
      ({ Menu }, { menu, item }) => {
        const find = (items: Electron.MenuItem[], label: string): Electron.MenuItem | undefined => {
          for (const i of items) {
            if (i.label === label) return i;
            const inner = i.submenu ? find(i.submenu.items, label) : undefined;
            if (inner) return inner;
          }
          return undefined;
        };
        const root = Menu.getApplicationMenu();
        const submenu = root ? find(root.items, menu)?.submenu : undefined;
        const target = submenu ? find(submenu.items, item) : undefined;
        if (!target) throw new Error(`no menu item ${item}`);
        // Electron types `click` as a bare Function; the handlers of our menu take no arguments.
        (target.click as () => void)();
      },
      { menu: en.menu.noteNames, item: label },
    );
  try {
    await openExample(page, '01-documento-misto');
    await laidOut(page, true);
    expect(await pageText(page)).toContain('Am7');
    await choose(en.noteNames.italian);
    await expect.poll(() => pageText(page)).toContain('Lam7');
    expect(await pageText(page)).not.toMatch(/\bAm7/);
    // The document is not changed: only the names drawn.
    const symbols = (await blockOf(page, 'diagrams')).items?.length ?? 0;
    expect(symbols).toBeGreaterThan(0);
    expect(JSON.stringify(await chordDoc(page))).not.toContain('Lam7');
    await choose(en.noteNames.international);
    await expect.poll(() => pageText(page)).toContain('Am7');
  } finally {
    await close();
  }
});

test('NOT-17: Ctrl+K on a selected note puts a chord symbol over it, with its diagram', async () => {
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openExample(page, '01-documento-misto');
    const id = await eventId(page, 0, 1, 0);
    await clickHead(page, id);
    await page.keyboard.press('Control+k');
    await page.getByTestId('chord-symbol').fill('Dm');
    await page.getByTestId('proposal-library-0').click();
    await page.getByTestId('chord-insert').click();
    // The guitar of the example has seven strings: the six-string shape and the low B not played.
    const events = (await blockOf(page, 'score')).parts?.[0]?.measures[1]?.rows[0]?.voices[0]?.events ?? [];
    const chord = events.find((e) => e.id === id)?.chord;
    expect(chord?.symbol).toBe('Dm');
    expect((await shapeOf(page, chord?.shapeId))?.frets).toEqual([1, 3, 2, 0, 'x', 'x', 'x']);

    // A symbol alone, with no diagram: «Name only».
    await page.keyboard.press('Control+k');
    await page.getByTestId('chord-symbol').fill('E7');
    await page.getByTestId('chord-name-only').click();
    const again = (await blockOf(page, 'score')).parts?.[0]?.measures[1]?.rows[0]?.voices[0]?.events ?? [];
    expect(again.find((e) => e.id === id)?.chord).toEqual({ symbol: 'E7', showDiagram: false });
  } finally {
    await close();
  }
});
