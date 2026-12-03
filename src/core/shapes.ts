import type { Font } from 'opentype.js';
import { BRAILLE, brailleDots, brailleSize, toBraille } from './braille';
import type { BasicKind, FontId, Pt, Shape } from './types';

const fonts: Partial<Record<FontId, Font>> = {};
const textCache = new Map<string, { contours: Pt[][]; aspect: number }>();

/** Registra un tipo de letra ya leído. Sin `id` es la redonda, la que usan los textos que no dicen otra cosa. */
export function setFont(f: Font, id: FontId = 'round') {
  fonts[id] = f;
  textCache.clear();
}

/**
 * PRECISIÓN DE LAS CURVAS. Las máquinas solo entienden tramos rectos, así que cada curva se convierte en
 * muchos lados. El número de lados se calcula para que ningún tramo se separe de la curva ideal más de
 * CURVE_TOL milímetros, mida lo que mida la figura (antes eran 72 lados fijos: perfecto en un círculo de
 * 5 mm, pero 0,1 mm de error en uno de 200 mm).
 */
export const CURVE_TOL = 0.005;

/** Lados que necesita una circunferencia completa de radio r (mm) para cumplir CURVE_TOL. */
export function circleSegments(r: number): number {
  if (!(r > CURVE_TOL)) return 8;
  return Math.min(1440, Math.max(8, Math.ceil(Math.PI / Math.acos(1 - CURVE_TOL / r))));
}

let counter = 0;
export function newId(): string {
  counter += 1;
  return `s${Date.now().toString(36)}${counter}`;
}

export function makeShape(kind: BasicKind, x: number, y: number): Shape {
  const base: Shape = { id: newId(), kind, x, y, w: 30, h: 30, rot: 0, hole: false, height: 3, laser: 'cut' };
  switch (kind) {
    case 'rect':
      return { ...base, w: 40, h: 25, radius: 0 };
    case 'ellipse':
      return base;
    case 'polygon':
      return { ...base, sides: 6 };
    case 'star':
      return { ...base, w: 36, h: 36, sides: 5 };
    case 'heart':
      return { ...base, w: 32, h: 30 };
    case 'text':
      return fitText({ ...base, text: 'Hola', h: 10, height: 5, laser: 'engrave' });
    case 'braille':
      // Los puntos suben siempre lo mismo (BRAILLE.f) desde la pieza que tengan debajo.
      return fitText({ ...base, text: 'hola', height: BRAILLE.f, laser: 'engrave' });
  }
}

/** Crea una figura de contorno libre a partir de contornos en mm colocados en el tablero. */
export function makePathShape(contours: Pt[][]): Shape | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of contours)
    for (const [x, y] of c) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 0.1 && h > 0.1)) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const r = (v: number) => +v.toFixed(7);
  return {
    id: newId(), kind: 'path', x: cx, y: cy, w, h, rot: 0, hole: false, height: 3, laser: 'cut',
    pts: contours.map((c) => c.map(([x, y]) => [r((x - cx) / w), r((y - cy) / h)] as Pt)),
  };
}

/** Quita puntos que no aportan forma (Ramer-Douglas-Peucker). */
export function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let worst = -1, dist = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > dist) { dist = d; worst = i; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Como `simplify`, pero para un contorno cerrado (el último punto se une con el primero).
 * Lo parte en dos mitades por el punto más lejano al inicio, para que ninguna empiece y acabe en el mismo sitio.
 */
export function simplifyClosed(pts: Pt[], tol: number): Pt[] {
  // Si el contorno ya trae repetido el primer punto al final, sobra.
  const ring = pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9 ? pts.slice(0, -1) : pts;
  if (ring.length < 5) return ring;
  let far = 1, best = -1;
  for (let i = 1; i < ring.length; i++) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > best) { best = d; far = i; }
  }
  const a = simplify(ring.slice(0, far + 1), tol);
  const b = simplify([...ring.slice(far), ring[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** En los textos el ancho depende del alto y de las letras: lo recalcula. */
export function fitText(s: Shape): Shape {
  // El braille no cambia de tamaño: su caja sale solo del número de celdas.
  if (s.kind === 'braille') return { ...s, ...brailleSize(toBraille(s.text ?? '').cells.length) };
  if (s.kind !== 'text') return s;
  return { ...s, w: Math.max(0.5, s.h * textGeometry(s.text ?? '', s.h, s.font).aspect) };
}

function flattenQuad(out: Pt[], p0: Pt, c: Pt, p1: Pt, n = 6) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]);
  }
}

