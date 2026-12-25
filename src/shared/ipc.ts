import { z } from 'zod';
import type { SettingsPatch, SettingsState } from './settings';

/** IPC channel names. The preload exposes named functions only, never `ipcRenderer` (architecture § 3.2). */
export const IpcChannel = {
  getSettings: 'settings:get',
  updateSettings: 'settings:update',
  settingsChanged: 'settings:changed',
  openDocument: 'document:open',
  takeInitialDocument: 'document:initial',
  exportPdf: 'export:pdf',
  exportCroppedPdf: 'export:cropped-pdf',
  savePng: 'export:png',
  copyImage: 'export:copy-image',
  copyText: 'window:copy-text',
  printDocument: 'export:print',
  menuCommand: 'menu:command',
  getPrintJob: 'print:job',
  printReady: 'print:ready',
  isTestRun: 'app:test-run',
  connectLayout: 'layout:connect',
  layoutPort: 'layout:port',
  layoutLost: 'layout:lost',
  saveDocument: 'document:save',
  setDocumentEdited: 'document:edited',
  confirmDiscard: 'document:confirm-discard',
  closeWindow: 'window:close',
  editText: 'window:edit-text',
  getPersonalShapes: 'chords:personal',
  addPersonalShape: 'chords:personal-add',
  removePersonalShape: 'chords:personal-remove',
  getRecovery: 'recovery:get',
  restoreRecovery: 'recovery:restore',
  discardRecovery: 'recovery:discard',
  writeRecovery: 'recovery:write',
  clearRecovery: 'recovery:clear',
  getRecentFiles: 'recent:get',
  clearRecentFiles: 'recent:clear',
  openPath: 'document:open-path',
  openRequest: 'document:open-request',
} as const;

/** Edit menu commands that act on a focused text field instead of the score. */
export const TEXT_EDITS = ['undo', 'redo', 'cut', 'copy', 'paste', 'delete', 'selectAll'] as const;
export type TextEdit = (typeof TEXT_EDITS)[number];

/** Commands that the application menu sends to the page. */
export const MENU_COMMANDS = [
  'new',
  'newWindow',
  'open',
  'importGuitarPro',
  'importReport',
  'save',
  'saveAs',
  'saveAndClose',
  'export',
  'print',
  'documentProperties',
  'undo',
  'redo',
  'cut',
  'copy',
  'paste',
  'delete',
  'selectAll',
  'copyAsImage',
  'duplicateBlock',
  'insertMeasure',
  'appendMeasure',
  'deleteMeasures',
  'lyrics',
  'chord',
  'slur',
  'crescendo',
  'diminuendo',
  'ottavaUp',
  'ottavaDown',
  'pedal',
  'removeChords',
  'zoomIn',
  'zoomOut',
  'zoomActual',
  'zoomFitPage',
  'zoomFitWidth',
  'togglePanelDocument',
  'togglePanelProperties',
  'playPause',
  'stop',
  'toggleMetronome',
  'toggleCountIn',
  'toggleAudition',
  'quickGuide',
  'about',
] as const;
export type MenuCommand = (typeof MENU_COMMANDS)[number];

/** Extensions of the Guitar Pro files the import reads (GPI-1). */
export const GUITAR_PRO_EXTENSIONS = ['gp3', 'gp4', 'gp5', 'gpx', 'gp'] as const;

/** What File › Open asks for: documents and Guitar Pro files, or Guitar Pro files only. */
export const OpenKindSchema = z.enum(['document', 'guitarPro']);
export type OpenKind = z.infer<typeof OpenKindSchema>;

/**
 * A file read by the main process: the page parses and checks a document, and converts a Guitar Pro
 * file in a worker. A Guitar Pro file has no path: the document made from it is new (GPI-1).
 */
export type OpenResult =
  | { status: 'canceled' }
  /** DOC-11: the window had unsaved changes, so the file opened in a window of its own. */
  | { status: 'elsewhere' }
  | { status: 'opened'; path: string; name: string; text: string }
  | { status: 'guitarPro'; name: string; bytes: Uint8Array }
  | { status: 'failed'; reason: 'tooLarge' | 'notFile' | 'unreadable'; name: string };

export type ExportResult =
  | { status: 'canceled' }
  | { status: 'saved'; paths: string[] }
  | { status: 'failed'; reason: 'notWritable' | 'printFailed' };

