import { worldContours } from './shapes';
import type { Shape } from './types';

export type Align = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

interface Box { x0: number; y0: number; x1: number; y1: number }

/** Caja que ocupa una figura en el tablero, ya girada (mm). */
export function shapeBox(s: Shape): Box {
  let b: Box | null = null;
  for (const c of worldContours(s))
    for (const [x, y] of c) {
      if (!b) b = { x0: x, y0: y, x1: x, y1: y };
      else {
        b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
      }
    }
  // Un texto vacío no tiene contorno: se usa su cuadro.
  return b ?? { x0: s.x - s.w / 2, y0: s.y - s.h / 2, x1: s.x + s.w / 2, y1: s.y + s.h / 2 };
}

/**
 * Alinea entre sí las figuras elegidas: todas se llevan al borde (o al centro) de la caja que las contiene,
 * así que la que ya está más a ese lado no se mueve. Solo cambia la posición, nunca el tamaño ni el giro.
 */
export function alignShapes(shapes: Shape[], ids: string[], how: Align): Shape[] {
  const picked = shapes.filter((s) => ids.includes(s.id));
  if (picked.length < 2) return shapes;
  const boxes = new Map(picked.map((s) => [s.id, shapeBox(s)]));
  const all = [...boxes.values()];
  const x0 = Math.min(...all.map((b) => b.x0)), x1 = Math.max(...all.map((b) => b.x1));
  const y0 = Math.min(...all.map((b) => b.y0)), y1 = Math.max(...all.map((b) => b.y1));
  const r = (v: number) => +v.toFixed(3);
  return shapes.map((s) => {
    const b = boxes.get(s.id);
    if (!b) return s;
    let dx = 0, dy = 0;
    if (how === 'left') dx = x0 - b.x0;
    else if (how === 'right') dx = x1 - b.x1;
    else if (how === 'centerX') dx = (x0 + x1) / 2 - (b.x0 + b.x1) / 2;
    else if (how === 'top') dy = y0 - b.y0;
    else if (how === 'bottom') dy = y1 - b.y1;
    else dy = (y0 + y1) / 2 - (b.y0 + b.y1) / 2;
    return Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6 ? s : { ...s, x: r(s.x + dx), y: r(s.y + dy) };
  });
}
