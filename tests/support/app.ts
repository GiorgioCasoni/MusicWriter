import { execSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page } from '@playwright/test';
import type { Settings } from '../../src/shared/settings';

export interface RunningApp {
  app: ElectronApplication;
  page: Page;
  /** The isolated profile folder (`userData`). */
  userData: string;
  close: () => Promise<void>;
  /** Ends the app at once, as a crash or a power cut would: nothing runs on the way out. */
  kill: () => Promise<void>;
}

/**
 * Starts the built app (`out/`) with an isolated profile and the given preferences,
 * and waits until the interface has rendered.
 */
export async function launchApp(
  settings: Partial<Settings> = {},
  profile: { userData?: string; keep?: boolean; args?: string[]; env?: Record<string, string> } = {},
): Promise<RunningApp> {
  // A given profile is reused, as after a restart; `keep` leaves it on disk when the app closes.
  const userData = profile.userData ?? (await mkdtemp(join(tmpdir(), 'music-writer-e2e-')));
  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({ language: 'system', theme: 'system', ...settings }),
  );
  const app = await _electron.launch({
    // Text is measured at the screen's scale, a few tenths of a millimetre apart from one scale to another: the
    // goldens were approved at 125 %, and every machine runs the tests at that scale (tests § 6.2).
    args: ['.', '--force-device-scale-factor=1.25', ...(profile.args ?? [])],
    env: { ...process.env, MUSIC_WRITER_USER_DATA: userData, MUSIC_WRITER_E2E: '1', ...profile.env },
    // Playwright emulates a light colour scheme by default: the app must follow its own theme instead.
    colorScheme: null,
    // Run with the OS-level Chromium sandbox, as users do. Linux CI runners cannot provide it.
    chromiumSandbox: process.platform !== 'linux',
  });
  const page = await app.firstWindow();
  await page.locator('body[data-ready="true"]').waitFor();
  // The tests expect the layout of a window at least 1280 px wide, with both panels open.
  const width = await page.evaluate(() => window.outerWidth);
  if (width < 1280) throw new Error(`The window is ${String(width)} px wide: the tests need 1280 px or more`);
  return {
    app,
    page,
    userData,
    close: async () => {
      // A window with unsaved changes asks before closing (DOC-9): the tests close without asking.
      await app.evaluate(({ BrowserWindow }) => {
        for (const window of BrowserWindow.getAllWindows()) window.destroy();
      });
      await app.close();
      if (!profile.keep) await rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    },
    kill: async () => {
      const exited = new Promise((resolve) => app.process().once('exit', resolve));
      const pid = app.process().pid;
      // On Windows the children of the main process outlive it and keep the profile: the whole tree goes.
      if (process.platform === 'win32' && pid !== undefined)
        execSync(`taskkill /pid ${String(pid)} /T /F`, { stdio: 'ignore' });
      else app.process().kill('SIGKILL');
      await exited;
    },
  };
}
