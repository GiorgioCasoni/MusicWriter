import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isAllowedExpression } from '../../scripts/licenses';
import data from '../../src/ui/help/third-party.json';

/** What the licences window shows agrees with what the app ships. */
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  version: string;
  license: string;
  dependencies: Record<string, string>;
};

describe('the licences of the app and of what it ships', () => {
  it('the app is version and licence of package.json, with the text of LICENSE.md', () => {
    expect(data.app.version).toBe(manifest.version);
    expect(data.app.license).toBe(manifest.license);
    expect(data.app.text).toBe(readFileSync('LICENSE.md', 'utf8').replace(/\r\n/g, '\n').trim());
    expect(data.app.text).toContain('Required Notice: Copyright 2026 Giorgio Casoni');
  });

  it('every production dependency is listed at its exact version', () => {
    for (const [name, version] of Object.entries(manifest.dependencies)) {
      expect(data.components.find((c) => c.name === name)?.version, name).toBe(version);
    }
  });

  it('every component has an allowed licence and its text; MPL-2.0 gives the source', () => {
    for (const c of data.components) {
      expect(isAllowedExpression(c.license), c.name).toBe(true);
      expect(c.text.length, c.name).toBeGreaterThan(200);
      if (c.license.includes('MPL')) expect('source' in c && c.source, c.name).toMatch(/^https:\/\//);
    }
    for (const name of ['electron', 'Sonivox', 'chords-db']) {
      expect(
        data.components.some((c) => c.name === name),
        name,
      ).toBe(true);
    }
  });
});
