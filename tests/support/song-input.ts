/** Clicks and reads on songs: real mouse events at the places the layout reports. */
import { expect, type Page } from '@playwright/test';
import { laidOut, readDocument } from './score-input';

export type SongRow = Awaited<ReturnType<Window['__musicWriterTest']['songRows']>>[number];

export interface SongLine {
  id: string;
  text: string;
  chords: { id: string; at: number; symbol: string; shapeId?: string }[];
}
export interface Song {
  id: string;
  columns: number;
  showDiagrams: boolean;
  sections: { id: string; label: string; lines: SongLine[] }[];
}

/** The last song of the document (the one a test adds). */
export async function lastSong(page: Page): Promise<Song> {
  const doc = (await readDocument(page)) as unknown as { blocks: ({ type: string } & Song)[] };
  const song = doc.blocks.filter((b) => b.type === 'lyrics').at(-1);
  if (!song) throw new Error('no song');
  return song;
}
export const songLines = async (page: Page): Promise<SongLine[]> =>
  (await lastSong(page)).sections.flatMap((s) => s.lines);
export const songTexts = async (page: Page): Promise<string[]> => (await songLines(page)).map((l) => l.text);

export async function songRows(page: Page, blockId?: string): Promise<SongRow[]> {
  await laidOut(page);
  const rows = await page.evaluate(() => window.__musicWriterTest.songRows());
  return blockId ? rows.filter((r) => r.blockId === blockId) : rows;
}

async function toScreen(page: Page, row: SongRow, x: number, y: number) {
  const element = page.getByTestId('page').nth(row.page - 1);
  await element.scrollIntoViewIfNeeded();
  const box = await element.boundingBox();
  if (!box) throw new Error('page not on screen');
  return { x: box.x + (x / row.widthMm) * box.width, y: box.y + (y / row.heightMm) * box.height };
}

/** The row of a line that holds a caret position. */
async function rowFor(page: Page, lineIndex: number, at: number): Promise<SongRow> {
  const song = await lastSong(page);
  const line = song.sections.flatMap((s) => s.lines)[lineIndex];
  const rows = (await songRows(page, song.id)).filter((r) => r.lineId === line?.id);
  const row = rows.find((r) => r.carets.some((c) => c.at === at)) ?? rows.at(-1);
  if (!row) throw new Error(`no row for line ${String(lineIndex)}`);
  return row;
}

/** Clicks in the text, before the character `at` of a line of the last song. */
export async function clickText(page: Page, lineIndex: number, at: number, shift = false): Promise<void> {
  const row = await rowFor(page, lineIndex, at);
  const caret = row.carets.find((c) => c.at === at) ?? row.carets.at(-1);
  const point = await toScreen(page, row, row.ox + (caret?.x ?? 0) + 0.2, row.oy + row.textTop + row.textHeight * 0.6);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(point.x, point.y);
  if (shift) await page.keyboard.up('Shift');
}

/**
 * The point above a line where a chord goes: over the character `at`, or `spaces` spaces past the end of
 * the text (LYR-5).
 */
export async function chordPoint(page: Page, lineIndex: number, at: number, spaces = 0) {
  const row = await rowFor(page, lineIndex, at);
  const caret = row.carets.find((c) => c.at === at) ?? row.carets.at(-1);
  const space = 1.7;
  const y = row.chordBand > 0 ? row.oy + row.chordBand / 2 : row.oy + row.textTop + row.textHeight * 0.1;
  return toScreen(page, row, row.ox + (caret?.x ?? 0) + 0.3 + spaces * space, y);
}

/** Opens the chord field over a character with a click and writes a symbol (LYR-2). */
export async function writeChord(page: Page, lineIndex: number, at: number, symbol: string, key = 'Enter') {
  const point = await chordPoint(page, lineIndex, at);
  await page.mouse.click(point.x, point.y);
  await typeInChordField(page, symbol, key);
}

export async function typeInChordField(page: Page, symbol: string, key = 'Enter'): Promise<void> {
  const field = page.getByTestId('song-chord-field');
  await expect(field).toBeFocused();
  await field.fill(symbol);
  await field.press(key);
}

/** Waits until the song's field has the keys. */
export const songFocused = (page: Page) => expect(page.getByTestId('song-input')).toBeFocused();
