import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** GEN-5: the colours of both themes meet WCAG AA, read from the variables of the style sheet. */

const css = readFileSync(join(process.cwd(), 'src/ui/styles.css'), 'utf8');

function variables(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1] ?? '', m[2] ?? '']),
  );
}

const light = variables(/:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '');
const dark = {
  ...light,
  ...variables(/prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''),
};

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** Text needs 4.5:1; the accent as a focus ring or a border of a control needs 3:1 (WCAG 1.4.11). */
const PAIRS: [string, string, number][] = [
  ['text', 'surface', 4.5],
  ['text', 'panel', 4.5],
  ['text-muted', 'surface', 4.5],
  ['text-muted', 'panel', 4.5],
  ['on-accent', 'accent', 4.5],
  ['accent', 'surface', 3],
  ['accent', 'panel', 3],
];

describe('GEN-5: contrast of the interface colours', () => {
  it('finds the variables of both themes', () => {
    for (const theme of [light, dark]) for (const [a, b] of PAIRS) expect(theme[a] && theme[b]).toBeTruthy();
    expect(dark['surface']).not.toBe(light['surface']);
  });

  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it(`${name} theme: every pair meets its ratio`, () => {
      const failing = PAIRS.filter(([a, b, ratio]) => contrast(theme[a] ?? '', theme[b] ?? '') < ratio).map(
        ([a, b, ratio]) => `${a} on ${b}: ${contrast(theme[a] ?? '', theme[b] ?? '').toFixed(2)} < ${String(ratio)}`,
      );
      expect(failing).toEqual([]);
    });
  }

  it('computes the known ratio of black on white', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});
