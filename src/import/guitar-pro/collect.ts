/** Ids and the report, shared by the steps of the conversion. */
import { IMPORT_ISSUE_CODES, type ImportIssue, type ImportIssueCode } from '../issues';

/** Ids numbered in the order the converter creates them, as in a new document (e1, n2…). */
export class Ids {
  private counter = 0;
  next(prefix: string): string {
    this.counter += 1;
    return `${prefix}${String(this.counter)}`;
  }
}

/** Collects simplifications: one entry per code and part, with the measures where it happened. */
export class IssueLog {
  private readonly entries = new Map<string, { code: ImportIssueCode; part?: string; measures: Set<number> }>();
  private readonly partOrder: string[] = [];

  /** `measureIndex` counts from 0, as in the document; the report counts from 1. */
  add(code: ImportIssueCode, part?: string, measureIndex?: number): void {
    const key = `${part ?? ''}\u0000${code}`;
    let entry = this.entries.get(key);
    if (!entry) {
      entry = part === undefined ? { code, measures: new Set() } : { code, part, measures: new Set() };
      this.entries.set(key, entry);
      if (part !== undefined && !this.partOrder.includes(part)) this.partOrder.push(part);
    }
    if (measureIndex !== undefined) entry.measures.add(measureIndex + 1);
  }

  /** Score-wide entries first, then the parts in their order, codes in the order of the list. */
  list(): ImportIssue[] {
    const rank = (issue: ImportIssue): number =>
      (issue.part === undefined ? -1 : this.partOrder.indexOf(issue.part)) * 1000 +
      IMPORT_ISSUE_CODES.indexOf(issue.code);
    return [...this.entries.values()]
      .map((e): ImportIssue => {
        const measures = [...e.measures].sort((a, b) => a - b);
        return e.part === undefined ? { code: e.code, measures } : { code: e.code, part: e.part, measures };
      })
      .sort((a, b) => rank(a) - rank(b));
  }
}
