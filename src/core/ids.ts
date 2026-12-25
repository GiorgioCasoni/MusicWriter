import type { MusicDocument } from './model/schema';

/** Creates new ids for commands. Injected, so that tests and property tests are repeatable. */
export interface IdGenerator {
  next(prefix: string): string;
}

/** Every `id` string in a value. */
export function collectIds(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) collectIds(v, into);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'id' && typeof v === 'string') into.add(v);
      else collectIds(v, into);
    }
  }
  return into;
}

/**
 * Continues the numbering of the document, as in the examples (e37, n38…): every new id ends with a
 * number larger than any number that ends an existing id, so it can never collide.
 */
export function createIdGenerator(doc: MusicDocument): IdGenerator {
  let counter = 0;
  for (const id of collectIds(doc)) {
    const match = /(\d+)$/.exec(id);
    if (match?.[1]) counter = Math.max(counter, Number(match[1]));
  }
  return {
    next: (prefix) => {
      counter += 1;
      return `${prefix}${String(counter)}`;
    },
  };
}
