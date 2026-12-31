import Module from 'manifold-3d';
import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { BRAILLE } from './braille';
import { inside, jointEnv, worldJointParts, type JointEnv } from './joints';
import { brailleCenters, circleSegments, worldContours } from './shapes';
import type { Doc, Pt, Shape } from './types';

let wasm: ManifoldToplevel | null = null;

/** Carga el motor de geometría (WebAssembly). En el navegador hay que pasar la URL del .wasm. */
export async function initEngine(wasmUrl?: string): Promise<void> {
  if (wasm) return;
  const m = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  m.setup();
  wasm = m;
}

export interface Box2 { x0: number; y0: number; x1: number; y1: number }

export interface LaserResult {
  /** Líneas de corte */
  cut: Pt[][];
  /** Zonas de grabado */
  engrave: Pt[][];
  /** Lo que recorre la máquina (con la corrección del ancho de corte) */
  box: Box2 | null;
  /** Lo que medirá la pieza terminada: las medidas del diseño */
  nominal: Box2 | null;
  /** mm² de zonas demasiado finas en las piezas cortadas */
  thin: number;
  pieces: number;
  /** Figuras que no cambian nada porque otra las tapa entera */
  hidden: number;
  /** Trozos que quedan sueltos dentro de un agujero (el centro de una «o» recortada, por ejemplo) */
  islands: number;
  /** Huecos o separaciones más estrechos que el ancho de corte: desaparecen del recorrido */
  lost: number;
}

export interface SolidResult {
  positions: Float32Array;
  indices: Uint32Array;
  /** Tamaño del modelo que se envía a la impresora (con la corrección de lo que engorda) */
  size: [number, number, number];
  /** Lo que medirá la pieza terminada: las medidas del diseño */
  nominal: [number, number, number];
  /** Piezas separadas */
  pieces: number;
  /** cm³ de material */
  volume: number;
  thin: number;
  minHeight: number;
  /** Figuras que no cambian nada porque otra las tapa entera */
  hidden: number;
  /** Puntos de braille que no tienen ninguna pieza debajo: quedarían sueltos sobre la cama */
  brailleLoose: number;
  /**
   * Solo para la vista previa: radio y centro (x, y) de cada punto de braille, en las coordenadas de `positions`.
   * Sirve para pintarlos de otro tono en pantalla; no cambia la malla ni lo que se exporta.
   */
  brailleDots: { r: number; at: number[] };
}

/** El braille no es pieza ni agujero: son puntos en relieve (3D) o grabados (láser). */
const isBraille = (s: Shape) => s.kind === 'braille';

/** Lleva la cuenta de los objetos WASM para liberarlos siempre al terminar. */
class Scope {
  private items = new Set<{ delete(): void }>();
  keep<T extends { delete(): void }>(o: T): T {
    this.items.add(o);
    return o;
  }
  free() {
    for (const o of this.items) o.delete();
    this.items.clear();
  }
}

function engine(): ManifoldToplevel {
  if (!wasm) throw new Error('engine not ready');
  return wasm;
}

function unionOf(sc: Scope, shapes: Shape[], flipY: boolean, env: JointEnv): CrossSection | null {
  const { CrossSection } = engine();
  const parts: CrossSection[] = [];
  const flip = (cs: Pt[][]) => cs.map((c) => c.map(([x, y]) => [x, flipY ? -y : y] as Pt));
  for (const s of shapes) {
    const contours = flip(worldContours(s));
    if (!contours.length) continue;
    let cs = sc.keep(new CrossSection(contours, 'NonZero'));
    // Encajes: la pestaña se suma a la figura y las ranuras se le restan.
    const joint = worldJointParts(s, env);
    if (joint.add.length) cs = sc.keep(cs.add(sc.keep(new CrossSection(flip(joint.add), 'NonZero'))));
    if (joint.sub.length) cs = sc.keep(cs.subtract(sc.keep(new CrossSection(flip(joint.sub), 'NonZero'))));
    parts.push(cs);
  }
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : sc.keep(CrossSection.union(parts));
}

/** Área (mm²) que desaparece si quitamos todo lo que mide menos de `t` mm de ancho. */
function thinArea(sc: Scope, cs: CrossSection, t: number): number {
  const opened = sc.keep(sc.keep(cs.offset(-t / 2, 'Miter', 4)).offset(t / 2, 'Miter', 4));
  return Math.max(0, sc.keep(cs.subtract(opened)).area());
}

function boxOf(contours: Pt[][]): Box2 | null {
  let b: Box2 | null = null;
  for (const c of contours)
    for (const [x, y] of c) {
      if (!b) b = { x0: x, y0: y, x1: x, y1: y };
      else {
        b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
      }
    }
  return b;
}

