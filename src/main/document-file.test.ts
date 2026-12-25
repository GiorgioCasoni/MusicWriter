import { mkdtemp, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type FileSystem, readDocumentFile, writeDocumentFile } from './document-file';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'music-writer-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe('§ 3.6: atomic save', () => {
  it('writes the text and leaves no temporary file', async () => {
    const path = join(folder, 'song.mwr');
    await writeDocumentFile(path, 'first\n');
    await writeDocumentFile(path, 'second\n');
    expect(await readFile(path, 'utf8')).toBe('second\n');
    expect(await readdir(folder)).toEqual(['song.mwr']);
  });

  it('a failure halfway through leaves the original file intact', async () => {
    const path = join(folder, 'song.mwr');
    await writeFile(path, 'original\n');
    const failing: FileSystem = {
      open,
      rm,
      stat,
      rename: () => Promise.reject(new Error('disk full')),
    };
    await expect(writeDocumentFile(path, 'new text\n', failing)).rejects.toThrow('disk full');
    expect(await readFile(path, 'utf8')).toBe('original\n');
    expect(await readdir(folder)).toEqual(['song.mwr']);
  });

  it('a failure while writing the temporary file leaves the original intact', async () => {
    const path = join(folder, 'song.mwr');
    await writeFile(path, 'original\n');
    const failing: FileSystem = {
      rm,
      stat,
      rename,
      open: (async (file: string, flags: string) => {
        const handle = await open(file, flags);
        return Object.assign(Object.create(handle) as typeof handle, {
          writeFile: () => Promise.reject(new Error('cut off')),
          close: () => handle.close(),
        });
      }) as FileSystem['open'],
    };
    await expect(writeDocumentFile(path, 'new text\n', failing)).rejects.toThrow('cut off');
    expect(await readFile(path, 'utf8')).toBe('original\n');
    expect(await readdir(folder)).toEqual(['song.mwr']);
  });
});

describe('§ 3.6: bounded read', () => {
  it('reads a document and refuses files over the limit or folders', async () => {
    const path = join(folder, 'song.mwr');
    await writeFile(path, 'x'.repeat(20));
    expect(await readDocumentFile(path)).toEqual({ ok: true, text: 'x'.repeat(20) });
    expect(await readDocumentFile(path, 10)).toEqual({ ok: false, failure: { code: 'tooLarge', bytes: 20 } });
    expect(await readDocumentFile(folder)).toEqual({ ok: false, failure: { code: 'notFile' } });
  });
});
