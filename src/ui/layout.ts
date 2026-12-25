/**
 * The layout view (architecture § 3.5, measure 4): a page that is never shown, one per
 * window. It lays out the blocks the window asks for, so that VexFlow does not hold the window's
 * thread. It talks only through the message port the main process gives it; it has no other job.
 */
import { layOutBlocks, type LayoutRequest } from '../engraving/remote';
import { LAYOUT_PORT_MESSAGE } from '../shared/ipc';
import { loadPageFonts } from './fonts';
import './layout.css';

const fontsReady = loadPageFonts();
/** Unique to this view, also after it is made again: see `toWire`. */
const ID_PREFIX = `view-${crypto.randomUUID().slice(0, 8)}-`;

function serve(port: MessagePort): void {
  port.onmessage = (event: MessageEvent<LayoutRequest>) => {
    const request = event.data;
    void fontsReady.then(() => {
      const host = document.getElementById('engrave-host');
      try {
        if (!host) throw new Error('Missing #engrave-host element');
        port.postMessage(layOutBlocks(request, host, ID_PREFIX));
      } catch {
        // Nothing laid out: the window lays out everything itself.
        port.postMessage({ id: request.id, blocks: [] });
      }
    });
  };
}

// The preload passes the port on from the main process; a new port replaces the old one.
window.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (event.source === window && event.data === LAYOUT_PORT_MESSAGE && port) serve(port);
});
