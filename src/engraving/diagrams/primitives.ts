/**
 * Drawing primitives shared by every chord diagram (engine § 5.5). Two small translators turn them into
 * SVG (blocks) and into VexFlow's render context (above the staff), so a chord looks the same everywhere.
 * Units are millimetres, origin at the top left of the drawing.
 */
export type Primitive =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number }
  | { kind: 'circle'; cx: number; cy: number; r: number; fill: 'black' | 'white'; strokeWidth: number }
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill: 'black' | 'white';
      strokeWidth: number;
      radius: number;
    }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      size: number;
      weight: 'normal' | 'bold';
      anchor: 'start' | 'middle' | 'end';
    };

export interface Drawing {
  width: number;
  height: number;
  primitives: Primitive[];
}

/** The three sizes of CHD-3: distance between strings in millimetres. */
export const STRING_SPACING_MM = { small: 2.0, medium: 2.8, large: 4.0 } as const;
export type DiagramSize = keyof typeof STRING_SPACING_MM;

/** Moves a drawing. */
export function translate(primitives: readonly Primitive[], dx: number, dy: number): Primitive[] {
  return primitives.map((p) => {
    switch (p.kind) {
      case 'line':
        return { ...p, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy };
      case 'circle':
        return { ...p, cx: p.cx + dx, cy: p.cy + dy };
      case 'rect':
      case 'text':
        return { ...p, x: p.x + dx, y: p.y + dy };
    }
  });
}
