/**
 * Saving the document of a window, and the warning before its changes are lost (DOC-6, DOC-9).
 * The page never names a path: the main process remembers the file each
 * window opened or saved, and asks with the system dialog for a new one.
 */
import { basename } from 'node:path';
import { type BrowserWindow, dialog, type WebContents } from 'electron';
import type { TFunction } from 'i18next';
import type { DiscardChoice, SaveRequest, SaveResult } from '../shared/ipc';
import { writeDocumentFile } from './document-file';

const paths = new WeakMap<WebContents, string>();
const edited = new WeakMap<WebContents, boolean>();

export function rememberPath(contents: WebContents, path: string): void {
  paths.set(contents, path);
}

export function setEdited(window: BrowserWindow | undefined, contents: WebContents, value: boolean): void {
  edited.set(contents, value);
  window?.setDocumentEdited(value);
}

export const isEdited = (contents: WebContents): boolean => edited.get(contents) === true;

export const pathOf = (contents: WebContents): string | undefined => paths.get(contents);

export function forgetPath(contents: WebContents): void {
  paths.delete(contents);
}

const withExtension = (name: string): string => (/\.mwr$/i.test(name) ? name : `${name}.mwr`);

export async function saveDocument(
  owner: BrowserWindow | undefined,
  contents: WebContents,
  request: SaveRequest,
  t: TFunction,
): Promise<SaveResult> {
  let path = request.mode === 'save' ? paths.get(contents) : undefined;
  if (!path) {
    const options = {
      title: t('dialog.save'),
      defaultPath: withExtension(request.suggestedName),
      filters: [{ name: t('dialog.documents'), extensions: ['mwr'] }],
    };
    const choice = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (choice.canceled || !choice.filePath) return { status: 'canceled' };
    path = withExtension(choice.filePath);
  }
  try {
    await writeDocumentFile(path, request.text);
  } catch (error) {
    console.error('Cannot save the document:', error);
    return { status: 'failed', reason: 'notWritable' };
  }
  paths.set(contents, path);
  return { status: 'saved', name: basename(path) };
}

/** Asks what to do with unsaved changes: save them, throw them away, or go back. */
export async function confirmDiscard(owner: BrowserWindow | undefined, t: TFunction): Promise<DiscardChoice> {
  const options = {
    type: 'warning' as const,
    message: t('dialog.unsavedMessage'),
    detail: t('dialog.unsavedDetail'),
    buttons: [t('dialog.save'), t('dialog.dontSave'), t('dialog.cancel')],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  };
  const answer = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
  return answer.response === 0 ? 'save' : answer.response === 1 ? 'discard' : 'cancel';
}
