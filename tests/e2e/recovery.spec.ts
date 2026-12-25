import { existsSync } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { openExample } from '../support/documents';
import { readDocument } from '../support/score-input';
import { menuCommand, stubSaveDialog } from '../support/stub-dialogs';
import { songFocused } from '../support/song-input';

/** Recovery copies (DOC-8): recovery works after a forced close. */

const FAST = { MUSIC_WRITER_RECOVERY_MS: '200' };

const copies = async (userData: string): Promise<string[]> => {
  try {
    return (await readdir(join(userData, 'recovery'))).filter((n) => n.endsWith('.json'));
  } catch {
    return [];
  }
};

/** The text of the only copy, once it holds `needle`. */
async function copyHolding(userData: string, needle: string): Promise<void> {
  await expect
    .poll(async () => {
      const [name] = await copies(userData);
      return name ? (await readFile(join(userData, 'recovery', name), 'utf8')).includes(needle) : false;
    })
    .toBe(true);
}

/** Example 01 with a song added and a line typed: a document with unsaved changes. */
async function editSomething(page: Page, text: string): Promise<void> {
  await openExample(page, '01-documento-misto');
  await page.getByTestId('add-block').click();
  await page.getByTestId('add-block-lyrics').click();
  await songFocused(page);
  await page.keyboard.type(text);
}

const launch = (userData?: string): Promise<RunningApp> =>
  launchApp({ language: 'en' }, { keep: true, env: FAST, ...(userData ? { userData } : {}) });

test('DOC-8: after a forced close the unsaved document is proposed and restored as it was', async () => {
  const first = await launch();
  const { userData } = first;
  let second: RunningApp | undefined;
  try {
    await editSomething(first.page, 'scritto prima del guasto');
    await copyHolding(userData, 'scritto prima del guasto');
    const before = await readDocument(first.page);
    await first.kill();

    second = await launch(userData);
    const { page } = second;
    await expect(page.getByTestId('recovery-dialog')).toBeVisible();
    await expect(page.getByTestId('recovery-restore')).toBeFocused();
    await page.getByTestId('recovery-restore').click();
    await expect(page.getByTestId('recovery-dialog')).toHaveCount(0);
    expect(await readDocument(page)).toEqual(before);
    // The changes are still unsaved, and still protected: the copy now belongs to this session.
    await expect(page.getByTestId('saved-status')).toHaveText('Modified');
    expect(await copies(userData)).toHaveLength(1);
  } finally {
    await second?.close();
    await rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
});

test('DOC-8: no copy after a regular close, nor after a save; a discarded copy is gone after a confirmation', async () => {
  const first = await launch();
  const { userData } = first;
  let second: RunningApp | undefined;
  let third: RunningApp | undefined;
  try {
    // A regular close removes the copy.
    await editSomething(first.page, 'chiusura regolare');
    await copyHolding(userData, 'chiusura regolare');
    await first.close();
    expect(await copies(userData)).toEqual([]);

    // A save removes it too.
    second = await launch(userData);
    await expect(second.page.getByTestId('recovery-dialog')).toHaveCount(0);
    await editSomething(second.page, 'poi salvato');
    await copyHolding(userData, 'poi salvato');
    await stubSaveDialog(second.app, join(userData, 'salvato.mwr'));
    await menuCommand(second.app, 'save');
    await expect.poll(() => existsSync(join(userData, 'salvato.mwr'))).toBe(true);
    await expect.poll(() => copies(userData)).toEqual([]);
    // Changed again, then lost: the copy remembers the file.
    await second.page.keyboard.type(' e cambiato');
    await copyHolding(userData, 'e cambiato');
    await second.kill();

    third = await launch(userData);
    const { page } = third;
    await expect(page.getByTestId('recovery-dialog')).toContainText('salvato');
    await page.getByTestId('recovery-discard').click();
    await expect(page.getByTestId('recovery-dialog')).toContainText(/cannot be recovered/);
    await page.getByTestId('recovery-discard-confirm').click();
    await expect(page.getByTestId('recovery-dialog')).toHaveCount(0);
    expect(await copies(userData)).toEqual([]);
  } finally {
    await third?.close();
    await rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
});
