/** Diagram primitives drawn in VexFlow's render context, for diagrams above the staff (engine § 5.5). */
import type { RenderContext } from 'vexflow/bravura';
import type { Primitive } from '../diagrams/primitives';
import { PAGE_FONT } from '../svg';

/** `scale` converts millimetres to VexFlow units; (x, y) is the top left corner in VexFlow units. */
export function drawPrimitives(
  context: RenderContext,
  primitives: readonly Primitive[],
  x: number,
  y: number,
  scale: number,
): void {
  const X = (value: number): number => x + value * scale;
  const Y = (value: number): number => y + value * scale;
  context.save();
  for (const p of primitives) {
    switch (p.kind) {
      case 'line':
        context.setStrokeStyle('black');
        context.setLineWidth(p.width * scale);
        context.beginPath();
        context.moveTo(X(p.x1), Y(p.y1));
        context.lineTo(X(p.x2), Y(p.y2));
        context.stroke();
        break;
      case 'circle':
        context.beginPath();
        context.arc(X(p.cx), Y(p.cy), p.r * scale, 0, Math.PI * 2, false);
        context.setFillStyle(p.fill);
        context.fill();
        if (p.strokeWidth > 0) {
          context.setStrokeStyle('black');
          context.setLineWidth(p.strokeWidth * scale);
          context.stroke();
        }
        break;
      case 'rect': {
        context.setFillStyle(p.fill);
        const r = p.radius * scale;
        const [rx, ry, rw, rh] = [X(p.x), Y(p.y), p.w * scale, p.h * scale];
        context.beginPath();
        if (r > 0) {
          context.moveTo(rx + r, ry);
          context.lineTo(rx + rw - r, ry);
          context.arc(rx + rw - r, ry + r, r, -Math.PI / 2, 0, false);
          context.lineTo(rx + rw, ry + rh - r);
          context.arc(rx + rw - r, ry + rh - r, r, 0, Math.PI / 2, false);
          context.lineTo(rx + r, ry + rh);
          context.arc(rx + r, ry + rh - r, r, Math.PI / 2, Math.PI, false);
          context.lineTo(rx, ry + r);
          context.arc(rx + r, ry + r, r, Math.PI, Math.PI * 1.5, false);
          context.closePath();
        } else context.rect(rx, ry, rw, rh);
        context.fill();
        if (p.strokeWidth > 0) {
          context.setStrokeStyle('black');
          context.setLineWidth(p.strokeWidth * scale);
          context.stroke();
        }
        break;
      }
      case 'text': {
        context.setFont(PAGE_FONT, p.size * scale, p.weight);
        context.setFillStyle('black');
        const width = context.measureText(p.text).width;
        const shift = p.anchor === 'middle' ? width / 2 : p.anchor === 'end' ? width : 0;
        context.fillText(p.text, X(p.x) - shift, Y(p.y));
        break;
      }
    }
  }
  context.restore();
}
