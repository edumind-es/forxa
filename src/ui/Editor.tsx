import { useEffect, useRef, useState } from 'preact/hooks';
import { mergeContours } from '../core/engine';
import { jointEnv, jointParts } from '../core/joints';
import { localContours, pathData, rotatePt, simplifyClosed } from '../core/shapes';
import { bed, type Pt, type Shape } from '../core/types';
import { big, contrast } from '../a11y';
import { num, t } from '../i18n';
import { addPath, checkpoint, doc, fitView, multi, patchShape, selectAll, selected, selectedId, selectedIds, selectedShapes, setShapes, tool, view, zoomBy } from '../state';
import { Icon } from './Icons';

type Gesture =
  // `origs` son todas las figuras que se mueven a la vez; `id`, la que se ha cogido (la que manda en el imán).
  // `tap` dice qué hacer si al final no se ha arrastrado: dejar elegida solo esa figura, o quitarla de la selección.
  | { type: 'move'; id: string; start: Pt; origs: Shape[]; moved: boolean; tap?: 'only' | 'off' }
  | { type: 'resize'; id: string; orig: Shape; sx: number; sy: number; moved: boolean }
  | { type: 'rotate'; id: string; orig: Shape; moved: boolean }
  | { type: 'pan'; startClient: Pt; origView: { cx: number; cy: number; w: number }; moved: boolean }
  | { type: 'draw'; pts: Pt[] }
  | { type: 'pinch'; dist: number; origW: number };

const snap = (v: number, step = 0.5) => Math.round(v / step) * step;

/** Cómo se anuncia una figura a quien usa lector de pantalla o teclado. */
function shapeLabel(s: Shape): string {
  const kind = s.joint?.type === 'socket' ? t('kind.socket') : s.joint?.type === 'notch' ? t('kind.foot') : t('kind.' + s.kind);
  const name = (s.kind === 'text' || s.kind === 'braille') && s.text ? `${kind} «${s.text}»` : kind;
  return t(s.hole ? 'canvas.shapeHole' : 'canvas.shape', { kind: name, w: num(s.w), h: num(s.h) });
}

