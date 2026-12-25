/**
 * Guitar Pro test files. The public ones are free of rights and made by scripts/make-guitar-pro-fixtures.ts.
 * The private ones (.gp3, .gp4, .gp5, .gpx) were supplied by the user and are not free of rights: they stay
 * out of the repository, and the tests that need them run only where they are.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ImportResult, ImportTexts } from '../../../src/import/issues';
import { importGuitarPro } from '../../../src/import/guitar-pro/import';

export const FIXTURES = 'tests/fixtures/guitar-pro';
export const PRIVATE = join(FIXTURES, 'private');
export const TEXTS: ImportTexts = { untitledTrack: 'Track {{n}}' };

const list = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => /\.(gp[345x]?)$/.test(name))
        .map((name) => join(folder, name))
    : [];

export const publicFiles = (): string[] => list(FIXTURES);
export const privateFiles = (): string[] => list(PRIVATE);
export const allFiles = (): string[] => [...publicFiles(), ...privateFiles()];

export const bytesOf = (path: string): Uint8Array => new Uint8Array(readFileSync(path));

export function imported(path: string): Extract<ImportResult, { ok: true }> {
  const result = importGuitarPro(bytesOf(path), TEXTS);
  if (!result.ok) throw new Error(`${path}: ${result.failure} ${result.detail ?? ''}`);
  return result;
}

/** The value, or a failure that names what is missing. */
export function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`missing: ${what}`);
  return value;
}
