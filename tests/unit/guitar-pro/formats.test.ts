import { extname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDocument } from '../../../src/core/model/invariants';
import { DocumentSchema } from '../../../src/core/model/schema';
import { allFiles, imported, privateFiles, publicFiles } from './files';

describe('GPI-1: Guitar Pro files become new documents', () => {
  it.each(allFiles())('GPI-1: %s opens as a valid document', (path) => {
    const result = imported(path);
    expect(DocumentSchema.parse(result.doc)).toEqual(result.doc);
    expect(checkDocument(result.doc)).toEqual([]);
    const block = result.doc.blocks[0];
    expect(block?.type).toBe('score');
    expect(result.format).toBe(extname(path).slice(1));
  });

  it('GPI-1: the public test files cover .gp and .gpx', () => {
    expect(
      publicFiles()
        .map((p) => extname(p))
        .sort(),
    ).toEqual(['.gp', '.gp', '.gpx']);
  });

  // One file per format needs .gp3, .gp4 and .gp5 files, which are private and not free of rights:
  // they are only on the machines that have them.
  it.skipIf(privateFiles().length === 0)('GPI-1: one file per format, the five of them', () => {
    const formats = new Set(allFiles().map((p) => imported(p).format));
    expect([...formats].sort()).toEqual(['gp', 'gp3', 'gp4', 'gp5', 'gpx']);
  });
});
