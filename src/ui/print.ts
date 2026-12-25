/**
 * Hidden print window (architecture § 3.7): receives the page SVGs, loads the page fonts, and tells
 * the main process when Chromium can print. Nothing else runs here.
 */
import { loadPageFonts } from './fonts';
import './print.css';

const SVG_TYPE = 'image/svg+xml';

async function start(): Promise<void> {
  const [job] = await Promise.all([window.api.getPrintJob(), loadPageFonts()]);
  const parser = new DOMParser();
  for (const markup of job.pages) {
    const parsed = parser.parseFromString(markup, SVG_TYPE).documentElement;
    if (!(parsed instanceof SVGSVGElement)) throw new Error('A page is not an SVG document');
    const page = document.importNode(parsed, true);
    // Exact paper size: one SVG fills one sheet.
    page.setAttribute('width', `${job.widthMm}mm`);
    page.setAttribute('height', `${job.heightMm}mm`);
    page.classList.add('print-page');
    document.body.append(page);
  }
  await document.fonts.ready;
  await window.api.printReady();
}

void start();
