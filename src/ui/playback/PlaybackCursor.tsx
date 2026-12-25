import { useEffect, useMemo, useRef } from 'react';
import { onsetX } from '../../engraving/hit/hit-map';
import type { EngravedPage, StaffRegion } from '../../engraving/types';
import { type CursorAt, usePlayback } from './playback';

const ACCENT = '#1f5fbf';
/** The cursor reaches a little above and below the staves of its system. */
const OVERHANG_MM = 2;

/** Where the line goes on this page, if the cursor is on it. */
function cursorLine(page: EngravedPage, cursor: CursorAt | null): { x: number; y1: number; y2: number } | undefined {
  if (!cursor) return undefined;
  for (const { slice, x, y } of page.slices) {
    if (slice.blockId !== cursor.blockId) continue;
    const staves = slice.hits.filter(
      (h): h is StaffRegion => h.kind === 'staff' && h.measureIndex === cursor.measureIndex,
    );
    const first = staves[0];
    if (!first) continue;
    const top = Math.min(...staves.map((s) => s.bounds.y));
    const bottom = Math.max(...staves.map((s) => s.bounds.y + s.bounds.h));
    return {
      x: x + onsetX(first, cursor.onset),
      y1: y + top - OVERHANG_MM,
      y2: y + bottom + OVERHANG_MM,
    };
  }
  return undefined;
}

/**
 * PLY-2: a vertical line in the accent colour, as tall as the system, on the moment that is heard. It is part
 * of the overlay (inside its SVG: a layer of its own, made at the first note, held up the page for a moment),
 * so no export sees it (EXP-5). The page scrolls to keep it in view.
 */
export function PlaybackCursor({ page }: { page: EngravedPage }) {
  const cursor = usePlayback((s) => s.cursor);
  const ref = useRef<SVGLineElement>(null);
  const line = useMemo(() => cursorLine(page, cursor), [cursor, page]);

  // Auto-scroll: when the cursor leaves the view, or comes near its bottom, its system moves to the top third.
  useEffect(() => {
    const element = ref.current;
    const view = element?.closest('main');
    if (!element || !view) return;
    const box = element.getBoundingClientRect();
    const area = view.getBoundingClientRect();
    const margin = area.height * 0.15;
    if (box.top < area.top || box.bottom > area.bottom - margin) {
      view.scrollTop += box.top - area.top - area.height / 3;
    }
    if (box.left < area.left || box.right > area.right) view.scrollLeft += box.left - area.left - area.width / 3;
  }, [line]);

  if (!line) return null;
  return (
    <line
      ref={ref}
      data-testid="playback-cursor"
      data-measure={cursor?.measureIndex}
      x1={line.x}
      x2={line.x}
      y1={line.y1}
      y2={line.y2}
      stroke={ACCENT}
      strokeWidth={0.5}
      strokeOpacity={0.85}
    />
  );
}
