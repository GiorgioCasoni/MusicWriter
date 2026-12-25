/**
 * CHD-11: the document as it is drawn, with chord symbols in the chosen note names. The file keeps the
 * text the user typed; only the pages change. Each block is converted once per naming and kept while it
 * is the same object, so the layout cache, which compares blocks by identity, keeps working.
 */
import type { Block, ChordShape, MusicDocument } from '../model/schema';
import { displayChordSymbol, type NoteNames } from '../theory/chord-symbols';

const memo: Record<NoteNames, WeakMap<object, unknown>> = {
  international: new WeakMap(),
  italian: new WeakMap(),
};

function remembered<T extends object>(names: NoteNames, value: T, make: () => T): T {
  const known = memo[names].get(value) as T | undefined;
  if (known) return known;
  const made = make();
  memo[names].set(value, made);
  return made;
}

/**
 * A copy where every `symbol` string is shown in the given names. Objects without a symbol to change
 * come back as they are, and each converted object is kept while it is the same object: a measure that a
 * change did not touch stays the same object in the drawn document too, as the quick layout of one system
 * needs (architecture § 3.5, measure 3).
 */
function renamed<T>(value: T, names: NoteNames): T {
  if (!value || typeof value !== 'object') return value;
  const object: object = value;
  return remembered(names, object, (): object => {
    if (Array.isArray(value)) {
      const items = value.map((v: unknown) => renamed(v, names));
      return items.every((v, i) => v === value[i]) ? object : items;
    }
    let same = true;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = k === 'symbol' && typeof v === 'string' ? displayChordSymbol(v, names) : renamed(v, names);
      if (out[k] !== v) same = false;
    }
    return same ? object : out;
  }) as T;
}

/** Blocks that write chord symbols themselves; diagrams take theirs from the shapes. */
const hasSymbols = (block: Block): boolean =>
  block.type === 'score' || block.type === 'lyrics' || block.type === 'progression';

export function displayedDocument(doc: MusicDocument, names: NoteNames): MusicDocument {
  return remembered(names, doc, () => ({
    ...doc,
    shapes: remembered(names, doc.shapes, () => doc.shapes.map((s): ChordShape => renamed(s, names))),
    blocks: doc.blocks.map((b) => (hasSymbols(b) ? remembered(names, b, () => renamed(b, names)) : b)),
  }));
}
