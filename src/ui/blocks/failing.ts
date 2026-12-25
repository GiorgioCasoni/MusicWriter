/**
 * Failures made on purpose, under the end-to-end tests only (GEN-7): a block that throws while it is laid
 * out, a panel that throws while it is drawn. The test hook fills the set; nothing else does.
 */
import { create } from 'zustand';

interface FailingState {
  /** Block ids, or `panel:<name>`. */
  failing: ReadonlySet<string>;
}

export const failingStore = create<FailingState>(() => ({ failing: new Set() }));

export function failOnPurpose(id: string, fail: boolean): void {
  const next = new Set(failingStore.getState().failing);
  if (fail) next.add(id);
  else next.delete(id);
  failingStore.setState({ failing: next });
}

/** Throws for a block the tests made fail. */
export function checkBlock(block: { id: string }): void {
  if (failingStore.getState().failing.has(block.id)) throw new Error('made to fail by the tests');
}

/** In a panel: throws while drawing when the tests made it fail. */
export function useFailingPanel(name: string): void {
  const failing = failingStore((s) => s.failing.has(`panel:${name}`));
  if (failing) throw new Error(`panel ${name} made to fail by the tests`);
}
