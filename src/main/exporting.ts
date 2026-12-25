/**
 * PDF and PNG files (architecture § 3.7). The PDF comes from a hidden window that shows only the page
 * SVGs, printed by Chromium at the exact paper size: vector content, fonts embedded, text selectable
 * (EXP-1). PNG files are made by the page and only written here.
 */
import { writeFile } from 'node:fs/promises';
import { BrowserWindow, dialog, type WebContents } from 'electron';
import type { TFunction } from 'i18next';
import type {
  CroppedPdfJob,
  ExportResult,
  PdfJob,
  PngJob,
  PrintJob,
  PrintJobRequest,
  PrintResult,
} from '../shared/ipc';
import { numberedPaths } from './paths';
import { exactMediaBox, printSizeInches } from './pdf-box';

export interface ExportEnvironment {
  /** URL of `print.html`, from the same origin as the main page. */
  printUrl: string;
  preloadPath: string;
  t: TFunction;
}

interface PendingPrint {
  job: PrintJob;
  ready: () => void;
}

/** Print windows waiting for their pages, by web contents id. */
const pending = new Map<number, PendingPrint>();

/** Answers `getPrintJob` from a print window; any other sender gets nothing. */
export function printJobFor(sender: WebContents): PrintJob {
  const entry = pending.get(sender.id);
  if (!entry) throw new Error('No print job for this window');
  return entry.job;
}

export function printReadyFrom(sender: WebContents): void {
  pending.get(sender.id)?.ready();
}

const PRINT_TIMEOUT_MS = 60_000;

/** A hidden window that shows the pages of a job, once they and the fonts are ready. */
async function withPrintWindow<T>(
  job: PrintJob,
  env: ExportEnvironment,
  use: (window: BrowserWindow) => Promise<T>,
): Promise<T> {
  const window = new BrowserWindow({
    show: false,
    width: 800,
    height: 1100,
    webPreferences: {
      preload: env.preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
    },
  });
  try {
    const ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('The print window did not get ready'));
      }, PRINT_TIMEOUT_MS);
      pending.set(window.webContents.id, {
        job,
        ready: () => {
          clearTimeout(timer);
          resolve();
        },
      });
    });
    await window.loadURL(env.printUrl);
    await ready;
    return await use(window);
  } finally {
    pending.delete(window.webContents.id);
    window.destroy();
  }
}

/** Renders the pages to PDF bytes in a hidden window. */
export function renderPdf(
  job: Pick<PdfJob, 'widthMm' | 'heightMm' | 'pages'>,
  env: ExportEnvironment,
): Promise<Uint8Array> {
  const pages = { widthMm: job.widthMm, heightMm: job.heightMm, pages: job.pages };
  return withPrintWindow(pages, env, async (window) => {
    const pdf = await window.webContents.printToPDF({
      pageSize: { width: printSizeInches(job.widthMm), height: printSizeInches(job.heightMm) },
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      printBackground: true,
      preferCSSPageSize: false,
    });
    return exactMediaBox(pdf, job.widthMm, job.heightMm);
  });
}

/** What a print under the tests would have sent to the printer (EXP-6): the system dialog cannot be driven. */
export interface RecordedPrint {
  pages: number;
  widthMm: number;
  heightMm: number;
}

/**
 * Prints the pages with the system dialog (EXP-6), from the same hidden window as the PDF. Under the tests
 * the call is recorded instead.
 */
export async function printDocument(
  job: PrintJobRequest,
  env: ExportEnvironment,
  record?: (print: RecordedPrint) => void,
): Promise<PrintResult> {
  try {
    return await withPrintWindow(job, env, (window) => {
      if (record) {
        record({ pages: job.pages.length, widthMm: job.widthMm, heightMm: job.heightMm });
        return Promise.resolve<PrintResult>({ status: 'printed' });
      }
      return new Promise<PrintResult>((resolve) => {
        window.webContents.print(
          {
            silent: false,
            printBackground: true,
            margins: { marginType: 'none' },
            // Microns.
            pageSize: { width: Math.round(job.widthMm * 1000), height: Math.round(job.heightMm * 1000) },
          },
          (success, reason) => {
            if (success) resolve({ status: 'printed' });
            else if (reason === 'Print job canceled' || reason === 'cancelled') resolve({ status: 'canceled' });
            else resolve({ status: 'failed', reason });
          },
        );
      });
    });
  } catch (error) {
    console.error('Printing failed:', error);
    return { status: 'failed', reason: 'printFailed' };
  }
}

export async function exportPdf(
  owner: BrowserWindow | undefined,
  job: PdfJob,
  env: ExportEnvironment,
): Promise<ExportResult> {
  const options = {
    title: env.t('dialog.exportPdf'),
    defaultPath: `${job.suggestedName}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  };
  const choice = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
  if (choice.canceled || !choice.filePath) return { status: 'canceled' };
  let bytes: Uint8Array;
  try {
    bytes = await renderPdf(job, env);
  } catch (error) {
    console.error('PDF export failed:', error);
    return { status: 'failed', reason: 'printFailed' };
  }
  try {
    await writeFile(choice.filePath, bytes);
  } catch (error) {
    console.error('Cannot write the PDF:', error);
    return { status: 'failed', reason: 'notWritable' };
  }
  return { status: 'saved', paths: [choice.filePath] };
}

/** A cropped selection (EXP-8): one PDF of one page per box, numbered when there are several. */
export async function exportCroppedPdf(
  owner: BrowserWindow | undefined,
  job: CroppedPdfJob,
  env: ExportEnvironment,
): Promise<ExportResult> {
  const options = {
    title: env.t('dialog.exportPdf'),
    defaultPath: `${job.suggestedName}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  };
  const choice = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
  if (choice.canceled || !choice.filePath) return { status: 'canceled' };
  const paths = numberedPaths(choice.filePath, job.boxes.length);
  const files: Uint8Array[] = [];
  try {
    for (const box of job.boxes) {
      files.push(await renderPdf({ widthMm: box.widthMm, heightMm: box.heightMm, pages: [box.svg] }, env));
    }
  } catch (error) {
    console.error('Cropped PDF export failed:', error);
    return { status: 'failed', reason: 'printFailed' };
  }
  try {
    await Promise.all(paths.map((path, i) => writeFile(path, files[i] ?? new Uint8Array())));
  } catch (error) {
    console.error('Cannot write the PDF files:', error);
    return { status: 'failed', reason: 'notWritable' };
  }
  return { status: 'saved', paths };
}

export async function savePng(
  owner: BrowserWindow | undefined,
  job: PngJob,
  env: ExportEnvironment,
): Promise<ExportResult> {
  const options = {
    title: env.t('dialog.exportPng'),
    defaultPath: `${job.suggestedName}.png`,
    filters: [{ name: 'PNG', extensions: ['png'] }],
  };
  const choice = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
  if (choice.canceled || !choice.filePath) return { status: 'canceled' };
  const paths = numberedPaths(choice.filePath, job.files.length);
  try {
    await Promise.all(paths.map((path, i) => writeFile(path, job.files[i] ?? new Uint8Array())));
  } catch (error) {
    console.error('Cannot write the PNG files:', error);
    return { status: 'failed', reason: 'notWritable' };
  }
  return { status: 'saved', paths };
}
