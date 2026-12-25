import type { EngravedPage } from '../../engraving/types';
import { useEditor } from '../editor/store';
import { orderedText } from './editing';
import { textCaretBox, textRowsOnPage } from './geometry';

const ACCENT = '#1f5fbf';

/** Caret and selection of a free text block on this page (no export sees them). */
export function TextMarks({ page }: { page: EngravedPage }) {
  const caret = useEditor((s) => s.textCaret);
  useEditor((s) => s.doc);
  if (!caret) return null;
  const box = textCaretBox({ pages: [page] }, caret.blockId, caret.focus);
  const [from, to] = orderedText(caret);
  const selected =
    from === to
      ? []
      : textRowsOnPage(page, caret.blockId).flatMap((row) => {
          const inside = row.region.carets.filter((c) => c.at >= from && c.at <= to);
          const a = inside[0];
          const b = inside[inside.length - 1];
          if (!a || !b || row.region.end < from || row.region.start > to) return [];
          return [
            {
              key: row.region.start,
              x: row.ox + a.x,
              y: row.oy + row.region.textTop,
              w: b.x - a.x,
              h: row.region.textHeight,
            },
          ];
        });
  if (!box && selected.length === 0) return null;
  return (
    <svg
      className="page-overlay"
      viewBox={`0 0 ${String(page.widthMm)} ${String(page.heightMm)}`}
      aria-hidden="true"
      data-testid="text-marks"
    >
      {selected.map((r) => (
        <rect key={r.key} x={r.x} y={r.y} width={Math.max(r.w, 0.8)} height={r.h} fill={ACCENT} fillOpacity={0.2} />
      ))}
      {box && (
        <line
          data-testid="text-caret"
          x1={box.x}
          x2={box.x}
          y1={box.y + box.h * 0.12}
          y2={box.y + box.h * 0.88}
          stroke={ACCENT}
          strokeWidth={0.3}
        />
      )}
    </svg>
  );
}
