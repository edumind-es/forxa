import { mergeContours } from './core/engine';
import { makeShape, worldContours } from './core/shapes';
import type { BasicKind, Pt, Shape } from './core/types';

type Part = { kind: BasicKind; x: number; y: number; w: number; h: number; sub?: boolean } & Partial<Pick<Shape, 'rot' | 'sides' | 'radius'>>;
const p = (kind: BasicKind, x: number, y: number, w: number, h: number, extra: Partial<Part> = {}): Part => ({ kind, x, y, w, h, ...extra });
const tri = (x: number, y: number, w: number, h: number) => p('polygon', x, y, w, h, { sides: 3 });

/**
 * Biblioteca de formas. Cada una se compone sumando (y restando) figuras básicas
 * dentro de un cuadro de 100 × 100: así es fácil añadir más.
 */
export const stamps: { id: string; parts: Part[] }[] = [
  { id: 'pine', parts: [tri(50, 20, 40, 32), tri(50, 40, 58, 38), tri(50, 62, 76, 42), p('rect', 50, 90, 14, 18)] },
  { id: 'tree', parts: [p('ellipse', 50, 36, 70, 66), p('rect', 50, 76, 14, 46)] },
  { id: 'house', parts: [p('rect', 50, 68, 68, 58), tri(50, 26, 92, 40), p('rect', 74, 22, 11, 26)] },
  { id: 'cloud', parts: [p('ellipse', 28, 58, 42, 38), p('ellipse', 52, 44, 46, 48), p('ellipse', 74, 58, 40, 36), p('rect', 50, 66, 62, 24, { radius: 12 })] },
  { id: 'snowman', parts: [p('ellipse', 50, 72, 56, 54), p('ellipse', 50, 36, 38, 36), p('rect', 50, 12, 24, 14), p('rect', 50, 20, 40, 5)] },
  { id: 'moon', parts: [p('ellipse', 46, 50, 84, 84), p('ellipse', 66, 42, 72, 72, { sub: true })] },
  { id: 'bauble', parts: [p('ellipse', 50, 58, 76, 76), p('rect', 50, 15, 24, 16, { radius: 3 })] },
  { id: 'gift', parts: [p('rect', 50, 68, 70, 56), p('rect', 50, 36, 82, 16, { radius: 2 }), p('ellipse', 37, 20, 26, 16, { rot: 25 }), p('ellipse', 63, 20, 26, 16, { rot: -25 })] },
  { id: 'bench', parts: [p('rect', 50, 36, 92, 12, { radius: 3 }), p('rect', 50, 58, 92, 10, { radius: 3 }), p('rect', 18, 62, 8, 60), p('rect', 82, 62, 8, 60)] },
  { id: 'lamp', parts: [p('rect', 50, 58, 8, 76), p('ellipse', 50, 16, 30, 26), p('rect', 50, 96, 34, 8, { radius: 3 })] },
];

/** Contornos de una forma de la biblioteca, en su cuadro de 100 × 100. */
export function stampContours(id: string): Pt[][] {
  const s = stamps.find((x) => x.id === id);
  if (!s) return [];
  return mergeContours(
    s.parts.map(({ kind, sub, ...rest }) => ({ contours: worldContours({ ...makeShape(kind, 0, 0), ...rest }), sub })),
  );
}
