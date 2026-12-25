import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { TestHook } from '../../src/ui/test-hook-api';

export const EXAMPLES = ['01-documento-misto', '02-voce-e-pianoforte'] as const;
export type Example = (typeof EXAMPLES)[number];

export const examplePath = (name: Example): string => join(process.cwd(), 'examples', `${name}.mwr`);
export const exampleText = (name: Example): Promise<string> => readFile(examplePath(name), 'utf8');

declare global {
  interface Window {
    __musicWriterTest: TestHook;
  }
}

/** Waits for the read-only test view of the layout (installed only under the tests). */
export async function testHook(page: Page): Promise<void> {
  await page.locator('body[data-test-hook="true"]').waitFor();
}

/** Opens a document from its text, as File › Open does, and waits for its pages. */
export async function openText(page: Page, text: string, name: string): Promise<void> {
  await testHook(page);
  const opened = await page.evaluate(([t, n]) => window.__musicWriterTest.open(t, n), [text, name] as const);
  if (!opened) throw new Error(`${name} did not open`);
  await page.locator('[data-testid="page"]').first().waitFor();
}

export async function openExample(page: Page, name: Example): Promise<void> {
  await openText(page, await exampleText(name), `${name}.mwr`);
}
