/**
 * One layout view per window (architecture § 3.5, measure 4): a page that is never shown,
 * where the window's full layouts run so that its own thread stays free. The two talk through a
 * MessageChannel; the main process only makes the view and hands out the ports.
 */
import { MessageChannelMain, type WebContents, WebContentsView } from 'electron';
import { IpcChannel } from '../shared/ipc';

interface LayoutView {
  view: WebContentsView;
  loaded: Promise<void>;
}

const views = new Map<number, LayoutView>();

const usable = (entry: LayoutView | undefined): boolean =>
  entry !== undefined && !entry.view.webContents.isDestroyed() && !entry.view.webContents.isCrashed();

/** Makes the view of `owner` if it has none (or it crashed), then gives both a new port. */
export async function connectLayout(owner: WebContents, env: { url: string; preloadPath: string }): Promise<void> {
  let entry = views.get(owner.id);
  if (!usable(entry)) {
    if (entry && !entry.view.webContents.isDestroyed()) entry.view.webContents.close();
    const view = new WebContentsView({
      webPreferences: {
        preload: env.preloadPath,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        webviewTag: false,
        spellcheck: false,
        // Never shown: without this Chromium would slow its timers and its work.
        backgroundThrottling: false,
      },
    });
    const created: LayoutView = { view, loaded: view.webContents.loadURL(env.url) };
    entry = created;
    views.set(owner.id, created);
    // A crash would leave the window waiting for answers that never come. The crashed page is closed with
    // the window: closing it here, inside its own event, keeps the app from quitting.
    view.webContents.on('render-process-gone', () => {
      if (views.get(owner.id) === created) views.delete(owner.id);
      if (!owner.isDestroyed()) owner.send(IpcChannel.layoutLost);
    });
    owner.once('destroyed', () => {
      if (views.get(owner.id) === created) views.delete(owner.id);
      if (!view.webContents.isDestroyed()) view.webContents.close();
    });
  }
  if (!entry) return;
  await entry.loaded;
  if (owner.isDestroyed() || entry.view.webContents.isDestroyed()) return;
  const { port1, port2 } = new MessageChannelMain();
  entry.view.webContents.postMessage(IpcChannel.layoutPort, null, [port2]);
  owner.postMessage(IpcChannel.layoutPort, null, [port1]);
}
