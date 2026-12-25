import { expect, type Page, test } from '@playwright/test';
import type { PlaybackProbeState } from '../../src/ui/test-hook-api';
import { launchApp } from '../support/app';
import { openText } from '../support/documents';
import { playbackScore } from '../support/playback-documents';

const state = (page: Page): Promise<PlaybackProbeState> =>
  page.evaluate(() => window.__musicWriterTest.playback.state());

/**
 * For each sound: the page-clock moment it reaches the output, from the sample where the probe heard it
 * start and the device's own pairing of the two clocks; and the moment the cursor moved onto its step.
 */
function offsets(s: PlaybackProbeState, stepOfSound: (k: number) => number): number[] {
  const output = s.output;
  if (!output) throw new Error('no output timestamp');
  return s.onsets.map((frame, k) => {
    const heardAt = output.performanceTime + (frame / s.sampleRate - output.contextTime) * 1000;
    const moved = s.cursorLog.find((entry) => entry.step === stepOfSound(k));
    if (!moved) throw new Error(`the cursor never reached step ${String(stepOfSound(k))}`);
    return moved.time - heardAt;
  });
}

for (const speed of [100, 50, 200]) {
  test(`PLY-2: the cursor is within 50 ms of the sound, at ${String(speed)}%`, async () => {
    const { page, close } = await launchApp({ theme: 'light', language: 'en' });
    try {
      // A short sound on every half note, a rest between: every sound starts after silence.
      await openText(page, playbackScore('clicks', { measures: 3, bpm: 120 }), 'clicks.mwr');
      await page.evaluate(() => window.__musicWriterTest.playback.listen());
      await page.getByTestId('speed').fill(String(speed));
      await page.getByTestId('speed').press('Enter');
      // Late frames and hidden moments of the window, to explain a late cursor.
      await page.evaluate(() => {
        const late: string[] = [];
        let last = performance.now();
        const tick = (now: number): void => {
          if (now - last > 50) late.push(`${now.toFixed(0)}+${(now - last).toFixed(0)}`);
          last = now;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        document.addEventListener('visibilitychange', () =>
          late.push(`${document.visibilityState}@${performance.now().toFixed(0)}`),
        );
        Object.assign(window, { __late: late });
      });
      await page.getByTestId('play').click();
      await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('stopped');
      const s = await state(page);
      // Three measures of two sounds; steps alternate sound and rest.
      expect(s.onsets).toHaveLength(6);
      const gaps = offsets(s, (k) => 2 * k);
      console.log(`speed ${String(speed)}%: cursor minus sound, ms: ${gaps.map((g) => g.toFixed(1)).join(' ')}`);
      const late = await page.evaluate(() => (window as unknown as { __late: string[] }).__late);
      const first = s.output
        ? s.output.performanceTime + ((s.onsets[0] ?? 0) / s.sampleRate - s.output.contextTime) * 1000
        : 0;
      console.log(
        `  first sound at ${first.toFixed(0)} ms; late frames (end+gap) and visibility: ${late.join(' ') || 'none'}`,
      );
      for (const gap of gaps) expect(Math.abs(gap)).toBeLessThanOrEqual(50);
      // The sounds are as far apart as the score says, at this speed.
      const spacing = s.onsets.slice(1).map((frame, k) => (frame - (s.onsets[k] ?? 0)) / s.sampleRate);
      for (const seconds of spacing) expect(seconds).toBeCloseTo((1 * 100) / speed, 1);
    } finally {
      await close();
    }
  });
}
