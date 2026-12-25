/**
 * A page SVG that stands alone: the fonts are embedded as `data:` URLs (engine § 5.7), so an image
 * made from it never falls back to system fonts.
 */
import { SVG_NS } from '../engraving/svg';

export interface EmbeddedFont {
  family: string;
  weight: 'normal' | 'bold';
  /** `data:font/woff2;base64,…` */
  dataUrl: string;
}

export interface StandaloneOptions {
  fonts: readonly EmbeddedFont[];
  /** Paints the paper white; otherwise the background stays transparent (EXP-4). */
  whiteBackground: boolean;
}

export function standaloneSvg(page: SVGSVGElement, options: StandaloneOptions): string {
  const copy = page.cloneNode(true) as SVGSVGElement;
  const dom = page.ownerDocument;
  const style = dom.createElementNS(SVG_NS, 'style');
  style.textContent = options.fonts
    .map((f) => `@font-face{font-family:${f.family};font-weight:${f.weight};src:url(${f.dataUrl}) format('woff2')}`)
    .join('');
  copy.insertBefore(style, copy.firstChild);
  if (options.whiteBackground) {
    const viewBox = page.viewBox.baseVal;
    const paper = dom.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of Object.entries({
      x: viewBox.x,
      y: viewBox.y,
      width: viewBox.width,
      height: viewBox.height,
      fill: 'white',
    })) {
      paper.setAttribute(k, String(v));
    }
    copy.insertBefore(paper, style.nextSibling);
  }
  return new XMLSerializer().serializeToString(copy);
}

/** Markup of a page for the print window, without embedded fonts: that window loads them itself. */
export function pageMarkup(page: SVGSVGElement): string {
  return new XMLSerializer().serializeToString(page);
}

/** A copy of a page that shows only a box of it (EXP-3): the same drawing, a smaller view. */
export function croppedSvg(page: SVGSVGElement, box: { x: number; y: number; w: number; h: number }): SVGSVGElement {
  const copy = page.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('viewBox', `${String(box.x)} ${String(box.y)} ${String(box.w)} ${String(box.h)}`);
  copy.setAttribute('width', `${String(box.w)}mm`);
  copy.setAttribute('height', `${String(box.h)}mm`);
  return copy;
}
