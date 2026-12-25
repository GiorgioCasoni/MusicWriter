/**
 * The window's side of the layout view: asks the main process for a port, sends the
 * blocks to lay out and waits for their slices. Anything that goes wrong gives undefined, and the
 * window lays out on its own thread as before.
 */
import type { MusicDocument } from '../../core/model/schema';
import type { LayoutRequest, LayoutResponse } from '../../engraving/remote';
import { LAYOUT_LOST_MESSAGE, LAYOUT_PORT_MESSAGE } from '../../shared/ipc';

/** How long the view may take before it counts as lost: a long score with a slow CPU takes tens of seconds. */
const ANSWER_TIMEOUT_MS = 120_000;
const CONNECT_TIMEOUT_MS = 10_000;

export interface RemoteLayout {
  layOut(doc: MusicDocument, blockIds: string[]): Promise<LayoutResponse | undefined>;
}

export class LayoutClient implements RemoteLayout {
  private port: MessagePort | undefined;
  private connecting: Promise<MessagePort | undefined> | undefined;
  private arrived: ((port: MessagePort) => void) | undefined;
  private next = 1;
  private readonly waiting = new Map<number, (response: LayoutResponse | undefined) => void>();

  constructor(private readonly connect: () => Promise<void>) {
    window.addEventListener('message', (event) => {
      const port = event.ports[0];
      if (event.source !== window) return;
      if (event.data === LAYOUT_PORT_MESSAGE && port) this.attach(port);
      // The view crashed: what it was doing is lost, and the next request makes a new one.
      else if (event.data === LAYOUT_LOST_MESSAGE) this.drop();
    });
  }

  async layOut(doc: MusicDocument, blockIds: string[]): Promise<LayoutResponse | undefined> {
    const port = await this.ready();
    if (!port) return undefined;
    const id = this.next++;
    const request: LayoutRequest = { id, doc, blockIds };
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.waiting.delete(id)) return;
        resolve(undefined);
        // The view did not answer: the next request makes it again.
        this.drop();
      }, ANSWER_TIMEOUT_MS);
      this.waiting.set(id, (response) => {
        clearTimeout(timer);
        resolve(response);
      });
      try {
        port.postMessage(request);
      } catch {
        this.waiting.delete(id);
        clearTimeout(timer);
        resolve(undefined);
      }
    });
  }

  private ready(): Promise<MessagePort | undefined> {
    if (this.port) return Promise.resolve(this.port);
    this.connecting ??= new Promise<MessagePort | undefined>((resolve) => {
      const timer = setTimeout(() => {
        this.arrived = undefined;
        resolve(undefined);
      }, CONNECT_TIMEOUT_MS);
      this.arrived = (port) => {
        clearTimeout(timer);
        resolve(port);
      };
      this.connect().catch(() => {
        clearTimeout(timer);
        this.arrived = undefined;
        resolve(undefined);
      });
    }).finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }

  private attach(port: MessagePort): void {
    this.drop();
    this.port = port;
    port.onmessage = (event: MessageEvent<LayoutResponse>) => {
      const answer = this.waiting.get(event.data.id);
      this.waiting.delete(event.data.id);
      answer?.(event.data);
    };
    this.arrived?.(port);
    this.arrived = undefined;
  }

  private drop(): void {
    this.port?.close();
    this.port = undefined;
    for (const answer of this.waiting.values()) answer(undefined);
    this.waiting.clear();
  }
}
