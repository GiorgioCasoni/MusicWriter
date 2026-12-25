import { expect, test } from '@playwright/test';
import { APP_ORIGIN } from '../../src/shared/app';
import { RENDERER_API_KEYS } from '../../src/shared/ipc';
import type { NetworkLog } from '../../src/main/security';
import { launchApp } from '../support/app';

/** A reserved top-level domain: it can never resolve, even if a request slipped through. */
const REMOTE_URL = 'https://example.invalid/probe';

test('Security: the renderer has no access to Node', async () => {
  const { page, close } = await launchApp();
  try {
    const globals = await page.evaluate(() => ({
      require: typeof (globalThis as Record<string, unknown>)['require'],
      process: typeof (globalThis as Record<string, unknown>)['process'],
      module: typeof (globalThis as Record<string, unknown>)['module'],
      buffer: typeof (globalThis as Record<string, unknown>)['Buffer'],
      apiKeys: Object.keys(window.api).sort(),
    }));
    expect(globals).toEqual({
      require: 'undefined',
      process: 'undefined',
      module: 'undefined',
      buffer: 'undefined',
      apiKeys: [...RENDERER_API_KEYS].sort(),
    });
  } finally {
    await close();
  }
});

test('Security: hardened web preferences and Content Security Policy', async () => {
  const { app, page, close } = await launchApp();
  try {
    const preferences = await app.evaluate(({ BrowserWindow }) => {
      // Not in Electron's typings, but present at runtime: the preferences actually applied to the page.
      const contents = BrowserWindow.getAllWindows()[0]?.webContents as
        { getLastWebPreferences: () => Electron.WebPreferences } | undefined;
      const prefs = contents?.getLastWebPreferences();
      return {
        contextIsolation: prefs?.contextIsolation,
        sandbox: prefs?.sandbox,
        nodeIntegration: prefs?.nodeIntegration,
        webSecurity: prefs?.webSecurity,
        webviewTag: prefs?.webviewTag,
      };
    });
    expect(preferences).toEqual({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
    });
    expect(page.url()).toBe(`${APP_ORIGIN}/index.html`);
    // Inline scripts are refused by the CSP.
    const inlineRan = await page.evaluate(async () => {
      const script = document.createElement('script');
      script.textContent = 'window.__inline = true';
      document.head.append(script);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return (window as unknown as Record<string, unknown>)['__inline'] === true;
    });
    expect(inlineRan).toBe(false);
  } finally {
    await close();
  }
});

test('Security: navigation and new windows are blocked', async () => {
  const { app, page, close } = await launchApp();
  try {
    const startUrl = page.url();
    expect(await page.evaluate((url) => window.open(url) === null, REMOTE_URL)).toBe(true);
    await page.evaluate((url) => {
      window.location.href = url;
    }, REMOTE_URL);
    await page.waitForTimeout(500);
    expect(page.url()).toBe(startUrl);
    expect(app.windows()).toHaveLength(1);
  } finally {
    await close();
  }
});

test('GEN-2: no network request leaves the app', async () => {
  const { app, page, close } = await launchApp();
  const networkLog = () =>
    app.evaluate(() => (globalThis as unknown as { __musicWriterNetworkLog: NetworkLog }).__musicWriterNetworkLog);
  try {
    // Start-up: everything was loaded from the app itself.
    const startup = await networkLog();
    expect(startup.blocked).toEqual([]);
    expect(startup.allowed.length).toBeGreaterThan(0);
    for (const url of startup.allowed) expect(url).toMatch(/^(app|data|blob|devtools):/);

    // The renderer cannot reach the network (refused by the CSP before any request starts)…
    const rendererFetch = await page.evaluate(
      (url) =>
        fetch(url).then(
          () => 'reached',
          () => 'refused',
        ),
      REMOTE_URL,
    );
    expect(rendererFetch).toBe('refused');

    // …and neither can the main process: the session guard cancels the request and records it.
    const mainFetch = await app.evaluate(
      ({ net }, url) =>
        net.fetch(url).then(
          () => 'reached',
          () => 'refused',
        ),
      REMOTE_URL,
    );
    expect(mainFetch).toBe('refused');
    expect((await networkLog()).blocked).toEqual([REMOTE_URL]);
  } finally {
    await close();
  }
});
