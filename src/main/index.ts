import { fileURLToPath } from 'node:url';
import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  ipcMain,
  type IpcMainInvokeEvent,
  Menu,
  nativeTheme,
} from 'electron';
import type { i18n } from 'i18next';
import { APP_NAME, APP_ORIGIN } from '../shared/app';
import { createI18n } from '../shared/i18n';
import { z } from 'zod';
import {
  ClipboardTextSchema,
  IpcChannel,
  OpenKindSchema,
  type MenuCommand,
  type OpenResult,
  CroppedPdfJobSchema,
  PdfJobSchema,
  ImageSchema,
  PngJobSchema,
  PrintJobRequestSchema,
  RecoveryCopySchema,
  SaveRequestSchema,
  TEXT_EDITS,
} from '../shared/ipc';
import {
  resolveLanguage,
  resolveNoteNames,
  type Settings,
  type SettingsPatch,
  SettingsPatchSchema,
  type SettingsState,
} from '../shared/settings';
import {
  exportCroppedPdf,
  exportPdf,
  type ExportEnvironment,
  printDocument,
  printJobFor,
  printReadyFrom,
  type RecordedPrint,
  savePng,
} from './exporting';
import { menuTemplate } from './menu';
import { chooseAndRead, readForPage } from './open';
import { documentArgument } from './paths';
import { registerAppScheme, serveRenderer } from './protocol';
import { RecentFiles } from './recent';
import { Recovery } from './recovery';
import { confirmDiscard, forgetPath, isEdited, pathOf, rememberPath, saveDocument, setEdited } from './saving';
import { hardenSessions, lockDownWebContents } from './security';
import { PersonalChords } from './personal-chords';
import { loadSettings, saveSettings } from './settings';
import { connectLayout } from './layout-view';
import { isTrustedSender } from './trusted-sender';

const devServerUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;
const rendererUrl = devServerUrl ?? `${APP_ORIGIN}/index.html`;
const printUrl = devServerUrl ? new URL('print.html', devServerUrl).href : `${APP_ORIGIN}/print.html`;
const layoutUrl = devServerUrl ? new URL('layout.html', devServerUrl).href : `${APP_ORIGIN}/layout.html`;
const isTestRun = process.env['MUSIC_WRITER_E2E'] === '1';
/** Prints recorded under the tests (EXP-6). */
const printLog: RecordedPrint[] = [];
/** The document passed on the command line, given once to the first page that asks. */
let initialDocument = documentArgument(process.argv);
const rendererRoot = fileURLToPath(new URL('../renderer/', import.meta.url));
const preloadPath = fileURLToPath(new URL('../preload/index.cjs', import.meta.url));

// End-to-end tests run with an isolated profile.
const userDataOverride = process.env['MUSIC_WRITER_USER_DATA'];
if (userDataOverride) app.setPath('userData', userDataOverride);
app.setName(APP_NAME);
registerAppScheme();
lockDownWebContents();

// One app per profile: a document opened from the system while it runs goes to the running app (DOC-10).
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();

let settings: Settings;
let personalChords: PersonalChords;
let translator: i18n;
let recovery: Recovery;
let recent: RecentFiles;

/** DOC-8: a copy every 30 s while there are unsaved changes; under the tests, as often as they ask. */
const recoveryIntervalMs = (() => {
  const asked = Number(process.env['MUSIC_WRITER_RECOVERY_MS']);
  return isTestRun && asked > 0 ? asked : 30_000;
})();

/** Each window's session, the name of its recovery copy. */
const sessions = new WeakMap<Electron.WebContents, string>();
function sessionOf(contents: Electron.WebContents): string {
  let session = sessions.get(contents);
  if (!session) {
    session = Recovery.newSession();
    sessions.set(contents, session);
  }
  return session;
}

/** Paths the system asked to open: the page may open them, as it may open the recent files. */
const systemPaths = new Set<string>();

/** A document the system asks to open: given to the active window, which may pass it to a new one (DOC-11). */
function requestOpen(path: string): void {
  systemPaths.add(path);
  const window = activeWindow();
  if (!window) {
    initialDocument = path;
    if (app.isReady()) createDocumentWindow();
    return;
  }
  if (window.isMinimized()) window.restore();
  window.focus();
  window.webContents.send(IpcChannel.openRequest, path);
}

app.on('second-instance', (_event, argv) => {
  const path = documentArgument(argv);
  if (path) requestOpen(path);
  else activeWindow()?.focus();
});
// macOS gives files opened from the Finder with this event, also before the app is ready.
app.on('open-file', (event, path) => {
  event.preventDefault();
  if (app.isReady()) requestOpen(path);
  else {
    systemPaths.add(path);
    initialDocument = path;
  }
});

