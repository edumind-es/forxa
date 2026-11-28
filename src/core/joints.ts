import { fitText, localContours, makeShape, newId, rotatePt } from './shapes';
import type { Doc, Pt, Shape } from './types';

/**
 * ENCAJES — cómo se sostienen de pie las piezas.
 *
 *  · Pestaña y ranura: la pieza gana una pestaña abajo ('tab') y aparece una ranura ('socket')
 *    que se coloca dentro de la base. La pestaña mide de largo el grosor del material.
 *  · Pie cruzado: la pieza gana una ranura que sube desde abajo ('slot') y aparece un pie con
 *    una ranura que baja desde arriba ('notch'). Se cruzan y la pieza se sostiene sola.
 *
 * El ancho de todas las ranuras sale siempre del grosor del material del proyecto: si se cambia
 * el grosor, todos los encajes se adaptan solos.
 */

/** En impresión 3D las ranuras necesitan un poco de aire para que la pieza entre. */
export const PRINT_CLEARANCE = 0.2;

export interface JointEnv {
  /** Grosor del material (mm) */
  t: number;
  /** Ancho real de las ranuras (mm) */
  slot: number;
}

export function jointEnv(doc: Doc): JointEnv {
  const slot = doc.thickness + doc.fit + (doc.mode === 'print' ? PRINT_CLEARANCE : 0);
  return { t: doc.thickness, slot: Math.max(0.5, +slot.toFixed(2)) };
}

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Cuánto se mete la pestaña dentro de la pieza para quedar bien unida. */
const tabRoot = (s: Shape) => Math.min(s.h * 0.3, 6);

/** Lo que el encaje añade a la figura y lo que le quita, en coordenadas de la propia figura. */
export function jointParts(s: Shape, env: JointEnv): { add: Pt[][]; sub: Pt[][] } {
  const j = s.joint;
  const bottom = s.h / 2, top = -s.h / 2;
  if (!j || s.hole) return { add: [], sub: [] };
  if (j.type === 'tab') return { add: [box(j.x - j.w / 2, bottom - tabRoot(s), j.x + j.w / 2, bottom + env.t)], sub: [] };
  if (j.type === 'slot') return { add: [], sub: [box(j.x - env.slot / 2, bottom - j.d, j.x + env.slot / 2, bottom + 1)] };
  if (j.type === 'notch') return { add: [], sub: [box(j.x - env.slot / 2, top - 1, j.x + env.slot / 2, top + j.d)] };
  return { add: [], sub: [] };
}

export function worldJointParts(s: Shape, env: JointEnv): { add: Pt[][]; sub: Pt[][] } {
  const place = (cs: Pt[][]) =>
    cs.map((c) => c.map((p) => {
      const [x, y] = rotatePt(p, s.rot);
      return [x + s.x, y + s.y] as Pt;
    }));
  const parts = jointParts(s, env);
  return { add: place(parts.add), sub: place(parts.sub) };
}

/** ¿Está el punto dentro de los contornos? (regla par-impar) */
export function inside(contours: Pt[][], x: number, y: number): boolean {
  let hit = false;
  for (const c of contours)
    for (let i = 0, k = c.length - 1; i < c.length; k = i++) {
      const [xi, yi] = c[i], [xk, yk] = c[k];
      if (yi > y !== yk > y && x < ((xk - xi) * (y - yi)) / (yk - yi) + xi) hit = !hit;
    }
  return hit;
}

/**
 * Busca en qué punto de la parte de abajo hay material para apoyar el encaje, lo más centrado posible.
 * (En un banco, por ejemplo, el centro está hueco y hay que ir a una pata.)
 */
export function findSeat(s: Shape, halfWidth: number, y: number): number | null {
  const contours = localContours(s);
  const fits = (x: number) => [x - halfWidth, x, x + halfWidth].every((px) => inside(contours, px, y));
  for (let off = 0; off <= s.w / 2; off += 0.5) {
    if (fits(off)) return off;
    if (fits(-off)) return -off;
  }
  return null;
}

/** Punto del tablero que queda justo debajo de la pieza, a `dist` mm de su borde inferior. */
function below(s: Shape, dist: number): Pt {
  const [dx, dy] = rotatePt([0, s.h / 2 + dist], s.rot);
  return [+(s.x + dx).toFixed(1), +(s.y + dy).toFixed(1)];
}

/** Ajusta las ranuras de base al grosor del material y al ancho de su pestaña. Llamar tras cada cambio. */
export function syncJoints(doc: Doc): Doc {
  if (!doc.shapes.some((s) => s.joint?.type === 'socket')) return doc;
  const env = jointEnv(doc);
  const air = env.slot - env.t;
  let changed = false;
  const shapes = doc.shapes.map((s) => {
    if (s.joint?.type !== 'socket') return s;
    const piece = doc.shapes.find((p) => p.id === s.joint!.of && p.joint?.type === 'tab');
    const w = +((piece ? piece.joint!.w : s.joint.w) + air).toFixed(2);
    if (s.w === w && s.h === env.slot && s.hole) return s;
    changed = true;
    return { ...s, w, h: env.slot, hole: true };
  });
  return changed ? { ...doc, shapes } : doc;
}

