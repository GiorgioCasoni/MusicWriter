import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { openExample } from '../support/documents';
import { expectNotice, laidOut } from '../support/score-input';
import {
  chordPoint,
  clickText,
  lastSong,
  songFocused,
  songLines,
  songRows,
  songTexts,
  typeInChordField,
  writeChord,
} from '../support/song-input';

/** Songs with lyrics and chords (LYR-1…9). */

/** Opens the mixed example and adds a new, empty song at its end, with the caret in it. */
async function newSong(run: RunningApp): Promise<Page> {
  const { page } = run;
  await openExample(page, '01-documento-misto');
  await page.getByTestId('add-block').click();
  await page.getByTestId('add-block-lyrics').click();
  await songFocused(page);
  await laidOut(page, true);
  return page;
}

/** Clicks an item of the real application menu. */
const clickMenu = (run: RunningApp, menu: string, item: string) =>
  run.app.evaluate(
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
      (target.click as () => void)();
    },
    { menu, item },
  );

const chordsOf = async (page: Page, line: number) =>
  ((await songLines(page))[line]?.chords ?? []).map((c) => [c.at, c.symbol]);

test('LYR-1: Enter makes a line; accented letters and emoji are typed; several lines are pasted', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('Il vento è già qui 👍🏽');
    await page.keyboard.press('Enter');
    await page.keyboard.type('perché');
    await expect.poll(() => songTexts(page)).toEqual(['Il vento è già qui 👍🏽', 'perché']);
    // Backspace takes the whole emoji, not half of it.
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace');
    await expect.poll(() => songTexts(page)).toEqual(['Il vento è già qui ', 'perché']);
    // Paste from another application: plain text, several lines, Windows line ends.
    await run.app.evaluate(({ clipboard }) => {
      void clipboard.writeText('prima riga\r\nseconda riga\r\nterza');
    });
    await page.keyboard.press('Control+v');
    await expect
      .poll(() => songTexts(page))
      .toEqual(['Il vento è già qui prima riga', 'seconda riga', 'terza', 'perché']);
    // One undo takes the paste away.
    await page.keyboard.press('Control+z');
    await expect.poll(() => songTexts(page)).toEqual(['Il vento è già qui ', 'perché']);
  } finally {
    await run.close();
  }
});

test('LYR-2: a click above a line opens a field there; Enter writes the chord, Tab goes to the next word', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('Il vento soffia');
    await writeChord(page, 0, 3, 'D', 'Tab');
    // Tab: written, and the field moved to the start of the next word.
    await typeInChordField(page, 'Em', 'Enter');
    await expect(page.getByTestId('song-chord-field')).toHaveCount(0);
    expect(await chordsOf(page, 0)).toEqual([
      [3, 'D'],
      [9, 'Em'],
    ]);
  } finally {
    await run.close();
  }
});

test('LYR-3: a chord moves with its syllable, and goes to the next character when its own is deleted', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('Il vento');
    await writeChord(page, 0, 3, 'D');
    // The acceptance criterion: «freddo » written after «Il », D stays over the «v» of «vento».
    await clickText(page, 0, 3);
    await songFocused(page);
    await page.keyboard.type('freddo ');
    const line = (await songLines(page))[0];
    expect(line?.text).toBe('Il freddo vento');
    expect(line?.chords.map((c) => [line.text[c.at], c.symbol])).toEqual([['v', 'D']]);
    // The «v» deleted: D goes to the «e».
    await clickText(page, 0, 11);
    await page.keyboard.press('Backspace');
    await expect.poll(() => chordsOf(page, 0)).toEqual([[10, 'D']]);
    // The whole word selected and deleted: the chord is still there.
    await page.getByTestId('song-input').press('Control+a');
    await page.keyboard.press('Delete');
    await expect.poll(() => songTexts(page)).toEqual(['']);
    expect(await chordsOf(page, 0)).toEqual([[0, 'D']]);
  } finally {
    await run.close();
  }
});

test('LYR-3: Edit › Remove the chords of the selection takes the chords on purpose', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('uno due tre');
    await writeChord(page, 0, 0, 'C', 'Tab');
    await typeInChordField(page, 'G', 'Tab');
    await typeInChordField(page, 'Am');
    await clickText(page, 0, 4);
    await clickText(page, 0, 7, true);
    await clickMenu(run, 'Edit', 'Remove the chords of the selection');
    await expect
      .poll(() => chordsOf(page, 0))
      .toEqual([
        [0, 'C'],
        [8, 'Am'],
      ]);
    expect(await songTexts(page)).toEqual(['uno due tre']);
    // With nothing selected, it says what to do.
    await clickText(page, 0, 1);
    await clickMenu(run, 'Edit', 'Remove the chords of the selection');
    await expectNotice(page, /Select some text of a song/);
  } finally {
    await run.close();
  }
});

test('LYR-4: a chord dragged along the line snaps to a character', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('Il vento soffia');
    await writeChord(page, 0, 0, 'G');
    const from = await chordPoint(page, 0, 0);
    const to = await chordPoint(page, 0, 9);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => chordsOf(page, 0)).toEqual([[9, 'G']]);
    // A chosen chord moves with the arrows too, a character at a time.
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => chordsOf(page, 0)).toEqual([[10, 'G']]);
  } finally {
    await run.close();
  }
});

