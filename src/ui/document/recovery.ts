/**
 * DOC-8 in the page: while the document has unsaved changes, a copy goes to the main process at every
 * interval, only when it changed since the last copy. Without unsaved changes the copy is removed.
 */
import { serializeDocument } from '../../core/file/document-file';
import type { MusicDocument } from '../../core/model/schema';
import { editorStore, isDirty } from '../editor/store';

let timer: ReturnType<typeof setInterval> | undefined;
let sent: MusicDocument | undefined;
let hasCopy = false;

/** One round: sends the copy if needed. Exported for the tests of the interval. */
export async function recoveryTick(): Promise<void> {
  const state = editorStore.getState();
  if (!state.doc || !isDirty(state)) {
    sent = undefined;
    if (hasCopy) {
      hasCopy = false;
      await window.api.clearRecovery();
    }
    return;
  }
  if (state.doc === sent) return;
  const doc = state.doc;
  sent = doc;
  hasCopy = true;
  try {
    await window.api.writeRecovery({ name: state.name, text: serializeDocument(doc), hasFile: state.hasFile });
  } catch (error) {
    // The next round tries again; the work in the window is not touched.
    console.error('Cannot write the recovery copy:', error);
    sent = undefined;
  }
}

export function startRecovery(intervalMs: number): () => void {
  if (timer) clearInterval(timer);
  timer = setInterval(() => void recoveryTick(), intervalMs);
  return () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
}

/** After a save the main process removed the copy itself. */
export function recoverySaved(): void {
  sent = undefined;
  hasCopy = false;
}

/** A restored copy became this window's copy in the main process. */
export function recoveryRestored(): void {
  sent = undefined;
  hasCopy = true;
}