function flattenCubic(out: Pt[], p0: Pt, c1: Pt, c2: Pt, p1: Pt, n = 8) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0],
      u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1],
    ]);
  }
}

/** Desvío máximo al aligerar las letras de hasta 10 mm, en unidades de una letra de 100 de alto (= 0,01 mm). */
const TEXT_TOLERANCE = 0.1;
const TEXT_CACHE_MAX = 200;

/** Contornos de un texto, centrados en el origen y con alto 1. */
function textGeometry(text: string, h = 10, id: FontId = 'round'): { contours: Pt[][]; aspect: number } {
  // Si ese tipo de letra no está cargado (o el archivo trae uno desconocido), se usa la redonda.
  const font = fonts[id] ?? fonts.round;
  // Cuanto más grande es la letra, más fino hay que hilar para que el desvío en milímetros no crezca:
  // cada «escalón» dobla el tamaño (hasta 10, 20, 40… mm) y parte a la mitad la tolerancia.
  const level = Math.max(0, Math.min(6, Math.ceil(Math.log2(Math.max(h, 10) / 10))));
  const key = level + '|' + id + '|' + text;
  const tol = TEXT_TOLERANCE / 2 ** level;
  const hit = textCache.get(key);
  if (hit) return hit;
  const contours: Pt[][] = [];
  if (font && text.trim()) {
    let cur: Pt[] = [];
    // Las curvas de la letra salen con muchos más puntos de los que hacen falta: se quitan los que no
    // cambian la forma (tolerancia de 0,1 % del alto: 0,01 mm en una letra de 10 mm). Menos puntos =
    // cálculo mucho más rápido en tablets y Chromebooks.
    const close = () => {
      const slim = simplifyClosed(cur, tol);
      if (slim.length >= 3) contours.push(slim);
      cur = [];
    };
    for (const c of font.getPath(text, 0, 0, 100).commands) {
      if (c.type === 'M') {
        close();
        cur = [[c.x, c.y]];
      } else if (c.type === 'L') cur.push([c.x, c.y]);
      else if (c.type === 'Q') flattenQuad(cur, cur[cur.length - 1], [c.x1, c.y1], [c.x, c.y], 6 + 4 * level);
      else if (c.type === 'C') flattenCubic(cur, cur[cur.length - 1], [c.x1, c.y1], [c.x2, c.y2], [c.x, c.y], 8 + 5 * level);
      else close();
    }
    close();
  }
  let result = { contours: [] as Pt[][], aspect: 1 };
  if (contours.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of contours)
      for (const [x, y] of c) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    const h = y1 - y0 || 1;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    result = {
      contours: contours.map((c) => c.map(([x, y]) => [(x - cx) / h, (y - cy) / h] as Pt)),
      aspect: (x1 - x0) / h,
    };
  }
  if (font) {
    // Al escribir se guarda una entrada por cada letra tecleada: se vacía antes de que crezca sin fin.
    if (textCache.size >= TEXT_CACHE_MAX) textCache.clear();
    textCache.set(key, result);
  }
  return result;
}

function roundedRect(w: number, h: number, r: number): Pt[] {
  const hw = w / 2, hh = h / 2;
  r = Math.max(0, Math.min(r, hw, hh));
  if (r < 0.01) return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const pts: Pt[] = [];
  const corners: [number, number, number][] = [
    [hw - r, -hh + r, -90], [hw - r, hh - r, 0], [-hw + r, hh - r, 90], [-hw + r, -hh + r, 180],
  ];
  const n = Math.max(3, Math.ceil(circleSegments(r) / 4));
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (90 * i) / n) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  return pts;
}

