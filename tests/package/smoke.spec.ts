import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { _electron, expect, test } from '@playwright/test';
import { confirmExport, openExportDialog, stubSaveDialog } from '../support/stub-dialogs';

/**
 * GEN-8: the Windows package installs, opens a document given to it as the system does, exports a PDF and
 * uninstalls. Run on demand after `npm run package`: `npm run package:smoke`.
 * The installer is per user and silent; it leaves nothing behind once uninstalled.
 */
const run = promisify(execFile);
const installer = resolve('release', 'Music-Writer-setup.exe');

test.skip(process.platform !== 'win32', 'The Windows package is tried on Windows');

test('GEN-8: install, open an example, export a PDF, uninstall', async () => {
  test.setTimeout(240_000);
  expect(existsSync(installer), `${installer} exists: run "npm run package" first`).toBe(true);
  const root = await mkdtemp(join(tmpdir(), 'music-writer-package-'));
  const folder = join(root, 'Music Writer');
  try {
    // NSIS: /S silent, /D the folder (last, unquoted).
    await run(installer, ['/S', `/D=${folder}`]);
    const exe = join(folder, 'Music Writer.exe');
    expect(existsSync(exe)).toBe(true);
    expect(existsSync(join(folder, 'LICENSES.chromium.html'))).toBe(true);
    expect(existsSync(join(folder, 'resources', 'LICENSE.md'))).toBe(true);

    const userData = join(root, 'profile');
    const example = resolve('examples', '02-voce-e-pianoforte.mwr');
    const app = await _electron.launch({
      executablePath: exe,
      args: [example],
      env: { ...process.env, MUSIC_WRITER_USER_DATA: userData, MUSIC_WRITER_E2E: '1' },
      colorScheme: null,
    });
    try {
      const page = await app.firstWindow();
      await page.locator('body[data-ready="true"]').waitFor();
      await expect(page.locator('[data-testid="page"]').first()).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => page.title()).toContain('02-voce-e-pianoforte');
      const pdf = join(root, 'smoke.pdf');
      await stubSaveDialog(app, pdf);
      await openExportDialog(app, page);
      await page.getByLabel(/PDF/).first().check();
      await page.getByLabel(/Tutte le pagine|All pages/).check();
      await confirmExport(page);
      expect((await readFile(pdf)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    } finally {
      await app.evaluate(({ BrowserWindow }) => {
        for (const window of BrowserWindow.getAllWindows()) window.destroy();
      });
      await app.close();
    }

    // The uninstaller copies itself elsewhere and returns at once: wait for the program to go.
    await run(join(folder, 'Uninstall Music Writer.exe'), ['/S']);
    await expect.poll(() => existsSync(exe), { timeout: 60_000 }).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  }
});
