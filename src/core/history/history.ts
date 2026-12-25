/**
 * Undo and redo with Immer patches (architecture § 3.4). Commands that share a gesture key, one
 * after the other, form one step: a drag is undone in one go. At most `limit` steps are kept.
 */
import { applyPatches, type Patch } from 'immer';
import type { Applied } from '../commands/run';
import type { MusicDocument } from '../model/schema';

export const HISTORY_LIMIT = 500;

interface Step {
  patches: Patch[];
  inverse: Patch[];
  gesture: string | undefined;
}

export interface History {
  readonly done: readonly Step[];
  readonly undone: readonly Step[];
  readonly limit: number;
}

export const emptyHistory = (limit = HISTORY_LIMIT): History => ({ done: [], undone: [], limit });

/** Records an applied command. A new command clears what could be redone. */
export function record(history: History, applied: Applied, gesture?: string): History {
  if (applied.patches.length === 0) return history;
  const last = history.done[history.done.length - 1];
  if (gesture !== undefined && last?.gesture === gesture && history.undone.length === 0) {
    const merged: Step = {
      patches: [...last.patches, ...applied.patches],
      inverse: [...applied.inverse, ...last.inverse],
      gesture,
    };
    return { ...history, done: [...history.done.slice(0, -1), merged] };
  }
  const step: Step = { patches: applied.patches, inverse: applied.inverse, gesture };
  return { ...history, done: [...history.done, step].slice(-history.limit), undone: [] };
}

export const canUndo = (history: History): boolean => history.done.length > 0;
export const canRedo = (history: History): boolean => history.undone.length > 0;

export function undo(history: History, doc: MusicDocument): { history: History; doc: MusicDocument } | undefined {
  const step = history.done[history.done.length - 1];
  if (!step) return undefined;
  return {
    doc: applyPatches(doc, step.inverse),
    history: {
      ...history,
      done: history.done.slice(0, -1),
      undone: [...history.undone, { ...step, gesture: undefined }],
    },
  };
}

export function redo(history: History, doc: MusicDocument): { history: History; doc: MusicDocument } | undefined {
  const step = history.undone[history.undone.length - 1];
  if (!step) return undefined;
  return {
    doc: applyPatches(doc, step.patches),
    history: { ...history, done: [...history.done, step], undone: history.undone.slice(0, -1) },
  };
}
