import { app, type Session, session as electronSession } from 'electron';
import { APP_SCHEME } from '../shared/app';
import { DEVELOPMENT_CSP } from './protocol';

/** Local schemes that never leave the machine. */
const LOCAL_SCHEMES = new Set([`${APP_SCHEME}:`, 'data:', 'blob:', 'devtools:']);

/** Requests seen by the guard. Exposed to end-to-end tests only (GEN-2). */
export interface NetworkLog {
  allowed: string[];
  blocked: string[];
}

/**
 * Hardens every session: no remote requests (GEN-2), no permissions, no spellchecker
 * (it downloads dictionaries on Windows and Linux). `devOrigin` is the local Vite server, if any.
 */
export function hardenSessions(devOrigin: string | undefined): NetworkLog {
  const log: NetworkLog = { allowed: [], blocked: [] };
  const dev = devOrigin ? new URL(devOrigin) : undefined;

  const isAllowed = (raw: string): boolean => {
    const url = new URL(raw);
    if (LOCAL_SCHEMES.has(url.protocol)) return true;
    // The dev server and its hot-reload websocket run on localhost.
    return dev !== undefined && url.host === dev.host && ['http:', 'ws:'].includes(url.protocol);
  };

  const harden = (session: Session): void => {
    session.setSpellCheckerEnabled(false);
    session.setPermissionRequestHandler((_contents, _permission, callback) => {
      callback(false);
    });
    session.setPermissionCheckHandler(() => false);
    session.webRequest.onBeforeRequest((details, callback) => {
      if (isAllowed(details.url)) {
        log.allowed.push(details.url);
        callback({});
      } else {
        log.blocked.push(details.url);
        console.warn(`Blocked network request: ${details.url}`);
        callback({ cancel: true });
      }
    });
    if (dev) {
      session.webRequest.onHeadersReceived((details, callback) => {
        const headers = { ...details.responseHeaders, 'Content-Security-Policy': [DEVELOPMENT_CSP] };
        callback({ responseHeaders: headers });
      });
    }
  };

  harden(electronSession.defaultSession);
  app.on('session-created', harden);
  return log;
}

/** No navigation away from the app, no new windows, no webviews (architecture § 3.2). */
export function lockDownWebContents(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (url !== contents.getURL()) event.preventDefault();
    });
    contents.on('will-redirect', (event) => {
      event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });
}
