// Module boundaries of architecture § 3.3, enforced with `no-restricted-imports`.
// Kept apart from eslint.config.mjs so that tests/unit/boundaries.test.ts can lint snippets against them.
import { builtinModules } from 'node:module';

const TOP_LEVEL = ['core', 'engraving', 'audio', 'import', 'export', 'ui', 'main', 'preload', 'shared'];

/** Libraries that may be imported only inside one folder. */
const CONTAINED = [
  {
    regex: '^vexflow(/|$)',
    home: 'src/engraving/vexflow',
    message: 'vexflow may be imported only in src/engraving/vexflow.',
  },
  {
    regex: '^spessasynth_(lib|core)(/|$)',
    home: 'src/audio',
    message: 'spessasynth may be imported only in src/audio.',
  },
  {
    regex: '^@coderline/alphatab(/|$)',
    home: 'src/import/guitar-pro',
    message: 'alphaTab may be imported only in src/import/guitar-pro.',
  },
];

/**
 * Only the `vexflow/bravura` entry: it embeds its fonts. `vexflow/core` downloads them from a CDN (GEN-2),
 * and the default entry bundles every font VexFlow knows.
 */
const VEXFLOW_ENTRY = {
  regex: '^vexflow(/core)?$',
  message: 'Import vexflow/bravura: the other entries download fonts or bundle all of them.',
};

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A relative import that climbs into one of the given top-level folders of `src`. */
const relativeInto = (folders, message) => ({
  regex: `^\\.{1,2}/(\\.\\./)*(${folders.join('|')})(/|$)`,
  message,
});

/** Any package except the listed ones (relative imports are not affected). */
const packagesExcept = (allowed, message) => ({
  regex: `^(?!\\.{1,2}/)(?!(${allowed.map(escape).join('|')})(/|$)).+`,
  message,
});

const NODE_AND_ELECTRON = {
  regex: `^(node:.*|electron|${builtinModules.map(escape).join('|')})(/.*)?$`,
  message: 'Renderer code cannot use Node.js or Electron: ask the main process through window.api.',
};

const containedFor = (zone) => CONTAINED.filter((library) => !zone.startsWith(library.home));

/** Zones are disjoint: every file of `src` gets exactly one `no-restricted-imports` configuration. */
const ZONES = [
  {
    name: 'core',
    files: ['src/core/**'],
    onlyPackages: ['zod', 'tonal', 'immer'],
    onlyPackagesMessage: 'src/core imports only zod, tonal and immer (architecture § 3.3).',
    patterns: [
      relativeInto(
        TOP_LEVEL.filter((f) => f !== 'core'),
        'src/core is pure TypeScript and imports nothing outside itself.',
      ),
    ],
  },
  ...['engraving', 'audio', 'import', 'export'].flatMap((folder) => {
    const subzones = CONTAINED.filter((library) => library.home.startsWith(`src/${folder}/`));
    const base = {
      name: folder,
      files: [`src/${folder}/**`],
      ignores: subzones.map((library) => `${library.home}/**`),
      patterns: [
        NODE_AND_ELECTRON,
        relativeInto(
          ['ui', 'main', 'preload', 'shared'],
          `src/${folder} may import src/core, never the interface or Electron.`,
        ),
      ],
    };
    return [
      base,
      ...subzones.map((library) => ({ ...base, name: library.home, files: [`${library.home}/**`], ignores: [] })),
    ];
  }),
  {
    name: 'ui',
    files: ['src/ui/**'],
    patterns: [
      NODE_AND_ELECTRON,
      relativeInto(['main', 'preload'], 'src/ui talks to the main process only through window.api.'),
    ],
  },
  {
    name: 'shared',
    files: ['src/shared/**'],
    onlyPackages: ['zod', 'i18next'],
    onlyPackagesMessage: 'src/shared imports only zod and i18next.',
    patterns: [
      relativeInto(
        TOP_LEVEL.filter((f) => f !== 'shared'),
        'src/shared is imported by main, preload and ui; it imports none of them.',
      ),
    ],
  },
  {
    name: 'preload',
    files: ['src/preload/**'],
    onlyPackages: ['electron'],
    onlyPackagesMessage: 'The preload script imports only electron and src/shared.',
    patterns: [
      relativeInto(
        TOP_LEVEL.filter((f) => f !== 'preload' && f !== 'shared'),
        'The preload script imports only electron and src/shared.',
      ),
    ],
  },
  {
    name: 'main',
    files: ['src/main/**'],
    patterns: [
      relativeInto(
        ['ui', 'engraving', 'audio', 'import', 'export', 'preload'],
        'src/main runs in Node: renderer code does not belong here.',
      ),
    ],
  },
];