/** Escala unos puntos para que ocupen exactamente w × h centrados en el origen. */
function fitBox(pts: Pt[], w: number, h: number): Pt[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const sx = w / (x1 - x0), sy = h / (y1 - y0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return pts.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
}

/** Contornos de la figura centrados en el origen y sin girar (mm, eje Y hacia abajo). */
export function localContours(s: Shape): Pt[][] {
  const cs = baseContours(s);
  // Espejo: se voltea de lado a lado y se invierte el orden de los puntos para que el contorno siga «mirando» igual.
  // El braille nunca se voltea: en espejo no se puede leer.
  return s.flip && s.kind !== 'braille' ? cs.map((c) => c.map(([x, y]) => [-x, y] as Pt).reverse()) : cs;
}

function baseContours(s: Shape): Pt[][] {
  const { w, h } = s;
  switch (s.kind) {
    case 'rect':
      return [roundedRect(w, h, s.radius ?? 0)];
    case 'ellipse': {
      // Múltiplo de 4: así hay un vértice justo en cada extremo y el ancho y el alto salen exactos.
      // Nunca menos de los 72 lados de siempre: los círculos pequeños no pierden nada.
      const n = Math.max(72, Math.ceil(circleSegments(Math.max(w, h) / 2) / 4) * 4);
      return [Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [(w / 2) * Math.cos(a), (h / 2) * Math.sin(a)] as Pt;
      })];
    }
    case 'polygon': {
      const n = Math.max(3, Math.min(12, Math.round(s.sides ?? 6)));
      const pts = Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        return [Math.cos(a), Math.sin(a)] as Pt;
      });
      return [fitBox(pts, w, h)];
    }
    case 'star': {
      const n = Math.max(3, Math.min(12, Math.round(s.sides ?? 5)));
      const pts = Array.from({ length: n * 2 }, (_, i) => {
        const a = -Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? 1 : 0.5;
        return [r * Math.cos(a), r * Math.sin(a)] as Pt;
      });
      return [fitBox(pts, w, h)];
    }
    case 'heart': {
      const n = Math.min(960, Math.max(80, Math.ceil(circleSegments(Math.max(w, h) / 2) * 1.5)));
      const pts = Array.from({ length: n }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        return [
          16 * Math.sin(t) ** 3,
          -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
        ] as Pt;
      });
      return [fitBox(pts, w, h)];
    }
    case 'path':
      return (s.pts ?? []).map((c) => c.map(([x, y]) => [x * w, y * h] as Pt));
    case 'braille': {
      // Un circulito por punto, siempre con el diámetro oficial.
      const r = BRAILLE.e / 2;
      const n = Math.ceil(circleSegments(r) / 4) * 4;
      return brailleDots(s.text ?? '').map(([cx, cy]) =>
        Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2;
          return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt;
        }),
      );
    }
    case 'text': {
      const g = textGeometry(s.text ?? '', h, s.font);
      return g.contours.map((c) => c.map(([x, y]) => [x * h, y * h] as Pt));
    }
  }
}

export function rotatePt([x, y]: Pt, deg: number): Pt {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Contornos de la figura colocada en el tablero. */
/** Centros de los puntos de una figura braille, ya girados y colocados en el tablero (mm). */
export function brailleCenters(s: Shape): Pt[] {
  return brailleDots(s.text ?? '').map((p) => {
    const [x, y] = rotatePt(p, s.rot);
    return [x + s.x, y + s.y] as Pt;
  });
}

export function worldContours(s: Shape): Pt[][] {
  return localContours(s).map((c) =>
    c.map((p) => {
      const [x, y] = rotatePt(p, s.rot);
      return [x + s.x, y + s.y] as Pt;
    }),
  );
}

export function pathData(contours: Pt[][], digits = 3): string {
  return contours
    .map((c) => 'M' + c.map(([x, y]) => `${+x.toFixed(digits)},${+y.toFixed(digits)}`).join('L') + 'Z')
    .join('');
}
