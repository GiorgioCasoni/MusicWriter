/**
 * From the bytes of a Guitar Pro file to a checked document and its report (GPI-1…4). It runs in a
 * worker (architecture § 3.9); it never throws: every failure is a result.
 */
import { checkDocument } from '../../core/model/invariants';
import { DocumentSchema } from '../../core/model/schema';
import { type ImportResult, type ImportTexts, MAX_IMPORT_BYTES } from '../issues';
import { convertScore } from './convert';
import { readGuitarPro } from './read';

export function importGuitarPro(bytes: Uint8Array, texts: ImportTexts): ImportResult {
  if (bytes.length > MAX_IMPORT_BYTES) return { ok: false, failure: 'tooLarge' };
  const read = readGuitarPro(bytes);
  if (!read.ok)
    return read.detail === undefined
      ? { ok: false, failure: read.failure }
      : { ok: false, failure: read.failure, detail: read.detail };
  let converted;
  try {
    converted = convertScore(read.score, texts);
  } catch (error) {
    // A score that alphaTab read from a damaged file can hold what no Guitar Pro file holds.
    return { ok: false, failure: 'damaged', detail: String(error) };
  }
  if (!converted.ok) return { ok: false, failure: converted.failure };
  // The same checks as any file (architecture § 3.9). A failure here is a mistake of the converter.
  const parsed = DocumentSchema.safeParse(converted.doc);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, failure: 'internal', detail: `${first?.path.join('.') ?? ''}: ${first?.message ?? ''}` };
  }
  const issues = checkDocument(parsed.data);
  if (issues.length > 0) {
    const first = issues[0];
    return { ok: false, failure: 'internal', detail: `${first?.path ?? ''}: ${first?.message ?? ''}` };
  }
  return { ok: true, doc: parsed.data, issues: converted.issues, format: read.format };
}
