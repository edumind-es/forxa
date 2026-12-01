import { computed, effect, signal } from '@preact/signals';
import { checkLaser, checkSolid, type Check } from './core/checks';
import { buildLaser, buildSolid, type LaserResult, type SolidResult } from './core/engine';
import { alignShapes, type Align } from './core/arrange';
import { addFoot, addTab, calibrationShapes, inside, removeJoint, syncJoints } from './core/joints';
import { fitText, makePathShape, makeShape, newId, worldContours } from './core/shapes';
import { bed, emptyDoc, type BasicKind, type Doc, type Mode, type Pt, type Shape } from './core/types';

export const ready = signal(false);
export const doc = signal<Doc>(emptyDoc());
/** Figuras elegidas. Normalmente una; con «Elegir varias» (o Mayús + clic), las que se quiera. */
export const selectedIds = signal<string[]>([]);
/** Modo «Elegir varias»: cada toque añade o quita una figura de la selección (pensado para el dedo). */
export const multi = signal(false);
/** La figura elegida cuando es una sola. Asignarle un valor deja elegida solo esa figura (o ninguna). */
export const selectedId = {
  get value(): string | null {
    const ids = selectedIds.value;
    return ids.length === 1 ? ids[0] : null;
  },
  set value(id: string | null) {
    const ids = selectedIds.value;
    if (id ? ids.length === 1 && ids[0] === id : !ids.length) return;
    selectedIds.value = id ? [id] : [];
  },
};
/** Ha cambiado algo desde la última vez que se guardó */
export const dirty = signal(false);
/** Cuántas veces se ha exportado (lo usan los retos) */
export const exportCount = signal(0);

/** Herramienta activa en el tablero: mover figuras o dibujar a mano */
export const tool = signal<'select' | 'draw'>('select');

/** Zona visible del tablero, en mm */
export const view = signal({ cx: 110, cy: 110, w: 160 });

const past = signal<Doc[]>([]);
const future = signal<Doc[]>([]);
export const canUndo = computed(() => past.value.length > 0);
export const canRedo = computed(() => future.value.length > 0);

/** Guarda el estado actual para poder deshacer. Llamar ANTES de cambiar algo. */
export function checkpoint() {
  past.value = [...past.value.slice(-99), doc.value];
  future.value = [];
  dirty.value = true;
}

export function undo() {
  const prev = past.value[past.value.length - 1];
  if (!prev) return;
  future.value = [doc.value, ...future.value];
  past.value = past.value.slice(0, -1);
  doc.value = prev;
  keepSelection();
}

export function redo() {
  const next = future.value[0];
  if (!next) return;
  past.value = [...past.value, doc.value];
  future.value = future.value.slice(1);
  doc.value = next;
  keepSelection();
}

function keepSelection() {
  const alive = selectedIds.value.filter((id) => doc.value.shapes.some((s) => s.id === id));
  if (alive.length !== selectedIds.value.length) selectedIds.value = alive;
}

/** Las figuras elegidas, en el orden del diseño. */
export const selectedShapes = computed<Shape[]>(() => {
  const ids = selectedIds.value;
  return ids.length ? doc.value.shapes.filter((s) => ids.includes(s.id)) : [];
});

/** La figura elegida, solo cuando es exactamente una (medidas, encajes, espejo… van de una en una). */
export const selected = computed<Shape | null>(() => (selectedShapes.value.length === 1 ? selectedShapes.value[0] : null));

// «Elegir varias» solo tiene sentido con dos figuras o más y sin estar dibujando.
effect(() => {
  if (multi.value && (doc.value.shapes.length < 2 || tool.value !== 'select')) multi.value = false;
});

export function selectAll() {
  selectedIds.value = doc.value.shapes.map((s) => s.id);
}

/** Mueve todas las figuras elegidas lo mismo (flechas del teclado). */
export function moveSelected(dx: number, dy: number) {
  const ids = selectedIds.value;
  if (!ids.length || (!dx && !dy)) return;
  checkpoint();
  setShapes(doc.value.shapes.map((s) => (ids.includes(s.id) ? { ...s, x: +(s.x + dx).toFixed(2), y: +(s.y + dy).toFixed(2) } : s)));
}

/** Alinea entre sí las figuras elegidas (hacen falta dos o más). */
export function alignSelected(how: Align) {
  const next = alignShapes(doc.value.shapes, selectedIds.value, how);
  if (next === doc.value.shapes || next.every((s, i) => s === doc.value.shapes[i])) return;
  checkpoint();
  setShapes(next);
}

export function setShapes(shapes: Shape[]) {
  doc.value = syncJoints({ ...doc.value, shapes });
}

/** Cambia ajustes del proyecto (máquinas, material…) manteniendo los encajes al día. */
export function patchDoc(patch: Partial<Doc>) {
  doc.value = syncJoints({ ...doc.value, ...patch });
}