/** A file opened or saved: at the top of the recent list, ours and the system's. */
async function remember(contents: Electron.WebContents, path: string): Promise<void> {
  rememberPath(contents, path);
  app.addRecentDocument(path);
  await recent.add(path);
  refreshMenu();
}

/**
 * DOC-11: a file read for a page opens there, unless that page has unsaved changes: then it opens in a
 * new window, and the page hears that it went elsewhere. A document that opened joins the recent files.
 */
async function deliver(contents: Electron.WebContents, result: OpenResult): Promise<OpenResult> {
  if (result.status !== 'opened' && result.status !== 'guitarPro') return result;
  const target = isEdited(contents) ? createDocumentWindow(result).webContents : contents;
  if (result.status === 'opened') await remember(target, result.path);
  return target === contents ? result : { status: 'elsewhere' };
}

/** Reads a document for a page (see deliver); a recent file that cannot be read any more leaves the list. */
async function openFor(contents: Electron.WebContents, path: string): Promise<OpenResult> {
  const result = await readForPage(path);
  if (result.status === 'failed' && recent.has(path)) {
    await recent.remove(path);
    refreshMenu();
  }
  return deliver(contents, result);
}

function currentState(): SettingsState {
  const language = resolveLanguage(settings.language, app.getPreferredSystemLanguages());
  return { settings, language, noteNames: resolveNoteNames(settings.noteNames, language) };
}

function refreshMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      menuTemplate({
        t: translator.getFixedT(currentState().language),
        settings,
        isDevelopment: devServerUrl !== undefined,
        update: (patch) => void updateSettings(patch),
        send: sendMenuCommand,
        recent: recent.list(),
        openRecent: (path) => {
          activeWindow()?.webContents.send(IpcChannel.openRequest, path);
        },
        clearRecent: () => {
          void recent.clear().then(refreshMenu);
        },
      }),
    ),
  );
}

function sendMenuCommand(command: MenuCommand): void {
  if (command === 'newWindow') {
    createDocumentWindow();
    return;
  }
  activeWindow()?.webContents.send(IpcChannel.menuCommand, command);
}

const exportEnvironment = (): ExportEnvironment => ({
  printUrl,
  preloadPath,
  t: translator.getFixedT(currentState().language),
});

function ownerOf(event: IpcMainInvokeEvent): BrowserWindow | undefined {
  // Dialogs belong to the document window that asked; print windows have no dialogs.
  const id = BrowserWindow.fromWebContents(event.sender)?.id;
  return id === undefined ? undefined : documentWindows.get(id);
}

async function updateSettings(patch: SettingsPatch): Promise<SettingsState> {
  settings = {
    language: patch.language ?? settings.language,
    theme: patch.theme ?? settings.theme,
    noteNames: patch.noteNames ?? settings.noteNames,
  };
  nativeTheme.themeSource = settings.theme;
  const state = currentState();
  await translator.changeLanguage(state.language);
  refreshMenu();
  await saveSettings(app.getPath('userData'), settings);
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(IpcChannel.settingsChanged, state);
  return state;
}

/** Only our own page may call the main process. */
function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? '';
  if (!isTrustedSender(url, devServerUrl ?? APP_ORIGIN)) throw new Error(`Untrusted IPC sender: ${url}`);
}

