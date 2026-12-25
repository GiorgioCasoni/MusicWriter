/**
 * The last ten documents opened or saved (DOC-10), newest first, in `userData/recent.json`. The page
 * receives names and paths to show them, but may only open a path from this list or one the system
 * asked to open (architecture § 3.2).
 */
import { basename } from 'node:path';
import { z } from 'zod';
import type { RecentFile } from '../shared/ipc';
import { readDocumentFile, writeDocumentFile } from './document-file';

export const MAX_RECENT = 10;

const RecentSchema = z.strictObject({ version: z.literal(1), paths: z.array(z.string()).max(100) });

/** Adds a path at the top; the same file once, at most ten. Paths compare without case on Windows. */
export function withRecent(paths: readonly string[], path: string, platform = process.platform): string[] {
  const key = (p: string): string => (platform === 'win32' || platform === 'darwin' ? p.toLowerCase() : p);
  return [path, ...paths.filter((p) => key(p) !== key(path))].slice(0, MAX_RECENT);
}

export class RecentFiles {
  private paths: string[] = [];
  private readonly file: string;

  constructor(userData: string) {
    this.file = `${userData}/recent.json`;
  }

  async load(): Promise<void> {
    try {
      const read = await readDocumentFile(this.file, 1024 * 1024);
      if (!read.ok) return;
      const parsed = RecentSchema.safeParse(JSON.parse(read.text));
      if (parsed.success) this.paths = parsed.data.paths.slice(0, MAX_RECENT);
    } catch {
      // No list yet, or an unreadable one: the list starts empty and is written again at the next file.
    }
  }

  list(): RecentFile[] {
    return this.paths.map((path) => ({ path, name: basename(path) }));
  }

  has(path: string): boolean {
    return this.paths.includes(path);
  }

  async add(path: string): Promise<void> {
    this.paths = withRecent(this.paths, path);
    await this.write();
  }

  async remove(path: string): Promise<void> {
    this.paths = this.paths.filter((p) => p !== path);
    await this.write();
  }

  async clear(): Promise<void> {
    this.paths = [];
    await this.write();
  }

  private async write(): Promise<void> {
    try {
      await writeDocumentFile(this.file, `${JSON.stringify({ version: 1, paths: this.paths }, null, 2)}\n`);
    } catch (error) {
      console.error('Cannot write the recent files:', error);
    }
  }
}