/**
 * Cuenta las figuras que quedan totalmente tapadas por otras: están en el diseño pero no cambian nada
 * en la pieza (un círculo «cortar» dentro de una placa «cortar», una estrella igual de alta que su base…).
 * `covers(o, s)` dice si la figura `o` puede tapar a `s`.
 */
function hiddenCount(sc: Scope, shapes: Shape[], covers: (o: Shape, s: Shape) => boolean, env: JointEnv): number {
  if (shapes.length < 2 || shapes.length > 60) return 0;
  const reach = (s: Shape) => Math.hypot(s.w, s.h) / 2;
  let n = 0;
  for (const s of shapes) {
    if (s.joint) continue;
    const others = shapes.filter((o) => o !== s && covers(o, s) && Math.hypot(o.x - s.x, o.y - s.y) < reach(o) + reach(s));
    if (!others.length) continue;
    const own = unionOf(sc, [s], false, env);
    const rest = unionOf(sc, others, false, env);
    if (!own || !rest) continue;
    const area = own.area();
    if (area > 0 && sc.keep(own.subtract(rest)).area() < Math.max(0.05, area * 0.002)) n++;
  }
  return n;
}

/**
 * Funde varios grupos de contornos en una sola silueta limpia (une los que suman y resta los que quitan).
 * Sirve para dibujos a mano, formas de la biblioteca y archivos importados.
 */
export function mergeContours(
  groups: { contours: Pt[][]; sub?: boolean }[],
  rule: 'EvenOdd' | 'NonZero' = 'NonZero',
  maxPoints = 6000,
): Pt[][] {
  const { CrossSection } = engine();
  const sc = new Scope();
  try {
    const make = (sub: boolean) => {
      const parts = groups
        .filter((g) => !!g.sub === sub && g.contours.some((c) => c.length >= 3))
        .map((g) => sc.keep(new CrossSection(g.contours.filter((c) => c.length >= 3), rule)));
      return parts.length ? sc.keep(CrossSection.union(parts)) : null;
    };
    let cs = make(false);
    const minus = make(true);
    if (!cs) return [];
    if (minus) cs = sc.keep(cs.subtract(minus));
    let polys = cs.toPolygons() as Pt[][];
    // Un archivo enorme haría lenta la app: se simplifica hasta un tamaño manejable.
    for (let eps = 0.05; polys.reduce((n, p) => n + p.length, 0) > maxPoints && eps < 5; eps *= 2)
      polys = sc.keep(cs.simplify(eps)).toPolygons() as Pt[][];
    return polys.map((p) => p.map(([x, y]) => [x, y] as Pt));
  } finally {
    sc.free();
  }
}

/**
 * Cuántos contornos rodean a cada contorno (0 = borde exterior de una pieza, 1 = agujero de esa pieza,
 * 2 = trozo suelto dentro de ese agujero…). Los contornos salen de una unión, así que no se cruzan:
 * basta mirar dónde cae un punto de cada uno.
 */
export function nesting(contours: Pt[][]): number[] {
  const boxes = contours.map((c) => boxOf([c])!);
  return contours.map((c, i) => {
    const [x, y] = c[0];
    let depth = 0;
    contours.forEach((o, k) => {
      const b = boxes[k];
      if (k !== i && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && inside([o], x, y)) depth++;
    });
    return depth;
  });
}

export const MIN_WALL_PRINT = 0.8;
export const MIN_WALL_LASER = 1;

/** Calcula lo que hará la cortadora láser: líneas de corte y zonas de grabado. */
export function buildLaser(doc: Doc): LaserResult {
  const sc = new Scope();
  const env = jointEnv(doc);
  try {
    const holes = unionOf(sc, doc.shapes.filter((s) => s.hole && !isBraille(s)), false, env);
    // Una figura hundida es, en láser, una figura grabada. El braille también: se ve, pero no se nota al tacto.
    const cuts = doc.shapes.filter((s) => !s.hole && s.laser === 'cut' && !s.sunk && !isBraille(s));
    let cut = unionOf(sc, cuts, false, env);
    let engrave = unionOf(sc, doc.shapes.filter((s) => isBraille(s) || (!s.hole && (s.laser === 'engrave' || !!s.sunk))), false, env);
    if (holes && cut) cut = sc.keep(cut.subtract(holes));
    if (holes && engrave) engrave = sc.keep(engrave.subtract(holes));
    const engravePolys = engrave ? (engrave.toPolygons() as Pt[][]) : [];
    const drawn = cut ? (cut.toPolygons() as Pt[][]) : [];
    const nominal = boxOf([...drawn, ...engravePolys]);
    // Corrección del ancho de corte: la línea se aparta medio ancho del material que se queda
    // (hacia fuera en el borde de la pieza, hacia dentro en sus agujeros). Las esquinas siguen en punta.
    const path = cut && doc.kerf > 0 ? sc.keep(cut.offset(doc.kerf / 2, 'Miter', 4)) : cut;
    const raw = path ? (path.toPolygons() as Pt[][]) : [];
    // Orden de corte: primero lo de más adentro (agujeros, letras) y al final el borde de cada pieza.
    // Si el borde se cortase antes, la pieza quedaría suelta y podría moverse con cortes aún por hacer.
    const depth = nesting(raw);
    const order = raw.map((_, i) => i).sort((a, b) => depth[b] - depth[a] || a - b);
    const cutPolys = order.map((i) => raw[i]);
    // Con ancho de corte, un hueco más estrecho que el rayo se cierra y dos piezas demasiado juntas se funden.
    const lost = path !== cut ? Math.max(0, drawn.length - raw.length) : 0;
    return {
      cut: cutPolys,
      engrave: engravePolys,
      box: boxOf([...cutPolys, ...engravePolys]),
      nominal,
      thin: cut ? thinArea(sc, cut, MIN_WALL_LASER) : 0,
      pieces: cut ? cut.decompose().map((p) => sc.keep(p)).length : 0,
      hidden: hiddenCount(sc, cuts, () => true, env),
      islands: depth.filter((n) => n >= 2 && n % 2 === 0).length,
      lost,
    };
  } finally {
    sc.free();
  }
}

