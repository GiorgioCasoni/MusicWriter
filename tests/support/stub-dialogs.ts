import type { ElectronApplication, Page } from '@playwright/test';

/** Replaces the system save dialog: the next exports go to `filePath` without asking. */
export async function stubSaveDialog(app: ElectronApplication, filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
  }, filePath);
}

/** Opens File › Export as the menu does. */
export async function openExportDialog(app: ElectronApplication, page: Page): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send('menu:command', 'export');
  });
  await page.locator('[data-testid="export-dialog"]').waitFor();
}

/** Confirms the export window and waits until it closes. */
export async function confirmExport(page: Page): Promise<void> {
  await page.locator('[data-testid="export-confirm"]').click();
  await page.locator('[data-testid="export-dialog"]').waitFor({ state: 'detached', timeout: 60_000 });
}

/** Sends a command of the application menu to the page, as a click on the menu item does. */
export async function menuCommand(app: ElectronApplication, command: string): Promise<void> {
  await app.evaluate(({ BrowserWindow }, name) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send('menu:command', name);
  }, command);
}

/** The labels of a submenu of the real application menu, found by the labels on the way. */
export async function menuLabels(app: ElectronApplication, path: string[]): Promise<string[]> {
  return app.evaluate(({ Menu }, labels) => {
    let items = Menu.getApplicationMenu()?.items ?? [];
    for (const label of labels) items = items.find((i) => i.label === label)?.submenu?.items ?? [];
    return items.map((i) => i.label);
  }, path);
}

/** Clicks an item of the real application menu, found by the labels on the way. */
export async function clickMenuItem(app: ElectronApplication, path: string[]): Promise<void> {
  await app.evaluate(({ Menu }, labels) => {
    let items = Menu.getApplicationMenu()?.items ?? [];
    let target: Electron.MenuItem | undefined;
    for (const label of labels) {
      target = items.find((i) => i.label === label);
      items = target?.submenu?.items ?? [];
    }
    if (!target) throw new Error(`no menu item ${labels.join(' › ')}`);
    // Electron types `click` as a bare Function; the handlers of our menu take no arguments.
    (target.click as () => void)();
  }, path);
}

/**
 * Replaces the system open dialog: the next File › Open or File › Import picks `filePath`. The filters the
 * app offered are kept in `globalThis.__openFilters` of the main process.
 */
export async function stubOpenDialog(app: ElectronApplication, filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    const stub = (...args: unknown[]): Promise<Electron.OpenDialogReturnValue> => {
      const options = args.find((a): a is Electron.OpenDialogOptions => !!a && typeof a === 'object' && 'filters' in a);
      (globalThis as { __openFilters?: unknown }).__openFilters = options?.filters;
      return Promise.resolve({ canceled: false, filePaths: [path] });
    };
    dialog.showOpenDialog = stub;
  }, filePath);
}

/** The filters of the last open dialog (see stubOpenDialog). */
export async function lastOpenFilters(app: ElectronApplication): Promise<Electron.FileFilter[]> {
  return app.evaluate(() => (globalThis as { __openFilters?: Electron.FileFilter[] }).__openFilters ?? []);
}
