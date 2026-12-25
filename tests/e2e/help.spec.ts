import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { launchApp } from '../support/app';
import { menuCommand, menuLabels } from '../support/stub-dialogs';

/** The Help menu, with the quick guide and the licences. */

const version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;

test('Help has the quick guide (F1) and the licences; every section of the guide has a text', async () => {
  const { app, page, close } = await launchApp({ language: 'en' });
  try {
    expect(await menuLabels(app, ['Help'])).toEqual(['Quick Guide', 'About and Licences']);
    await menuCommand(app, 'quickGuide');
    const guide = page.getByTestId('quick-guide');
    await expect(guide).toBeVisible();
    await expect(guide.locator('section')).toHaveCount(10);
    for (const section of await guide.locator('section p').allTextContents()) {
      expect(section.length).toBeGreaterThan(40);
    }
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
  } finally {
    await close();
  }
});

test('the licences window gives the version, the app licence and every shipped component', async () => {
  const { app, page, close } = await launchApp({ language: 'it' });
  try {
    await menuCommand(app, 'about');
    const about = page.getByTestId('about');
    await expect(page.getByTestId('about-version')).toContainText(`versione ${version}`);
    await expect(about).toContainText('PolyForm-Noncommercial-1.0.0');
    await expect(about).toContainText('anche vendere');
    const components = page.getByTestId('about-component');
    await expect(components.filter({ hasText: '@coderline/alphatab' })).toHaveCount(1);
    for (const name of ['vexflow', 'spessasynth_lib', 'Sonivox', 'electron', '@vexflow-fonts/bravura']) {
      await expect(components.filter({ hasText: name }).first()).toBeVisible();
    }
    // MPL-2.0 asks where the source is.
    const alphaTab = components.filter({ hasText: '@coderline/alphatab' });
    await alphaTab.locator('summary').click();
    await expect(alphaTab).toContainText('https://github.com/CoderLine/alphaTab');
    await expect(alphaTab).toContainText('Mozilla Public License');
    await page.getByTestId('about-close').click();
    await expect(about).toBeHidden();
  } finally {
    await close();
  }
});
