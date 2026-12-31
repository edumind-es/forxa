import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { alignShapes, shapeBox } from '../src/core/arrange';
import { BRAILLE, brailleUnicode, toBraille } from '../src/core/braille';
import { checkLaser, checkSolid } from '../src/core/checks';
import { buildLaser, buildSolid, initEngine, nesting } from '../src/core/engine';
import { laserSvg, parseProject, projectJson, solidStl } from '../src/core/exporters';
import { fitText, makeShape, setFont, worldContours } from '../src/core/shapes';
import { emptyDoc, FONTS, type Doc, type FontId } from '../src/core/types';

beforeAll(async () => {
  await initEngine();
  const files = {
    round: 'fredoka/files/fredoka-latin-600-normal.woff',
    story: 'fraunces/files/fraunces-latin-700-normal.woff',
    plain: 'space-grotesk/files/space-grotesk-latin-700-normal.woff',
  } as const;
  for (const id of FONTS) {
    const buf = readFileSync('node_modules/@fontsource/' + files[id]);
    setFont(opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), id);
  }
});

/** Llavero: placa 50×20, agujero de 5 mm y nombre en relieve. */
function keyring(): Doc {
  const doc = emptyDoc('print');
  const plate = { ...makeShape('rect', 100, 100), w: 50, h: 20, radius: 4 };
  const hole = { ...makeShape('ellipse', 81, 100), w: 5, h: 5, hole: true };
  const name = fitText({ ...makeShape('text', 105, 100), text: 'Uxía', h: 9 });
  doc.shapes = [plate, hole, name];
  return doc;
}

describe('figuras', () => {
  it('miden exactamente lo que dicen', () => {
    for (const kind of ['rect', 'ellipse', 'polygon', 'star', 'heart'] as const) {
      const s = { ...makeShape(kind, 0, 0), w: 40, h: 20 };
      const xs = worldContours(s).flat().map((p) => p[0]);
      const ys = worldContours(s).flat().map((p) => p[1]);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(40, 1);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(20, 1);
    }
  });
  it('el texto tiene letras con acentos y su alto en mm', () => {
    const s = fitText({ ...makeShape('text', 0, 0), text: 'Ñandú', h: 12 });
    const ys = worldContours(s).flat().map((p) => p[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(12, 3);
    expect(s.w).toBeGreaterThan(20);
  });
});

describe('impresión 3D', () => {
  it('construye un llavero de una sola pieza con relieve', () => {
    const doc = keyring();
    const r = buildSolid(doc)!;
    expect(r.size[0]).toBeCloseTo(50, 1);
    expect(r.size[1]).toBeCloseTo(20, 1);
    expect(r.size[2]).toBeCloseTo(5, 3);
    expect(r.pieces).toBe(1);
    // placa menos agujero, más algo de relieve
    const plate = (50 * 20 - (16 - Math.PI * 4) * 1 - Math.PI * 2.5 ** 2) * 3 / 1000;
    expect(r.volume).toBeGreaterThan(plate);
    expect(r.volume).toBeLessThan(plate + 0.5);
    expect(checkSolid(doc, r)).toEqual([{ level: 'ok', key: 'check.ok' }]);
  });
  it('exporta un STL binario coherente', () => {
    const r = buildSolid(keyring())!;
    const stl = solidStl(r);
    const tris = new DataView(stl).getUint32(80, true);
    expect(tris).toBe(r.indices.length / 3);
    expect(stl.byteLength).toBe(84 + tris * 50);
  });
  it('avisa de piezas sueltas, de tamaño y de diseño vacío', () => {
    const doc = keyring();
    doc.shapes.push({ ...makeShape('star', 200, 100) });
    expect(checkSolid(doc, buildSolid(doc)).map((c) => c.key)).toContain('check.loose');
    doc.shapes[0].w = 400;
    expect(checkSolid(doc, buildSolid(doc)).map((c) => c.key)).toContain('check.tooBigPrint');
    expect(checkSolid(emptyDoc(), buildSolid(emptyDoc()))[0].level).toBe('stop');
  });
  it('avisa de paredes demasiado finas', () => {
    const doc = emptyDoc();
    doc.shapes = [{ ...makeShape('rect', 0, 0), w: 40, h: 0.5 }];
    expect(checkSolid(doc, buildSolid(doc)).map((c) => c.key)).toContain('check.thinPrint');
    doc.shapes = [fitText({ ...makeShape('text', 0, 0), text: 'Hola', h: 3 })];
    expect(checkSolid(doc, buildSolid(doc)).map((c) => c.key)).toContain('check.thinPrint');
  });
});

describe('corte láser', () => {
  it('separa corte y grabado y exporta en milímetros', () => {
    const doc = { ...keyring(), mode: 'laser' as const };
    const r = buildLaser(doc);
    expect(r.cut.length).toBe(2); // contorno + agujero
    expect(r.engrave.length).toBeGreaterThan(3);
    expect(r.pieces).toBe(1);
    const svg = laserSvg(r);
    // Tamaño declarado en mm y coordenadas a 96 por pulgada: 52 mm = 196,5354 unidades.
    expect(svg).toContain('width="52mm" height="22mm" viewBox="0 0 196.5354 83.1496"');
    expect(svg).toContain('stroke="#ff0000"');
    expect(svg).toContain('fill="#000000"');
    expect(checkLaser(doc, r)).toEqual([{ level: 'ok', key: 'check.ok' }]);
  });
  it('une las figuras que se tocan en un solo contorno', () => {
    const doc = emptyDoc('laser');
    doc.shapes = [makeShape('ellipse', 0, 0), makeShape('ellipse', 20, 0)];
    expect(buildLaser(doc).cut.length).toBe(1);
  });
  it('corta de dentro afuera: los agujeros antes que el borde de su pieza', () => {
    const doc = emptyDoc('laser');
    doc.shapes = [
      { ...makeShape('rect', 100, 100), w: 90, h: 30 },
      fitText({ ...makeShape('text', 100, 100), text: 'Boa', h: 14, hole: true }),
    ];
    const r = buildLaser(doc);
    const depth = nesting(r.cut);
    // Ningún contorno va antes que otro que tenga dentro.
    expect(depth).toEqual([...depth].sort((a, b) => b - a));
    expect(depth[depth.length - 1]).toBe(0);
    // El SVG respeta ese orden: el borde de la placa (el contorno más grande) es lo último del corte.
    const d = /id="corte" d="([^"]+)"/.exec(laserSvg(r))![1];
    const last = d.split('M').pop()!;
    expect(last.split('L').length).toBe(4);
  });
  it('avisa de los trozos que quedan sueltos dentro de un agujero', () => {
    const doc = emptyDoc('laser');
    doc.shapes = [
      { ...makeShape('rect', 100, 100), w: 90, h: 30 },
      fitText({ ...makeShape('text', 100, 100), text: 'Boa', h: 14, hole: true }),
    ];
    const r = buildLaser(doc);
    expect(r.islands).toBe(3); // el hueco de la «B» (en esta letra es uno solo), el de la «o» y el de la «a»
    expect(checkLaser(doc, r)).toContainEqual({ level: 'warn', key: 'check.islands', vars: { n: 3 } });
    // Un llavero normal no tiene trozos sueltos.
    expect(buildLaser({ ...keyring(), mode: 'laser' }).islands).toBe(0);
  });
  it('avisa si un hueco es más estrecho que el ancho de corte y desaparece', () => {
    const doc = emptyDoc('laser');
    doc.shapes = [
      { ...makeShape('rect', 100, 100), w: 60, h: 30 },
      { ...makeShape('rect', 100, 100), w: 40, h: 0.25, hole: true },
    ];
    expect(buildLaser(doc).lost).toBe(0);
    doc.kerf = 0.3;
    const r = buildLaser(doc);
    expect(r.cut.length).toBe(1);
    expect(r.lost).toBe(1);
    expect(checkLaser(doc, r)).toContainEqual({ level: 'warn', key: 'check.kerfLost', vars: { k: '0,3' } });
  });
});