/** What the page asks to save: the main process decides where (architecture § 3.2). */
export const SaveRequestSchema = z.strictObject({
  text: z.string().max(50 * 1024 * 1024),
  /** 'save' writes to the file the window opened or saved last, if any; 'saveAs' always asks. */
  mode: z.enum(['save', 'saveAs']),
  suggestedName: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[^/\\:*?"<>|]+$/),
});
export type SaveRequest = z.infer<typeof SaveRequestSchema>;

export type SaveResult =
  { status: 'canceled' } | { status: 'saved'; name: string } | { status: 'failed'; reason: 'notWritable' };

export type DiscardChoice = 'save' | 'discard' | 'cancel';

/** File names never carry folders: the main process chooses where files go, through a dialog. */
const FileName = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^/\\:*?"<>|]+$/);

export const PdfJobSchema = z.strictObject({
  suggestedName: FileName,
  widthMm: z.number().min(50).max(1000),
  heightMm: z.number().min(50).max(1000),
  /** Each page as SVG markup. */
  pages: z.array(z.string().max(50_000_000)).min(1).max(2000),
});
export type PdfJob = z.infer<typeof PdfJobSchema>;

/** A cropped selection as PDF (EXP-8): each box is a file of one page, of the box's own size. */
export const CroppedPdfJobSchema = z.strictObject({
  suggestedName: FileName,
  boxes: z
    .array(
      z.strictObject({
        widthMm: z.number().min(1).max(1000),
        heightMm: z.number().min(1).max(1000),
        /** The cropped page as SVG markup. */
        svg: z.string().max(50_000_000),
      }),
    )
    .min(1)
    .max(2000),
});
export type CroppedPdfJob = z.infer<typeof CroppedPdfJobSchema>;

export const PngJobSchema = z.strictObject({
  suggestedName: FileName,
  /** One file per page; several pages give numbered files (EXP-2). */
  files: z.array(z.instanceof(Uint8Array)).min(1).max(2000),
});
export type PngJob = z.infer<typeof PngJobSchema>;

/** Text for the clipboard: the import report (GPI-3). */
export const ClipboardTextSchema = z.string().max(1_000_000);

/** A PNG for the clipboard (EXP-7). */
export const ImageSchema = z.instanceof(Uint8Array).refine((bytes) => bytes.length > 0 && bytes.length < 200_000_000);

/** Pages to print with the system dialog (EXP-6): the same as a PDF job, without a file name. */
export const PrintJobRequestSchema = PdfJobSchema.omit({ suggestedName: true });
export type PrintJobRequest = z.infer<typeof PrintJobRequestSchema>;
export type PrintResult = { status: 'printed' } | { status: 'canceled' } | { status: 'failed'; reason: string };

/** A copy left by a session that ended badly (DOC-8). */
export interface RecoveryEntry {
  id: string;
  /** The document's name when the copy was made; empty for a document never saved. */
  name: string;
  /** ISO time of the copy. */
  savedAt: string;
  /** True when the document had a file: restored, it saves there again. */
  hasFile: boolean;
}

export interface RecoveryState {
  /** How often the page sends a copy while there are unsaved changes: 30 s, shorter under the tests. */
  intervalMs: number;
  entries: RecoveryEntry[];
}

export type RestoreResult = { status: 'restored'; name: string; text: string; hasFile: boolean } | { status: 'gone' };

export const RecoveryCopySchema = z.strictObject({
  name: z.string().max(200),
  text: z.string().max(50 * 1024 * 1024),
  hasFile: z.boolean(),
});
export type RecoveryCopy = z.infer<typeof RecoveryCopySchema>;

/** A file of the recent list (DOC-10). */
export interface RecentFile {
  path: string;
  name: string;
}

/** What the hidden print window receives. */
export interface PrintJob {
  widthMm: number;
  heightMm: number;
  pages: string[];
}

/** A personal chord position as it travels between the processes. */
export interface PersonalShapeEntry {
  id: string;
  shape: unknown;
}

/** The API that the preload exposes to the renderer as `window.api`. */
export interface RendererApi {
  getSettings(): Promise<SettingsState>;
  updateSettings(patch: SettingsPatch): Promise<SettingsState>;
  /** Returns a function that removes the listener. */
  onSettingsChanged(listener: (state: SettingsState) => void): () => void;
  /** Asks for a file with the system dialog and reads it: a document or a Guitar Pro file. */
  openDocument(kind?: OpenKind): Promise<OpenResult>;
  /** The document passed on the command line at start, if any. */
  takeInitialDocument(): Promise<OpenResult | null>;
  exportPdf(job: PdfJob): Promise<ExportResult>;
  exportCroppedPdf(job: CroppedPdfJob): Promise<ExportResult>;
  savePng(job: PngJob): Promise<ExportResult>;
  copyImage(png: Uint8Array): Promise<void>;
  /** Plain text to the system clipboard: the page has no clipboard permission (architecture § 3.2). */
  copyText(text: string): Promise<void>;
  printDocument(job: PrintJobRequest): Promise<PrintResult>;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
  /** Print window only: the pages to print, then the signal that they are ready. */
  getPrintJob(): Promise<PrintJob>;
  printReady(): Promise<void>;
  /** True when the app runs under the end-to-end tests: the page then exposes its layout for checks. */
  isTestRun(): Promise<boolean>;
  /**
   * Asks for a port to this window's layout view; it arrives as a `message` event of the
   * page whose data is `LAYOUT_PORT_MESSAGE`.
   */
  connectLayout(): Promise<void>;
  saveDocument(request: SaveRequest): Promise<SaveResult>;
  /** Tells the main process whether the document has unsaved changes (DOC-9). */
  setDocumentEdited(edited: boolean): Promise<void>;
  /** Asks the user what to do with unsaved changes before they would be lost. */
  confirmDiscard(): Promise<DiscardChoice>;
  /** Closes the window, after the page has dealt with unsaved changes. */
  closeWindow(): Promise<void>;
  /** The edit command of a menu, done by the browser in the focused text field. */
  editText(edit: TextEdit): Promise<void>;
  /**
   * The user's own chord positions (CHD-7), newest first: `{ id, shape }`, the shape without id. The page
   * checks them with the document schema: src/shared does not know it.
   */
  getPersonalShapes(): Promise<PersonalShapeEntry[]>;
  addPersonalShape(shape: unknown): Promise<PersonalShapeEntry[]>;
  removePersonalShape(id: string): Promise<PersonalShapeEntry[]>;
  /** The copies of sessions that ended badly, and how often to send one (DOC-8). */
  getRecovery(): Promise<RecoveryState>;
  /** Restores a copy: the window then saves it where the document was, if it had a file. */
  restoreRecovery(id: string): Promise<RestoreResult>;
  discardRecovery(id: string): Promise<void>;
  /** The copy of this window's document, while it has unsaved changes. */
  writeRecovery(copy: RecoveryCopy): Promise<void>;
  /** No unsaved changes left: the copy of this window goes. */
  clearRecovery(): Promise<void>;
  getRecentFiles(): Promise<RecentFile[]>;
  clearRecentFiles(): Promise<RecentFile[]>;
  /**
   * Opens a path of the recent list, or one the system asked to open. A file that is gone leaves the list
   * and gives a failure.
   */
  openPath(path: string): Promise<OpenResult>;
  /** The menu's recent files and the system ask the page to open a file, after its unsaved changes. */
  onOpenRequest(listener: (path: string) => void): () => void;
}

/** What the preload posts to its page with the port of the layout view. */
export const LAYOUT_PORT_MESSAGE = 'music-writer:layout-port';
/** What the preload posts to its page when the layout view has crashed: pending layouts are lost. */
export const LAYOUT_LOST_MESSAGE = 'music-writer:layout-lost';

/** Keys of `window.api`; the security test checks that nothing else is exposed. */
export const RENDERER_API_KEYS = [
  'getSettings',
  'updateSettings',
  'onSettingsChanged',
  'openDocument',
  'takeInitialDocument',
  'exportPdf',
  'exportCroppedPdf',
  'savePng',
  'copyImage',
  'copyText',
  'printDocument',
  'onMenuCommand',
  'getPrintJob',
  'printReady',
  'isTestRun',
  'connectLayout',
  'saveDocument',
  'setDocumentEdited',
  'confirmDiscard',
  'closeWindow',
  'editText',
  'getPersonalShapes',
  'addPersonalShape',
  'removePersonalShape',
  'getRecovery',
  'restoreRecovery',
  'discardRecovery',
  'writeRecovery',
  'clearRecovery',
  'getRecentFiles',
  'clearRecentFiles',
  'openPath',
  'onOpenRequest',
] as const satisfies readonly (keyof RendererApi)[];
