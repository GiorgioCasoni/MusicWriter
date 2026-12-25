import { expect, type Page, test } from '@playwright/test';
import type { PlaybackProbeState } from '../../src/ui/test-hook-api';
import { launchApp } from '../support/app';
import { openText } from '../support/documents';
import { playbackScore } from '../support/playback-documents';
import { clickHead, eventId } from '../support/score-input';

const state = (page: Page): Promise<PlaybackProbeState> =>
  page.evaluate(() => window.__musicWriterTest.playback.state());

/** Starts a held A4 and waits until it is heard. */
async function sounding(page: Page): Promise<void> {
  await openText(page, playbackScore('held', { measures: 8, bpm: 120 }), 'held.mwr');
  await page.evaluate(() => window.__musicWriterTest.playback.listen());
  await page.getByTestId('play').click();
  await expect.poll(async () => (await state(page)).level, { timeout: 15_000 }).toBeGreaterThan(0.01);
}

/** No voice left and no sound at the output, soon after the stop. */
async function silent(page: Page): Promise<void> {
  const stoppedAt = Date.now();
  await expect.poll(async () => (await state(page)).voices, { timeout: 1000, intervals: [20] }).toBe(0);
  await expect.poll(async () => (await state(page)).level, { timeout: 1000, intervals: [20] }).toBeLessThan(1e-3);
  expect(Date.now() - stoppedAt).toBeLessThan(500);
  // And it stays so: nothing scheduled comes out later.
  await page.waitForTimeout(800);
  const after = await state(page);
  expect(after.voices).toBe(0);
  expect(after.level).toBeLessThan(1e-3);
}

test('PLY-1: after Stop no note is left sounding', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await sounding(page);
    await page.getByTestId('stop').click();
    await silent(page);
  } finally {
    await close();
  }
});

test('PLY-1: after Pause no note is left sounding, and Play brings the sound back', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await sounding(page);
    await page.getByTestId('play').click();
    await expect.poll(async () => (await state(page)).status).toBe('paused');
    await silent(page);
    await page.getByTestId('play').click();
    await expect.poll(async () => (await state(page)).level, { timeout: 5000 }).toBeGreaterThan(0.01);
    await page.getByTestId('stop').click();
    await silent(page);
  } finally {
    await close();
  }
});

test('PLY-1: a change to the document stops the sound', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await sounding(page);
    await clickHead(page, await eventId(page, 0, 0, 0));
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await state(page)).status).toBe('stopped');
    await silent(page);
  } finally {
    await close();
  }
});

test('PLY-1: at the end of the song the sound ends with it', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, playbackScore('held', { measures: 1, bpm: 120 }), 'held.mwr');
    await page.evaluate(() => window.__musicWriterTest.playback.listen());
    await page.getByTestId('play').click();
    await expect.poll(async () => (await state(page)).status, { timeout: 15_000 }).toBe('stopped');
    await silent(page);
  } finally {
    await close();
  }
});