describe('proyectos', () => {
  it('se guardan y se vuelven a abrir', () => {
    const doc = keyring();
    const back = parseProject(projectJson(doc))!;
    expect(back.shapes.length).toBe(3);
    expect(back.shapes[2].text).toBe('Uxía');
    expect(buildSolid(back)!.volume).toBeCloseTo(buildSolid(doc)!.volume, 5);
  });
  it('rechaza archivos que no son proyectos', () => {
    expect(parseProject('{"hola":1}')).toBeNull();
    expect(parseProject('no es json')).toBeNull();
  });
});

import { mergeContours } from '../src/core/engine';
import { makePathShape, simplify } from '../src/core/shapes';
import { stampContours, stamps } from '../src/stamps';

describe('dibujos libres, biblioteca y archivos importados', () => {
  it('todas las formas de la biblioteca son una sola pieza dentro de su cuadro', () => {
    for (const s of stamps) {
      const contours = stampContours(s.id);
      expect(contours.length, s.id).toBeGreaterThan(0);
      const doc = emptyDoc();
      doc.shapes = [makePathShape(contours)!];
      const r = buildSolid(doc)!;
      expect(r.pieces, s.id).toBe(1);
      expect(Math.max(r.size[0], r.size[1]), s.id).toBeLessThanOrEqual(100.01);
    }
  });
  it('un dibujo que se cruza a sí mismo se convierte en una figura válida', () => {
    const eight = mergeContours([{ contours: [[[0, 0], [20, 20], [20, 0], [0, 20]]] }]);
    const doc = emptyDoc();
    doc.shapes = [makePathShape(eight)!];
    expect(buildSolid(doc)!.volume).toBeCloseTo((2 * 100 * 3) / 1000, 3);
  });
  it('una figura libre conserva su tamaño, se guarda y se abre igual', () => {
    const s = makePathShape([[[10, 10], [70, 10], [70, 40], [10, 40]]])!;
    expect([s.x, s.y, s.w, s.h]).toEqual([40, 25, 60, 30]);
    const doc = emptyDoc();
    doc.shapes = [{ ...s, w: 30 }];
    const back = parseProject(projectJson(doc))!;
    expect(buildSolid(back)!.size[0]).toBeCloseTo(30, 3);
  });
  it('fusiona los archivos con agujeros (regla par-impar) y limita su tamaño', () => {
    const ring = mergeContours([{ contours: [[[0, 0], [10, 0], [10, 10], [0, 10]], [[3, 3], [7, 3], [7, 7], [3, 7]]] }], 'EvenOdd');
    expect(ring.length).toBe(2);
    const circle = Array.from({ length: 5000 }, (_, i) => [50 * Math.cos(i / 5000 * 6.2832), 50 * Math.sin(i / 5000 * 6.2832)] as [number, number]);
    const few = mergeContours([{ contours: [circle] }], 'NonZero', 500);
    expect(few[0].length).toBeLessThanOrEqual(500);
    expect(simplify([[0, 0], [5, 0.001], [10, 0], [10, 10]], 0.05).length).toBe(3);
  });
});

import { addFoot, addTab, findSeat, jointEnv, removeJoint, syncJoints } from '../src/core/joints';

