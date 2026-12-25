import { describe, expect, it } from 'vitest';
import { emptyDocument, EXAMPLES, PIANO } from '../testing';
import { MAX_FILE_BYTES, parseDocument, serializeDocument } from './document-file';
import format1 from '../../../tests/fixtures/format-1.mwr?raw';
import { migrate, tempoWithOptionalMetronome } from './migrations';

describe('DOC-6, DOC-7: reading and writing', () => {
  it('both examples are read and written back byte for byte', () => {
    for (const [name, text] of Object.entries(EXAMPLES)) {
      const result = parseDocument(text);
      if (!result.ok) throw new Error(`${name}: ${JSON.stringify(result.failure)}`);
      expect(serializeDocument(result.doc), name).toBe(text);
    }
  });

  it('refuses what is not a document, with a reason', () => {
    expect(parseDocument('{')).toEqual({ ok: false, failure: { code: 'notJson' } });
    expect(parseDocument('[]')).toEqual({ ok: false, failure: { code: 'notDocument' } });
    expect(parseDocument('{"formatVersion": 0}')).toEqual({ ok: false, failure: { code: 'notDocument' } });
    expect(parseDocument('{"formatVersion": 3}')).toEqual({ ok: false, failure: { code: 'newerVersion', version: 3 } });
    const invalid = parseDocument('{"formatVersion": 1, "id": "x"}');
    expect(invalid.ok || invalid.failure.code).toBe('invalidSchema');
  });

  it('refuses documents that break the model rules', () => {
    const doc = emptyDocument();
    doc.instruments.push(structuredClone(PIANO));
    const result = parseDocument(serializeDocument(doc));
    expect(result.ok || result.failure.code).toBe('brokenRules');
  });

  it('refuses files over 50 MB before parsing them', () => {
    const result = parseDocument(' '.repeat(MAX_FILE_BYTES + 1));
    expect(result).toEqual({ ok: false, failure: { code: 'tooLarge', bytes: MAX_FILE_BYTES + 1 } });
  });
});

describe('migrations (data model § 4.7)', () => {
  const registry = {
    1: (doc: unknown) => ({ ...(doc as object), formatVersion: 2, added: true }),
    2: (doc: unknown) => {
      const copy: Record<string, unknown> = { ...(doc as Record<string, unknown>), formatVersion: 3 };
      delete copy.added;
      return copy;
    },
  };

  it('apply in order, each pure', () => {
    const v1 = { formatVersion: 1, keep: 'x' };
    expect(migrate(v1, 1, 3, registry)).toEqual({ formatVersion: 3, keep: 'x' });
    expect(v1).toEqual({ formatVersion: 1, keep: 'x' });
    expect(() => migrate(v1, 1, 4, registry)).toThrow('Missing migration from format 3');
  });

  it('run when reading an older file, and say so', () => {
    // A pretend version 3 whose migration from version 2 changes nothing.
    const result = parseDocument(serializeDocument(emptyDocument()), { 2: (doc) => doc }, 3);
    expect(result.ok && result.migratedFrom).toBe(2);
    expect(
      parseDocument(serializeDocument(emptyDocument())).ok &&
        'migratedFrom' in (parseDocument(serializeDocument(emptyDocument())) as object),
    ).toBe(false);
  });
});

describe('format 1 → 2 (NOT-15: the metronome becomes optional)', () => {
  const example01 = EXAMPLES['01-documento-misto.mwr'] ?? '';

  it('the format-1 sample, kept forever, opens as the format-2 example, byte for byte', () => {
    const result = parseDocument(format1);
    if (!result.ok) throw new Error(JSON.stringify(result.failure));
    expect(result.migratedFrom).toBe(1);
    expect(serializeDocument(result.doc)).toBe(example01);
  });

  it('moves beat and bpm into the metronome, keeps the text, and leaves the rest alone', () => {
    const beat = { base: 4, dots: 0 };
    const v1 = {
      formatVersion: 1,
      blocks: [
        { type: 'score', measures: [{ id: 'm1', tempo: { text: 'Andante', beat, bpm: 84 } }, { id: 'm2' }] },
        { type: 'text', text: 'x' },
      ],
    };
    const before = structuredClone(v1);
    expect(tempoWithOptionalMetronome(v1)).toEqual({
      formatVersion: 2,
      blocks: [
        {
          type: 'score',
          measures: [{ id: 'm1', tempo: { text: 'Andante', metronome: { beat, bpm: 84 } } }, { id: 'm2' }],
        },
        { type: 'text', text: 'x' },
      ],
    });
    expect(v1).toEqual(before);
    expect(tempoWithOptionalMetronome({ formatVersion: 1, id: 'x' })).toEqual({ formatVersion: 2, id: 'x' });
  });

  it('a tempo needs a text or a metronome', () => {
    const doc = JSON.parse(example01) as { blocks: { measures?: { tempo?: unknown }[] }[] };
    const measure = doc.blocks.flatMap((b) => b.measures ?? []).find((m) => m.tempo);
    if (!measure) throw new Error('no tempo in example 01');
    measure.tempo = { text: 'Lento' };
    expect(parseDocument(JSON.stringify(doc)).ok).toBe(true);
    measure.tempo = {};
    const empty = parseDocument(JSON.stringify(doc));
    expect(empty.ok || empty.failure.code).toBe('invalidSchema');
  });
});
