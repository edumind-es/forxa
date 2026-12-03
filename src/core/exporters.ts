import type { LaserResult, SolidResult } from './engine';
import { pathData } from './shapes';
import { BRAILLE } from './braille';
import { fitText } from './shapes';
import { FONTS, TOPS } from './types';
import type { Doc, Pt } from './types';

export const CUT_COLOR = '#ff0000';
export const ENGRAVE_COLOR = '#000000';

/** Unidades por milímetro dentro del SVG: 96 por pulgada, lo que suponen los navegadores y casi todos los programas. */
export const SVG_UNITS_PER_MM = 96 / 25.4;

/**
 * SVG para la cortadora láser. Corte = trazo rojo fino sin relleno. Grabado = relleno negro.
 *
 * ESCALA. El tamaño se declara en milímetros reales (width/height) y, además, las coordenadas van en
 * unidades de 96 por pulgada. Así el dibujo mide lo mismo en un programa que respeta los milímetros
 * que en uno que los ignora y supone 96 ppp (un fallo frecuente en programas de láser, que con
 * coordenadas en milímetros dibujan la pieza 3,78 veces más pequeña).
 */
export function laserSvg(r: LaserResult, margin = 1): string {
  const b = r.box ?? { x0: 0, y0: 0, x1: 10, y1: 10 };
  const k = SVG_UNITS_PER_MM;
  const w = +(b.x1 - b.x0 + margin * 2).toFixed(3);
  const h = +(b.y1 - b.y0 + margin * 2).toFixed(3);
  const move = (cs: Pt[][]) => cs.map((c) => c.map(([x, y]) => [(x - b.x0 + margin) * k, (y - b.y0 + margin) * k] as Pt));
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${+(w * k).toFixed(4)} ${+(h * k).toFixed(4)}">`,
    `  <!-- Forxa: ${w} x ${h} mm. 1 mm = ${+k.toFixed(6)} unidades (96 por pulgada). -->`,
  ];
  if (r.engrave.length)
    lines.push(`  <path id="grabado" d="${pathData(move(r.engrave), 4)}" fill="${ENGRAVE_COLOR}" fill-rule="evenodd" stroke="none"/>`);
  if (r.cut.length)
    lines.push(`  <path id="corte" d="${pathData(move(r.cut), 4)}" fill="none" stroke="${CUT_COLOR}" stroke-width="${+(0.1 * k).toFixed(4)}"/>`);
  lines.push('</svg>', '');
  return lines.join('\n');
}

/** STL binario en milímetros. */
export function solidStl(r: SolidResult): ArrayBuffer {
  const tris = r.indices.length / 3;
  const buf = new ArrayBuffer(84 + tris * 50);
  const dv = new DataView(buf);
  const header = 'Forxa STL (mm)';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, tris, true);
  const p = r.positions;
  let o = 84;
  for (let t = 0; t < tris; t++) {
    const a = r.indices[t * 3] * 3, b = r.indices[t * 3 + 1] * 3, c = r.indices[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const v of [nx, ny, nz]) { dv.setFloat32(o, v, true); o += 4; }
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) { dv.setFloat32(o, p[i + k], true); o += 4; }
    o += 2;
  }
  return buf;
}

export function projectJson(doc: Doc): string {
  return JSON.stringify({ app: 'forxa', ...doc }, null, 1);
}

