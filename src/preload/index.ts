import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  IpcChannel,
  LAYOUT_LOST_MESSAGE,
  LAYOUT_PORT_MESSAGE,
  type MenuCommand,
  type RendererApi,
} from '../shared/ipc';
import type { SettingsState } from '../shared/settings';

/** Subscribes to a channel; the returned function unsubscribes. The main process sends only the declared type. */
function listen(channel: string, listener: (value: unknown) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: unknown): void => {
    listener(value);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

// Named functions only: the renderer never receives `ipcRenderer` (architecture § 3.2).
const api: RendererApi = {
  getSettings: () => ipcRenderer.invoke(IpcChannel.getSettings) as Promise<SettingsState>,
  updateSettings: (patch) => ipcRenderer.invoke(IpcChannel.updateSettings, patch) as Promise<SettingsState>,
  onSettingsChanged: (listener) =>
    listen(IpcChannel.settingsChanged, (state) => {
      listener(state as SettingsState);
    }),
  openDocument: (kind) => ipcRenderer.invoke(IpcChannel.openDocument, kind) as ReturnType<RendererApi['openDocument']>,
  takeInitialDocument: () =>
    ipcRenderer.invoke(IpcChannel.takeInitialDocument) as ReturnType<RendererApi['takeInitialDocument']>,
  exportPdf: (job) => ipcRenderer.invoke(IpcChannel.exportPdf, job) as ReturnType<RendererApi['exportPdf']>,
  exportCroppedPdf: (job) =>
    ipcRenderer.invoke(IpcChannel.exportCroppedPdf, job) as ReturnType<RendererApi['exportCroppedPdf']>,
  savePng: (job) => ipcRenderer.invoke(IpcChannel.savePng, job) as ReturnType<RendererApi['savePng']>,
  copyImage: (png) => ipcRenderer.invoke(IpcChannel.copyImage, png) as ReturnType<RendererApi['copyImage']>,
  copyText: (text) => ipcRenderer.invoke(IpcChannel.copyText, text) as ReturnType<RendererApi['copyText']>,
  printDocument: (job) => ipcRenderer.invoke(IpcChannel.printDocument, job) as ReturnType<RendererApi['printDocument']>,
  onMenuCommand: (listener) =>
    listen(IpcChannel.menuCommand, (command) => {
      listener(command as MenuCommand);
    }),
  getPrintJob: () => ipcRenderer.invoke(IpcChannel.getPrintJob) as ReturnType<RendererApi['getPrintJob']>,
  printReady: () => ipcRenderer.invoke(IpcChannel.printReady) as Promise<void>,
  isTestRun: () => ipcRenderer.invoke(IpcChannel.isTestRun) as Promise<boolean>,
  connectLayout: () => ipcRenderer.invoke(IpcChannel.connectLayout) as Promise<void>,
  saveDocument: (request) =>
    ipcRenderer.invoke(IpcChannel.saveDocument, request) as ReturnType<RendererApi['saveDocument']>,
  setDocumentEdited: (edited) => ipcRenderer.invoke(IpcChannel.setDocumentEdited, edited) as Promise<void>,
  confirmDiscard: () => ipcRenderer.invoke(IpcChannel.confirmDiscard) as ReturnType<RendererApi['confirmDiscard']>,
  closeWindow: () => ipcRenderer.invoke(IpcChannel.closeWindow) as Promise<void>,
  editText: (edit) => ipcRenderer.invoke(IpcChannel.editText, edit) as Promise<void>,
  getPersonalShapes: () =>
    ipcRenderer.invoke(IpcChannel.getPersonalShapes) as ReturnType<RendererApi['getPersonalShapes']>,
  addPersonalShape: (shape) =>
    ipcRenderer.invoke(IpcChannel.addPersonalShape, shape) as ReturnType<RendererApi['addPersonalShape']>,
  removePersonalShape: (id) =>
    ipcRenderer.invoke(IpcChannel.removePersonalShape, id) as ReturnType<RendererApi['removePersonalShape']>,
  getRecovery: () => ipcRenderer.invoke(IpcChannel.getRecovery) as ReturnType<RendererApi['getRecovery']>,
  restoreRecovery: (id) =>
    ipcRenderer.invoke(IpcChannel.restoreRecovery, id) as ReturnType<RendererApi['restoreRecovery']>,
  discardRecovery: (id) => ipcRenderer.invoke(IpcChannel.discardRecovery, id) as Promise<void>,
  writeRecovery: (copy) => ipcRenderer.invoke(IpcChannel.writeRecovery, copy) as Promise<void>,
  clearRecovery: () => ipcRenderer.invoke(IpcChannel.clearRecovery) as Promise<void>,
  getRecentFiles: () => ipcRenderer.invoke(IpcChannel.getRecentFiles) as ReturnType<RendererApi['getRecentFiles']>,
  clearRecentFiles: () =>
    ipcRenderer.invoke(IpcChannel.clearRecentFiles) as ReturnType<RendererApi['clearRecentFiles']>,
  openPath: (path) => ipcRenderer.invoke(IpcChannel.openPath, path) as ReturnType<RendererApi['openPath']>,
  onOpenRequest: (listener) =>
    listen(IpcChannel.openRequest, (path) => {
      listener(path as string);
    }),
};

contextBridge.exposeInMainWorld('api', api);

// A port to the layout view cannot cross the context bridge: it goes to the page as a message.
ipcRenderer.on(IpcChannel.layoutPort, (event) => {
  // The preload is typed without the DOM: `postMessage` is the window's.
  const page = globalThis as unknown as { postMessage: (message: string, origin: string, ports: unknown[]) => void };
  page.postMessage(LAYOUT_PORT_MESSAGE, '*', event.ports);
});
ipcRenderer.on(IpcChannel.layoutLost, () => {
  const page = globalThis as unknown as { postMessage: (message: string, origin: string) => void };
  page.postMessage(LAYOUT_LOST_MESSAGE, '*');
});