/** Pestaña + ranura de base para la figura seleccionada. Deja seleccionada la ranura, que es lo siguiente que hay que colocar. */
export function tabSelected() {
  const s = selected.value;
  const res = s && addTab(doc.value, s.id);
  if (!res) return;
  checkpoint();
  doc.value = res.doc;
  selectedId.value = res.socketId;
}

export function footSelected() {
  const s = selected.value;
  const res = s && addFoot(doc.value, s.id);
  if (!res) return;
  checkpoint();
  doc.value = res;
}

export function unjointSelected() {
  const s = selected.value;
  if (!s?.joint) return;
  checkpoint();
  // Desde una ranura o un pie se quita el encaje de la pieza a la que pertenecen.
  doc.value = removeJoint(doc.value, s.joint.of ?? s.id);
  keepSelection();
}

/** Cambia propiedades de una figura (sin tocar el historial). */
export function patchShape(id: string, patch: Partial<Shape>) {
  setShapes(doc.value.shapes.map((s) => (s.id === id ? fitText({ ...s, ...patch }) : s)));
}

/**
 * Añade una figura de contorno libre. `where: 'view'` la centra en la zona visible con el tamaño pedido;
 * `'asIs'` respeta la posición de los contornos (dibujo a mano).
 */
/** Devuelve 0 si no hay figura; si la hay, la escala aplicada (1 = tamaño original; menos = se ha reducido). */
export function addPath(contours: Pt[][], where: 'view' | 'asIs', size?: number): number {
  let s = makePathShape(contours);
  if (!s) return 0;
  let scale = 1;
  checkpoint();
  if (where === 'view') {
    const b = bed(doc.value);
    // Un archivo importado conserva su tamaño real, salvo que no quepa en la máquina.
    const k = size ? size / Math.max(s.w, s.h) : Math.min(1, (b.w * 0.8) / s.w, (b.d * 0.8) / s.h);
    // Sin redondear el tamaño: un dibujo importado conserva su medida exacta.
    scale = k;
    s = { ...s, w: +(s.w * k).toFixed(4), h: +(s.h * k).toFixed(4), x: Math.round(view.value.cx), y: Math.round(view.value.cy) };
    while (doc.value.shapes.some((o) => Math.abs(o.x - s!.x) < 1 && Math.abs(o.y - s!.y) < 1)) s = { ...s, x: s.x + 5, y: s.y + 5 };
  }
  setShapes([...doc.value.shapes, s]);
  selectedId.value = s.id;
  tool.value = 'select';
  return scale;
}

export function addShape(kind: BasicKind) {
  tool.value = 'select';
  checkpoint();
  const { cx, cy } = view.value;
  const b = bed(doc.value);
  let x = Math.round(Math.min(Math.max(cx, 0), b.w));
  let y = Math.round(Math.min(Math.max(cy, 0), b.d));
  // Si ya hay una figura justo ahí, la nueva se coloca un poco desplazada para que se vea.
  while (doc.value.shapes.some((s) => Math.abs(s.x - x) < 1 && Math.abs(s.y - y) < 1)) {
    x += 5;
    y += 5;
  }
  const s = makeShape(kind, x, y);
  setShapes([...doc.value.shapes, s]);
  selectedId.value = s.id;
}

export function removeSelected() {
  const ids = selectedIds.value;
  if (!ids.length) return;
  checkpoint();
  // Al borrar una pieza se van con ella su ranura de base o su pie.
  setShapes(doc.value.shapes.filter((s) => !ids.includes(s.id) && !(s.joint?.of && ids.includes(s.joint.of))));
  selectedIds.value = [];
}

export function duplicateSelected() {
  const ids = selectedIds.value;
  if (!ids.length) return;
  checkpoint();
  // Una pieza con encaje se duplica con su ranura de base o su pie, y cada copia apunta a la pieza copiada.
  const group = doc.value.shapes.filter((p) => ids.includes(p.id) || (!!p.joint?.of && ids.includes(p.joint.of)));
  const fresh = new Map(group.map((p) => [p.id, newId()]));
  const copies = group.map((p) => ({
    ...p,
    id: fresh.get(p.id)!,
    x: p.x + 5,
    y: p.y + 5,
    joint: p.joint?.of && fresh.has(p.joint.of) ? { ...p.joint, of: fresh.get(p.joint.of) } : p.joint,
  }));
  setShapes([...doc.value.shapes, ...copies]);
  selectedIds.value = ids.filter((id) => fresh.has(id)).map((id) => fresh.get(id)!);
}

/** Trae la figura seleccionada delante de todas, o la manda detrás (para poder coger la que queda debajo). */
export function orderSelected(front: boolean) {
  const s = selected.value;
  const shapes = doc.value.shapes;
  if (!s || shapes.length < 2 || shapes[front ? shapes.length - 1 : 0].id === s.id) return;
  checkpoint();
  const rest = shapes.filter((o) => o.id !== s.id);
  setShapes(front ? [...rest, s] : [s, ...rest]);
}

