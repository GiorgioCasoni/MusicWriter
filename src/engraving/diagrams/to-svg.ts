/** Diagram primitives as SVG elements, in millimetres. */
import { PAGE_FONT } from '../svg';
import type { Primitive } from './primitives';

const NS = 'http://www.w3.org/2000/svg';

export function primitivesToSvg(primitives: readonly Primitive[], doc: Document): SVGGElement {
  const group = doc.createElementNS(NS, 'g');
  const element = (name: string, attributes: Record<string, string | number>): SVGElement => {
    const node = doc.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    group.append(node);
    return node;
  };
  for (const p of primitives) {
    switch (p.kind) {
      case 'line':
        element('line', {
          x1: p.x1,
          y1: p.y1,
          x2: p.x2,
          y2: p.y2,
          stroke: 'black',
          'stroke-width': p.width,
          'stroke-linecap': 'butt',
        });
        break;
      case 'circle':
        element('circle', {
          cx: p.cx,
          cy: p.cy,
          r: p.r,
          fill: p.fill,
          stroke: p.strokeWidth > 0 ? 'black' : 'none',
          'stroke-width': p.strokeWidth,
        });
        break;
      case 'rect':
        element('rect', {
          x: p.x,
          y: p.y,
          width: p.w,
          height: p.h,
          rx: p.radius,
          fill: p.fill,
          stroke: p.strokeWidth > 0 ? 'black' : 'none',
          'stroke-width': p.strokeWidth,
        });
        break;
      case 'text':
        element('text', {
          x: p.x,
          y: p.y,
          'font-family': PAGE_FONT,
          'font-size': p.size,
          'font-weight': p.weight,
          'text-anchor': p.anchor,
          fill: 'black',
        }).textContent = p.text;
        break;
    }
  }
  return group;
}
