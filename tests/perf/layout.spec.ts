import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openText } from '../support/documents';
import { generatedScore } from '../support/generate';

/**
 * GEN-4 timings (docs/performance.md): a full layout of 40, 120 and 240 measures × 4 staves, from the
 * document to the pages on screen, on this machine and with the CPU slowed down 4 times.
 * Not part of `npm run check`: timings depend on the machine. Run with `npm run test:perf`.
 */
/** 4 measures make one system: the cost of re-laying out the one system an edit touches (§ 3.5, step 3). */
const SIZES = [4, 40, 120, 240] as const;
const RUNS = 5;

interface Row {
  measures: number;
  throttle: number;
  pages: number;
  layoutMs: number;
  toScreenMs: number;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
};

test('GEN-4: layout time for 40, 120 and 240 measures × 4 staves', async () => {
  test.setTimeout(600_000);
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  const rows: Row[] = [];
  try {
    const cdp = await page.context().newCDPSession(page);
    for (const measures of SIZES) {
      await openText(page, await generatedScore(measures), `perf-${measures}.mwr`);
      for (const throttle of [1, 4]) {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
        const runs: { layout: number; screen: number }[] = [];
        for (let run = 0; run <= RUNS; run += 1) {
          const timing = await page.evaluate(async () => {
            const start = performance.now();
            const layout = await window.__musicWriterTest.relayout();
            // Two frames: React has committed and the browser has painted the new pages.
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return { layout, screen: performance.now() - start };
          });
          if (run > 0) runs.push(timing); // the first run warms up the caches
        }
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const pages = await page.locator('[data-testid="page"]').count();
        rows.push({
          measures,
          throttle,
          pages,
          layoutMs: Math.round(median(runs.map((r) => r.layout))),
          toScreenMs: Math.round(median(runs.map((r) => r.screen))),
        });
      }
    }
  } finally {
    await close();
  }
  console.table(rows);
  await writeFile(test.info().outputPath('timings.json'), `${JSON.stringify(rows, null, 2)}\n`);
  for (const row of rows) expect(row.pages).toBeGreaterThan(0);
});