/** La pieza estrecha hacia arriba (en punta o redonda) en vez de subir recta. Las de encaje van siempre planas. */
const tapered = (s: Shape) => !s.joint && (s.top === 'point' || s.top === 'round');
/** Tope de capas de una cúpula, para que una pieza enorme no deje la tablet parada (como el tope de `circleSegments`). */
const MAX_DOME_LAYERS = 64;

/**
 * Pieza que estrecha hacia arriba. La silueta `cs` (ya con el eje Y invertido) se encoge hacia el centro de la
 * figura según sube: en línea recta hasta un punto («en punta»: cono, pirámide) o siguiendo un cuarto de
 * elipse («redonda»: cúpula; un círculo con altura igual a su radio da media esfera exacta).
 */
function taperedSolid(sc: Scope, s: Shape, cs: CrossSection): Manifold {
  const cx = s.x, cy = -s.y;
  const h = s.height;
  // manifold encoge hacia el origen: se lleva el centro de la figura allí y luego se devuelve a su sitio.
  const local = sc.keep(cs.translate(-cx, -cy));
  const solid = s.top === 'round' ? dome(sc, local, h, Math.hypot(s.w, s.h) / 2) : sc.keep(local.extrude(h, 0, 0, 0));
  return sc.keep(solid.translate(cx, cy, 0));
}

/**
 * Cúpula de altura `h` sobre una silueta centrada en el origen que llega como mucho a `reach` mm del centro:
 * la silueta encoge hacia el origen siguiendo un cuarto de elipse.
 */
function dome(sc: Scope, local: CrossSection, h: number, reach: number): Manifold {
  // Capas: las que pide CURVE_TOL para un cuarto de vuelta del radio mayor del perfil (nunca un número fijo).
  const n = Math.min(MAX_DOME_LAYERS, Math.max(4, Math.ceil(circleSegments(Math.max(reach, h)) / 4)));
  // Se parte de un cono con `n` capas y se abomba: cada anillo pasa de la recta al cuarto de elipse.
  const cone = sc.keep(local.extrude(h, n - 1, 0, 0));
  return sc.keep(
    cone.warp((v) => {
      const t = Math.min(1, Math.max(0, v[2] / h));
      if (t >= 1) return; // la punta ya está en su sitio
      const a = (t * Math.PI) / 2;
      const k = Math.cos(a) / (1 - t);
      v[0] *= k;
      v[1] *= k;
      v[2] = h * Math.sin(a);
    }),
  );
}

/**
 * Calcula la pieza 3D: cada figura sólida sube hasta su altura (recta, en punta o redonda) y los agujeros
 * lo atraviesan todo.
 */
