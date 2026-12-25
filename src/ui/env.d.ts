import type { RendererApi } from '../shared/ipc';

declare global {
  interface Window {
    /** Exposed by the preload script; the only bridge to the main process. */
    readonly api: RendererApi;
  }
}
