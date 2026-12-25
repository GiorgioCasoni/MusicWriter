import { join } from 'node:path';
import { ESLint, Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { boundaries, coreGlobals, noAlphaTabRendering, noUiLiterals } from '../../eslint.boundaries.mjs';

const root = join(import.meta.dirname, '..', '..');
const linter = new Linter({ cwd: root });
const config: Linter.Config[] = [
  { files: ['**/*.ts', '**/*.tsx'], languageOptions: { parser: tseslint.parser } },
  { files: ['**/*.tsx'], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
  ...boundaries,
  coreGlobals,
  noUiLiterals,
  noAlphaTabRendering,
];

/** Rule ids reported for `code` placed at `file` (relative to the repository root). */
function violations(file: string, code: string): string[] {
  return linter
    .verify(code, config, { filename: join(root, file) })
    .map((message) => message.ruleId ?? message.message);
}

describe('Module boundaries (architecture § 3.3)', () => {
  it.each([
    ['src/core/model/x.ts', "import React from 'react';"],
    ['src/core/model/x.ts', "import { app } from 'electron';"],
    ['src/core/commands/x.ts', "import { App } from '../../ui/App';"],
    ['src/core/x.ts', "import { render } from '../engraving/render';"],
    ['src/core/x.ts', "import { readFile } from 'node:fs/promises';"],
    ['src/ui/App.tsx', "import { Stave } from 'vexflow';"],
    ['src/ui/App.tsx', "import { ipcRenderer } from 'electron';"],
    ['src/ui/App.tsx', "import { readFile } from 'fs';"],
    ['src/ui/App.tsx', "import { start } from '../main/index';"],
    ['src/engraving/composer/x.ts', "import { Stave } from 'vexflow/bravura';"],
    ['src/engraving/composer/x.ts', "import { App } from '../../ui/App';"],
    ['src/export/x.ts', "import { Sequencer } from 'spessasynth_lib';"],
    ['src/audio/x.ts', "import * as alphaTab from '@coderline/alphatab';"],
    ['src/import/x.ts', "import * as alphaTab from '@coderline/alphatab';"],
    ['src/main/index.ts', "import { App } from '../ui/App';"],
    ['src/preload/index.ts', "import { z } from 'zod';"],
    ['src/shared/x.ts', "import { checkDocument } from '../core/model/invariants';"],
    ['src/core/model/x.ts', "import { it } from 'vitest';"],
    ['src/engraving/vexflow/x.ts', "import { Publication } from 'vexflow/core';"],
    ['src/engraving/vexflow/x.ts', "import { Publication } from 'vexflow';"],
    ['src/core/model/x.test.ts', "import React from 'react';"],
    ['src/ui/x.test.ts', "import { Stave } from 'vexflow';"],
  ])('a violation fails the lint: %s ← %s', (file, code) => {
    expect(violations(file, code)).toContain('no-restricted-imports');
  });

  it.each([
    ['src/core/model/x.ts', "import { z } from 'zod';"],
    ['src/core/commands/x.ts', "import { produceWithPatches } from 'immer';"],
    ['src/core/theory/x.ts', "import { Chord } from 'tonal';"],
    ['src/core/commands/x.ts', "import { checkDocument } from '../model/invariants';"],
    ['src/engraving/vexflow/x.ts', "import { Publication } from 'vexflow/bravura';"],
    ['src/engraving/composer/x.ts', "import { checkDocument } from '../../core/model/invariants';"],
    ['src/audio/x.ts', "import { Sequencer } from 'spessasynth_lib';"],
    ['src/audio/x.ts', "import { MIDIBuilder } from 'spessasynth_core';"],
    ['src/import/guitar-pro/x.ts', "import * as alphaTab from '@coderline/alphatab';"],
    ['src/ui/App.tsx', "import { createI18n } from '../shared/i18n';"],
    ['src/main/index.ts', "import { app } from 'electron';"],
    ['src/preload/index.ts', "import { IpcChannel } from '../shared/ipc';"],
    ['src/core/model/x.test.ts', "import { it } from 'vitest'; import fc from 'fast-check';"],
    ['src/shared/x.test.ts', "import { it } from 'vitest';"],
  ])('an allowed import passes: %s ← %s', (file, code) => {
    expect(violations(file, code)).toEqual([]);
  });

  it('src/core does not use DOM or Node globals', () => {
    expect(violations('src/core/x.ts', 'export const w = window.innerWidth;')).toContain('no-restricted-globals');
    expect(violations('src/core/x.ts', 'export const e = process.env;')).toContain('no-restricted-globals');
  });

  it('GEN-1: interface text written in a component fails the lint', () => {
    expect(violations('src/ui/X.tsx', 'export const X = () => <p>Documento</p>;')).toContain('no-restricted-syntax');
    expect(violations('src/ui/X.tsx', 'export const X = () => <p>{"Documento"}</p>;')).toContain(
      'no-restricted-syntax',
    );
    expect(violations('src/ui/X.tsx', 'export const X = () => <button aria-label="Chiudi" />;')).toContain(
      'no-restricted-syntax',
    );
    expect(violations('src/ui/X.tsx', 'export const X = ({ t }) => <p>{t("panel.document")} · 1</p>;')).toEqual([]);
  });

  it("alphaTab's rendering is refused", () => {
    expect(
      violations('src/import/guitar-pro/x.ts', "import * as at from '@coderline/alphatab'; new at.AlphaTabApi(el);"),
    ).toContain('no-restricted-syntax');
  });

  it('the project configuration applies these same rules', async () => {
    const project = new ESLint({ cwd: root });
    const reference = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: config });
    const files = [
      'src/core/model/schema.ts',
      'src/ui/App.tsx',
      'src/engraving/vexflow/x.ts',
      'src/audio/x.ts',
      'src/main/index.ts',
    ];
    for (const file of files) {
      const actual = (await project.calculateConfigForFile(file)) as { rules?: Linter.RulesRecord } | undefined;
      const expected = (await reference.calculateConfigForFile(file)) as { rules?: Linter.RulesRecord } | undefined;
      for (const rule of ['no-restricted-imports', 'no-restricted-globals', 'no-restricted-syntax']) {
        expect(actual?.rules?.[rule], `${file} ${rule}`).toEqual(expected?.rules?.[rule]);
      }
    }
  });
});
