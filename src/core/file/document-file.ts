/**
 * Reading and writing the .mwr format (specification § 3.6, data model § 4.7). Pure functions: the
 * file system lives in the main process (src/main/document-file.ts).
 */
import { checkDocument, type Issue } from '../model/invariants';
import { DocumentSchema, FORMAT_VERSION, type MusicDocument } from '../model/schema';
import { migrate, MIGRATIONS, type Migrations } from './migrations';

/** Files larger than this are refused before they are read (§ 3.6). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export type ParseFailure =
  | { code: 'tooLarge'; bytes: number }
  | { code: 'notJson' }
  | { code: 'notDocument' }
  | { code: 'newerVersion'; version: number }
  | { code: 'invalidSchema'; issues: { path: string; message: string }[] }
  | { code: 'brokenRules'; issues: Issue[] };

export type ParseResult =
  { ok: true; doc: MusicDocument; migratedFrom?: number } | { ok: false; failure: ParseFailure };

/**
 * Two-space JSON with a final newline, keys in schema order: rewriting an unchanged document gives
 * the same bytes, whatever order editing or undoing left the keys in (an undone deletion puts the
 * key back at the end of its object).
 */
export const serializeDocument = (doc: MusicDocument): string =>
  `${JSON.stringify(DocumentSchema.parse(doc), null, 2)}\n`;

export function parseDocument(
  text: string,
  migrations: Migrations = MIGRATIONS,
  current = FORMAT_VERSION,
): ParseResult {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_FILE_BYTES) return { ok: false, failure: { code: 'tooLarge', bytes } };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, failure: { code: 'notJson' } };
  }
  const version = formatVersionOf(json);
  if (version === undefined) return { ok: false, failure: { code: 'notDocument' } };
  if (version > current) return { ok: false, failure: { code: 'newerVersion', version } };
  const migrated = migrate(json, version, current, migrations);
  const parsed = DocumentSchema.safeParse(migrated);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return { ok: false, failure: { code: 'invalidSchema', issues } };
  }
  const issues = checkDocument(parsed.data);
  if (issues.length > 0) return { ok: false, failure: { code: 'brokenRules', issues } };
  return version < current ? { ok: true, doc: parsed.data, migratedFrom: version } : { ok: true, doc: parsed.data };
}

function formatVersionOf(json: unknown): number | undefined {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined;
  const version = (json as { formatVersion?: unknown }).formatVersion;
  return typeof version === 'number' && Number.isInteger(version) && version >= 1 ? version : undefined;
}
