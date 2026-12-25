import { defineConfig } from '@playwright/test';

export default defineConfig({
  timeout: 60_000,
  forbidOnly: Boolean(process.env['CI']),
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  // Goldens change only on purpose (tests § 6.2): `--update-snapshots` must be passed explicitly.
  updateSnapshots: 'none',
  // Text descriptions (toMatchSnapshot) are the same on every platform.
  snapshotPathTemplate: '{testDir}/__goldens__/{arg}{ext}',
  expect: {
    // Images depend on the platform's rasteriser: one per platform, compared only on Linux.
    toHaveScreenshot: { pathTemplate: '{testDir}/__goldens__/{arg}-{platform}{ext}', maxDiffPixels: 0 },
  },
  projects: [
    { name: 'e2e', testDir: 'tests/e2e' },
    { name: 'golden', testDir: 'tests/golden' },
    // Cursor against sound (PLY-2): alone, after the others. A window covered by the windows of other tests
    // gets one frame a second from Chromium, and the measure would be of that (tests § 6.1).
    { name: 'sync', testDir: 'tests/sync', dependencies: ['e2e', 'golden'] },
    // Timings depend on the machine: run on demand only (`npm run test:perf`).
    { name: 'perf', testDir: 'tests/perf' },
    // The installed package (GEN-8): after `npm run package`, on demand (`npm run package:smoke`).
    { name: 'package', testDir: 'tests/package' },
  ],
});