describe('encajes: piezas que se quedan de pie', () => {
  const pine = () => ({ ...makePathShape(stampContours('pine'))!, id: 'pino', x: 50, y: 50, w: 32, h: 40 });
  const laserDoc = (shapes: any[]) => ({ ...emptyDoc('laser'), shapes });

  it('la pestaña sobresale el grosor del material y su ranura mide lo mismo', () => {
    const { doc, socketId } = addTab(laserDoc([pine()]), 'pino')!;
    const r = buildLaser(doc);
    const socket = doc.shapes.find((s) => s.id === socketId)!;
    const piece = doc.shapes.find((s) => s.id === 'pino')!;
    expect(socket.hole).toBe(true);
    expect(socket.h).toBe(3);
    expect(socket.w).toBe(piece.joint!.w);
    // Solo la pieza se corta (la ranura suelta no es pieza): 40 de alto + 3 de pestaña.
    expect(r.pieces).toBe(1);
    expect(r.box!.y1 - r.box!.y0).toBeCloseTo(43, 2);
    expect(checkLaser(doc, r).map((c) => c.key)).not.toContain('check.noSocket');
  });

  it('la ranura dentro de una base hace un agujero exacto y todo cambia con el grosor', () => {
    const base = { ...makeShape('rect', 50, 120), id: 'suelo', w: 100, h: 60 };
    let { doc, socketId } = addTab(laserDoc([base, pine()]), 'pino')!;
    doc = { ...doc, shapes: doc.shapes.map((s) => (s.id === socketId ? { ...s, x: 50, y: 120 } : s)) };
    const area = (d: Doc) => {
      const r = buildLaser(d);
      // área del suelo = contorno exterior menos agujero
      const poly = (c: number[][]) => Math.abs(c.reduce((a, p, i) => a + p[0] * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * p[1], 0) / 2);
      const hole = r.cut.map(poly).sort((a, b) => a - b)[0];
      return { hole, r };
    };
    const w = doc.shapes.find((s) => s.id === 'pino')!.joint!.w;
    expect(area(doc).hole).toBeCloseTo(w * 3, 3);
    const thicker = syncJoints({ ...doc, thickness: 4, fit: -0.1 });
    expect(area(thicker).hole).toBeCloseTo((w - 0.1) * 3.9, 3);
    expect(area(thicker).r.box!.y0).toBeCloseTo(30, 2);
    // la pestaña ahora mide 4 mm: el pino llega hasta y = 70 + 4
    const pineOnly = buildLaser({ ...thicker, shapes: thicker.shapes.filter((s) => s.id === 'pino') });
    expect(pineOnly.box!.y1).toBeCloseTo(74, 2);
  });

  it('el pie cruzado: dos piezas con ranuras del grosor del material que suman la altura del pie', () => {
    const doc = addFoot(laserDoc([pine()]), 'pino')!;
    const piece = doc.shapes.find((s) => s.id === 'pino')!;
    const foot = doc.shapes.find((s) => s.joint?.type === 'notch')!;
    expect(piece.joint!.type).toBe('slot');
    expect(foot.h).toBeCloseTo(piece.joint!.d + foot.joint!.d, 5);
    const r = buildLaser(doc);
    expect(r.pieces).toBe(2);
    const whole = buildLaser(laserDoc([pine(), { ...foot, joint: undefined }]));
    const poly = (c: number[][]) => Math.abs(c.reduce((a, p, i) => a + p[0] * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * p[1], 0) / 2);
    const total = (x: { cut: number[][][] }) => x.cut.map(poly).reduce((a, b) => a + b, 0);
    // cada ranura quita grosor × profundidad
    expect(total(whole) - total(r)).toBeCloseTo(3 * piece.joint!.d * 2, 1);
  });

  it('busca material donde apoyar el encaje (en un banco, una pata y no el hueco)', () => {
    const bench = { ...makePathShape(stampContours('bench'))!, id: 'banco', w: 60, h: 40 };
    expect(Math.abs(findSeat(bench, 2, 18)!)).toBeGreaterThan(15);
    const { doc } = addTab(laserDoc([bench]), 'banco')!;
    expect(buildLaser(doc).pieces).toBe(1);
    expect(doc.shapes[0].joint!.w).toBeLessThan(6);
    expect(checkLaser(doc, buildLaser(doc)).map((c) => c.key)).not.toContain('check.thinLaser');
  });

  it('en 3D la ranura lleva holgura y la pieza toma la altura del material', () => {
    const d = { ...emptyDoc('print'), shapes: [{ ...pine(), height: 6 }] };
    expect(jointEnv(d).slot).toBe(3.2);
    const { doc } = addTab(d, 'pino')!;
    expect(doc.shapes[0].height).toBe(3);
    expect(checkSolid(doc, buildSolid(doc)).map((c) => c.key)).not.toContain('check.jointHeight');
    const tall = { ...doc, shapes: doc.shapes.map((s) => (s.id === 'pino' ? { ...s, height: 6 } : s)) };
    expect(checkSolid(tall, buildSolid(tall)).map((c) => c.key)).toContain('check.jointHeight');
  });

  it('quitar el encaje se lleva la ranura; guardar y abrir conserva el vínculo', () => {
    const { doc } = addTab(laserDoc([pine()]), 'pino')!;
    expect(removeJoint(doc, 'pino').shapes.length).toBe(1);
    const back = parseProject(projectJson(doc))!;
    const piece = back.shapes.find((s) => s.joint?.type === 'tab')!;
    expect(back.shapes.find((s) => s.joint?.type === 'socket')!.joint!.of).toBe(piece.id);
    expect(back.thickness).toBe(3);
    const orphan = { ...doc, shapes: doc.shapes.filter((s) => s.joint?.type !== 'socket') };
    expect(checkLaser(orphan, buildLaser(orphan)).map((c) => c.key)).toContain('check.noSocket');
  });
});

import { simplifyClosed } from '../src/core/shapes';
import { dictionaries, lang, t } from '../src/i18n';
import { parseSight, sightHash } from '../src/a11y';

describe('fluidez: contornos ligeros', () => {
  it('un texto usa pocos puntos por letra sin perder su forma', () => {
    const s = fitText({ ...makeShape('text', 0, 0), text: 'Obradoiro de fabricar 26', h: 10 });
    const pts = worldContours(s).reduce((n, c) => n + c.length, 0);
    // Antes de aligerar salían unos 200 puntos por letra.
    expect(pts / 23).toBeLessThan(100);
    expect(worldContours(s).every((c) => c.length >= 3)).toBe(true);
  });
  it('aligerar un contorno cerrado conserva sus esquinas', () => {
    const square: [number, number][] = [];
    for (let i = 0; i < 40; i++) square.push([i / 4, 0]);
    for (let i = 0; i < 40; i++) square.push([10, i / 4]);
    for (let i = 0; i < 40; i++) square.push([10 - i / 4, 10]);
    for (let i = 0; i < 40; i++) square.push([0, 10 - i / 4]);
    const slim = simplifyClosed(square, 0.01);
    expect(slim.length).toBe(4);
    expect(slim).toEqual(expect.arrayContaining([[0, 0], [10, 0], [10, 10], [0, 10]]));
  });
  it('un trazo a mano que acaba justo donde empezó sigue siendo una figura', () => {
    const oval: [number, number][] = [];
    for (let i = 0; i < 40; i++) oval.push([10 * Math.cos((i / 40) * 2 * Math.PI), 6 * Math.sin((i / 40) * 2 * Math.PI)]);
    oval.push(oval[0]);
    // Con la versión para líneas abiertas se perdía todo (de ahí el fallo).
    expect(simplify(oval, 0.3).length).toBe(2);
    const pts = simplifyClosed(oval, 0.3);
    expect(pts.length).toBeGreaterThanOrEqual(3);
    expect(mergeContours([{ contours: [pts] }]).length).toBe(1);
  });
  it('con una sola figura los avisos van en singular, en los dos idiomas', () => {
    expect(t('multi.count', { n: 1 })).toMatch(/^1 figura elegida\./);
    expect(t('multi.count', { n: 2 })).toMatch(/^2 figuras elegidas\./);
    expect(t('check.islands', { n: 1 })).toMatch(/^Hay 1 trozo dentro/);
    lang.value = 'gl';
    expect(t('multi.count', { n: 1 })).toMatch(/^1 figura escollida\./);
    expect(t('check.brailleNoBase', { n: 1 })).toMatch(/^Hai 1 punto de braille/);
    lang.value = 'es';
    for (const k of Object.keys(dictionaries.es).filter((k) => k.endsWith('.one'))) expect(dictionaries.es[k.slice(0, -4)]).toBeDefined();
  });
});

describe('figuras tapadas', () => {
  const plate = { ...makeShape('rect', 100, 100), w: 60, h: 40 };
  const star = { ...makeShape('star', 100, 100), w: 20, h: 20 };
  it('en láser avisa si una figura de corte queda dentro de otra de corte', () => {
    const doc = { ...emptyDoc('laser'), shapes: [plate, star] };
    expect(checkLaser(doc, buildLaser(doc)).map((c) => c.key)).toContain('check.hiddenLaser');
    for (const fix of [{ laser: 'engrave' as const }, { hole: true }, { x: 131 }]) {
      const ok = { ...doc, shapes: [plate, { ...star, ...fix }] };
      expect(checkLaser(ok, buildLaser(ok)).map((c) => c.key)).not.toContain('check.hiddenLaser');
    }
  });
  it('en 3D avisa si queda tapada por otra igual de alta, y no si sobresale', () => {
    const doc = { ...emptyDoc('print'), shapes: [plate, star] };
    expect(checkSolid(doc, buildSolid(doc)).map((c) => c.key)).toContain('check.hiddenPrint');
    const relief = { ...doc, shapes: [plate, { ...star, height: 5 }] };
    expect(checkSolid(relief, buildSolid(relief))).toEqual([{ level: 'ok', key: 'check.ok' }]);
  });
});

