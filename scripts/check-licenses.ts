// Fails if a production dependency has a licence outside ALLOWED_LICENSES (architecture § 3.10).
// Run with `npm run check:licenses`: it needs npm to list the installed dependency tree.
import { execFileSync } from 'node:child_process';
import { declaredLicense, isAllowedExpression } from './licenses.ts';

interface InstalledPackage {
  /** Folder relative to the project; "" is the project itself. */
  location?: string;
  name?: string;
  version?: string;
  license?: unknown;
  licenses?: unknown;
}

const npmCli = process.env['npm_execpath'];
if (!npmCli) {
  console.error('Run this script with "npm run check:licenses".');
  process.exit(2);
}

const output = execFileSync(process.execPath, [npmCli, 'query', '.prod'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const packages = (JSON.parse(output) as InstalledPackage[]).filter((manifest) => manifest.location !== '');

const problems: string[] = [];
const seen = new Map<string, string>();
for (const manifest of packages) {
  const id = `${manifest.name ?? '?'}@${manifest.version ?? '?'}`;
  const license = declaredLicense(manifest);
  let allowed: boolean;
  try {
    allowed = license !== undefined && isAllowedExpression(license);
  } catch (error) {
    problems.push(`${id}: ${(error as Error).message}`);
    continue;
  }
  if (!allowed) problems.push(`${id}: ${license ?? 'no licence declared'}`);
  seen.set(id, license ?? '?');
}

if (problems.length > 0) {
  console.error(`Production dependencies with a licence that is not allowed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
const summary = new Map<string, number>();
for (const license of seen.values()) summary.set(license, (summary.get(license) ?? 0) + 1);
console.log(
  `${String(seen.size)} production packages, all allowed: ${[...summary].map(([l, n]) => `${l} ×${String(n)}`).join(', ')}`,
);