export function Editor() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [stroke, setStroke] = useState<Pt[] | null>(null);
  // Aviso cuando un trazo es tan pequeño que no da para una figura (un toque, un garabato diminuto).
  const [tooSmall, setTooSmall] = useState(false);
  useEffect(() => setTooSmall(false), [tool.value]);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Pt>());

  useEffect(() => {
    const el = svgRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const v = view.value;
  const d = doc.value;
  const b = bed(d);
  const mmPerPx = v.w / size.w;
  const vh = v.w * (size.h / size.w);
  const vx = v.cx - v.w / 2, vy = v.cy - vh / 2;
  const px = (n: number) => n * mmPerPx;
  // «Ver mejor»: con más contraste las líneas engordan; con «Más grande» crecen números y tiradores.
  const line = (n: number) => px(n * (contrast.value ? 1.8 : 1));
  const u = (n: number) => px(n * (big.value ? 1.25 : 1));

  const toMm = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return [vx + (e.clientX - r.left) * mmPerPx, vy + (e.clientY - r.top) * mmPerPx];
  };

  const begin = (e: PointerEvent, g: Gesture) => {
    e.stopPropagation();
    svgRef.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.current.size === 2) {
      const [a, c] = [...pointers.current.values()];
      // Un segundo dedo convierte el gesto en zoom: si se estaba dibujando, ese trazo se abandona.
      setStroke(null);
      gesture.current = { type: 'pinch', dist: Math.hypot(a[0] - c[0], a[1] - c[1]), origW: view.value.w };
    } else gesture.current = g;
  };

  /** Al tocar una figura: se decide qué queda elegido y empieza el arrastre (de todas las elegidas a la vez). */
  const pick = (e: PointerEvent, s: Shape) => {
    const ids = selectedIds.value;
    const has = ids.includes(s.id);
    let tap: 'only' | 'off' | undefined;
    if (multi.value || e.shiftKey || e.ctrlKey || e.metaKey) {
      // Elegir varias: tocar una figura la añade; tocar una que ya estaba la quita (si no se arrastra).
      if (has) tap = 'off';
      else selectedIds.value = [...ids, s.id];
    } else if (has && ids.length > 1) tap = 'only';
    else selectedId.value = s.id;
    const now = selectedIds.value;
    begin(e, { type: 'move', id: s.id, start: toMm(e), origs: doc.value.shapes.filter((o) => now.includes(o.id)), moved: false, tap });
  };

  const touch = (g: { moved: boolean }) => {
    if (!g.moved) {
      g.moved = true;
      checkpoint();
    }
  };

  const onMove = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (g.type === 'pinch') {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const dist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
      if (dist > 10) view.value = { ...view.value, w: Math.min(1200, Math.max(15, (g.origW * g.dist) / dist)) };
      return;
    }
    if (g.type === 'pan') {
      const dx = e.clientX - g.startClient[0], dy = e.clientY - g.startClient[1];
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      view.value = { ...g.origView, cx: g.origView.cx - dx * mmPerPx, cy: g.origView.cy - dy * mmPerPx };
      return;
    }
    const p = toMm(e);
    if (g.type === 'draw') {
      const last = g.pts[g.pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < px(3)) return;
      g.pts.push(p);
      setStroke([...g.pts]);
      return;
    }
    if (g.type === 'move') {
      const dx = p[0] - g.start[0], dy = p[1] - g.start[1];
      if (!g.moved && Math.hypot(dx, dy) < px(4)) return;
      touch(g);
      const lead = g.origs.find((o) => o.id === g.id) ?? g.origs[0];
      const from = new Map(g.origs.map((o) => [o.id, o]));
      let x = snap(lead.x + dx), y = snap(lead.y + dy);
      // Imán: si el centro pasa cerca del centro de otra figura (de las que no se mueven), se alinea con ella.
      const gd: { x?: number; y?: number } = {};
      for (const o of doc.value.shapes) {
        if (from.has(o.id)) continue;
        if (gd.x === undefined && Math.abs(o.x - x) < px(7)) { x = o.x; gd.x = o.x; }
        if (gd.y === undefined && Math.abs(o.y - y) < px(7)) { y = o.y; gd.y = o.y; }
      }
      setGuides(gd);
      // Todas las figuras elegidas se desplazan lo mismo que la que se ha cogido.
      const ox = x - lead.x, oy = y - lead.y;
      setShapes(doc.value.shapes.map((s) => {
        const o = from.get(s.id);
        return o ? { ...s, x: o.x + ox, y: o.y + oy } : s;
      }));
    } else if (g.type === 'resize') {
      touch(g);
      const o = g.orig;
      const fixed = rotatePt([(-g.sx * o.w) / 2, (-g.sy * o.h) / 2], o.rot);
      const anchor: Pt = [o.x + fixed[0], o.y + fixed[1]];
      const local = rotatePt([p[0] - anchor[0], p[1] - anchor[1]], -o.rot);
      let w = Math.max(1, snap(g.sx * local[0])), h = Math.max(1, snap(g.sy * local[1]));
      if (o.kind === 'text' || o.kind === 'path' || e.shiftKey) {
        const k = Math.max(w / o.w, h / o.h);
        w = o.w * k;
        h = o.kind === 'text' ? Math.max(2, snap(o.h * k)) : o.h * k;
        if (o.kind === 'text') w = (o.w / o.h) * h;
      }
      const c = rotatePt([(g.sx * w) / 2, (g.sy * h) / 2], o.rot);
      patchShape(g.id, { w, h, x: anchor[0] + c[0], y: anchor[1] + c[1] });
    } else if (g.type === 'rotate') {
      touch(g);
      const a = (Math.atan2(p[1] - g.orig.y, p[0] - g.orig.x) * 180) / Math.PI + 90;
      patchShape(g.id, { rot: ((Math.round(a / 5) * 5) % 360 + 360) % 360 });
    }
  };

  const onUp = (e: PointerEvent) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (g?.type === 'pan' && !g.moved) selectedId.value = null;
    if (g?.type === 'draw') {
      // Al soltar, el trazo se cierra solo y se convierte en una figura como las demás.
      // Es un contorno cerrado: si el trazo acaba justo donde empezó, la versión para líneas abiertas lo borraba entero.
      const pts = simplifyClosed(g.pts, Math.max(0.15, px(1.5)));
      let made = 0;
      if (pts.length >= 3) {
        try {
          made = addPath(mergeContours([{ contours: [pts] }]), 'asIs');
        } catch (err) {
          console.error(err);
        }
      }
      setTooSmall(!made);
      setStroke(null);
    }
    if (g?.type === 'move' && g.moved) {
      // Deja las coordenadas de las figuras redondeadas tras soltar.
      const ids = g.origs.map((o) => o.id);
      setShapes(doc.value.shapes.map((s) => (ids.includes(s.id) ? { ...s, x: +s.x.toFixed(2), y: +s.y.toFixed(2) } : s)));
    } else if (g?.type === 'move' && g.tap === 'off') selectedIds.value = selectedIds.value.filter((id) => id !== g.id);
    else if (g?.type === 'move' && g.tap === 'only') selectedId.value = g.id;
    if (pointers.current.size === 0) gesture.current = null;
    setGuides({});
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = toMm(e);
    const k = e.deltaY > 0 ? 1.12 : 1 / 1.12;
    const w = Math.min(1200, Math.max(15, v.w * k));
    const f = w / v.w;
    view.value = { cx: p[0] + (v.cx - p[0]) * f, cy: p[1] + (v.cy - p[1]) * f, w };
  };

  useEffect(() => {
    const el = svgRef.current!;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const sel = selected.value;
  const picked = selectedShapes.value;
  const env = jointEnv(d);
  const major = v.w > 400 ? 50 : 10;
  const ticks = (max: number) => Array.from({ length: Math.floor(max / major) + 1 }, (_, i) => i * major);
  const fontMm = u(12);

  return (
    <div class="canvas-wrap">
      {/* Va antes del tablero para que con el tabulador se llegue a él antes que a las figuras. */}
      {d.shapes.length > 1 && tool.value === 'select' && (
        <div class="pick">
          <button type="button" class={'btn' + (multi.value ? ' on' : '')} aria-pressed={multi.value} onClick={() => (multi.value = !multi.value)}>
            <Icon name="multi" /> {t('multi.toggle')}
          </button>
          {multi.value && <button type="button" class="btn" onClick={selectAll}>{t('multi.all')}</button>}
        </div>
      )}
      <svg
        ref={svgRef}
        class="canvas"
        role="application"
        aria-label={t('canvas.label')}
        viewBox={`${vx} ${vy} ${v.w} ${vh}`}
        onPointerDown={(e) => begin(e, { type: 'pan', startClient: [e.clientX, e.clientY], origView: view.value, moved: false })}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          <pattern id="grid1" width="1" height="1" patternUnits="userSpaceOnUse">
            <path class="grid-1" d="M1 0H0V1" fill="none" stroke-width={px(1)} />
          </pattern>
          <pattern id="grid10" width="10" height="10" patternUnits="userSpaceOnUse">
            {v.w < 130 && <rect width="10" height="10" fill="url(#grid1)" />}
            <path class="grid-10" d="M10 0H0V10" fill="none" stroke-width={line(1)} />
          </pattern>
          <pattern id="hatch" width={px(8)} height={px(8)} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect class="hatch-bg" width={px(8)} height={px(8)} />
            <line class="hatch-line" x1="0" y1="0" x2="0" y2={px(8)} stroke-width={px(3)} />
          </pattern>
        </defs>

        <rect class="board" x="0" y="0" width={b.w} height={b.d} />
        <rect class="board-edge" x="0" y="0" width={b.w} height={b.d} fill="url(#grid10)" stroke-width={line(2)} />

        {d.shapes.map((s) => {
          const cls = s.hole ? 'shape hole' : d.mode === 'laser' ? `shape ${s.sunk ? 'engrave' : s.laser}` : s.sunk ? 'shape sunk' : 'shape solid';
          const fill = s.hole ? 'url(#hatch)' : d.mode === 'print' ? d.color : undefined;
          const joint = jointParts(s, env);
          return (
            <g
              key={s.id}
              transform={`translate(${s.x} ${s.y}) rotate(${s.rot})`}
              stroke-width={line(picked.includes(s) ? 2.5 : 1.5)}
              // Teclado: el tabulador recorre las figuras y las selecciona; las flechas las mueven.
              tabIndex={0}
              role="button"
              aria-label={shapeLabel(s)}
              aria-pressed={picked.includes(s)}
              // Al llegar con el tabulador la figura queda elegida; con «Elegir varias» se elige con Espacio o Intro.
              onFocus={() => {
                if (!gesture.current && !multi.value && !picked.includes(s)) selectedId.value = s.id;
              }}
              onKeyDown={(e) => {
                if (e.key !== ' ' && e.key !== 'Enter') return;
                e.preventDefault();
                if (!multi.value) selectedId.value = s.id;
                else selectedIds.value = picked.includes(s) ? selectedIds.value.filter((id) => id !== s.id) : [...selectedIds.value, s.id];
              }}
              onPointerDown={(e) => pick(e, s)}
            >
              {/* Los puntos del braille son muy pequeños para el dedo: toda su caja sirve para tocarlo y moverlo. */}
              {s.kind === 'braille' && <rect class="braille-box" x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} rx={px(3)} stroke-width={line(1)} />}
              {joint.add.length > 0 && <path class={cls + ' joint'} d={pathData(joint.add)} fill={fill} />}
              <path class={cls} d={pathData(localContours(s))} fill={fill} fill-rule="nonzero" />
              {joint.sub.length > 0 && <path class="shape hole joint" d={pathData(joint.sub)} fill="url(#hatch)" />}
            </g>
          );
        })}

        {tool.value === 'draw' && (
          <rect
            class="draw-layer"
            x={vx} y={vy} width={v.w} height={vh}
            fill="transparent"
            onPointerDown={(e) => {
              selectedId.value = null;
              setTooSmall(false);
              const p = toMm(e);
              setStroke([p]);
              begin(e, { type: 'draw', pts: [p] });
            }}
          />
        )}
        {stroke && stroke.length > 1 && (
          <path class="stroke" d={'M' + stroke.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L') + 'Z'} stroke-width={px(3)} />
        )}

        {guides.x !== undefined && <line class="guide" x1={guides.x} x2={guides.x} y1={vy} y2={vy + vh} stroke-width={line(1.5)} stroke-dasharray={`${px(6)} ${px(4)}`} />}
        {guides.y !== undefined && <line class="guide" y1={guides.y} y2={guides.y} x1={vx} x2={vx + v.w} stroke-width={line(1.5)} stroke-dasharray={`${px(6)} ${px(4)}`} />}

        <g class="ruler" font-size={fontMm} aria-hidden="true">
          <rect x={vx} y={vy} width={v.w} height={u(22)} />
          <rect x={vx} y={vy} width={u(30)} height={vh} />
          {ticks(b.w).filter((x) => x > vx + u(34) && x < vx + v.w).map((x) => (
            <text x={x} y={vy + u(16)} text-anchor="middle">{x}</text>
          ))}
          {ticks(b.d).filter((y) => y > vy + u(26) && y < vy + vh).map((y) => (
            <text x={vx + u(26)} y={y + fontMm * 0.35} text-anchor="end">{y}</text>
          ))}
          <text x={vx + u(4)} y={vy + u(16)} class="ruler-unit">mm</text>
        </g>

        {picked.length > 1 && tool.value === 'select' && picked.map((s) => (
          <g key={'m' + s.id} transform={`translate(${s.x} ${s.y}) rotate(${s.rot})`} class="selection many" aria-hidden="true">
            <rect x={-s.w / 2 - px(4)} y={-s.h / 2 - px(4)} width={s.w + px(8)} height={s.h + px(8)} rx={px(4)} fill="none" stroke-width={line(2)} stroke-dasharray={`${px(6)} ${px(4)}`} />
          </g>
        ))}

        {sel && tool.value === 'select' && (
          <g transform={`translate(${sel.x} ${sel.y}) rotate(${sel.rot})`} class="selection">
            <rect x={-sel.w / 2} y={-sel.h / 2} width={sel.w} height={sel.h} fill="none" stroke-width={line(1.5)} stroke-dasharray={`${px(6)} ${px(4)}`} />
            <line x1="0" y1={-sel.h / 2} x2="0" y2={-sel.h / 2 - px(40)} stroke-width={line(1.5)} />
            <g
              class="handle rotate"
              onPointerDown={(e) => begin(e, { type: 'rotate', id: sel.id, orig: sel, moved: false })}
            >
              <circle cx="0" cy={-sel.h / 2 - px(40)} r={px(22)} fill="transparent" stroke="none" />
              <circle cx="0" cy={-sel.h / 2 - px(40)} r={u(9)} stroke-width={line(2)} />
            </g>
            {/* El braille tiene tamaño fijo: se gira y se mueve, pero no se estira. */}
            {sel.joint?.type !== 'socket' && sel.kind !== 'braille' && ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sy]) => (
              <g
                class="handle"
                onPointerDown={(e) => begin(e, { type: 'resize', id: sel.id, orig: sel, sx, sy, moved: false })}
              >
                <circle cx={sx * (sel.w / 2 + px(10))} cy={sy * (sel.h / 2 + px(10))} r={px(22)} fill="transparent" stroke="none" />
                <rect x={sx * (sel.w / 2 + px(10)) - u(9)} y={sy * (sel.h / 2 + px(10)) - u(9)} width={u(18)} height={u(18)} rx={px(5)} stroke-width={line(2)} />
              </g>
            ))}
            {sel.kind === 'braille' && <rect class="shape-hit" x={-sel.w / 2} y={-sel.h / 2} width={sel.w} height={sel.h} fill="transparent" onPointerDown={(e) => pick(e, sel)} />}
            <path
              class="shape-hit"
              d={pathData(localContours(sel))}
              fill="transparent"
              onPointerDown={(e) => pick(e, sel)}
            />
            <g class="dims" font-size={u(14)} aria-hidden="true">
              <text x="0" y={sel.h / 2 + u(38)} text-anchor="middle">{num(sel.w)} mm</text>
              <text x={sel.w / 2 + u(26)} y={u(5)}>{num(sel.h)} mm</text>
            </g>
          </g>
        )}
      </svg>

      {d.shapes.length === 0 && tool.value === 'select' && <p class="canvas-empty">{t('canvas.empty')}</p>}
      {tool.value === 'draw' && <p class="draw-hint" aria-live="polite">{t(tooSmall ? 'draw.tooSmall' : 'draw.hint')}</p>}
      {multi.value && <p class="draw-hint" aria-live="polite">{picked.length ? t('multi.count', { n: picked.length }) : t('multi.hint')}</p>}

      <div class="zoom">
        <button type="button" class="icon-btn" onClick={() => zoomBy(1 / 1.3)} aria-label={t('canvas.zoomIn')} title={t('canvas.zoomIn')}><Icon name="plus" /></button>
        <button type="button" class="icon-btn" onClick={() => zoomBy(1.3)} aria-label={t('canvas.zoomOut')} title={t('canvas.zoomOut')}><Icon name="minus" /></button>
        <button type="button" class="icon-btn" onClick={fitView} aria-label={t('canvas.fit')} title={t('canvas.fit')}><Icon name="fit" /></button>
      </div>
    </div>
  );
}
