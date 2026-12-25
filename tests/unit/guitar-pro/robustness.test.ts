/**
 * GPI-4: truncated, altered and random files never throw. The result is a
 * failure with a reason, or a document that passes every check. Hangs and crashes are the worker's
 * business (src/ui/import/import-client.test.ts): here every import must also end quickly.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkDocument } from '../../../src/core/model/invariants';
import { DocumentSchema } from '../../../src/core/model/schema';
import { importGuitarPro } from '../../../src/import/guitar-pro/import';
import { IMPORT_FAILURE_CODES, MAX_IMPORT_BYTES } from '../../../src/import/issues';
import { allFiles, bytesOf, TEXTS } from './files';

function expectHandled(bytes: Uint8Array, what: string): void {
  let result;
  try {
    result = importGuitarPro(bytes, TEXTS);
  } catch (error) {
    throw new Error(`${what}: the import threw ${String(error)}`, { cause: error });
  }
  if (result.ok) {
    expect(DocumentSchema.safeParse(result.doc).success, what).toBe(true);
    expect(checkDocument(result.doc), what).toEqual([]);
  } else {
    expect(IMPORT_FAILURE_CODES, what).toContain(result.failure);
    // 'internal' would be a mistake of the converter, not of the file.
    expect(result.failure, `${what}: ${result.detail ?? ''}`).not.toBe('internal');
  }
}

/** A seeded generator, so that a failure can be repeated. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('GPI-4: damaged files do not block the app', () => {
  it.each(allFiles())(
    'GPI-4: %s cut short anywhere gives a failure or a valid document',
    (path) => {
      const bytes = bytesOf(path);
      const cuts = new Set<number>();
      for (let i = 0; i <= Math.min(64, bytes.length); i++) cuts.add(i);
      const steps = bytes.length > 20_000 ? 60 : 150;
      for (let i = 1; i < steps; i++) cuts.add(Math.floor((bytes.length * i) / steps));
      for (const cut of cuts) expectHandled(bytes.subarray(0, cut), `${path} cut at ${String(cut)}`);
    },
    120_000,
  );

  it.each(allFiles())(
    'GPI-4: %s with altered bytes gives a failure or a valid document',
    (path) => {
      const bytes = bytesOf(path);
      const next = random(bytes.length);
      const rounds = bytes.length > 20_000 ? 40 : 100;
      for (let round = 0; round < rounds; round++) {
        const altered = bytes.slice();
        const count = 1 + Math.floor(next() * 8);
        for (let i = 0; i < count; i++) altered[Math.floor(next() * altered.length)] = Math.floor(next() * 256);
        expectHandled(altered, `${path} round ${String(round)}`);
      }
    },
    120_000,
  );

  it('GPI-4: random bytes, also behind each Guitar Pro signature, give a failure', () => {
    const signatures = [
      new Uint8Array(0),
      new Uint8Array([24, ...new TextEncoder().encode('FICHIER GUITAR PRO v5.00')]),
      new Uint8Array([24, ...new TextEncoder().encode('FICHIER GUITAR PRO v3.00')]),
      new TextEncoder().encode('BCFZ'),
      new TextEncoder().encode('BCFS'),
      new Uint8Array([0x50, 0x4b, 3, 4, ...new TextEncoder().encode('Content/score.gpif')]),
    ];
    // The property is synchronous, so assert runs to the end before returning.
    void fc.assert(
      fc.property(fc.constantFrom(...signatures), fc.uint8Array({ maxLength: 4096 }), (head, tail) => {
        const bytes = new Uint8Array(head.length + tail.length);
        bytes.set(head);
        bytes.set(tail, head.length);
        expectHandled(bytes, `random after ${String(head.length)} signature bytes`);
      }),
      { numRuns: 500, seed: 9 },
    );
  });

  it('GPI-4: other formats that alphaTab reads are refused (specification § 1.12)', () => {
    const texts = [
      '<?xml version="1.0"?><score-partwise version="4.0"><part-list/></score-partwise>',
      '\\title "x" . 0.1.4 1.1.4 2.1.4 3.1.4',
      '%PDF-1.7',
      '',
    ];
    for (const text of texts) {
      const result = importGuitarPro(new TextEncoder().encode(text), TEXTS);
      expect(result).toEqual({ ok: false, failure: 'notGuitarPro' });
    }
  });

  it('GPI-4: a file over 50 MB is refused before it is read', () => {
    const result = importGuitarPro(new Uint8Array(MAX_IMPORT_BYTES + 1), TEXTS);
    expect(result).toEqual({ ok: false, failure: 'tooLarge' });
  });
});
