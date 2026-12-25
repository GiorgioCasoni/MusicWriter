/** File names of exports and documents. Pure: no file system access. */
import { basename, extname } from 'node:path';

/** The `.mwr` file passed on the command line, if any: the last argument that names one. */
export function documentArgument(argv: readonly string[]): string | undefined {
  return [...argv].reverse().find((arg) => !arg.startsWith('-') && extname(arg).toLowerCase() === '.mwr');
}

/** Name of a document without its extension, as the suggested name of its exports. */
export function documentStem(path: string): string {
  return basename(path, extname(path));
}

/**
 * Paths of the files of a multi-page export (EXP-2): one page keeps the chosen name, several pages are
 * numbered `name-1.png`, `name-2.png`…, with leading zeros so that they sort in order.
 */
export function numberedPaths(chosen: string, count: number): string[] {
  const extension = extname(chosen) || '.png';
  const stem = chosen.slice(0, chosen.length - extname(chosen).length);
  if (count === 1) return [stem + extension];
  const digits = String(count).length;
  return Array.from({ length: count }, (_, i) => `${stem}-${String(i + 1).padStart(digits, '0')}${extension}`);
}