function registerIpc(): void {
  ipcMain.handle(IpcChannel.getSettings, (event) => {
    assertTrustedSender(event);
    return currentState();
  });
  ipcMain.handle(IpcChannel.connectLayout, async (event) => {
    assertTrustedSender(event);
    await connectLayout(event.sender, { url: layoutUrl, preloadPath });
  });
  ipcMain.handle(IpcChannel.updateSettings, (event, raw: unknown) => {
    assertTrustedSender(event);
    return updateSettings(SettingsPatchSchema.parse(raw));
  });
  ipcMain.handle(IpcChannel.getPersonalShapes, (event) => {
    assertTrustedSender(event);
    return personalChords.list();
  });
  ipcMain.handle(IpcChannel.addPersonalShape, (event, raw: unknown) => {
    assertTrustedSender(event);
    return personalChords.add(raw);
  });
  ipcMain.handle(IpcChannel.removePersonalShape, (event, id: unknown) => {
    assertTrustedSender(event);
    return personalChords.remove(id);
  });
  ipcMain.handle(IpcChannel.openDocument, async (event, raw: unknown) => {
    assertTrustedSender(event);
    const kind = OpenKindSchema.optional().parse(raw);
    const result = await chooseAndRead(ownerOf(event), translator.getFixedT(currentState().language), kind);
    return deliver(event.sender, result);
  });
  ipcMain.handle(IpcChannel.takeInitialDocument, async (event) => {
    assertTrustedSender(event);
    const given = handedOver.get(event.sender);
    if (given) {
      handedOver.delete(event.sender);
      return given;
    }
    const path = initialDocument;
    initialDocument = undefined;
    if (!path) return null;
    return openFor(event.sender, path);
  });
  ipcMain.handle(IpcChannel.openPath, (event, raw: unknown) => {
    assertTrustedSender(event);
    const path = z.string().parse(raw);
    // The page never names a path of its own choosing (architecture § 3.2).
    if (!recent.has(path) && !systemPaths.has(path)) throw new Error('Path not offered to the page');
    return openFor(event.sender, path);
  });
  ipcMain.handle(IpcChannel.saveDocument, async (event, raw: unknown) => {
    assertTrustedSender(event);
    const result = await saveDocument(
      ownerOf(event),
      event.sender,
      SaveRequestSchema.parse(raw),
      translator.getFixedT(currentState().language),
    );
    const path = pathOf(event.sender);
    if (result.status === 'saved' && path) {
      await remember(event.sender, path);
      await recovery.clear(sessionOf(event.sender));
    }
    return result;
  });
  ipcMain.handle(IpcChannel.getRecovery, async (event) => {
    assertTrustedSender(event);
    // The copies of an earlier session are offered once, to the first window that asks.
    const entries = recoveryOffered ? [] : await recovery.entries();
    recoveryOffered = true;
    return { intervalMs: recoveryIntervalMs, entries };
  });
  ipcMain.handle(IpcChannel.restoreRecovery, async (event, raw: unknown) => {
    assertTrustedSender(event);
    const copy = await recovery.take(z.string().parse(raw), sessionOf(event.sender));
    if (!copy) return { status: 'gone' };
    if (copy.path) rememberPath(event.sender, copy.path);
    else forgetPath(event.sender);
    return { status: 'restored', name: copy.name, text: copy.text, hasFile: copy.path !== undefined };
  });
  ipcMain.handle(IpcChannel.discardRecovery, (event, raw: unknown) => {
    assertTrustedSender(event);
    return recovery.discard(z.string().parse(raw));
  });
  ipcMain.handle(IpcChannel.writeRecovery, (event, raw: unknown) => {
    assertTrustedSender(event);
    const copy = RecoveryCopySchema.parse(raw);
    return recovery.write(sessionOf(event.sender), {
      name: copy.name,
      path: copy.hasFile ? pathOf(event.sender) : undefined,
      text: copy.text,
    });
  });
  ipcMain.handle(IpcChannel.clearRecovery, (event) => {
    assertTrustedSender(event);
    return recovery.clear(sessionOf(event.sender));
  });
  ipcMain.handle(IpcChannel.getRecentFiles, (event) => {
    assertTrustedSender(event);
    return recent.list();
  });
  ipcMain.handle(IpcChannel.clearRecentFiles, async (event) => {
    assertTrustedSender(event);
    await recent.clear();
    refreshMenu();
    return recent.list();
  });
  ipcMain.handle(IpcChannel.setDocumentEdited, (event, raw: unknown) => {
    assertTrustedSender(event);
    setEdited(ownerOf(event), event.sender, z.boolean().parse(raw));
  });
  ipcMain.handle(IpcChannel.confirmDiscard, (event) => {
    assertTrustedSender(event);
    return confirmDiscard(ownerOf(event), translator.getFixedT(currentState().language));
  });
  ipcMain.handle(IpcChannel.closeWindow, (event) => {
    assertTrustedSender(event);
    ownerOf(event)?.close();
  });
  ipcMain.handle(IpcChannel.editText, (event, raw: unknown) => {
    assertTrustedSender(event);
    event.sender[z.enum(TEXT_EDITS).parse(raw)]();
  });
  ipcMain.handle(IpcChannel.exportPdf, (event, raw: unknown) => {
    assertTrustedSender(event);
    return exportPdf(ownerOf(event), PdfJobSchema.parse(raw), exportEnvironment());
  });
  ipcMain.handle(IpcChannel.exportCroppedPdf, (event, raw: unknown) => {
    assertTrustedSender(event);
    return exportCroppedPdf(ownerOf(event), CroppedPdfJobSchema.parse(raw), exportEnvironment());
  });
  ipcMain.handle(IpcChannel.savePng, (event, raw: unknown) => {
    assertTrustedSender(event);
    return savePng(ownerOf(event), PngJobSchema.parse(raw), exportEnvironment());
  });
  ipcMain.handle(IpcChannel.copyText, (event, raw: unknown) => {
    assertTrustedSender(event);
    return clipboard.writeText(ClipboardTextSchema.parse(raw));
  });
  ipcMain.handle(IpcChannel.copyImage, (event, raw: unknown) => {
    assertTrustedSender(event);
    const png = ImageSchema.parse(raw);
    return clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(png)], { type: 'image/png' }) })]);
  });
  ipcMain.handle(IpcChannel.printDocument, (event, raw: unknown) => {
    assertTrustedSender(event);
    // Under the tests the system dialog cannot be driven: the print is recorded instead.
    const record = isTestRun ? (print: RecordedPrint) => printLog.push(print) : undefined;
    return printDocument(PrintJobRequestSchema.parse(raw), exportEnvironment(), record);
  });
  ipcMain.handle(IpcChannel.getPrintJob, (event) => {
    assertTrustedSender(event);
    return printJobFor(event.sender);
  });
  ipcMain.handle(IpcChannel.printReady, (event) => {
    assertTrustedSender(event);
    printReadyFrom(event.sender);
  });
  ipcMain.handle(IpcChannel.isTestRun, (event) => {
    assertTrustedSender(event);
    return isTestRun;
  });
}

