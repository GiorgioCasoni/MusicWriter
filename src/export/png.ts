/**
 * Whole pages as PNG (EXP-2, EXP-4): the standalone SVG drawn on a canvas at the chosen resolution,
 * with the density written in the file (architecture § 3.7).
 */
import { withDensity } from './png-chunks';
import { type StandaloneOptions, standaloneSvg } from './standalone-svg';

export const PNG_RESOLUTIONS = [150, 300, 600] as const;
export type PngResolution = (typeof PNG_RESOLUTIONS)[number];

/** Beyond this many pixels on a side the user is warned and offered a lower resolution. */
export const MAX_PNG_SIDE = 16_000;

export const pixelSize = (mm: number, dpi: number): number => Math.round((mm / 25.4) * dpi);

export class PngTooLargeError extends Error {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    super(`PNG of ${width} × ${height} pixels is too large`);
  }
}

async function loadImage(markup: string, dom: Document): Promise<HTMLImageElement> {
  const blob = new Blob([markup], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  try {
    const image = new (dom.defaultView ?? window).Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const nextFrame = (dom: Document): Promise<void> =>
  new Promise((resolve) =>
    (dom.defaultView ?? window).requestAnimationFrame(() => {
      resolve();
    }),
  );

/**
 * Embedded fonts can arrive a moment after `decode()` (engine § 5.7). Instead of a fixed wait the image
 * is drawn until two consecutive drawings give the same pixels.
 */
async function drawStable(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  options: StandaloneOptions,
  dom: Document,
): Promise<void> {
  const { width, height } = context.canvas;
  const paint = (): void => {
    context.clearRect(0, 0, width, height);
    if (options.whiteBackground) {
      context.fillStyle = 'white';
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(image, 0, 0, width, height);
  };
  /** A sample of the pixels: a fixed stride, so that a large page costs little. */
  const sample = (): number[] => {
    const data = context.getImageData(0, 0, width, height).data;
    const stride = Math.max(4, Math.floor(data.length / 200_000) * 4 + 4);
    const values: number[] = [];
    for (let i = 3; i < data.length; i += stride) values.push(data[i] ?? 0);
    return values;
  };
  paint();
  let previous = sample();
  for (let attempt = 0; attempt < 20; attempt++) {
    await nextFrame(dom);
    paint();
    const current = sample();
    if (current.every((value, i) => value === previous[i])) return;
    previous = current;
  }
}

export async function pageToPng(
  page: SVGSVGElement,
  dpi: number,
  options: StandaloneOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const dom = page.ownerDocument;
  const viewBox = page.viewBox.baseVal;
  const width = pixelSize(viewBox.width, dpi);
  const height = pixelSize(viewBox.height, dpi);
  if (width > MAX_PNG_SIDE || height > MAX_PNG_SIDE) throw new PngTooLargeError(width, height);
  const image = await loadImage(standaloneSvg(page, options), dom);
  const canvas = dom.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D context unavailable');
  await drawStable(context, image, options, dom);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('PNG encoding failed'));
    }, 'image/png');
  });
  return withDensity(new Uint8Array(await blob.arrayBuffer()), dpi);
}
