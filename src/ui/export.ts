/**
 * Builds and sends the export jobs: PDF through the print window, PNG made here (EXP-1…5), a cropped
 * selection as PNG or PDF (EXP-3, EXP-8), the clipboard (EXP-7) and the printer (EXP-6).
 */
import type { CropBox } from '../export/crop';
import { CROP_MARGIN_MM } from '../export/crop';
import type { EngravedDocument, EngravedPage } from '../engraving/types';
import { pageToPng, PNG_RESOLUTIONS, type PngResolution, pixelSize } from '../export/png';
import { croppedSvg, pageMarkup, standaloneSvg } from '../export/standalone-svg';
import type { ExportResult, PrintResult } from '../shared/ipc';
import { embeddablePageFonts } from './fonts';

export type ExportScope = 'all' | 'one' | 'selection';

export interface ExportChoice {
  format: 'pdf' | 'png';
  /** `undefined` = all pages. Ignored for a selection. */
  page: number | undefined;
  dpi: PngResolution;
  whiteBackground: boolean;
  /** A cropped selection: one PNG (EXP-3) or one PDF (EXP-8) per box. */
  crop?: readonly CropBox[];
}

/** A file name without characters that file systems refuse. */
export function suggestedName(name: string): string {
  const clean = name.replace(/[/\\:*?"<>|]+/g, '-').trim();
  return clean.length > 0 ? clean.slice(0, 200) : 'music';
}

const pageOf = (engraved: EngravedDocument, number: number): EngravedPage | undefined =>
  engraved.pages.find((p) => p.number === number);

/** A box of a page as PNG: the same drawing as the page, with a smaller view. */
export async function boxToPng(
  engraved: EngravedDocument,
  box: CropBox,
  dpi: number,
  whiteBackground: boolean,
): Promise<Uint8Array<ArrayBuffer>> {
  const page = pageOf(engraved, box.page);
  if (!page) throw new Error(`No page ${String(box.page)}`);
  const fonts = await embeddablePageFonts();
  return pageToPng(croppedSvg(page.svg, box), dpi, { fonts, whiteBackground });
}

export async function runExport(engraved: EngravedDocument, choice: ExportChoice, name: string): Promise<ExportResult> {
  const fileName = suggestedName(name);
  if (choice.crop && choice.format === 'pdf') {
    const boxes = choice.crop.flatMap((box) => {
      const page = pageOf(engraved, box.page);
      return page ? [{ widthMm: box.w, heightMm: box.h, svg: pageMarkup(croppedSvg(page.svg, box)) }] : [];
    });
    if (boxes.length === 0) return { status: 'canceled' };
    return window.api.exportCroppedPdf({ suggestedName: fileName, boxes });
  }
  if (choice.crop) {
    const files: Uint8Array<ArrayBuffer>[] = [];
    for (const box of choice.crop) files.push(await boxToPng(engraved, box, choice.dpi, choice.whiteBackground));
    if (files.length === 0) return { status: 'canceled' };
    return window.api.savePng({ suggestedName: fileName, files });
  }
  const pages = engraved.pages.filter((p) => choice.page === undefined || p.number === choice.page);
  const first = pages[0];
  if (!first) return { status: 'canceled' };
  if (choice.format === 'pdf') {
    return window.api.exportPdf({
      suggestedName: fileName,
      widthMm: first.widthMm,
      heightMm: first.heightMm,
      pages: pages.map((p) => pageMarkup(p.svg)),
    });
  }
  const fonts = await embeddablePageFonts();
  const files: Uint8Array<ArrayBuffer>[] = [];
  for (const page of pages) {
    files.push(await pageToPng(page.svg, choice.dpi, { fonts, whiteBackground: choice.whiteBackground }));
  }
  return window.api.savePng({ suggestedName: fileName, files });
}

/** Copy as image (EXP-7): the first box of the selection at 300 dpi on white. */
export const COPY_DPI = 300;
export async function copyAsImage(engraved: EngravedDocument, boxes: readonly CropBox[]) {
  const [box] = boxes;
  if (!box) return undefined;
  await window.api.copyImage(await boxToPng(engraved, box, COPY_DPI, true));
  return { width: pixelSize(box.w, COPY_DPI), height: pixelSize(box.h, COPY_DPI), pages: boxes.length };
}

/** File › Print (EXP-6): every page, through the system dialog. */
export function printPages(engraved: EngravedDocument): Promise<PrintResult> {
  const first = engraved.pages[0];
  if (!first) return Promise.resolve({ status: 'canceled' });
  return window.api.printDocument({
    widthMm: first.widthMm,
    heightMm: first.heightMm,
    pages: engraved.pages.map((p) => pageMarkup(p.svg)),
  });
}

/** A picture of a box for the preview of the export window. Revoke the URL when it is replaced. */
export async function previewUrl(engraved: EngravedDocument, box: CropBox, whiteBackground: boolean): Promise<string> {
  const page = pageOf(engraved, box.page);
  if (!page) return '';
  const fonts = await embeddablePageFonts();
  const markup = standaloneSvg(croppedSvg(page.svg, box), { fonts, whiteBackground });
  return URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
}

/** The last choices of the export window, kept between sessions (interface § 2.8). */
export interface RememberedExport {
  format: 'pdf' | 'png';
  scope: ExportScope;
  dpi: PngResolution;
  whiteBackground: boolean;
  marginMm: number;
}

const STORE_KEY = 'music-writer.export';
const DEFAULTS: RememberedExport = {
  format: 'pdf',
  scope: 'all',
  dpi: 300,
  whiteBackground: true,
  marginMm: CROP_MARGIN_MM.default,
};

export function rememberedExport(): RememberedExport {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Partial<Record<keyof RememberedExport, unknown>>;
    const margin = Number(raw.marginMm);
    return {
      format: raw.format === 'png' ? 'png' : raw.format === 'pdf' ? 'pdf' : DEFAULTS.format,
      scope: raw.scope === 'one' || raw.scope === 'selection' ? raw.scope : 'all',
      dpi: (PNG_RESOLUTIONS as readonly unknown[]).includes(raw.dpi) ? (raw.dpi as PngResolution) : DEFAULTS.dpi,
      whiteBackground: typeof raw.whiteBackground === 'boolean' ? raw.whiteBackground : DEFAULTS.whiteBackground,
      marginMm:
        Number.isFinite(margin) && margin >= CROP_MARGIN_MM.min && margin <= CROP_MARGIN_MM.max
          ? margin
          : DEFAULTS.marginMm,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function rememberExport(choice: RememberedExport): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(choice));
}
