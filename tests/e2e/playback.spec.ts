import { expect, type Page, test } from '@playwright/test';
import type { PlaybackProbeState } from '../../src/ui/test-hook-api';
import { launchApp } from '../support/app';
import { openExample, openText } from '../support/documents';
import { playbackScore } from '../support/playback-documents';
import { clickHead, clickStaff, eventId, newScore } from '../support/score-input';
import { menuCommand, menuLabels } from '../support/stub-dialogs';

const state = (page: Page): Promise<PlaybackProbeState> =>
  page.evaluate(() => window.__musicWriterTest.playback.state());

const status = async (page: Page): Promise<string> => (await state(page)).status;

const waitStatus = (page: Page, wanted: string, timeout = 15_000): Promise<void> =>
  expect.poll(() => status(page), { timeout }).toBe(wanted);

/** The keys go to the page, not to a button or a field that has the focus. */
const blur = (page: Page): Promise<void> =>
  page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

async function setSpeed(page: Page, speed: number): Promise<void> {
  await page.getByTestId('speed').fill(String(speed));
  await page.getByTestId('speed').press('Enter');
}

test('PLY-1: play, pause and go on from the same point, stop; with the button, the keys and the menu', async () => {
  const { app, page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, playbackScore('clicks', { measures: 8, bpm: 120 }), 'clicks.mwr');
    expect(await menuLabels(app, ['Play'])).toEqual(
      expect.arrayContaining(['Play / Pause', 'Stop', 'Metronome On or Off', 'Count-in On or Off']),
    );
    await expect(page.getByTestId('stop')).toBeDisabled();

    // The button.
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    await expect.poll(async () => (await state(page)).heard ?? 0).toBeGreaterThan(1);
    await page.getByTestId('play').click();
    await waitStatus(page, 'paused');
    const paused = (await state(page)).heard ?? 0;
    expect(paused).toBeGreaterThan(1);
    await page.waitForTimeout(400);
    expect((await state(page)).heard).toBeCloseTo(paused, 3);

    // Space goes on from where it was, not from the start.
    await blur(page);
    await page.keyboard.press('Space');
    await waitStatus(page, 'playing');
    await page.waitForTimeout(200);
    expect((await state(page)).heard ?? 0).toBeGreaterThanOrEqual(paused);
    await page.keyboard.press('Space');
    await waitStatus(page, 'paused');

    // Shift+Space stops: the cursor goes away.
    await page.keyboard.press('Shift+Space');
    await waitStatus(page, 'stopped');
    expect((await state(page)).cursor).toBeNull();
    await expect(page.getByTestId('playback-cursor')).toHaveCount(0);

    // The menu, and Stop: the next Play starts again from the beginning.
    await menuCommand(app, 'playPause');
    await waitStatus(page, 'playing');
    await expect.poll(async () => (await state(page)).cursor?.measureIndex).toBe(0);
    await menuCommand(app, 'stop');
    await waitStatus(page, 'stopped');
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    expect((await state(page)).heard ?? 99).toBeLessThan(1);
    await page.getByTestId('stop').click();
    await waitStatus(page, 'stopped');
  } finally {
    await close();
  }
});

test('PLY-1: Play starts from the selected note, on the first pass of a repeat', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openExample(page, '02-voce-e-pianoforte');
    // The first note of the voice in the third measure (index 2), inside the repeat.
    const id = await eventId(page, 0, 2, 0);
    await clickHead(page, id);
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    await expect.poll(async () => (await state(page)).cursor?.measureIndex).toBe(2);
    const first = (await state(page)).cursorLog[0];
    expect(first?.step).toBe(0);
    // The music then follows the repeat back to measure 2 (index 1), as the second pass.
    await setSpeed(page, 200);
    await expect.poll(async () => (await state(page)).cursor?.measureIndex, { timeout: 15_000 }).toBe(1);
    await page.getByTestId('stop').click();
    await waitStatus(page, 'stopped');
  } finally {
    await close();
  }
});

