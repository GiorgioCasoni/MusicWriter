/**
 * A save interrupted by force never spoils the file (DOC-6). A child process saves
 * two versions of a large document in turn with the app's `writeDocumentFile` and is killed 100 times
 * at random moments, as a crash or a power cut would end the app. After each kill the file must be,
 * byte for byte, one of the two versions.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDocument, serializeDocument } from '../../src/core/file/document-file';

const KILLS = 100;

/** A valid document of about 3 MB, from example 01 with its song repeated. */
async function bigDocument(marker: string): Promise<string> {
  const parsed = parseDocument(await readFile(join(process.cwd(), 'examples', '01-documento-misto.mwr'), 'utf8'));
  if (!parsed.ok) throw new Error('example 01 does not open');
  const doc = parsed.doc;
  return serializeDocument({ ...doc, meta: { ...doc.meta, title: marker } }) + ' '.repeat(3_000_000);
}

function killAfter(child: ReturnType<typeof spawn>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    child.once('exit', () => {
      resolve();
    });
    setTimeout(() => {
      child.kill('SIGKILL');
    }, ms);
  });
}

describe('an interrupted save', () => {
  it(`DOC-6: ${String(KILLS)} forced interruptions never leave a spoiled file`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'music-writer-atomic-'));
    try {
      const a = await bigDocument('version A');
      const b = await bigDocument('version B');
      const fileA = join(dir, 'a.txt');
      const fileB = join(dir, 'b.txt');
      const target = join(dir, 'song.mwr');
      await writeFile(fileA, a);
      await writeFile(fileB, b);
      await writeFile(target, a);
      const seen = new Set<string>();
      for (let i = 0; i < KILLS; i += 1) {
        const child = spawn(process.execPath, [join(__dirname, 'save-loop.ts'), target, fileA, fileB], {
          stdio: ['ignore', 'pipe', 'inherit'],
        });
        await new Promise<void>((resolve, reject) => {
          child.stdout.once('data', () => {
            resolve();
          });
          child.once('error', reject);
        });
        await killAfter(child, Math.floor(Math.random() * 120));
        const text = await readFile(target, 'utf8');
        const which = text === a ? 'A' : text === b ? 'B' : 'spoiled';
        expect(which, `after kill ${String(i + 1)}`).not.toBe('spoiled');
        seen.add(which);
      }
      // The kills did land while saving: both versions were found in place.
      expect(seen).toEqual(new Set(['A', 'B']));
      // Temporary files may be left behind by a kill, never in place of the document.
      expect((await readdir(dir)).filter((n) => !n.startsWith('.'))).toEqual(['a.txt', 'b.txt', 'song.mwr']);
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }, 300_000);
});