/** Quita el encaje de una pieza y las ranuras o pies que se crearon para ella. */
export function removeJoint(doc: Doc, id: string): Doc {
  return {
    ...doc,
    shapes: doc.shapes
      .filter((s) => s.joint?.of !== id)
      .map((s) => (s.id === id ? { ...s, joint: undefined } : s)),
  };
}

/** Pestaña en la pieza + ranura para colocar en la base. Devuelve también el id de la ranura. */
export function addTab(doc: Doc, id: string): { doc: Doc; socketId: string } | null {
  const clean = removeJoint(doc, id);
  const s = clean.shapes.find((x) => x.id === id);
  if (!s || s.hole) return null;
  const env = jointEnv(clean);
  // La pestaña se estrecha hasta caber entera en el material (la pata de un banco, el tronco de un árbol…).
  const wide = Math.max(4, Math.min(20, Math.round(s.w / 3)));
  let w = wide, x: number | null = null;
  for (; w >= 3 && x === null; w -= 1) x = findSeat(s, w / 2 + 0.3, s.h / 2 - tabRoot(s) / 2);
  w = x === null ? wide : w + 1;
  x ??= 0;
  const piece: Shape = { ...s, joint: { type: 'tab', w, x, d: 0 }, laser: 'cut', height: clean.mode === 'print' ? clean.thickness : s.height };
  const [sx, sy] = below(s, env.t + 12);
  const socket: Shape = {
    id: newId(), kind: 'rect', x: sx, y: sy, w, h: env.slot, rot: s.rot, hole: true, height: 3, laser: 'cut', radius: 0,
    joint: { type: 'socket', w, x: 0, d: 0, of: id },
  };
  const shapes = [...clean.shapes.map((o) => (o.id === id ? piece : o)), socket];
  return { doc: syncJoints({ ...clean, shapes }), socketId: socket.id };
}

/** Ranura en la pieza + pie cruzado, para que se sostenga sola. */
export function addFoot(doc: Doc, id: string): Doc | null {
  const clean = removeJoint(doc, id);
  const s = clean.shapes.find((x) => x.id === id);
  if (!s || s.hole) return null;
  const env = jointEnv(clean);
  const d = +Math.max(3, Math.min(10, s.h / 3)).toFixed(1);
  const x = findSeat(s, env.slot / 2 + 2, s.h / 2 - d / 2) ?? findSeat(s, env.slot / 2 + 0.5, s.h / 2 - d / 2) ?? 0;
  const height = clean.mode === 'print' ? clean.thickness : s.height;
  const piece: Shape = { ...s, joint: { type: 'slot', w: 0, x, d }, laser: 'cut', height };
  const fw = Math.max(24, Math.min(70, Math.round(s.w * 0.7)));
  const [fx, fy] = below(s, 8 + d);
  const foot: Shape = {
    id: newId(), kind: 'rect', x: fx, y: fy, w: fw, h: d * 2, rot: 0, hole: false, height, laser: 'cut', radius: Math.min(d, 6),
    joint: { type: 'notch', w: 0, x: 0, d, of: id },
  };
  return { ...clean, shapes: [...clean.shapes.map((o) => (o.id === id ? piece : o)), foot] };
}

/** Holguras que se prueban en la pieza de calibración (mm) */
export const CALIBRATION_FITS = [-0.2, -0.1, 0, 0.1, 0.2];

/**
 * Pieza de prueba de holgura: una placa con cinco ranuras, cada una con una holgura distinta y su rótulo,
 * y una piececita para probar en cuál entra justa. La que mejor vaya es la «Holgura» que hay que poner
 * en Máquinas. Las ranuras se calculan igual que las de los encajes (grosor + holgura, y el aire de la impresora).
 */
export function calibrationShapes(doc: Doc, cx: number, cy: number): Shape[] {
  const t = doc.thickness;
  const air = doc.mode === 'print' ? PRINT_CLEARANCE : 0;
  const tab = 10, gap = 16, h = 30;
  const w = gap * CALIBRATION_FITS.length + 6;
  const height = doc.mode === 'print' ? t : 3;
  const plate: Shape = { ...makeShape('rect', cx, cy), w, h, radius: 3, height };
  const out: Shape[] = [plate];
  CALIBRATION_FITS.forEach((f, i) => {
    const x = cx + (i - (CALIBRATION_FITS.length - 1) / 2) * gap;
    out.push({ ...makeShape('rect', x, cy - 5), w: +(tab + f + air).toFixed(2), h: +(t + f + air).toFixed(2), hole: true });
    const label = (f > 0 ? '+' : '') + String(f).replace('.', ',');
    out.push(fitText({ ...makeShape('text', x, cy + 8), text: label, h: 4, height, laser: 'engrave', sunk: 0.6 }));
  });
  out.push({ ...makeShape('rect', cx, cy + h / 2 + 20), w: tab, h: 25, height });
  return out;
}
