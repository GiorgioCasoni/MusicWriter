import type { ShapeDraft } from '../../core/chords/library';
import { drawShape } from '../../engraving/blocks/diagrams';
import type { DiagramSize, Primitive } from '../../engraving/diagrams/primitives';
import { PAGE_FONT } from '../../engraving/svg';

/** The same drawing as on the page (engine § 5.5), as React SVG: for the dialog and its proposals. */
export function ShapeView({
  shape,
  size = 'small',
  scale = 4,
  showFingers = false,
}: {
  shape: ShapeDraft;
  size?: DiagramSize;
  /** Screen pixels per millimetre. */
  scale?: number;
  showFingers?: boolean;
}) {
  const drawing = drawShape(
    { ...shape, id: 'preview' },
    {
      size,
      orientation: 'vertical',
      showFingers,
    },
  );
  return (
    <svg
      width={drawing.width * scale}
      height={drawing.height * scale}
      viewBox={`0 0 ${String(drawing.width)} ${String(drawing.height)}`}
      aria-hidden="true"
      className="shape-view"
    >
      {drawing.primitives.map((p, i) => primitive(p, i))}
    </svg>
  );
}

function primitive(p: Primitive, key: number) {
  switch (p.kind) {
    case 'line':
      return <line key={key} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="black" strokeWidth={p.width} />;
    case 'circle':
      return <circle key={key} cx={p.cx} cy={p.cy} r={p.r} fill={p.fill} stroke="black" strokeWidth={p.strokeWidth} />;
    case 'rect':
      return (
        <rect
          key={key}
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          rx={p.radius}
          fill={p.fill}
          stroke="black"
          strokeWidth={p.strokeWidth}
        />
      );
    case 'text':
      return (
        <text
          key={key}
          x={p.x}
          y={p.y}
          fontSize={p.size}
          fontWeight={p.weight}
          textAnchor={p.anchor}
          fontFamily={PAGE_FONT}
        >
          {p.text}
        </text>
      );
  }
}