describe('alinear varias figuras', () => {
  const trio = () => [
    { ...makeShape('rect', 20, 10), w: 40, h: 20 },
    { ...makeShape('ellipse', 80, 50), w: 10, h: 10 },
    { ...makeShape('star', 50, 90), w: 30, h: 30, rot: 20 },
  ];
  it('lleva todas al mismo borde sin cambiar su tamaño ni su giro', () => {
    const shapes = trio();
    const ids = shapes.map((s) => s.id);
    const edge = { left: 'x0', right: 'x1', top: 'y0', bottom: 'y1' } as const;
    for (const how of ['left', 'right', 'top', 'bottom'] as const) {
      const before = shapes.map(shapeBox).map((b) => b[edge[how]]);
      const target = how === 'left' || how === 'top' ? Math.min(...before) : Math.max(...before);
      const out = alignShapes(shapes, ids, how);
      for (const s of out) expect(shapeBox(s)[edge[how]]).toBeCloseTo(target, 2);
      out.forEach((s, i) => expect([s.w, s.h, s.rot]).toEqual([shapes[i].w, shapes[i].h, shapes[i].rot]));
      // La que ya estaba en ese borde no se mueve.
      expect(out.some((s, i) => s === shapes[i])).toBe(true);
    }
  });
  it('al centro: todas comparten el eje y solo se mueven en esa dirección', () => {
    const shapes = trio();
    const ids = shapes.map((s) => s.id);
    const x = alignShapes(shapes, ids, 'centerX');
    const mids = x.map(shapeBox).map((b) => (b.x0 + b.x1) / 2);
    for (const m of mids) expect(m).toBeCloseTo(mids[0], 2);
    x.forEach((s, i) => expect(s.y).toBe(shapes[i].y));
    const y = alignShapes(shapes, ids, 'centerY');
    const midsY = y.map(shapeBox).map((b) => (b.y0 + b.y1) / 2);
    for (const m of midsY) expect(m).toBeCloseTo(midsY[0], 2);
    y.forEach((s, i) => expect(s.x).toBe(shapes[i].x));
  });
  it('solo mueve las elegidas, y con menos de dos no hace nada', () => {
    const shapes = trio();
    const out = alignShapes(shapes, [shapes[0].id, shapes[1].id], 'left');
    expect(out[2]).toBe(shapes[2]);
    expect(shapeBox(out[1]).x0).toBeCloseTo(0, 2);
    expect(alignShapes(shapes, [shapes[0].id], 'left')).toBe(shapes);
  });
});

describe('idiomas', () => {
  it('castellano y gallego tienen exactamente los mismos textos', () => {
    expect(Object.keys(dictionaries.gl).sort()).toEqual(Object.keys(dictionaries.es).sort());
  });
});

import { calibrationShapes, CALIBRATION_FITS } from '../src/core/joints';

describe('espejo', () => {
  it('voltea un dibujo de lado a lado sin cambiar su tamaño ni su área', () => {
    // Una «L»: claramente distinta de su espejo.
    const ele = makePathShape([[[0, 0], [10, 0], [10, 30], [30, 30], [30, 40], [0, 40]]])!;
    const flipped = { ...ele, flip: true };
    const xs = (s: typeof ele) => worldContours(s).flat().map((p) => +(p[0] - s.x).toFixed(3));
    expect(xs(flipped).sort()).toEqual(xs(ele).map((x) => -x || 0).sort());
    const a = buildLaser({ ...emptyDoc('laser'), shapes: [ele] });
    const b = buildLaser({ ...emptyDoc('laser'), shapes: [flipped] });
    expect(b.cut.length).toBe(1);
    expect(b.box).toEqual(a.box);
    // El palo de la «L» (la parte de arriba) pasa de la izquierda a la derecha.
    const top = (r: typeof a) => r.cut[0].filter((p) => p[1] < ele.y - 12).map((p) => p[0]);
    expect(Math.max(...top(a))).toBeLessThan(ele.x);
    expect(Math.min(...top(b))).toBeGreaterThan(ele.x);
  });
  it('un texto en espejo sigue siendo imprimible y se guarda con el proyecto', () => {
    const doc = keyring();
    doc.shapes[2] = { ...doc.shapes[2], flip: true };
    const r = buildSolid(doc)!;
    expect(r.pieces).toBe(1);
    expect(r.volume).toBeCloseTo(buildSolid(keyring())!.volume, 2);
    expect(parseProject(projectJson(doc))!.shapes[2].flip).toBe(true);
  });
});

describe('hundido', () => {
  const plate = { ...makeShape('rect', 100, 100), w: 60, h: 40, height: 4 };
  const dent = { ...makeShape('rect', 100, 100), w: 20, h: 10, sunk: 1, laser: 'engrave' as const };
  it('en 3D rebaja la pieza la profundidad pedida, sin cambiar su altura', () => {
    const doc = { ...emptyDoc('print'), shapes: [plate, dent] };
    const r = buildSolid(doc)!;
    expect(r.size[2]).toBeCloseTo(4, 3);
    expect(r.volume).toBeCloseTo((60 * 40 * 4 - 20 * 10 * 1) / 1000, 3);
    expect(r.pieces).toBe(1);
    expect(checkSolid(doc, r)).toEqual([{ level: 'ok', key: 'check.ok' }]);
  });
  it('si se hunde tanto como mide la pieza, la atraviesa', () => {
    const r = buildSolid({ ...emptyDoc('print'), shapes: [plate, { ...dent, sunk: 9 }] })!;
    expect(r.volume).toBeCloseTo((60 * 40 * 4 - 20 * 10 * 4) / 1000, 3);
  });
  it('en láser es una figura grabada, y se guarda con el proyecto', () => {
    const doc = { ...emptyDoc('laser'), shapes: [plate, dent] };
    const r = buildLaser(doc);
    expect(r.cut.length).toBe(1);
    expect(r.engrave.length).toBe(1);
    expect(checkLaser(doc, r)).toEqual([{ level: 'ok', key: 'check.ok' }]);
    expect(parseProject(projectJson(doc))!.shapes[1].sunk).toBe(1);
  });
});