/** Lee un proyecto guardado. Devuelve null si el archivo no es válido. */
export function parseProject(text: string): Doc | null {
  try {
    const d = JSON.parse(text);
    if (d?.app !== 'forxa' || d.version !== 1 || !Array.isArray(d.shapes)) return null;
    const num = (v: unknown, def: number, lo: number, hi: number) =>
      typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
    const kinds = ['rect', 'ellipse', 'polygon', 'star', 'heart', 'text', 'braille', 'path'];
    const contours = (v: unknown): Pt[][] | undefined => {
      if (!Array.isArray(v)) return undefined;
      let budget = 20000;
      const out: Pt[][] = [];
      for (const c of v.slice(0, 2000)) {
        if (!Array.isArray(c)) continue;
        const pts = c
          .filter((p: any) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && typeof p[0] === 'number' && typeof p[1] === 'number')
          .slice(0, budget)
          .map((p: any) => [num(p[0], 0, -1, 1), num(p[1], 0, -1, 1)] as Pt);
        budget -= pts.length;
        if (pts.length >= 3) out.push(pts);
      }
      return out;
    };
    const kept = d.shapes.filter((s: any) => s && kinds.includes(s.kind) && (s.kind !== 'path' || Array.isArray(s.pts)));
    // Los identificadores se renuevan al abrir; los encajes siguen apuntando a su pieza.
    const ids = new Map<unknown, string>(kept.slice(0, 500).map((s: any, i: number) => [s.id, `p${i}`]));
    const joint = (j: any) =>
      j && ['tab', 'slot', 'notch', 'socket'].includes(j.type)
        ? { type: j.type, w: num(j.w, 8, 0, 500), x: num(j.x, 0, -1000, 1000), d: num(j.d, 5, 0, 200), of: ids.get(j.of) }
        : undefined;
    const shapes = kept
      .slice(0, 500)
      .map((s: any, i: number) => ({
        id: `p${i}`,
        kind: s.kind,
        x: num(s.x, 0, -5000, 5000),
        y: num(s.y, 0, -5000, 5000),
        w: num(s.w, 30, 0.5, 2000),
        h: num(s.h, 30, 0.5, 2000),
        rot: num(s.rot, 0, -360, 360),
        hole: s.hole === true,
        height: num(s.height, 3, 0.2, 500),
        // «Plana» no se apunta: es la de las piezas que no dicen nada.
        top: TOPS.includes(s.top) && s.top !== TOPS[0] ? s.top : undefined,
        laser: s.laser === 'engrave' ? 'engrave' : 'cut',
        text: typeof s.text === 'string' ? s.text.slice(0, 60) : undefined,
        // La redonda no se apunta: es la de los textos que no dicen nada.
        font: s.kind === 'text' && FONTS.includes(s.font) && s.font !== FONTS[0] ? s.font : undefined,
        sides: s.sides === undefined ? undefined : num(s.sides, 5, 3, 12),
        radius: s.radius === undefined ? undefined : num(s.radius, 0, 0, 1000),
        pts: s.kind === 'path' ? contours(s.pts) : undefined,
        joint: joint(s.joint),
        flip: s.flip === true ? true : undefined,
        sunk: typeof s.sunk === 'number' && s.sunk > 0 && s.hole !== true ? num(s.sunk, 1, 0.2, 100) : undefined,
      }))
      // El braille tiene tamaño fijo y no admite agujero, hundido, espejo ni encaje: se ignora lo que traiga el archivo.
      .map((s: any) =>
        s.kind === 'braille'
          ? fitText({ ...s, hole: false, laser: 'engrave', height: BRAILLE.f, top: undefined, joint: undefined, flip: undefined, sunk: undefined })
          : s,
      );
    return {
      version: 1,
      mode: d.mode === 'laser' ? 'laser' : 'print',
      shapes,
      printer: { w: num(d.printer?.w, 220, 50, 1000), d: num(d.printer?.d, 220, 50, 1000), h: num(d.printer?.h, 250, 50, 1000) },
      laser: { w: num(d.laser?.w, 500, 50, 2000), d: num(d.laser?.d, 390, 50, 2000) },
      thickness: num(d.thickness, 3, 1, 20),
      fit: num(d.fit, 0, -1, 1),
      kerf: num(d.kerf, 0, 0, 1),
      grow: num(d.grow, 0, -0.5, 0.5),
      color: typeof d.color === 'string' && /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#3b82f6',
    };
  } catch {
    return null;
  }
}
