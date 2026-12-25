/** Zoom of the page view (DOC-5): 25% to 400%, fit width, fit page. Pure. */

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;
/** Steps of the zoom menu and of zoom in / zoom out. */
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
/** CSS pixels per millimetre at 100%: the page has its real size on a 96 dpi screen. */
export const PX_PER_MM = 96 / 25.4;

export type Zoom = { kind: 'fixed'; value: number } | { kind: 'fitWidth' } | { kind: 'fitPage' };

export const clampZoom = (value: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));

export interface Viewport {
  width: number;
  height: number;
}

/** Room around the pages inside the view, in CSS pixels. */
export const VIEW_PADDING = 24;

/** The zoom factor actually used: fits are computed on the first page, then clamped to 25–400%. */
export function zoomFactor(zoom: Zoom, viewport: Viewport, page: { widthMm: number; heightMm: number }): number {
  if (zoom.kind === 'fixed') return clampZoom(zoom.value);
  const width = Math.max(1, viewport.width - 2 * VIEW_PADDING) / (page.widthMm * PX_PER_MM);
  if (zoom.kind === 'fitWidth') return clampZoom(width);
  const height = Math.max(1, viewport.height - 2 * VIEW_PADDING) / (page.heightMm * PX_PER_MM);
  return clampZoom(Math.min(width, height));
}

/** Next step above the current factor. */
export function zoomIn(current: number): number {
  return ZOOM_STEPS.find((step) => step > current + 1e-6) ?? ZOOM_MAX;
}

export function zoomOut(current: number): number {
  return [...ZOOM_STEPS].reverse().find((step) => step < current - 1e-6) ?? ZOOM_MIN;
}

/** Ctrl + wheel: a smooth factor, 10% per notch. */
export function wheelZoom(current: number, deltaY: number): number {
  const notches = Math.max(-5, Math.min(5, deltaY / 100));
  return clampZoom(current * 1.1 ** -notches);
}
