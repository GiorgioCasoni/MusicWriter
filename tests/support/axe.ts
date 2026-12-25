import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';

/** WCAG 2.1 A and AA: what GEN-5 asks. */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] as const;

export interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[]; summary: string }[];
}

let source: string | undefined;

/**
 * Runs axe-core in the page. Injected with `evaluate`, which the page's Content Security
 * Policy does not block; `@axe-core/playwright` would open a second page, which Electron does not allow.
 */
export async function axeViolations(page: Page): Promise<AxeViolation[]> {
  source ??= await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  await page.evaluate(source);
  return page.evaluate(
    async (tags) => {
      const axe = (window as unknown as { axe: { run: (context: Document, options: unknown) => Promise<unknown> } })
        .axe;
      const result = (await axe.run(document, { runOnly: { type: 'tag', values: tags } })) as {
        violations: {
          id: string;
          impact: string | null;
          help: string;
          nodes: { target: string[]; failureSummary?: string }[];
        }[];
      };
      return result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => ({ target: n.target, summary: (n.failureSummary ?? '').replace(/\s+/g, ' ') })),
      }));
    },
    [...WCAG_TAGS],
  );
}

/** One line per violation and node, readable in a failed test. */
export const describeViolations = (violations: AxeViolation[]): string[] =>
  violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} — ${n.summary.slice(0, 200)}`));
