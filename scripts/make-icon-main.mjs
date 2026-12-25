// An empty Electron app for scripts/make-icon.ts: the script opens its own window.
import { app } from 'electron';

app.on('window-all-closed', () => {});