test('PLY-2: the cursor is on the page, moves with the music and the view follows it', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, playbackScore('clicks', { measures: 48, bpm: 240 }), 'long.mwr');
    const view = page.locator('main');
    expect(await view.evaluate((e) => e.scrollTop)).toBe(0);
    await setSpeed(page, 200);
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    const cursor = page.getByTestId('playback-cursor');
    await expect(cursor).toHaveCount(1);
    const x1 = Number(await cursor.getAttribute('x1'));
    await expect.poll(async () => Number(await cursor.getAttribute('x1'))).not.toBe(x1);
    // A system height tall: from above the staff to below it.
    const y1 = Number(await cursor.getAttribute('y1'));
    const y2 = Number(await cursor.getAttribute('y2'));
    expect(y2 - y1).toBeGreaterThan(5);
    // When it nears the bottom of the view, the view scrolls, and the cursor stays in sight.
    await expect.poll(() => view.evaluate((e) => e.scrollTop), { timeout: 20_000 }).toBeGreaterThan(0);
    const [box, area] = await Promise.all([cursor.boundingBox(), view.boundingBox()]);
    if (!box || !area) throw new Error('no boxes');
    expect(box.y).toBeGreaterThanOrEqual(area.y);
    expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
    await page.getByTestId('stop').click();
    await waitStatus(page, 'stopped');
  } finally {
    await close();
  }
});

test('PLY-4: volume, mute and solo of each part set its channel; the mixer is in the properties', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openExample(page, '02-voce-e-pianoforte');
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    const channels = async () => (await state(page)).channels;
    expect(await channels()).toMatchObject({ pv: { gain: 1, muted: false }, pp: { gain: 1, muted: false } });

    await page.getByTestId('volume-pp').fill('40');
    await expect.poll(async () => (await channels()).pp?.gain).toBeCloseTo(0.4, 5);
    await page.getByTestId('mute-pv').check();
    await expect.poll(async () => (await channels()).pv?.muted).toBe(true);
    await page.getByTestId('mute-pv').uncheck();
    await expect.poll(async () => (await channels()).pv?.muted).toBe(false);
    // Solo on the piano silences the voice, whatever its own setting.
    await page.getByTestId('solo-pp').check();
    await expect.poll(async () => (await channels()).pv?.muted).toBe(true);
    expect((await channels()).pp).toMatchObject({ muted: false, gain: expect.closeTo(0.4, 5) as unknown as number });
    await page.getByTestId('solo-pp').uncheck();
    await expect.poll(async () => (await channels()).pv?.muted).toBe(false);

    await page.getByTestId('stop').click();
    await waitStatus(page, 'stopped');
    // The mixer is not part of the document: nothing to save.
    await expect(page.getByTestId('volume-pp')).toHaveValue('40');
    expect(await page.evaluate(() => JSON.stringify(window.__musicWriterTest.document()))).not.toContain('"solo"');
  } finally {
    await close();
  }
});

for (const speed of [25, 200]) {
  test(`PLY-4: at ${String(speed)}% the time stretches and the pitch stays`, async () => {
    const { page, close } = await launchApp({ theme: 'light', language: 'en' });
    try {
      // One A4 held for each measure.
      await openText(page, playbackScore('held', { measures: 4, bpm: 120 }), 'held.mwr');
      await page.evaluate(() => window.__musicWriterTest.playback.listen());
      await setSpeed(page, speed);
      await page.getByTestId('play').click();
      await waitStatus(page, 'playing');
      expect((await state(page)).rate).toBe(speed / 100);
      await expect.poll(async () => (await state(page)).level).toBeGreaterThan(0.01);
      await page.waitForTimeout(600);
      const start = await state(page);
      await page.waitForTimeout(1000);
      const later = await state(page);
      // One second of the clock is speed/100 seconds of the song.
      expect((later.heard ?? 0) - (start.heard ?? 0)).toBeCloseTo(speed / 100, 0.6 > speed / 100 ? 1 : 0);
      // A4 is 440 Hz at any speed: within 1%, far less than a semitone (6%).
      expect(later.frequency).toBeGreaterThan(440 * 0.99);
      expect(later.frequency).toBeLessThan(440 * 1.01);
      await page.getByTestId('stop').click();
      await waitStatus(page, 'stopped');
    } finally {
      await close();
    }
  });
}

