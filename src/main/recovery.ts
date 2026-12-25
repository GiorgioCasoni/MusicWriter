/**
 * Recovery copies (DOC-8, architecture § 3.6). While a window has unsaved changes, the page sends a copy
 * every 30 seconds; it is written, atomically, to `userData/recovery/<session>.json`. A save, or a regular
 * close of the window, deletes it. A copy found when the app starts belongs to a session that ended
 * badly: the page proposes to restore it. It is never deleted before the user decides.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { RecoveryEntry } from '../shared/ipc';
import { readDocumentFile, writeDocumentFile } from './document-file';

const CopySchema = z.strictObject({
  version: z.literal(1),
  savedAt: z.string(),
  name: z.string(),
  path: z.string().optional(),
  text: z.string(),
});
type Copy = z.infer<typeof CopySchema>;

const SESSION_FILE = /^[0-9a-f]{16}\.json$/;

export class Recovery {
  private readonly folder: string;
  /** The copies left by earlier sessions, read once when the app starts. */
  private readonly orphans = new Map<string, Copy>();
  private loaded: Promise<void> | undefined;

  constructor(userData: string) {
    this.folder = join(userData, 'recovery');
  }

  /** A new session id, one per window. */
  static newSession(): string {
    return randomBytes(8).toString('hex');
  }

  /** Reads the copies of earlier sessions; must run before any window writes its own. */
  load(): Promise<void> {
    this.loaded ??= this.readOrphans();
    return this.loaded;
  }

  private async readOrphans(): Promise<void> {
    let names: string[];
    try {
      names = await readdir(this.folder);
    } catch {
      return;
    }
    for (const name of names.filter((n) => SESSION_FILE.test(n))) {
      try {
        const read = await readDocumentFile(join(this.folder, name));
        if (!read.ok) continue;
        const copy = CopySchema.safeParse(JSON.parse(read.text));
        // An unreadable copy stays on disk, untouched: it may still be opened by hand (rule 3).
        if (copy.success) this.orphans.set(name.slice(0, -'.json'.length), copy.data);
      } catch (error) {
        console.error('Cannot read a recovery copy:', name, error);
      }
    }
  }

  async entries(): Promise<RecoveryEntry[]> {
    await this.load();
    return [...this.orphans.entries()]
      .map(([id, copy]) => ({ id, name: copy.name, savedAt: copy.savedAt, hasFile: copy.path !== undefined }))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  /**
   * The copy to restore. Its file becomes the copy of the session that restores it, so it stays on disk
   * until the restored document is saved or its window closed.
   */
  async take(id: string, session: string): Promise<Copy | undefined> {
    await this.load();
    const copy = this.orphans.get(id);
    if (!copy) return undefined;
    this.orphans.delete(id);
    await rename(this.file(id), this.file(session));
    return copy;
  }

  async discard(id: string): Promise<void> {
    await this.load();
    if (!this.orphans.delete(id)) return;
    await rm(this.file(id), { force: true });
  }

  /**
   * The operations of a session run one after the other, in the order they came: a copy still being
   * written when the window closes cannot land after the clear and stay behind as an orphan.
   */
  private readonly queues = new Map<string, Promise<void>>();
  /** Sessions whose window is closed: their late copies are ignored. */
  private readonly ended = new Set<string>();

  private queue(session: string, operation: () => Promise<void>): Promise<void> {
    const next = (this.queues.get(session) ?? Promise.resolve()).then(operation, operation);
    this.queues.set(session, next);
    return next;
  }

  write(session: string, copy: { name: string; path: string | undefined; text: string }): Promise<void> {
    if (this.ended.has(session)) return Promise.resolve();
    return this.queue(session, () => (this.ended.has(session) ? Promise.resolve() : this.store(session, copy)));
  }

  private async store(session: string, copy: { name: string; path: string | undefined; text: string }): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const data: Copy = {
      version: 1,
      savedAt: new Date().toISOString(),
      name: copy.name,
      ...(copy.path ? { path: copy.path } : {}),
      text: copy.text,
    };
    await writeDocumentFile(this.file(session), JSON.stringify(data));
  }

  clear(session: string): Promise<void> {
    return this.queue(session, () => rm(this.file(session), { force: true }));
  }

  /** The window of the session is closed (a regular close): its copy goes, and no later one is written. */
  end(session: string): Promise<void> {
    this.ended.add(session);
    return this.clear(session);
  }

  private file(session: string): string {
    return join(this.folder, `${session}.json`);
  }
}
