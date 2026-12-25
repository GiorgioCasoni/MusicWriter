/** What follows the pointer over the pages: kept apart from the editor so that a move re-renders only the overlay. */
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { Ghost } from './ghost';

export interface AreaRect {
  page: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PointerState {
  ghost: Ghost | null;
  /** The note just written, shown until the pages catch up (architecture § 3.5, measure 2). */
  confirmed: Ghost | null;
  /** The rectangle of an area selection being dragged. */
  area: AreaRect | null;
}

export const pointerStore = createStore<PointerState>()(() => ({ ghost: null, confirmed: null, area: null }));

export function usePointer<T>(selector: (state: PointerState) => T): T {
  return useStore(pointerStore, selector);
}