/** Centra la figura sobre la pieza que tiene debajo; si no hay ninguna, en el centro del tablero. */
export function centerSelected() {
  const s = selected.value;
  if (!s) return;
  const under = doc.value.shapes
    .filter((o) => o.id !== s.id && !o.hole && !o.sunk && o.w * o.h > s.w * s.h && inside(worldContours(o), s.x, s.y))
    .sort((a, b) => a.w * a.h - b.w * b.h)[0];
  const b = bed(doc.value);
  const [x, y] = under ? [under.x, under.y] : [b.w / 2, b.d / 2];
  if (Math.abs(s.x - x) < 0.01 && Math.abs(s.y - y) < 0.01) return;
  checkpoint();
  patchShape(s.id, { x, y });
}

/** Espejo de la figura: de lado a lado, o de arriba abajo. */
export function flipSelected(vertical: boolean) {
  const s = selected.value;
  if (!s) return;
  checkpoint();
  // Voltear de lado a lado una figura girada equivale a voltearla sin girar y girarla al revés.
  // De arriba abajo es lo mismo, más media vuelta.
  const rot = (((vertical ? 180 - s.rot : -s.rot) % 360) + 360) % 360;
  const joint = s.joint && s.joint.type !== 'socket' ? { ...s.joint, x: -s.joint.x } : s.joint;
  patchShape(s.id, { flip: s.flip ? undefined : true, rot, joint });
}

/** Añade al diseño la pieza de prueba de holgura (ver core/joints.ts). */
export function addCalibration() {
  checkpoint();
  const made = calibrationShapes(doc.value, Math.round(view.value.cx), Math.round(view.value.cy));
  setShapes([...doc.value.shapes, ...made]);
  selectedId.value = null;
  tool.value = 'select';
  fitView();
}

export function setMode(mode: Mode) {
  if (doc.value.mode === mode) return;
  checkpoint();
  patchDoc({ mode });
}

export function loadDoc(d: Doc) {
  doc.value = syncJoints(d);
  past.value = [];
  future.value = [];
  selectedId.value = null;
  dirty.value = false;
  exportCount.value = 0;
  fitView();
}

/** Encuadra el diseño (o el centro del tablero si está vacío). */
export function fitView() {
  const shapes = doc.value.shapes;
  if (!shapes.length) {
    view.value = { cx: 110, cy: 110, w: 160 };
    return;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) {
    const r = Math.hypot(s.w, s.h) / 2;
    x0 = Math.min(x0, s.x - r); y0 = Math.min(y0, s.y - r); x1 = Math.max(x1, s.x + r); y1 = Math.max(y1, s.y + r);
  }
  view.value = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: Math.max(60, (x1 - x0) * 1.6, (y1 - y0) * 2.2) };
}

export function zoomBy(factor: number) {
  const v = view.value;
  view.value = { ...v, w: Math.min(1200, Math.max(15, v.w * factor)) };
}

export interface Built {
  laser: LaserResult | null;
  solid: SolidResult | null;
  checks: Check[];
}

/**
 * Diseño con el que se calcula la pieza. Normalmente es el diseño actual; si el último cálculo fue lento
 * (textos largos, muchas figuras, un aparato modesto), se espera a una pausa para no frenar el dedo:
 * el tablero se mueve al instante y la vista «Así quedará» se pone al día al parar.
 */
const buildDoc = signal<Doc>(doc.value);
/** Lo que tardó el último cálculo (ms) */
let lastCost = 0;
/** Por encima de esto, calcular en cada movimiento se nota (un fotograma son 16 ms). */
const SLOW_MS = 12;
const PAUSE_MS = 90;
let timer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const d = doc.value;
  clearTimeout(timer);
  if (lastCost < SLOW_MS) buildDoc.value = d;
  else timer = setTimeout(() => (buildDoc.value = doc.value), PAUSE_MS);
});

/** La vista previa todavía no refleja el último cambio (se está esperando a una pausa). */
export const stale = computed(() => buildDoc.value !== doc.value);

/** Resultado de fabricar el diseño: se recalcula solo cuando cambia el diseño. */
export const built = computed<Built>(() => {
  const d = buildDoc.value;
  if (!ready.value) return { laser: null, solid: null, checks: [] };
  const t0 = performance.now();
  try {
    if (d.mode === 'laser') {
      const laser = buildLaser(d);
      return { laser, solid: null, checks: checkLaser(d, laser) };
    }
    const solid = buildSolid(d);
    return { laser: null, solid, checks: checkSolid(d, solid) };
  } catch (e) {
    console.error(e);
    return { laser: null, solid: null, checks: [{ level: 'stop', key: 'check.error' }] };
  } finally {
    lastCost = performance.now() - t0;
  }
});

export const canExport = computed(() => built.value.checks.length > 0 && !built.value.checks.some((c) => c.level === 'stop'));