/** DOC-11: the windows that show a document, and the one used last. Print windows are not among them. */
const documentWindows = new Map<number, BrowserWindow>();
let lastActive: BrowserWindow | undefined;
/** A document read for a window that did not exist yet: its page takes it when it starts. */
const handedOver = new WeakMap<Electron.WebContents, OpenResult>();
let recoveryOffered = false;

/** The window that menu commands and the system's requests go to. */
function activeWindow(): BrowserWindow | undefined {
  const focused = BrowserWindow.getFocusedWindow();
  return (focused && documentWindows.get(focused.id)) ?? lastActive ?? [...documentWindows.values()].at(-1);
}

function createDocumentWindow(document?: OpenResult): BrowserWindow {
  // A new window comes a little lower and to the right of the active one, as in other editors.
  const from = activeWindow()?.getBounds();
  const window = new BrowserWindow({
    title: APP_NAME,
    width: from?.width ?? 1280,
    height: from?.height ?? 800,
    ...(from ? { x: from.x + 28, y: from.y + 28 } : {}),
    minWidth: 1024,
    minHeight: 700,
    // Under the tests the window may be larger than the screen (macOS clamps it otherwise).
    enableLargerThanScreen: isTestRun,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
      navigateOnDragDrop: false,
    },
  });
  // CI machines have screens of 1024 × 768, and the system shrinks a new window to fit: the right panel would
  // start closed (interface § 2.1). Under the tests every window starts at 1280 × 800, as on a normal screen.
  if (isTestRun && !from) window.setSize(1280, 800);
  if (document) handedOver.set(window.webContents, document);
  const id = window.id;
  documentWindows.set(id, window);
  lastActive = window;
  window.on('focus', () => {
    lastActive = window;
  });
  window.once('ready-to-show', () => {
    window.show();
  });
  // DOC-9: unsaved changes are never lost without asking.
  window.on('close', (event) => {
    if (!isEdited(window.webContents)) return;
    event.preventDefault();
    void confirmDiscard(window, translator.getFixedT(currentState().language)).then((choice) => {
      if (choice === 'save') window.webContents.send(IpcChannel.menuCommand, 'saveAndClose');
      if (choice === 'discard') {
        setEdited(window, window.webContents, false);
        window.close();
      }
    });
  });
  // A regular close: the recovery copy is no longer needed (the user saved or chose not to).
  const contents = window.webContents;
  window.on('closed', () => {
    clearing.add(recovery.end(sessionOf(contents)));
    documentWindows.delete(id);
    if (lastActive === window) lastActive = [...documentWindows.values()].at(-1);
  });
  void window.loadURL(rendererUrl);
  return window;
}

void app.whenReady().then(async () => {
  if (!isFirstInstance) return;
  const networkLog = hardenSessions(devServerUrl);
  if (isTestRun) Object.assign(globalThis, { __musicWriterNetworkLog: networkLog, __musicWriterPrintLog: printLog });
  if (!devServerUrl) serveRenderer(rendererRoot);

  settings = await loadSettings(app.getPath('userData'));
  personalChords = new PersonalChords(app.getPath('userData'));
  recovery = new Recovery(app.getPath('userData'));
  recent = new RecentFiles(app.getPath('userData'));
  // The copies of earlier sessions are read before this session's window writes its own.
  await Promise.all([recovery.load(), recent.load()]);
  nativeTheme.themeSource = settings.theme;
  translator = await createI18n(currentState().language);
  refreshMenu();
  registerIpc();
  createDocumentWindow();

  app.on('activate', () => {
    if (documentWindows.size === 0) createDocumentWindow();
  });
});

/** Recovery copies being deleted after a regular close: the app waits for them before it quits. */
const clearing = new Set<Promise<void>>();
app.on('will-quit', (event) => {
  if (clearing.size === 0) return;
  event.preventDefault();
  const pending = [...clearing];
  clearing.clear();
  void Promise.allSettled(pending).then(() => {
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
