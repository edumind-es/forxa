import { simplifyClosed } from '../core/shapes';
import type { Pt } from '../core/types';

const NS = 'http://www.w3.org/2000/svg';
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline']);
const SKIP_TREE = new Set(['defs', 'clipPath', 'mask', 'symbol', 'pattern', 'marker', 'metadata', 'style', 'script', 'foreignObject', 'title', 'desc', 'filter', 'linearGradient', 'radialGradient']);
const UNSUPPORTED = new Set(['text', 'image', 'use', 'line']);
const ATTRS = ['d', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'points', 'transform'];
const NUM = String.raw`[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?`;
const MM_PER_PX = 25.4 / 96;

export interface Imported { groups: { contours: Pt[][] }[]; skipped: number }

/**
 * Lee las siluetas de un archivo SVG y las devuelve en milímetros.
 * El archivo es contenido ajeno: no se inserta tal cual en la página. Se copia a un SVG nuevo
 * solo la geometría (formas y transformaciones), sin scripts, estilos, imágenes ni enlaces.
 */
export function importSvg(text: string): Imported | null {
  if (text.length > 3_000_000) return null;
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
  const src = parsed.documentElement;
  if (!src || src.localName !== 'svg' || parsed.querySelector('parsererror')) return null;

  let skipped = 0, count = 0;
  const copy = (from: Element, to: Element) => {
    for (const child of Array.from(from.children)) {
      const tag = child.localName;
      if (SKIP_TREE.has(tag)) continue;
      if (UNSUPPORTED.has(tag) || (tag === 'svg')) { skipped++; continue; }
      if (tag !== 'g' && tag !== 'a' && !SHAPES.has(tag)) continue;
      if (++count > 3000) return;
      const el = document.createElementNS(NS, tag === 'a' ? 'g' : tag);
      for (const a of tag === 'g' || tag === 'a' ? ['transform'] : ATTRS) {
        const v = child.getAttribute(a);
        if (v !== null && v.length < 2_000_000) el.setAttribute(a, v);
      }
      to.appendChild(el);
      if (tag === 'g' || tag === 'a') copy(child, el);
    }
  };

  const root = document.createElementNS(NS, 'svg');
  const vb = (src.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const hasVb = vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0;
  if (hasVb) root.setAttribute('viewBox', vb.join(' '));
  const size = (name: 'width' | 'height', fallback: number) => {
    const v = (src.getAttribute(name) ?? '').trim();
    // Solo se aceptan medidas absolutas; los porcentajes no dicen nada sobre el tamaño real.
    return new RegExp(`^${NUM}(px|mm|cm|in|pt|pc)?$`).test(v) ? v : String(fallback);
  };
  root.setAttribute('width', size('width', hasVb ? vb[2] : 100));
  root.setAttribute('height', size('height', hasVb ? vb[3] : 100));
  copy(src, root);

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
  host.appendChild(root);
  document.body.appendChild(host);
  try {
    const groups: { contours: Pt[][] }[] = [];
    const toMm = (m: DOMMatrix, x: number, y: number): Pt => [
      (m.a * x + m.c * y + m.e) * MM_PER_PX,
      (m.b * x + m.d * y + m.f) * MM_PER_PX,
    ];
    /**
     * Recorre el trazo y devuelve sus puntos en mm. Empieza con pasos de 1 mm y parte por la mitad cada
     * tramo mientras se separe de la curva más de TOL: en las curvas pone los puntos justos y en las
     * esquinas los va acercando hasta clavarlas (a menos de 0,002 mm), en vez de redondearlas.
     */
    const TOL = 0.004;
    const sample = (el: SVGGeometryElement, m: DOMMatrix): Pt[] => {
      const len = el.getTotalLength();
      if (!(len > 0) || !isFinite(len)) return [];
      const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * MM_PER_PX;
      if (!(scale > 0)) return [];
      const at = (l: number): Pt => { const p = el.getPointAtLength(l); return toMm(m, p.x, p.y); };
      const n = Math.min(600, Math.max(16, Math.ceil(len * scale)));
      const pts: Pt[] = [];
      let budget = 8000;
      const refine = (l0: number, p0: Pt, l1: number, p1: Pt, depth: number) => {
        const arc = (l1 - l0) * scale;
        if (depth > 18 || budget <= 0 || arc < 0.002) return;
        const lm = (l0 + l1) / 2, pm = at(lm);
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], chord = Math.hypot(dx, dy);
        const dev = chord > 1e-9 ? Math.abs((pm[0] - p0[0]) * dy - (pm[1] - p0[1]) * dx) / chord : Math.hypot(pm[0] - p0[0], pm[1] - p0[1]);
        // Si el tramo es más largo que su cuerda, dentro hay una curva o una esquina, aunque el punto medio caiga en línea.
        if (dev <= TOL && arc - chord <= TOL) return;
        refine(l0, p0, lm, pm, depth + 1);
        pts.push(pm);
        budget--;
        refine(lm, pm, l1, p1, depth + 1);
      };
      let l0 = 0, p0 = at(0);
      for (let i = 1; i <= n; i++) {
        const l1 = (i / n) * len, p1 = at(l1);
        pts.push(p0);
        refine(l0, p0, l1, p1, 0);
        l0 = l1; p0 = p1;
      }
      return simplifyClosed(pts, TOL / 2);
    };

    for (const el of Array.from(root.querySelectorAll<SVGGeometryElement>([...SHAPES].join(',')))) {
      const m = el.getCTM();
      if (!m) continue;
      const contours: Pt[][] = [];
      if (el instanceof SVGPolygonElement || el instanceof SVGPolylineElement) {
        contours.push(Array.from(el.points).map((p) => toMm(m, p.x, p.y)));
      } else if (el instanceof SVGPathElement) {
        // Cada subtrazo (cada «M») es un contorno distinto: se muestrean por separado.
        const tmp = document.createElementNS(NS, 'path');
        el.parentNode!.appendChild(tmp);
        let cur = { x: 0, y: 0 };
        const first = new RegExp(`^([Mm])\\s*(${NUM})[\\s,]*(${NUM})`);
        for (const chunk of (el.getAttribute('d') ?? '').split(/(?=[Mm])/)) {
          const hit = first.exec(chunk.trim());
          if (!hit) continue;
          const rel = hit[1] === 'm';
          const start = { x: +hit[2] + (rel ? cur.x : 0), y: +hit[3] + (rel ? cur.y : 0) };
          let rest = chunk.trim().slice(hit[0].length);
          if (new RegExp(`^[\\s,]*${NUM}`).test(rest)) rest = (rel ? 'l' : 'L') + rest;
          tmp.setAttribute('d', `M${start.x} ${start.y}${rest}`);
          const pts = sample(tmp, m);
          if (pts.length >= 3) contours.push(pts);
          if (/[zZ]\s*$/.test(rest)) cur = start;
          else {
            const len = tmp.getTotalLength();
            const end = len > 0 ? tmp.getPointAtLength(len) : start;
            cur = { x: end.x, y: end.y };
          }
        }
        tmp.remove();
      } else {
        contours.push(sample(el, m));
      }
      const good = contours.filter((c) => c.length >= 3);
      if (good.length) groups.push({ contours: good });
    }
    return { groups, skipped };
  } finally {
    host.remove();
  }
}