describe('pieza de prueba de holgura', () => {
  it('en láser: cinco ranuras del grosor más cada holgura, rotuladas, y una pieza para probar', () => {
    const doc = { ...emptyDoc('laser'), thickness: 3 };
    doc.shapes = calibrationShapes(doc, 110, 110);
    const slots = doc.shapes.filter((s) => s.hole);
    expect(slots.map((s) => s.h)).toEqual(CALIBRATION_FITS.map((f) => +(3 + f).toFixed(2)));
    expect(doc.shapes.filter((s) => s.kind === 'text').map((s) => s.text)).toEqual(['-0,2', '-0,1', '0', '+0,1', '+0,2']);
    const r = buildLaser(doc);
    // placa con sus cinco ranuras + la piececita de prueba
    expect(r.pieces).toBe(2);
    expect(r.cut.length).toBe(7);
    expect(r.engrave.length).toBeGreaterThanOrEqual(5);
    expect(checkLaser(doc, r).some((c) => c.level === 'stop')).toBe(false);
  });
  it('en 3D: las ranuras llevan además el aire de la impresora y todo mide el grosor', () => {
    const doc = { ...emptyDoc('print'), thickness: 4 };
    doc.shapes = calibrationShapes(doc, 110, 110);
    expect(doc.shapes.filter((s) => s.hole).map((s) => s.h)).toEqual(CALIBRATION_FITS.map((f) => +(4 + f + 0.2).toFixed(2)));
    const r = buildSolid(doc)!;
    expect(r.size[2]).toBeCloseTo(4, 3);
    expect(r.pieces).toBe(2);
    expect(checkSolid(doc, r).some((c) => c.level === 'stop')).toBe(false);
  });
});

import { circleSegments, CURVE_TOL } from '../src/core/shapes';
import { SVG_UNITS_PER_MM } from '../src/core/exporters';

/** Área de un polígono (mm²) */
const polyArea = (c: [number, number][]) => Math.abs(c.reduce((a, p, i) => a + p[0] * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * p[1], 0)) / 2;
/** Coordenadas del trazo de corte de un SVG exportado, ya en milímetros */
const cutMm = (svg: string) => /id="corte" d="([^"]+)"/.exec(svg)![1].split('M').filter(Boolean).map((c) => c.replace('Z', '').split('L').map((p) => p.split(',').map((v) => +v / SVG_UNITS_PER_MM) as [number, number]));

describe('precisión: lo fabricado mide lo diseñado', () => {
  it('las curvas no se separan de la figura ideal más de 5 milésimas, sea cual sea el tamaño', () => {
    for (const d of [3, 5, 20, 50, 100, 200, 400]) {
      const c = worldContours({ ...makeShape('ellipse', 0, 0), w: d, h: d })[0];
      const worst = Math.max(...c.map((p, i) => { const q = c[(i + 1) % c.length]; return d / 2 - Math.hypot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }));
      expect(worst).toBeLessThanOrEqual(CURVE_TOL + 1e-9);
      // El ancho y el alto siguen saliendo exactos.
      expect(Math.max(...c.map((p) => p[0])) - Math.min(...c.map((p) => p[0]))).toBeCloseTo(d, 9);
      expect(Math.max(...c.map((p) => p[1])) - Math.min(...c.map((p) => p[1]))).toBeCloseTo(d, 9);
      // Y el área: menos de 7 centésimas por ciento en círculos de 20 mm o más (antes, 13).
      if (d >= 20) expect(Math.abs(polyArea(c) / (Math.PI * d * d / 4) - 1)).toBeLessThan(0.0007);
    }
    expect(circleSegments(100)).toBeGreaterThan(circleSegments(10));
  });
  it('las esquinas redondeadas también', () => {
    for (const r of [2, 10, 40]) {
      const c = worldContours({ ...makeShape('rect', 0, 0), w: 200, h: 100, radius: r })[0];
      const ideal = 200 * 100 - (4 - Math.PI) * r * r;
      // el error de área, repartido por el arco, es una fracción de la tolerancia
      expect(Math.abs(polyArea(c) - ideal) / (2 * Math.PI * r)).toBeLessThan(CURVE_TOL);
    }
  });
  it('un texto grande sigue la letra tan de cerca como uno pequeño', () => {
    const pts = (h: number) => worldContours(fitText({ ...makeShape('text', 0, 0), text: 'So', h })).reduce((n, c) => n + c.length, 0);
    expect(pts(100)).toBeGreaterThan(pts(10) * 1.5);
    const a = fitText({ ...makeShape('text', 0, 0), text: 'So', h: 10 }), b = fitText({ ...makeShape('text', 0, 0), text: 'So', h: 100 });
    expect(b.w / b.h).toBeCloseTo(a.w / a.h, 2);
  });
  it('el SVG de la cortadora mide lo mismo leído en milímetros que a 96 por pulgada', () => {
    const doc = { ...emptyDoc('laser'), shapes: [{ ...makeShape('rect', 137.3, 91.7), w: 50, h: 20 }] };
    const svg = laserSvg(buildLaser(doc));
    const [, wmm, vbw] = /width="([\d.]+)mm".*viewBox="0 0 ([\d.]+) /.exec(svg)!.map(Number);
    expect(vbw / wmm).toBeCloseTo(96 / 25.4, 5);
    const c = cutMm(svg)[0];
    expect(Math.max(...c.map((p) => p[0])) - Math.min(...c.map((p) => p[0]))).toBeCloseTo(50, 4);
    expect(Math.max(...c.map((p) => p[1])) - Math.min(...c.map((p) => p[1]))).toBeCloseTo(20, 4);
  });
  it('ancho de corte del láser: el recorrido se aparta medio ancho y la pieza sale a su medida', () => {
    const plate = { ...makeShape('rect', 100, 100), w: 50, h: 20 };
    const hole = { ...makeShape('rect', 100, 100), w: 10, h: 6, hole: true };
    const doc = { ...emptyDoc('laser'), shapes: [plate, hole], kerf: 0.2 };
    const r = buildLaser(doc);
    const sizes = cutMm(laserSvg(r)).map((c) => [Math.max(...c.map((p) => p[0])) - Math.min(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1])) - Math.min(...c.map((p) => p[1]))]).sort((a, b) => b[0] - a[0]);
    // El borde se recorre 0,1 mm por fuera (el rayo se come 0,1 por dentro: la pieza queda en 50 × 20)…
    expect(sizes[0][0]).toBeCloseTo(50.2, 3);
    expect(sizes[0][1]).toBeCloseTo(20.2, 3);
    // …y el agujero 0,1 mm por dentro (queda en 10 × 6).
    expect(sizes[1][0]).toBeCloseTo(9.8, 3);
    expect(sizes[1][1]).toBeCloseTo(5.8, 3);
    // Lo que se enseña al alumnado es la medida de la pieza terminada.
    expect(r.nominal!.x1 - r.nominal!.x0).toBeCloseTo(50, 6);
    expect(r.box!.x1 - r.box!.x0).toBeCloseTo(50.2, 6);
    // Sin corrección, nada cambia.
    const plain = buildLaser({ ...doc, kerf: 0 });
    expect(plain.box).toEqual(plain.nominal);
  });
  it('lo que engorda la impresora: el modelo se encoge por fuera y se agranda en los agujeros', () => {
    const plate = { ...makeShape('rect', 100, 100), w: 50, h: 20, height: 4 };
    const hole = { ...makeShape('rect', 100, 100), w: 10, h: 6, hole: true };
    const doc = { ...emptyDoc('print'), shapes: [plate, hole], grow: 0.2 };
    const r = buildSolid(doc)!;
    expect(r.size[0]).toBeCloseTo(49.8, 3);
    expect(r.size[1]).toBeCloseTo(19.8, 3);
    expect(r.size[2]).toBeCloseTo(4, 3);
    expect(r.nominal[0]).toBeCloseTo(50, 6);
    expect(r.volume).toBeCloseTo((49.8 * 19.8 - 10.2 * 6.2) * 4 / 1000, 4);
    expect(parseProject(projectJson(doc))!.grow).toBe(0.2);
    expect(parseProject(projectJson({ ...doc, kerf: 0.15 }))!.kerf).toBe(0.15);
  });
  it('un dibujo libre guarda sus puntos con precisión de sobra', () => {
    const tri = makePathShape([[[0, 0], [333.333, 0], [100.123456, 777.777]]])!;
    const c = worldContours(tri)[0];
    for (const [i, p] of [[0, 0], [333.333, 0], [100.123456, 777.777]].entries()) expect(Math.hypot(c[i][0] - p[0], c[i][1] - p[1])).toBeLessThan(1e-4);
  });
});

