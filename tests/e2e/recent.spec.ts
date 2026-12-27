import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import electronPath from 'electron';
import { launchApp, type RunningApp } from '../support/app';
import { examplePath, openExample } from '../support/documents';
import { expectNotice } from '../support/score-input';
import { clickMenuItem, menuCommand, menuLabels, stubSaveDialog } from '../support/stub-dialogs';

/** The recent files and the files the system opens (DOC-10). */

const RECENT = ['File', 'Open recent'];

test('DOC-10: a saved file is in File › Open recent after a restart; a file that is gone leaves the list', async () => {
  const first = await launchApp({ language: 'en' }, { keep: true });
  const { userData } = first;
  let second: RunningApp | undefined;
  try {
    await openExample(first.page, '02-voce-e-pianoforte');
    const saved = join(userData, 'canzone.mwr');
    await stubSaveDialog(first.app, saved);
    await menuCommand(first.app, 'saveAs');
    await expect.poll(() => existsSync(saved)).toBe(true);
    await expect.poll(() => menuLabels(first.app, RECENT)).toContain('canzone.mwr');
    await first.close();

    second = await launchApp({ language: 'en' }, { userData, keep: true });
    const { app, page } = second;
    expect(await menuLabels(app, RECENT)).toEqual(['canzone.mwr', '', 'Clear list']);
    await clickMenuItem(app, [...RECENT, 'canzone.mwr']);
    await expect(page.getByTestId('document-name')).toHaveText('canzone');
    await expect(page.getByTestId('saved-status')).toHaveText('Saved');

    // Gone from the disk: a message, and the list forgets it.
    await rm(saved);
    await clickMenuItem(app, [...RECENT, 'canzone.mwr']);
    await expectNotice(page, /canzone\.mwr/);
    await expect.poll(() => menuLabels(app, RECENT)).toEqual(['Clear list']);
  } finally {
    await second?.close();
    await rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
});

test('DOC-10: a file given at start opens; one opened from the system while the app runs goes to the same window', async () => {
  const dir = join(process.cwd(), 'test-results', 'recent-system');
  await rm(dir, { recursive: true, force: true });
  const { mkdir } = await import('node:fs/promises');
  await mkdir(dir, { recursive: true });
  const first = join(dir, 'primo.mwr');
  const other = join(dir, 'secondo.mwr');
  await copyFile(examplePath('01-documento-misto'), first);
  await copyFile(examplePath('02-voce-e-pianoforte'), other);
  const run = await launchApp({ language: 'en' }, { args: [first] });
  try {
    const { page } = run;
    await expect(page.getByTestId('document-name')).toHaveText('primo');
    // A double click in the file manager starts the app again with the file: the running one opens it.
    const again = spawn(
      electronPath as unknown as string,
      ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), other],
      {
        env: { ...process.env, MUSIC_WRITER_USER_DATA: run.userData, MUSIC_WRITER_E2E: '1' },
        stdio: 'ignore',
      },
    );
    const exited = new Promise<number | null>((resolve) => again.once('exit', resolve));
    await expect(page.getByTestId('document-name')).toHaveText('secondo', { timeout: 20_000 });
    expect(await exited).toBe(0);
    expect(await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
  } finally {
    await run.close();
  }
});
