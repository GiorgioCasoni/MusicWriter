/** Copies with new ids and rewritten internal references (data model § 4.3, rule 3). */
import type { IdGenerator } from '../ids';
import { clone } from './run';

const REFERENCE_KEYS = new Set([
  'firstEventId',
  'fromEventId',
  'toEventId',
  'fromNoteId',
  'toNoteId',
  'beforeEventId',
  'firstPartId',
  'lastPartId',
]);

/**
 * A deep copy of `value` where every `id` is new and every reference to a copied id follows it.
 * References to ids outside the copy (shapes, instruments) are kept.
 */
export function copyWithNewIds<T>(value: T, ids: IdGenerator): T {
  const copy = clone(value);
  const renamed = new Map<string, string>();
  const rename = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(rename);
    else if (node && typeof node === 'object') {
      const record = node as Record<string, unknown>;
      for (const [k, v] of Object.entries(record)) {
        if (k === 'id' && typeof v === 'string') {
          const next = ids.next(/^[A-Za-z]*/.exec(v)?.[0] || 'x');
          renamed.set(v, next);
          record[k] = next;
        } else rename(v);
      }
    }
  };
  const relink = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(relink);
    else if (node && typeof node === 'object') {
      const record = node as Record<string, unknown>;
      for (const [k, v] of Object.entries(record)) {
        if (REFERENCE_KEYS.has(k) && typeof v === 'string') record[k] = renamed.get(v) ?? v;
        else relink(v);
      }
    }
  };
  rename(copy);
  relink(copy);
  return copy;
}
