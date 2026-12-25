// Draws build/icon.svg with the Bravura font and writes build/icon.png (1024 px), from which
// electron-builder makes the Windows, macOS and Linux icons. Run with
// `npm run icon`; it starts Electron through Playwright, which the tests already use.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron } from '@playwright/test';

const svg = readFileSync('build/icon.svg', 'utf8');
const font = readFileSync('node_modules/@vexflow-fonts/bravura/bravura.woff2').toString('base64');
// The SVG becomes an image with the font inside it, drawn on a canvas of exactly 1024 px: the
// screen's scale factor plays no part.
const style = `<style>@font-face { font-family: Bravura; src: url(data:font/woff2;base64,${font}) format('woff2'); }</style>`;
const withFont = svg.replace(/(<svg[^>]*>)/, `$1${style}`);
const draw = `(async () => {
  const image = new Image();
  image.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(withFont).toString('base64'))};
  await image.decode();
  // An image loads its fonts a moment later: draw twice, the second time with Bravura ready.
  await new Promise((r) => setTimeout(r, 300));
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  canvas.getContext('2d').drawImage(image, 0, 0, 1024, 1024);
  return canvas.toDataURL('image/png').split(',')[1];
})()`;

const app = await _electron.launch({ args: [resolve('scripts/make-icon-main.mjs')] });
try {
  const base64 = await app.evaluate(async ({ BrowserWindow }, script) => {
    const window = new BrowserWindow({ show: false });
    await window.loadURL('about:blank');
    const result = (await window.webContents.executeJavaScript(script)) as string;
    window.destroy();
    return result;
  }, draw);
  writeFileSync('build/icon.png', Buffer.from(base64, 'base64'));
  console.log(`Wrote build/icon.png from ${pathToFileURL(resolve('build/icon.svg')).href}.`);
} finally {
  await app.close();
}
