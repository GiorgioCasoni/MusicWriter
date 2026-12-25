import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { APP_NAME } from '../../src/shared/app';
import { launchApp } from '../support/app';
import { openExample } from '../support/documents';

test('DOC-1: the main window opens on the start screen, ready to start a document or open one', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    expect(app.windows()).toHaveLength(1);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getTitle())).toBe(APP_NAME);
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: /^Score/ })).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Open…' })).toBeVisible();
  } finally {
    await close();
  }
});

test('GEN-1: the interface and the menu follow the chosen language', async () => {
  const { app, page, close } = await launchApp({ language: 'it' });
  const menuLabels = () => app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((item) => item.label) ?? []);
  try {
    await expect(page.getByRole('heading', { name: 'Documento', exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    expect(await menuLabels()).toContain('Visualizza');

    await page.evaluate(() => window.api.updateSettings({ language: 'en' }));
    await expect(page.getByRole('heading', { name: 'Document', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Properties' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await menuLabels()).toContain('View');
  } finally {
    await close();
  }
});

test('GEN-1: the language preference is saved in the profile', async () => {
  const { page, userData, close } = await launchApp({ language: 'it' });
  try {
    await page.evaluate(() => window.api.updateSettings({ language: 'en' }));
    const stored: unknown = JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8'));
    expect(stored).toEqual({ language: 'en', theme: 'system', noteNames: 'language' });
  } finally {
    await close();
  }
});

test('GEN-6: light and dark themes; the page stays white', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  const colors = () =>
    page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      page: getComputedStyle(document.querySelector('[data-testid="page"]') ?? document.createElement('div'))
        .backgroundColor,
    }));
  try {
    await openExample(page, '01-documento-misto');
    const light = await colors();
    expect(light.page).toBe('rgb(255, 255, 255)');

    await page.evaluate(() => window.api.updateSettings({ theme: 'dark' }));
    await expect.poll(async () => (await colors()).body).not.toBe(light.body);
    const dark = await colors();
    expect(dark.page).toBe('rgb(255, 255, 255)');
  } finally {
    await close();
  }
});