describe('ver mejor (baja visión)', () => {
  it('sin nada en la dirección manda lo que pida el dispositivo', () => {
    expect(parseSight('', false)).toEqual({ contrast: false, big: false });
    expect(parseSight('', true)).toEqual({ contrast: true, big: false });
    expect(parseSight('#otra-cosa', true)).toEqual({ contrast: true, big: false });
  });
  it('lo que diga la dirección manda sobre el dispositivo', () => {
    expect(parseSight('#ver=contraste+grande', false)).toEqual({ contrast: true, big: true });
    expect(parseSight('#ver=grande', true)).toEqual({ contrast: false, big: true });
    expect(parseSight('#ver=normal', true)).toEqual({ contrast: false, big: false });
    expect(parseSight('#ver=Contraste,GRANDE', false)).toEqual({ contrast: true, big: true });
  });
  it('la dirección solo lleva la elección cuando hace falta, y leerla devuelve lo mismo', () => {
    expect(sightHash({ contrast: false, big: false }, false)).toBe('');
    expect(sightHash({ contrast: true, big: false }, true)).toBe('');
    expect(sightHash({ contrast: false, big: false }, true)).toBe('#ver=normal');
    for (const system of [false, true])
      for (const contrast of [false, true])
        for (const big of [false, true])
          expect(parseSight(sightHash({ contrast, big }, system), system)).toEqual({ contrast, big });
  });
});

describe('tipos de letra', () => {
  const word = (font?: FontId) => fitText({ ...makeShape('text', 100, 100), text: 'Uxía ñ', h: 20, font });
  const tall = (s: ReturnType<typeof word>) => {
    const ys = worldContours(s).flat().map((p) => p[1]);
    return Math.max(...ys) - Math.min(...ys);
  };
  it('cada tipo de letra da un ancho distinto y el mismo alto pedido', () => {
    const widths = FONTS.map((f) => word(f).w);
    expect(new Set(widths.map((w) => w.toFixed(2))).size).toBe(FONTS.length);
    for (const f of FONTS) expect(tall(word(f))).toBeCloseTo(20, 1);
  });
  it('un texto sin tipo de letra, o con uno desconocido, usa la redonda', () => {
    expect(word().w).toBe(word('round').w);
    expect(word('inventada' as FontId).w).toBe(word('round').w);
  });
  it('el llavero sale de una pieza y sin avisos con cualquier tipo de letra', () => {
    for (const f of FONTS) {
      const doc = keyring();
      doc.shapes[2] = fitText({ ...doc.shapes[2], font: f });
      const r = buildSolid(doc)!;
      expect(r.pieces).toBe(1);
      expect(checkSolid(doc, r)).toEqual([{ level: 'ok', key: 'check.ok' }]);
      expect(buildLaser({ ...doc, mode: 'laser' }).engrave.length).toBeGreaterThan(3);
    }
  });
  it('el proyecto guarda el tipo de letra y al abrir solo acepta los conocidos', () => {
    const doc = emptyDoc('print');
    doc.shapes = [word('story'), word('round'), word(), { ...makeShape('rect', 0, 0), font: 'story' }];
    const raw = JSON.parse(projectJson(doc));
    raw.shapes.push({ ...raw.shapes[0], font: 'comic' }, { ...raw.shapes[0], font: 7 });
    const back = parseProject(JSON.stringify(raw))!.shapes;
    expect(back.map((s) => s.font)).toEqual(['story', undefined, undefined, undefined, undefined, undefined]);
    expect(back[0].w).toBeCloseTo(doc.shapes[0].w, 6);
  });
});

