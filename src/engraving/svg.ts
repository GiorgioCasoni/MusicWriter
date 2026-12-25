/** Small helpers to build the page SVG. Every length is in millimetres. */

export const SVG_NS = 'http://www.w3.org/2000/svg';
/** Text font of the printed page; the music font is Bravura (bundled, GEN-2). */
export const PAGE_FONT = 'Academico';
export const MUSIC_FONT = 'Bravura';

export interface TextStyle {
  size: number;
  weight?: 'normal' | 'bold';
  italic?: boolean;
}

/** Width of a text in millimetres, measured with the page fonts (engine § 5.6). */
export type MeasureText = (text: string, style: TextStyle) => number;

export function svgElement<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  name: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = doc.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

export function textElement(
  doc: Document,
  text: string,
  x: number,
  y: number,
  style: TextStyle,
  anchor: 'start' | 'middle' | 'end' = 'start',
): SVGTextElement {
  const node = svgElement(doc, 'text', {
    x: round(x),
    y: round(y),
    'font-family': PAGE_FONT,
    'font-size': round(style.size),
    'text-anchor': anchor,
    fill: 'black',
  });
  if (style.weight === 'bold') node.setAttribute('font-weight', 'bold');
  if (style.italic) node.setAttribute('font-style', 'italic');
  // Spaces are significant: lyrics are positioned segment by segment.
  // A presentation attribute, not `style`: the CSP refuses inline styles in the print window.
  node.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  node.textContent = text;
  return node;
}

/** Four decimals of a millimetre: shorter files, same drawing. */
export const round = (value: number): number => Math.round(value * 10_000) / 10_000;

/** A text measurer built on a canvas, with the same fonts as the SVG. */
export function canvasMeasurer(doc: Document): MeasureText {
  const context = doc.createElement('canvas').getContext('2d');
  if (!context) throw new Error('Canvas 2D context unavailable');
  // Fonts are measured at 100 px and scaled: small sizes would be rounded by the browser.
  const REFERENCE = 100;
  const cache = new Map<string, number>();
  return (text, style) => {
    const font = `${style.italic ? 'italic ' : ''}${style.weight === 'bold' ? 'bold ' : ''}${REFERENCE}px ${PAGE_FONT}`;
    const key = `${font}|${text}`;
    let width = cache.get(key);
    if (width === undefined) {
      context.font = font;
      width = context.measureText(text).width;
      cache.set(key, width);
    }
    return (width * style.size) / REFERENCE;
  };
}