test('LYR-5: chords past the end of the text and on an empty line', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('fine');
    await page.keyboard.press('Enter');
    // Past the end: three spaces after «fine».
    const past = await chordPoint(page, 0, 4, 3);
    await page.mouse.click(past.x, past.y);
    await typeInChordField(page, 'E');
    // On the empty line, an instrumental: two chords.
    await writeChord(page, 1, 0, 'Am');
    const later = await chordPoint(page, 1, 0, 6);
    await page.mouse.click(later.x, later.y);
    await typeInChordField(page, 'G');
    const lines = await songLines(page);
    expect(lines.map((l) => l.text)).toEqual(['fine', '']);
    expect(lines[0]?.chords.map((c) => c.symbol)).toEqual(['E']);
    expect(lines[0]?.chords[0]?.at).toBeGreaterThan(4);
    expect(lines[1]?.chords.map((c) => c.symbol)).toEqual(['Am', 'G']);
    expect(lines[1]?.chords[1]?.at).toBeGreaterThan(0);
  } finally {
    await run.close();
  }
});

test('LYR-6: two chords close together widen the text between them; their anchors do not change', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('a bc');
    // The second chord goes on the next word with Tab: a click there would land on the first chord.
    await writeChord(page, 0, 0, 'Cmaj7#11', 'Tab');
    await typeInChordField(page, 'F#m7b5');
    expect(await chordsOf(page, 0)).toEqual([
      [0, 'Cmaj7#11'],
      [2, 'F#m7b5'],
    ]);
    const song = await lastSong(page);
    const [row] = await songRows(page, song.id);
    const [first, second] = row?.chords ?? [];
    expect(first && second && first.x + first.w).toBeLessThanOrEqual(second?.x ?? 0);
    // The letter under the second chord was pushed right with it.
    const caret = row?.carets.find((c) => c.at === 2);
    expect(caret?.x).toBeCloseTo(second?.x ?? -1, 1);
  } finally {
    await run.close();
  }
});

test('LYR-7: Ctrl+Enter starts a section; its label is chosen or written in the properties', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('strofa');
    await page.keyboard.press('Enter');
    await page.keyboard.type('ritornello');
    await page.keyboard.press('Control+Enter');
    await expect.poll(async () => (await lastSong(page)).sections.length).toBe(2);
    await page.getByTestId('section-label').selectOption('Chorus');
    await expect.poll(async () => (await lastSong(page)).sections.map((s) => s.label)).toEqual(['Verse', 'Chorus']);
    await page.getByTestId('section-label').selectOption('*');
    await page.getByTestId('section-label-text').fill('Coda in La');
    await page.getByTestId('section-label-text').press('Enter');
    await expect.poll(async () => (await lastSong(page)).sections[1]?.label).toBe('Coda in La');
    // The toolbar button does the same, from the caret's line.
    await clickText(page, 1, 0);
    await page.getByTestId('section-join').click();
    await expect.poll(async () => (await lastSong(page)).sections.length).toBe(1);
    await clickText(page, 1, 0);
    await page.getByTestId('song-new-section').click();
    await expect.poll(async () => (await lastSong(page)).sections.length).toBe(2);
    expect(await songTexts(page)).toEqual(['strofa', 'ritornello']);
  } finally {
    await run.close();
  }
});

test('LYR-8: two columns; a long line wraps between words with its chords', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    const words = Array.from({ length: 30 }, (_, i) => `parola${String(i)}`).join(' ');
    await page.keyboard.type(words);
    const text = (await songTexts(page))[0] ?? '';
    const late = text.indexOf('parola25');
    await writeChord(page, 0, late, 'Bm');
    const song = await lastSong(page);
    const rows = await songRows(page, song.id);
    expect(rows.length).toBeGreaterThan(1);
    // Every row but the first starts at a word.
    for (const row of rows.slice(1)) expect(text[(row.carets[0]?.at ?? 1) - 1]).toBe(' ');
    // The chord is on the row that holds its word.
    const holder = rows.find((r) => r.chords.length > 0);
    expect(holder?.carets.some((c) => c.at === late)).toBe(true);
    await page.getByTestId('song-columns-2').click();
    await expect.poll(async () => (await lastSong(page)).columns).toBe(2);
    const narrow = await songRows(page, song.id);
    expect(narrow.length).toBeGreaterThan(rows.length);
    expect(Math.max(...narrow.map((r) => r.width))).toBeLessThan(Math.max(...rows.map((r) => r.width)));
  } finally {
    await run.close();
  }
});

test('LYR-9: the diagrams of the chords used, once each, in order; a missing diagram is chosen', async () => {
  const run = await launchApp({ language: 'en' });
  try {
    const page = await newSong(run);
    await page.keyboard.type('uno due tre');
    await writeChord(page, 0, 0, 'Am7', 'Tab');
    await typeInChordField(page, 'Zx7', 'Tab');
    await typeInChordField(page, 'Am7');
    await clickText(page, 0, 0);
    await page.getByTestId('song-show-diagrams').check();
    await expect.poll(async () => (await lastSong(page)).showDiagrams).toBe(true);
    // Neither symbol has a diagram in this song yet: both are listed, once each.
    await expect(page.locator('[data-testid^="song-choose-"]')).toHaveCount(2);
    await page.getByTestId('song-choose-Am7').click();
    await page.getByTestId('proposal-library-0').click();
    await page.getByTestId('chord-insert').click();
    await expect(page.getByTestId('song-choose-Am7')).toHaveCount(0);
    await page.getByTestId('song-choose-Zx7').click();
    await expect(page.getByTestId('chord-dialog')).toBeVisible();
    await page.getByTestId('chord-cell-1-1').click();
    await page.getByTestId('chord-insert').click();
    await expect(page.getByTestId('song-choose-Zx7')).toHaveCount(0);
    const chords = (await songLines(page))[0]?.chords ?? [];
    expect(chords.every((c) => c.shapeId)).toBe(true);
    // The two Am7 share one shape: the block draws it once.
    expect(new Set(chords.filter((c) => c.symbol === 'Am7').map((c) => c.shapeId)).size).toBe(1);
  } finally {
    await run.close();
  }
});