export function buildSolid(doc: Doc): SolidResult | null {
  const { CrossSection, Manifold } = engine();
  const sc = new Scope();
  const env = jointEnv(doc);
  try {
    const solids = doc.shapes.filter((s) => !s.hole && !s.sunk && s.height > 0 && !isBraille(s));
    if (!solids.length) return null;
    // Corrección de lo que engorda la impresora: el material se encoge la mitad por cada lado
    // y lo que se quita (agujeros, hundidos) se agranda lo mismo.
    const g = doc.grow / 2;
    const shrink = (cs: CrossSection | null) => (cs && g ? sc.keep(cs.offset(-g, 'Miter', 4)) : cs);
    const widen = (cs: CrossSection | null) => (cs && g ? sc.keep(cs.offset(g, 'Miter', 4)) : cs);
    const byHeight = new Map<number, Shape[]>();
    for (const s of solids) if (!tapered(s)) byHeight.set(s.height, [...(byHeight.get(s.height) ?? []), s]);
    const parts: Manifold[] = [];
    let maxH = 0, minH = Infinity;
    for (const [h, group] of byHeight) {
      const cs = shrink(unionOf(sc, group, true, env));
      if (!cs) continue;
      parts.push(sc.keep(cs.extrude(h)));
      maxH = Math.max(maxH, h);
      minH = Math.min(minH, h);
    }
    // Las que estrechan hacia arriba se construyen una a una: cada una encoge hacia su propio centro.
    for (const s of solids.filter(tapered)) {
      const cs = shrink(unionOf(sc, [s], true, env));
      if (!cs || cs.isEmpty()) continue;
      parts.push(taperedSolid(sc, s, cs));
      maxH = Math.max(maxH, s.height);
      minH = Math.min(minH, s.height);
    }
    if (!parts.length) return null;
    let solid = parts.length === 1 ? parts[0] : sc.keep(Manifold.union(parts));
    // Braille: cada punto es una cúpula con las medidas oficiales, apoyada en la pieza que tiene debajo.
    let brailleLoose = 0;
    const brailleDots = { r: 0, at: [] as number[] };
    const braille = doc.shapes.filter(isBraille);
    if (braille.length) {
      const r = Math.max(0.3, BRAILLE.e / 2 - g);
      brailleDots.r = r;
      const dot = dome(sc, sc.keep(CrossSection.circle(r, Math.ceil(circleSegments(r) / 4) * 4)), BRAILLE.f, r);
      // Solo cuentan las piezas planas: sobre una en punta o redonda no se sabe a qué altura queda la superficie.
      const bases = solids.filter((s) => !tapered(s)).map((s) => ({ h: s.height, contours: worldContours(s) }));
      const dots: Manifold[] = [];
      for (const s of braille)
        for (const [x, y] of brailleCenters(s)) {
          let base = 0;
          for (const b of bases) if (b.h > base && inside(b.contours, x, y)) base = b.h;
          if (!base) brailleLoose++;
          dots.push(sc.keep(dot.translate(x, -y, base)));
          brailleDots.at.push(x, -y);
        }
      if (dots.length) solid = sc.keep(solid.add(sc.keep(Manifold.union(dots))));
    }
    const holes = unionOf(sc, doc.shapes.filter((s) => s.hole && !isBraille(s)), true, env);
    const wide = widen(holes);
    if (wide) {
      const drill = sc.keep(sc.keep(wide.extrude(maxH + 2)).translate(0, 0, -1));
      solid = sc.keep(solid.subtract(drill));
    }
    // Hundidos: rebajan la pieza desde arriba. «Arriba» es la altura de la pieza que tienen debajo.
    for (const s of doc.shapes.filter((x) => !x.hole && x.sunk && x.sunk > 0 && !isBraille(x))) {
      const cs = widen(unionOf(sc, [s], true, env));
      if (!cs) continue;
      let top = 0;
      for (const o of solids) if (inside(worldContours(o), s.x, s.y)) top = Math.max(top, o.height);
      if (!top) top = maxH;
      // Si se hunde tanto como mide la pieza, la atraviesa.
      const from = s.sunk! >= top ? -1 : top - s.sunk!;
      solid = sc.keep(solid.subtract(sc.keep(sc.keep(cs.extrude(maxH - from + 1)).translate(0, 0, from))));
    }
    if (solid.isEmpty()) return null;

    let footprint = unionOf(sc, solids, true, env)!;
    if (holes) footprint = sc.keep(footprint.subtract(holes));
    const nb = boxOf(footprint.toPolygons() as Pt[][]);

    const mesh = solid.getMesh();
    const n = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(n * 3);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const v = mesh.vertProperties[i * mesh.numProp + k];
        positions[i * 3 + k] = v;
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    // La pieza se entrega apoyada en la esquina (0,0,0), lista para el laminador.
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] -= min[k];
    for (let i = 0; i < brailleDots.at.length; i++) brailleDots.at[i] -= min[i % 2];
    return {
      positions,
      indices: new Uint32Array(mesh.triVerts),
      size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      nominal: nb ? [nb.x1 - nb.x0, nb.y1 - nb.y0, max[2] - min[2]] : [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      pieces: solid.decompose().map((p) => sc.keep(p)).length,
      volume: solid.volume() / 1000,
      thin: thinArea(sc, footprint, MIN_WALL_PRINT),
      minHeight: minH,
      hidden: hiddenCount(sc, solids, (o, s) => !tapered(o) && o.height >= s.height, env),
      brailleLoose,
      brailleDots,
    };
  } finally {
    sc.free();
  }
}
