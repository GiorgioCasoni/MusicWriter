// Fails if a Markdown file of the repository has a relative link to a file or a heading that does not
// exist. Run with `npm run check:docs`; the files are those Git knows, so the ignored folders are left out.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { headingAnchors, isExternal, markdownLinks, splitTarget } from './docs-links.ts';

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter((file) => file !== '' && existsSync(file));

const anchors = new Map<string, Set<string>>();
const anchorsOf = (file: string): Set<string> => {
  let found = anchors.get(file);
  if (!found) {
    found = headingAnchors(readFileSync(file, 'utf8'));
    anchors.set(file, found);
  }
  return found;
};

const problems: string[] = [];
let checked = 0;
for (const file of files) {
  for (const link of markdownLinks(readFileSync(file, 'utf8'))) {
    if (isExternal(link.target)) continue;
    checked++;
    const { path, anchor } = splitTarget(link.target);
    const where = `${file}:${String(link.line)}: ${link.target}`;
    const resolved = path === '' ? file : normalize(join(dirname(file), path));
    if (!existsSync(resolved)) {
      problems.push(`${where}: no such file`);
      continue;
    }
    if (anchor !== undefined && anchor !== '' && resolved.endsWith('.md') && statSync(resolved).isFile()) {
      if (!anchorsOf(resolved).has(anchor)) problems.push(`${where}: no such heading`);
    }
  }
}

if (problems.length > 0) {
  console.error(`Broken links in the documentation:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`${String(files.length)} Markdown files, ${String(checked)} relative links, all valid.`);