/** Unit tests sit next to the code they test and may also use the test libraries. */
const TEST_FILES = '**/*.test.{ts,tsx}';
const TEST_PACKAGES = ['vitest', 'fast-check'];

const entry = (zone, forTests) => ({
  name: `music-writer/boundaries/${zone.name}${forTests ? '/tests' : ''}`,
  files: forTests ? zone.files.map((glob) => `${glob}/*.test.{ts,tsx}`) : zone.files,
  ignores: [...(zone.ignores ?? []), ...(forTests ? [] : [TEST_FILES])],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          VEXFLOW_ENTRY,
          ...containedFor(zone.files[0]).map(({ regex, message }) => ({ regex, message })),
          ...(zone.onlyPackages
            ? [packagesExcept([...zone.onlyPackages, ...(forTests ? TEST_PACKAGES : [])], zone.onlyPackagesMessage)]
            : []),
          ...zone.patterns,
        ],
      },
    ],
  },
});

/** Flat-config entries: per zone, one for the code and one for its unit tests. */
/** @type {import("eslint").Linter.Config[]} */
export const boundaries = ZONES.flatMap((zone) => [entry(zone, false), entry(zone, true)]);

/** Pure TypeScript in core: no browser or Node globals either. */
/** @type {import("eslint").Linter.Config} */
export const coreGlobals = {
  name: 'music-writer/boundaries/core-globals',
  files: ['src/core/**'],
  rules: {
    'no-restricted-globals': [
      'error',
      ...[
        'window',
        'document',
        'navigator',
        'localStorage',
        'sessionStorage',
        'location',
        'fetch',
        'XMLHttpRequest',
      ].map((name) => ({ name, message: 'src/core does not know the DOM.' })),
      ...['process', 'require', 'Buffer', '__dirname', '__filename'].map((name) => ({
        name,
        message: 'src/core does not know Node.js.',
      })),
    ],
  },
};

/** GEN-1: no interface text written in components; it goes in src/shared/i18n. */
/** @type {import("eslint").Linter.Config} */
export const noUiLiterals = {
  name: 'music-writer/ui-text',
  files: ['src/ui/**/*.tsx'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'JSXText[value=/[A-Za-zÀ-ÿ]/]',
        message: 'Interface text goes in the translation files (GEN-1): use t().',
      },
      {
        selector: 'JSXExpressionContainer > Literal[value=/[A-Za-zÀ-ÿ]/]',
        message: 'Interface text goes in the translation files (GEN-1): use t().',
      },
      {
        selector: 'JSXAttribute[name.name=/^(aria-label|aria-description|title|alt|placeholder)$/] > Literal',
        message: 'Accessible names and tooltips go in the translation files (GEN-1): use t().',
      },
    ],
  },
};

/** alphaTab is used only to read files, never to draw. */
/** @type {import("eslint").Linter.Config} */
export const noAlphaTabRendering = {
  name: 'music-writer/no-alphatab-rendering',
  files: ['src/import/guitar-pro/**'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'Identifier[name=/^(AlphaTabApi|AlphaTabApiBase)$/]',
        message: "alphaTab's rendering requires a visible attribution on the score: only importers are allowed.",
      },
      {
        selector: 'MemberExpression[property.name="rendering"]',
        message: "alphaTab's rendering requires a visible attribution on the score: only importers are allowed.",
      },
    ],
  },
};
