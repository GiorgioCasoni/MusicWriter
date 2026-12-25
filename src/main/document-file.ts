/**
 * Document files on disk (architecture § 3.6). Writing never leaves a half-written file in place of
 * the user's: the text goes to a temporary file in the same folder, is flushed to the disk, and then
 * replaces the original with a rename.
 */
import { randomBytes } from 'node:crypto';
import { open, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

/** File system operations, replaceable in tests to simulate a failure halfway through. */
export interface FileSystem {
  open: typeof open;
  rename: typeof rename;
  rm: typeof rm;
  stat: typeof stat;
}

const nodeFileSystem: FileSystem = { open, rename, rm, stat };

export async function writeDocumentFile(path: string, text: string, fs: FileSystem = nodeFileSystem): Promise<void> {
  const folder = dirname(path);
  const temporary = join(folder, `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    const handle = await fs.open(temporary, 'wx');
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temporary, path);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }
  await syncFolder(folder, fs);
}

/** Makes the rename itself durable on POSIX systems; Windows does not open folders. */
async function syncFolder(folder: string, fs: FileSystem): Promise<void> {
  if (process.platform === 'win32') return;
  const handle = await fs.open(folder, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export type ReadFailure = { code: 'tooLarge'; bytes: number } | { code: 'notFile' };

/** Reads a document, refusing files over the limit before reading them. */
export async function readDocumentFile(
  path: string,
  limit = MAX_DOCUMENT_BYTES,
  fs: FileSystem = nodeFileSystem,
): Promise<{ ok: true; text: string } | { ok: false; failure: ReadFailure }> {
  const info = await fs.stat(path);
  if (!info.isFile()) return { ok: false, failure: { code: 'notFile' } };
  if (info.size > limit) return { ok: false, failure: { code: 'tooLarge', bytes: info.size } };
  const handle = await fs.open(path, 'r');
  try {
    return { ok: true, text: await handle.readFile('utf8') };
  } finally {
    await handle.close();
  }
}

/** Reads a Guitar Pro file for the import (GPI-1), refusing files over the limit before reading them. */
export async function readBinaryFile(
  path: string,
  limit = MAX_DOCUMENT_BYTES,
  fs: FileSystem = nodeFileSystem,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; failure: ReadFailure }> {
  const info = await fs.stat(path);
  if (!info.isFile()) return { ok: false, failure: { code: 'notFile' } };
  if (info.size > limit) return { ok: false, failure: { code: 'tooLarge', bytes: info.size } };
  const handle = await fs.open(path, 'r');
  try {
    return { ok: true, bytes: new Uint8Array(await handle.readFile()) };
  } finally {
    await handle.close();
  }
}
