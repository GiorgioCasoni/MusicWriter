import { expect, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openText } from '../support/documents';
import { generatedScore } from '../support/generate';
import { staffPoint } from '../support/score-input';

/**
 * The ghost note follows the pointer in under 50 ms (interface § 2.2), measured
 * in the page from the pointer event to the first frame after the ghost changed, on a 40-measure score
 * with four staves, on this machine and with the CPU slowed down 4 times.
 */
const MOVES = 40;
const LIMIT_MS = 50;

const percentile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? Number.NaN;
};

test('the ghost note follows the pointer in under 50 ms', async () => {
  test.setTimeout(180_000);
  const { page, close } = await launchApp({ language: 'en' });
  try {
    await openText(page, await generatedScore(40), 'latency.mwr');
    await page.getByTestId('mode-write').click();
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => {
      const state = { pending: null as number | null, values: [] as number[] };
      (window as unknown as { latency: typeof state }).latency = state;
      window.addEventListener(
        'pointermove',
        (event) => {
          state.pending = event.timeStamp;
        },
        true,
      );
      const overlay = document.querySelector('[data-testid="overlay"]');
      if (!overlay) throw new Error('no overlay');
      new MutationObserver(() => {
        const start = state.pending;
        if (start === null) return;
        state.pending = null;
        requestAnimationFrame(() => state.values.push(performance.now() - start));
      }).observe(overlay, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    const count = () =>
      page.evaluate(() => (window as unknown as { latency: { values: number[] } }).latency.values.length);

    const results: Record<number, number> = {};
    for (const throttle of [1, 4]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      const before = await count();
      for (let i = 0; i < MOVES; i += 1) {
        // A different line or space each time, across the measures of the first system.
        const p = await staffPoint(page, { part: 0, measure: i % 4, onset: [0, 1], steps: (i * 3) % 11 });
        await page.mouse.move(p.x + (i % 2), p.y);
        await expect.poll(count).toBe(before + i + 1);
      }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const values = await page.evaluate(
        (from) => (window as unknown as { latency: { values: number[] } }).latency.values.slice(from),
        before,
      );
      results[throttle] = percentile(values, 95);
    }
    test.info().annotations.push({ type: 'p95 ms', description: JSON.stringify(results) });
    console.log(`ghost latency p95: ${JSON.stringify(results)} ms`);
    expect(results[1]).toBeLessThan(LIMIT_MS);
    expect(results[4]).toBeLessThan(LIMIT_MS);
  } finally {
    await close();
  }
});
