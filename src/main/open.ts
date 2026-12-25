/**
 * Reading a file chosen by the user. The main process only reads the bytes; the page parses and checks
 * a document with `src/core/file`, and converts a Guitar Pro file in a worker (GPI-1).
 */
import { basename, extname } from 'node:path';
import { type BrowserWindow, dialog } from 'electron';
import type { TFunction } from 'i18next';
import { GUITAR_PRO_EXTENSIONS, type OpenKind, type OpenResult } from '../shared/ipc';
import { readBinaryFile, readDocumentFile } from './document-file';

export const isGuitarProPath = (path: string): boolean =>
  (GUITAR_PRO_EXTENSIONS as readonly string[]).includes(extname(path).slice(1).toLowerCase());

export async function readForPage(path: string): Promise<OpenResult> {
  const name = basename(path);
  try {
    if (isGuitarProPath(path)) {
      const read = await readBinaryFile(path);
      if (read.ok) return { status: 'guitarPro', name, bytes: read.bytes };
      return { status: 'failed', reason: read.failure.code, name };
    }
    const read = await readDocumentFile(path);
    if (read.ok) return { status: 'opened', path, name, text: read.text };
    return { status: 'failed', reason: read.failure.code, name };
  } catch (error) {
    console.error('Cannot read the file:', error);
    return { status: 'failed', reason: 'unreadable', name };
  }
}

/** File › Open offers documents and Guitar Pro files; File › Import Guitar Pro only the latter. */
export function openFilters(kind: OpenKind, t: TFunction): Electron.FileFilter[] {
  const guitarPro = { name: t('dialog.guitarPro'), extensions: [...GUITAR_PRO_EXTENSIONS] };
  if (kind === 'guitarPro') return [guitarPro];
  return [
    { name: t('dialog.allSupported'), extensions: ['mwr', ...GUITAR_PRO_EXTENSIONS] },
    { name: t('dialog.documents'), extensions: ['mwr'] },
    guitarPro,
  ];
}

export async function chooseAndRead(
  owner: BrowserWindow | undefined,
  t: TFunction,
  kind: OpenKind = 'document',
): Promise<OpenResult> {
  const options = {
    title: kind === 'guitarPro' ? t('dialog.importGuitarPro') : t('dialog.open'),
    properties: ['openFile' as const],
    filters: openFilters(kind, t),
  };
  const choice = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  const path = choice.filePaths[0];
  if (choice.canceled || !path) return { status: 'canceled' };
  return readForPage(path);
}
