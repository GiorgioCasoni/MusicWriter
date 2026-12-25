/**
 * Chromium prints pages on a grid of 1/75 inch (0.34 mm): it cannot make an A4 page of exactly
 * 210 × 297 mm. The PDF is printed on the nearest larger size, then each `/MediaBox` is rewritten to
 * the exact size (EXP-1). The drawing keeps its scale and place: only a sliver of
 * white margin goes. The new numbers take the same bytes as the old ones, so the cross-reference
 * offsets of the file stay valid.
 */

export const POINTS_PER_MM = 72 / 25.4;

/** Chromium's page grid, in inches. */
export const PRINT_GRID_INCHES = 1 / 75;

/** The page size to ask Chromium for: never smaller than the paper, so nothing is cut. */
export function printSizeInches(mm: number): number {
  const inches = mm / 25.4;
  return Math.ceil(inches / PRINT_GRID_INCHES - 1e-9) * PRINT_GRID_INCHES;
}

const MEDIA_BOX = /(\/MediaBox\s*\[\s*0\s+0\s+)([\d.]+)(\s+)([\d.]+)(\s*\])/g;

/** Writes `value` in exactly `length` characters, or returns undefined if it cannot. */
function fixedWidth(value: number, length: number): string | undefined {
  for (let decimals = 5; decimals >= 0; decimals -= 1) {
    const text = value.toFixed(decimals);
    if (text.length <= length) return text.padEnd(length, ' ');
  }
  return undefined;
}

/**
 * Sets every page's media box to `widthMm × heightMm`. Returns the same bytes when a box cannot be
 * rewritten in place (then the page keeps Chromium's size, at most 0.34 mm larger).
 */
export function exactMediaBox(pdf: Uint8Array, widthMm: number, heightMm: number): Uint8Array {
  // latin1 keeps one character per byte, so positions in the text are positions in the file.
  const text = Buffer.from(pdf).toString('latin1');
  const width = widthMm * POINTS_PER_MM;
  const height = heightMm * POINTS_PER_MM;
  const matches = [...text.matchAll(MEDIA_BOX)];
  if (matches.length === 0) return pdf;
  let result = '';
  let last = 0;
  for (const match of matches) {
    const [, before = '', oldWidth = '', gap = '', oldHeight = '', after = ''] = match;
    const newWidth = fixedWidth(width, oldWidth.length);
    const newHeight = fixedWidth(height, oldHeight.length);
    if (newWidth === undefined || newHeight === undefined) return pdf;
    result += text.slice(last, match.index) + before + newWidth + gap + newHeight + after;
    last = match.index + match[0].length;
  }
  result += text.slice(last);
  return new Uint8Array(Buffer.from(result, 'latin1'));
}
