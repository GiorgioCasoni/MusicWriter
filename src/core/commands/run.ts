/**
 * Commands (architecture § 3.4): every change to a document goes through `run`. A command edits an
 * Immer draft and returns nothing, or a Reason when it cannot act; in that case the document is
 * unchanged. `run` returns the new immutable document with its patches and inverse patches.
 */
import { enablePatches, type Patch, produce, produceWithPatches } from 'immer';
import type { IdGenerator } from '../ids';
import { checkDocument, type Issue } from '../model/invariants';
import type { MusicDocument } from '../model/schema';
import { fail, type Reason, type Result } from '../result';
import { repairDocument } from './repair';

enablePatches();

export interface CommandContext {
  ids: IdGenerator;
}

export type Command<A> = (draft: MusicDocument, args: A, ctx: CommandContext) => Reason | undefined;

export interface Applied {
  doc: MusicDocument;
  patches: Patch[];
  inverse: Patch[];
}

export interface RunOptions {
  /** Runs `checkDocument` after the command and throws on a violation: on in development and tests. */
  validate?: boolean;
}

/** A command produced a document that breaks the model rules: always a bug in the command. */
export class InvariantError extends Error {
  constructor(readonly issues: Issue[]) {
    super(`Document rules broken: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
    this.name = 'InvariantError';
  }
}

export function run<A>(
  doc: MusicDocument,
  command: Command<A>,
  args: A,
  ctx: CommandContext,
  options: RunOptions = {},
): Result<Applied> {
  let reason: Reason | undefined;
  const [next, patches, inverse] = produceWithPatches(doc, (draft: MusicDocument) => {
    try {
      reason = command(draft, args, ctx);
    } catch (error) {
      if (error instanceof CommandRefusal) reason = error.reason;
      else throw error;
    }
    if (!reason) repairDocument(draft);
  });
  if (reason) return { ok: false, reason };
  if (options.validate !== false && patches.length > 0) {
    const issues = checkDocument(next);
    if (issues.length > 0) throw new InvariantError(issues);
  }
  return { ok: true, value: { doc: next, patches, inverse } };
}

/**
 * Whether a command would be accepted, without keeping its result: no patches, no repair of the whole
 * document, no checks. The ghost note asks this on every new target under the pointer (interface § 2.3).
 */
export function wouldAccept<A>(
  doc: MusicDocument,
  command: Command<A>,
  args: A,
  ctx: CommandContext,
): Reason | undefined {
  let reason: Reason | undefined;
  produce(doc, (draft: MusicDocument) => {
    try {
      reason = command(draft, args, ctx);
    } catch (error) {
      if (error instanceof CommandRefusal) reason = error.reason;
      else throw error;
    }
  });
  return reason;
}

/** Thrown deep inside a command to refuse it; `run` turns it into a Reason. */
export class CommandRefusal extends Error {
  constructor(readonly reason: Reason) {
    super(reason.code);
    this.name = 'CommandRefusal';
  }
}

export function refuse(...args: Parameters<typeof fail>): never {
  throw new CommandRefusal(fail(...args));
}

/** Deep copy of plain JSON data, drafts included (structuredClone refuses Immer proxies). */
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
