import type { Built } from './state';
import type { Doc, Shape } from './core/types';

export interface Ctx { doc: Doc; built: Built; exports: number }
export interface Challenge { id: string; steps: ((c: Ctx) => boolean)[] }

const near = (a: number, b: number, tol = 0.6) => Math.abs(a - b) <= tol;
const inside = (inner: Shape, outer: Shape) =>
  Math.abs(inner.x - outer.x) <= outer.w / 2 && Math.abs(inner.y - outer.y) <= outer.h / 2;
const ok = (c: Ctx) => c.built.checks.some((k) => k.level === 'ok');

const plate = (d: Doc) => d.shapes.find((s) => s.kind === 'rect' && !s.hole && near(s.w, 50) && near(s.h, 20));
const disc = (d: Doc, size: number) =>
  d.shapes.find((s) => s.kind === 'ellipse' && !s.hole && near(s.w, size) && near(s.h, size));

const ground = (d: Doc) => d.shapes.find((s) => s.kind === 'rect' && !s.hole && !s.joint && s.w >= 100 && s.h >= 60);
const stamp = (d: Doc) => d.shapes.find((s) => s.kind === 'path' && !s.hole);

/** Cada paso se comprueba mirando el propio diseño: no hay que pulsar «siguiente». */
export const challenges: Challenge[] = [
  {
    id: 'key',
    steps: [
      (c) => !!plate(c.doc),
      (c) => (plate(c.doc)?.radius ?? 0) >= 2,
      (c) => {
        const p = plate(c.doc);
        return !!p && c.doc.shapes.some((s) => s.kind === 'ellipse' && s.hole && near(s.w, 5, 1) && near(s.h, 5, 1) && inside(s, p));
      },
      (c) => {
        const p = plate(c.doc);
        return !!p && c.doc.shapes.some((s) => s.kind === 'text' && !s.hole && !!s.text?.trim() && s.text !== 'Hola' && inside(s, p));
      },
      (c) => ok(c) && c.exports > 0,
    ],
  },
  {
    id: 'coaster',
    steps: [
      (c) => c.doc.mode === 'laser',
      (c) => !!disc(c.doc, 90),
      (c) => {
        const d = disc(c.doc, 90);
        return !!d && c.doc.shapes.some((s) => (s.kind === 'star' || s.kind === 'heart') && !s.hole && s.laser === 'engrave' && inside(s, d));
      },
      (c) => c.doc.mode === 'laser' && c.exports > 0,
    ],
  },
  {
    id: 'medal',
    steps: [
      (c) => c.doc.mode === 'print',
      (c) => !!disc(c.doc, 50),
      (c) => {
        const d = disc(c.doc, 50);
        return !!d && c.doc.shapes.some((s) => s.kind === 'star' && !s.hole && s.height > d.height && inside(s, d));
      },
      (c) => {
        const d = disc(c.doc, 50);
        return !!d && c.doc.shapes.some((s) => s.hole && near(s.w, 4, 1) && inside(s, d));
      },
      (c) => c.doc.mode === 'print' && c.built.solid?.pieces === 1 && c.exports > 0,
    ],
  },
  {
    id: 'park',
    steps: [
      (c) => c.doc.mode === 'laser',
      (c) => !!ground(c.doc),
      (c) => !!stamp(c.doc),
      (c) => c.doc.shapes.some((s) => s.joint?.type === 'tab'),
      (c) => { const g = ground(c.doc); return !!g && c.doc.shapes.some((s) => s.joint?.type === 'socket' && inside(s, g)); },
      (c) => c.doc.mode === 'laser' && c.exports > 0,
    ],
  },
  {
    id: 'ornament',
    steps: [
      (c) => !!stamp(c.doc),
      (c) => { const s = stamp(c.doc); return !!s && s.h >= 50 && s.h <= 90; },
      (c) => { const s = stamp(c.doc); return !!s && c.doc.shapes.some((h) => h.hole && near(h.w, 4, 1.5) && inside(h, s) && h.y < s.y); },
      (c) => { const s = stamp(c.doc); return !!s && c.doc.shapes.some((x) => x.kind === 'text' && !x.hole && !!x.text?.trim() && x.text !== 'Hola' && inside(x, s)); },
      (c) => c.exports > 0,
    ],
  },
];

/** Primer paso que aún no está conseguido (los pasos van en orden). */
export function progress(ch: Challenge, c: Ctx): number {
  let i = 0;
  while (i < ch.steps.length && ch.steps[i](c)) i++;
  return i;
}