describe('formas 3D: piezas que estrechan hacia arriba', () => {
  const one = (shape: Partial<Doc['shapes'][number]> & { kind: Parameters<typeof makeShape>[0] }, extra: Partial<Doc> = {}) => {
    const doc = { ...emptyDoc('print'), ...extra };
    doc.shapes = [{ ...makeShape(shape.kind, 100, 100), ...shape }];
    return doc;
  };
  it('un círculo en punta es un cono con la medida y el volumen que tocan', () => {
    const r = buildSolid(one({ kind: 'ellipse', w: 20, h: 20, height: 30, top: 'point' }))!;
    expect(r.size[0]).toBeCloseTo(20, 2);
    expect(r.size[2]).toBeCloseTo(30, 5);
    const cone = (Math.PI * 10 ** 2 * 30) / 3 / 1000;
    expect(r.volume).toBeLessThan(cone);
    expect(r.volume).toBeGreaterThan(cone * 0.998);
    expect(r.pieces).toBe(1);
  });
  it('un cuadrado en punta es una pirámide exacta', () => {
    const r = buildSolid(one({ kind: 'rect', w: 20, h: 20, radius: 0, height: 15, top: 'point' }))!;
    expect(r.volume).toBeCloseTo((20 * 20 * 15) / 3 / 1000, 6);
  });
  it('un círculo redondo con la altura de su radio es media esfera: todos sus puntos están en la esfera', () => {
    const r = buildSolid(one({ kind: 'ellipse', w: 20, h: 20, height: 10, top: 'round' }))!;
    expect(r.size.map((v) => +v.toFixed(2))).toEqual([20, 20, 10]);
    let worst = 0;
    for (let i = 0; i < r.positions.length; i += 3)
      worst = Math.max(worst, Math.abs(Math.hypot(r.positions[i] - 10, r.positions[i + 1] - 10, r.positions[i + 2]) - 10));
    expect(worst).toBeLessThan(0.001);
    const half = ((2 / 3) * Math.PI * 10 ** 3) / 1000;
    expect(r.volume).toBeLessThan(half);
    expect(r.volume).toBeGreaterThan(half * 0.997);
  });
  it('la cúpula se queda entre la punta y la pieza plana, y «plana» es lo de siempre', () => {
    const vol = (top?: 'flat' | 'point' | 'round') => buildSolid(one({ kind: 'star', w: 36, h: 36, height: 12, top }))!.volume;
    expect(vol('flat')).toBe(vol());
    expect(vol('point')).toBeLessThan(vol('round'));
    expect(vol('round')).toBeLessThan(vol());
    expect(vol('point')).toBeCloseTo(vol() / 3, 6);
    // Una pieza con encaje va siempre plana, aunque tuviera apuntada otra forma.
    const jointed = (top?: 'point') => buildSolid(one({ kind: 'rect', w: 30, h: 30, top, joint: { type: 'tab', w: 8, x: 0, d: 5 } }))!.volume;
    expect(jointed('point')).toBe(jointed());
  });
  it('la punta queda sobre el centro de su figura, esté donde esté', () => {
    const doc = emptyDoc('print');
    doc.shapes = [
      { ...makeShape('rect', 50, 50), w: 20, h: 20, height: 2 },
      { ...makeShape('ellipse', 100, 80), w: 20, h: 20, height: 30, top: 'point' },
    ];
    const r = buildSolid(doc)!;
    let top = 0;
    for (let i = 0; i < r.positions.length; i += 3) if (r.positions[i + 2] > r.positions[top + 2]) top = i;
    // La pieza se entrega apoyada en la esquina: el cono va de x = 50 a 70 y, con el eje Y invertido, de y = 0 a 20.
    expect([...r.positions.slice(top, top + 3)].map((v) => +v.toFixed(3))).toEqual([60, 10, 30]);
    expect(r.pieces).toBe(2);
  });
  it('se une a una base, los agujeros la atraviesan y la corrección de la impresora la encoge', () => {
    const doc = emptyDoc('print');
    doc.shapes = [
      { ...makeShape('rect', 100, 100), w: 40, h: 40, height: 3 },
      { ...makeShape('ellipse', 100, 100), w: 20, h: 20, height: 25, top: 'round' },
    ];
    const solid = buildSolid(doc)!;
    expect(solid.pieces).toBe(1);
    expect(solid.size[2]).toBeCloseTo(25, 5);
    expect(checkSolid(doc, solid)).toEqual([{ level: 'ok', key: 'check.ok' }]);
    const drilled = buildSolid({ ...doc, shapes: [...doc.shapes, { ...makeShape('ellipse', 100, 100), w: 6, h: 6, hole: true }] })!;
    expect(drilled.volume).toBeLessThan(solid.volume);
    expect(drilled.size[2]).toBeLessThan(25); // el agujero se lleva la punta de la cúpula
    const grown = buildSolid(one({ kind: 'ellipse', w: 20, h: 20, height: 30, top: 'point' }, { grow: 0.2 }))!;
    expect(grown.size[0]).toBeCloseTo(19.8, 2);
    expect(grown.nominal[0]).toBeCloseTo(20, 2);
  });
  it('un texto redondo se construye, con cualquier tipo de letra, y gasta menos que plano', () => {
    for (const f of FONTS) {
      const word = (top?: 'round') => one({ kind: 'text', text: 'Hola', h: 20, height: 6, font: f, top });
      const flat = buildSolid(word())!, round = buildSolid(word('round'))!;
      expect(round.volume).toBeGreaterThan(0);
      expect(round.volume).toBeLessThan(flat.volume);
      expect(solidStl(round).byteLength).toBe(84 + (round.indices.length / 3) * 50);
    }
  });
  it('en láser no cambia nada, y el proyecto guarda cómo termina cada pieza', () => {
    const doc = one({ kind: 'star', w: 36, h: 36, top: 'point' });
    const laser = (d: Doc) => laserSvg(buildLaser({ ...d, mode: 'laser' }));
    expect(laser(doc)).toBe(laser(one({ kind: 'star', w: 36, h: 36 })));
    const raw = JSON.parse(projectJson(doc));
    raw.shapes.push({ ...raw.shapes[0], top: 'flat' }, { ...raw.shapes[0], top: 'torre' }, { ...raw.shapes[0], top: 'round' });
    expect(parseProject(JSON.stringify(raw))!.shapes.map((s) => s.top)).toEqual(['point', undefined, undefined, 'round']);
  });
});

