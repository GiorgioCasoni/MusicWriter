// Collects the licences of everything the app ships: the production packages, Electron, the fonts
// inside them, the sounds and the chord shapes. Writes `src/ui/help/third-party.json`, read by the
// licences window. `--check` fails if the file is not up to date, without writing it.
// Run with `npm run licenses:collect` (or `npm run check:licenses`, which checks): it needs npm.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { declaredLicense } from './licenses.ts';

export interface Component {
  name: string;
  version: string;
  license: string;
  /** The licence text shipped with the component. */
  text: string;
  /** Where the source is published: given for MPL-2.0, which asks for it. */
  source?: string;
  /** What the component is, when the name does not say it: a key of `about.what` in the catalogues. */
  what?: 'electron' | 'sounds' | 'chords';
}

export interface ThirdParty {
  app: { name: string; version: string; license: string; text: string };
  components: Component[];
}

const OUTPUT = 'src/ui/help/third-party.json';
const LICENCE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;

interface Manifest {
  location?: string;
  name?: string;
  version?: string;
  license?: unknown;
  licenses?: unknown;
  repository?: unknown;
}

function licenceText(folder: string): string {
  const file = readdirSync(folder).find((f) => LICENCE_FILE.test(f));
  if (!file) throw new Error(`No licence file in ${folder}`);
  return readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n').trim();
}

function repositoryUrl(repository: unknown): string | undefined {
  const raw =
    typeof repository === 'string'
      ? repository
      : repository && typeof repository === 'object' && 'url' in repository
        ? String(repository.url)
        : undefined;
  return raw?.replace(/^git\+/, '').replace(/\.git$/, '');
}

function collect(): ThirdParty {
  const npmCli = process.env['npm_execpath'];
  if (!npmCli) throw new Error('Run this script with npm: it lists the installed dependency tree.');
  const output = execFileSync(process.execPath, [npmCli, 'query', '.prod'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const packages = (JSON.parse(output) as Manifest[]).filter((m) => m.location);
  const components: Component[] = packages.map((m) => {
    const license = declaredLicense(m) ?? '?';
    const source = license.includes('MPL') ? repositoryUrl(m.repository) : undefined;
    return {
      name: m.name ?? '?',
      version: m.version ?? '?',
      license,
      text: licenceText(m.location ?? ''),
      ...(source ? { source } : {}),
    };
  });

  const electron = JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')) as Manifest;
  components.push({
    name: 'electron',
    version: electron.version ?? '?',
    license: 'MIT',
    text: readFileSync('node_modules/electron/dist/LICENSE', 'utf8').replace(/\r\n/g, '\n').trim(),
    what: 'electron',
  });
  components.push({
    name: 'Sonivox',
    version: '',
    license: 'Apache-2.0',
    text: readFileSync('resources/sounds/LICENSE-sonivox.txt', 'utf8').replace(/\r\n/g, '\n').trim(),
    what: 'sounds',
  });
  components.push({
    name: 'chords-db',
    version: '',
    license: 'MIT',
    text: readFileSync('resources/chords/LICENSE-chords-db', 'utf8').replace(/\r\n/g, '\n').trim(),
    what: 'chords',
  });
  components.sort((a, b) => a.name.localeCompare(b.name, 'en'));

  const own = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;
  return {
    app: {
      name: 'Music Writer',
      version: own.version ?? '?',
      license: declaredLicense(own) ?? '?',
      text: readFileSync('LICENSE.md', 'utf8').replace(/\r\n/g, '\n').trim(),
    },
    components,
  };
}

const text = `${JSON.stringify(collect(), null, 2)}\n`;
if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(OUTPUT, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // Missing: reported below.
  }
  if (current !== text) {
    console.error(`${OUTPUT} is not up to date: run "npm run licenses:collect".`);
    process.exit(1);
  }
  console.log(`${OUTPUT} is up to date.`);
} else {
  writeFileSync(OUTPUT, text);
  console.log(`Wrote ${OUTPUT}.`);
}