test('PLY-6: a bend is heard: the A4 bent up a whole tone sounds as B4', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, playbackScore('bent', { measures: 4, bpm: 120 }), 'bent.mwr');
    await page.evaluate(() => window.__musicWriterTest.playback.listen());
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    await expect.poll(async () => (await state(page)).level).toBeGreaterThan(0.01);
    await page.waitForTimeout(800);
    // B4 is 493.9 Hz; A4, unbent, would be 440.
    const heard = (await state(page)).frequency;
    expect(heard).toBeGreaterThan(493.9 * 0.99);
    expect(heard).toBeLessThan(493.9 * 1.01);
    await page.getByTestId('stop').click();
    await waitStatus(page, 'stopped');
  } finally {
    await close();
  }
});

test('PLY-4: the speed stays between 25% and 200%, and from one session to the next', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, playbackScore('rests', { measures: 1, bpm: 120 }), 'rests.mwr');
    await setSpeed(page, 500);
    await expect(page.getByTestId('speed')).toHaveValue('200');
    await setSpeed(page, 5);
    await expect(page.getByTestId('speed')).toHaveValue('25');
    await setSpeed(page, 80);
    await page.reload();
    await openText(page, playbackScore('rests', { measures: 1, bpm: 120 }), 'rests.mwr');
    await expect(page.getByTestId('speed')).toHaveValue('80');
  } finally {
    await close();
  }
});

test('PLY-5: the metronome sounds only when it is on', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    // Only rests: whatever is heard is the metronome.
    await openText(page, playbackScore('rests', { measures: 2, bpm: 120 }), 'rests.mwr');
    await page.evaluate(() => window.__musicWriterTest.playback.listen());
    await expect(page.getByTestId('metronome')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('play').click();
    await waitStatus(page, 'stopped', 20_000);
    expect((await state(page)).onsets).toHaveLength(0);

    await page.getByTestId('metronome').click();
    await expect(page.getByTestId('metronome')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('play').click();
    await waitStatus(page, 'stopped', 20_000);
    // Two measures of 4/4: eight clicks.
    expect((await state(page)).onsets).toHaveLength(8);
  } finally {
    await close();
  }
});

test('PLY-5: the count-in plays one measure of clicks before the music', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, playbackScore('rests', { measures: 1, bpm: 120 }), 'rests.mwr');
    await page.evaluate(() => window.__musicWriterTest.playback.listen());
    await page.getByTestId('count-in').click();
    await expect(page.getByTestId('count-in')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('play').click();
    await waitStatus(page, 'playing');
    // A 4/4 measure at ♩ = 120: two seconds before the first beat of the music.
    expect((await state(page)).countInSeconds).toBeCloseTo(2, 5);
    await waitStatus(page, 'stopped', 20_000);
    const s = await state(page);
    expect(s.onsets).toHaveLength(4);
    const spacing = s.onsets.slice(1).map((f, k) => (f - (s.onsets[k] ?? 0)) / s.sampleRate);
    for (const seconds of spacing) expect(seconds).toBeCloseTo(0.5, 1);
  } finally {
    await close();
  }
});

test('PLY-7: a note sounds when it is written; the Play menu turns it off, and the choice stays', async () => {
  const { app, page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await newScore(page, ['flute']);
    await page.evaluate(() => window.__musicWriterTest.playback.listen());
    await page.getByTestId('mode-write').click();
    await clickStaff(page, { part: 0, measure: 0, pitch: ['A', 4] });
    await expect.poll(async () => (await state(page)).level, { timeout: 10_000 }).toBeGreaterThan(0.01);
    const heard = (await state(page)).frequency;
    expect(heard).toBeGreaterThan(440 * 0.98);
    expect(heard).toBeLessThan(440 * 1.02);
    // The sound is short: it ends by itself.
    await expect.poll(async () => (await state(page)).level, { timeout: 5_000 }).toBeLessThan(0.001);

    await menuCommand(app, 'toggleAudition');
    await expect(page.getByTestId('notice')).toContainText('no longer sound');
    await clickStaff(page, { part: 0, measure: 0, onset: [1, 4], pitch: ['C', 5] });
    await page.waitForTimeout(800);
    expect((await state(page)).level).toBeLessThan(0.001);
    expect(await page.evaluate(() => localStorage.getItem('musicWriter.playback'))).toContain('"audition":false');
  } finally {
    await close();
  }
});