describe('braille', () => {
  /** Celdas escritas por sus puntos, como en los documentos de la Comisión Braille Española. */
  const cells = (...dots: string[]) => dots.map((d) => String.fromCharCode(0x2800 + [...d].reduce((n, k) => n | (1 << (+k - 1)), 0))).join('');
  it('alfabeto, eñe y vocales con tilde (documento B 2)', () => {
    expect(brailleUnicode('abcdefghij')).toBe(cells('1', '12', '14', '145', '15', '124', '1245', '125', '24', '245'));
    expect(brailleUnicode('klmnñopqrs')).toBe(cells('13', '123', '134', '1345', '12456', '135', '1234', '12345', '1235', '234'));
    expect(brailleUnicode('tuvwxyz')).toBe(cells('2345', '136', '1236', '2456', '1346', '13456', '1356'));
    expect(brailleUnicode('áéíóúü')).toBe(cells('12356', '2346', '34', '346', '23456', '1256'));
  });
  it('mayúsculas: un signo delante de la letra y dos delante de una sigla', () => {
    expect(brailleUnicode('Toledo')).toBe(cells('46', '2345', '135', '123', '15', '145', '135'));
    expect(brailleUnicode('ONCE')).toBe(cells('46', '46', '135', '1345', '14', '15'));
    expect(brailleUnicode('Ñu')).toBe(cells('46', '12456', '136'));
    expect(brailleUnicode('A')).toBe(cells('46', '1'));
  });
  it('números: signo de número, millares, decimales y letras pegadas (ejemplos del B 2)', () => {
    expect(brailleUnicode('9')).toBe(cells('3456', '24'));
    expect(brailleUnicode('315')).toBe(cells('3456', '14', '1', '15'));
    expect(brailleUnicode('501.439.678')).toBe(cells('3456', '15', '245', '1', '3', '145', '14', '24', '3', '124', '1245', '125'));
    expect(brailleUnicode('73,81')).toBe(cells('3456', '1245', '14', '2', '125', '1'));
    expect(brailleUnicode('8b')).toBe(cells('3456', '125', '5', '12'));
    expect(brailleUnicode('234ae')).toBe(cells('3456', '12', '14', '145', '5', '1', '5', '15'));
    // Una letra que no es cifra no necesita separador, y tras un espacio el número vuelve a llevar su signo.
    expect(brailleUnicode('3 m')).toBe(cells('3456', '14', '', '134'));
    expect(brailleUnicode('1 2')).toBe(cells('3456', '1', '', '3456', '12'));
  });
  it('puntuación, y avisa de lo que no sabe escribir', () => {
    expect(brailleUnicode('¿Qué?')).toBe(cells('26', '46', '12345', '136', '2346', '26'));
    expect(brailleUnicode('¡hola, tú!')).toBe(cells('235', '125', '135', '123', '1', '2', '', '2345', '23456', '235'));
    expect(brailleUnicode('fin.')).toBe(cells('124', '24', '1345', '3'));
    const r = toBraille('a§b~§');
    expect(r.cells.map((c) => c.label).join('')).toBe('ab');
    expect(r.unknown).toEqual(['§', '~']);
    expect(toBraille('').cells).toEqual([]);
  });
  const word = (text: string, extra: Partial<Doc['shapes'][number]> = {}) => fitText({ ...makeShape('braille', 100, 100), text, ...extra });
  it('la figura mide lo que marca la norma, sin poder cambiarla de tamaño', () => {
    // «hola»: 4 celdas → 3 saltos de 6 mm, más los 2,5 entre columnas y el 1,5 del punto.
    expect([word('hola').w, word('hola').h]).toEqual([3 * 6 + 2.5 + 1.5, 6.5]);
    expect(fitText({ ...word('hola'), w: 200, h: 50 }).w).toBe(22);
    const cs = worldContours(word('l'));
    expect(cs.length).toBe(3); // la ele: puntos 1, 2 y 3, uno encima de otro
    const centre = (c: number[][]) => [c.reduce((a, p) => a + p[0], 0) / c.length, c.reduce((a, p) => a + p[1], 0) / c.length];
    const ys = cs.map((c) => centre(c)[1]).sort((a, b) => a - b);
    expect(ys[1] - ys[0]).toBeCloseTo(BRAILLE.b, 9);
    expect(ys[2] - ys[1]).toBeCloseTo(BRAILLE.b, 9);
    const xs = cs[0].map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(BRAILLE.e, 9);
    // Dos celdas seguidas: 6 mm entre puntos iguales. El espejo no le afecta.
    const two = worldContours(word('aa')).map((c) => centre(c)[0]).sort((a, b) => a - b);
    expect(two[1] - two[0]).toBeCloseTo(BRAILLE.c, 9);
    expect(worldContours(word('hola', { flip: true }))).toEqual(worldContours(word('hola')));
  });
  it('en 3D cada punto es una cúpula de 0,5 mm soldada a la placa', () => {
    const plate = { ...makeShape('rect', 100, 100), w: 40, h: 14, height: 2 };
    const doc = { ...emptyDoc('print'), shapes: [plate, word('hola')] };
    const flat = buildSolid({ ...doc, shapes: [plate] })!;
    const r = buildSolid(doc)!;
    expect(r.pieces).toBe(1);
    expect(r.brailleLoose).toBe(0);
    expect(r.size[2]).toBeCloseTo(2 + BRAILLE.f, 6);
    expect([r.size[0], r.size[1]].map((v) => +v.toFixed(3))).toEqual([40, 14]);
    // «hola» son 10 puntos; cada uno es media elipsoide de radio 0,75 y altura 0,5.
    const dot = ((2 / 3) * Math.PI * 0.75 ** 2 * 0.5) / 1000;
    expect((r.volume - flat.volume) / 10).toBeLessThan(dot);
    expect((r.volume - flat.volume) / 10).toBeGreaterThan(dot * 0.97);
    expect(checkSolid(doc, r)).toEqual([{ level: 'ok', key: 'check.ok' }]);
    // Girada 90°, sigue soldada si la placa la cubre.
    const turned = buildSolid({ ...doc, shapes: [{ ...plate, w: 14, h: 40 }, word('hola', { rot: 90 })] })!;
    expect([turned.pieces, turned.brailleLoose]).toEqual([1, 0]);
  });
  it('dice dónde está cada punto para pintarlo en la vista previa, sin tocar la malla', () => {
    const plate = { ...makeShape('rect', 100, 100), w: 40, h: 14, height: 2 };
    const r = buildSolid({ ...emptyDoc('print'), shapes: [plate, word('hola')] })!;
    const { r: radius, at } = r.brailleDots;
    expect(radius).toBeCloseTo(BRAILLE.e / 2, 9);
    expect(at.length).toBe(10 * 2);
    // Todo lo que sobresale de la placa está dentro de algún punto, y todos los puntos tienen relieve.
    const used = new Set<number>();
    for (let v = 0; v < r.positions.length; v += 3) {
      if (r.positions[v + 2] < 2.001) continue;
      const d = at.findIndex((x, k) => k % 2 === 0 && Math.hypot(r.positions[v] - x, r.positions[v + 1] - at[k + 1]) <= radius + 1e-4);
      expect(d).toBeGreaterThanOrEqual(0);
      used.add(d);
    }
    expect(used.size).toBe(10);
    expect(buildSolid({ ...emptyDoc('print'), shapes: [plate] })!.brailleDots.at).toEqual([]);
  });
  it('avisa si hay puntos sin pieza debajo, y sola no es nada que imprimir', () => {
    const plate = { ...makeShape('rect', 100, 100), w: 12, h: 14, height: 2 };
    const doc = { ...emptyDoc('print'), shapes: [plate, word('hola')] };
    const r = buildSolid(doc)!;
    expect(r.brailleLoose).toBeGreaterThan(0);
    expect(checkSolid(doc, r).map((c) => c.key)).toContain('check.brailleNoBase');
    expect(buildSolid({ ...emptyDoc('print'), shapes: [word('hola')] })).toBeNull();
  });
  it('en láser los puntos se graban, nunca se cortan, y se avisa de que no se notan al tacto', () => {
    const plate = { ...makeShape('rect', 100, 100), w: 40, h: 14 };
    const doc = { ...emptyDoc('laser'), shapes: [plate, word('hola', { laser: 'cut', hole: true })] };
    const r = buildLaser(doc);
    expect(r.cut.length).toBe(1);
    expect(r.engrave.length).toBe(10);
    expect(checkLaser(doc, r).map((c) => c.key)).toContain('check.brailleLaser');
  });
  it('el proyecto guarda el texto y, al abrir, la figura vuelve a su tamaño y a ser braille limpio', () => {
    const doc = { ...emptyDoc('print'), shapes: [word('Hola 2')] };
    const raw = JSON.parse(projectJson(doc));
    Object.assign(raw.shapes[0], { w: 300, h: 80, hole: true, flip: true, sunk: 2, top: 'point', laser: 'cut' });
    const back = parseProject(JSON.stringify(raw))!.shapes[0];
    expect(back).toMatchObject({ kind: 'braille', text: 'Hola 2', w: doc.shapes[0].w, h: 6.5, hole: false, laser: 'engrave' });
    expect([back.flip, back.sunk, back.top]).toEqual([undefined, undefined, undefined]);
  });
});
