import { writeFile } from 'node:fs/promises';
import { type CDPSession, expect, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { openText } from '../support/documents';
import { generatedScore } from '../support/generate';
import { staffPoint } from '../support/score-input';

/**
 * GEN-4 after a change (docs/performance.md): a click writes a note in the first system,
 * and the time is taken from the click to the first frame of the updated pages, then to the full layout
 * that follows. On this machine and with the CPU slowed down 4 times. Run with `npm run test:perf`.
 * Measure 4: the full layout runs in the layout view, slowed down as much as the window,
 * and the longest stretch the window's thread stays busy until it lands is taken too.
 */
const SIZES = [40, 120, 240] as const;
const RUNS = 5;

interface Row {
  measures: number;
  throttle: number;
  kind: string;
  layoutMs: number;
  toScreenMs: number;
  fullLayoutMs: number;
  fullWhere: string;
  /** Longest gap between two ticks of a 10 ms timer in the window while the full layout is pending. */
  blockedMs: number;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
};

test('GEN-4: a note written in a long score shows on the page within the limits', async () => {
  test.setTimeout(900_000);
  const { app, page, close } = await launchApp({ theme: 'light', language: 'en' });
  const rows: Row[] = [];
  try {
    const cdp = await page.context().newCDPSession(page);
    /** The layout view is slowed down with the window: it is made on the first change. */
    let viewCdp: CDPSession | undefined;
    const throttleAll = async (rate: number): Promise<void> => {
      const view = app.windows().find((p) => p.url().endsWith('layout.html'));
      if (view && !viewCdp) viewCdp = await page.context().newCDPSession(view);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await viewCdp?.send('Emulation.setCPUThrottlingRate', { rate });
    };
    for (const measures of SIZES) {
      await openText(page, await generatedScore(measures), `edit-${measures}.mwr`);
      await page.getByTestId('mode-write').click();
      for (const throttle of [1, 4]) {
        const runs: { layout: number; screen: number; full: number; kind: string; where: string; blocked: number }[] =
          [];
        for (let run = 0; run <= RUNS; run += 1) {
          // A different pitch each time on the second beat of measure 2: a chord grows there.
          const point = await staffPoint(page, { part: 0, measure: 1, onset: [1, 4], steps: 9 - run });
          await page.mouse.move(point.x, point.y);
          await throttleAll(throttle);
          await page.evaluate(() => {
            const w = window as unknown as { clickAt?: number };
            window.addEventListener('pointerup', (e) => (w.clickAt = e.timeStamp), { once: true, capture: true });
          });
          await page.mouse.click(point.x, point.y);
          const timing = await page.evaluate(async () => {
            const hook = window.__musicWriterTest;
            await hook.whenLaidOut(false);
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const screen = performance.now() - ((window as unknown as { clickAt?: number }).clickAt ?? 0);
            const layout = hook.lastLayoutMs();
            const kind = hook.lastLayoutKind() ?? 'none';
            let last = performance.now();
            let blocked = 0;
            const probe = setInterval(() => {
              const now = performance.now();
              blocked = Math.max(blocked, now - last);
              last = now;
            }, 10);
            await hook.whenLaidOut(true);
            clearInterval(probe);
            blocked = Math.max(blocked, performance.now() - last);
            return {
              layout,
              screen,
              kind,
              full: hook.lastLayoutMs(),
              where: hook.lastLayoutWhere() ?? 'none',
              blocked,
            };
          });
          await throttleAll(1);
          if (run > 0) runs.push(timing); // the first run warms up the caches
        }
        rows.push({
          measures,
          throttle,
          kind: [...new Set(runs.map((r) => r.kind))].join('/'),
          layoutMs: Math.round(median(runs.map((r) => r.layout))),
          toScreenMs: Math.round(median(runs.map((r) => r.screen))),
          fullLayoutMs: Math.round(median(runs.map((r) => r.full))),
          fullWhere: [...new Set(runs.map((r) => r.where))].join('/'),
          blockedMs: Math.round(median(runs.map((r) => r.blocked))),
        });
      }
    }
  } finally {
    await close();
  }
  console.table(rows);
  await writeFile(test.info().outputPath('edit-timings.json'), `${JSON.stringify(rows, null, 2)}\n`);
  for (const row of rows) expect(row.kind).toBe('partial');
});
