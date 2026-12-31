import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { num, t } from '../i18n';
import { built, checkpoint, doc } from '../state';

// Este fichero trae three.js (más de la mitad del peso de la app): Preview lo carga aparte,
// para que el tablero esté listo antes de que llegue la vista 3D.

const COLORS: [string, string][] = [['#3b82f6', 'blue'], ['#10b981', 'green'], ['#f59e0b', 'orange'], ['#ec4899', 'pink'], ['#8b5cf6', 'purple'], ['#f1f5f9', 'white'], ['#334155', 'dark']];

/**
 * Los puntos de braille miden 1,5 mm y suben 0,5: con el color de la pieza casi no se distinguen en pantalla.
 * Aquí solo se separan sus triángulos de los demás para pintarlos de otro tono; la malla (y el STL) no cambian.
 * Devuelve los índices reordenados (primero la pieza, después los puntos) y cuántos son de la pieza.
 */
function splitDots(p: Float32Array, i: Uint32Array, dots: { r: number; at: number[] }): { index: Uint32Array; plain: number } {
  if (!dots.at.length) return { index: i, plain: i.length };
  // Rejilla de centros para no comparar cada vértice con todos los puntos
  const cell = dots.r * 2 + 0.1, reach = (dots.r + 0.02) ** 2;
  const grid = new Map<string, number[]>();
  for (let d = 0; d < dots.at.length; d += 2) {
    const k = Math.floor(dots.at[d] / cell) + ',' + Math.floor(dots.at[d + 1] / cell);
    grid.set(k, [...(grid.get(k) ?? []), d]);
  }
  // A qué punto pertenece cada vértice (-1: a ninguno)
  const owner = new Int32Array(p.length / 3).fill(-1);
  for (let v = 0; v < owner.length; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let a = cx - 1; a <= cx + 1 && owner[v] < 0; a++)
      for (let b = cy - 1; b <= cy + 1 && owner[v] < 0; b++)
        for (const d of grid.get(a + ',' + b) ?? []) if ((x - dots.at[d]) ** 2 + (y - dots.at[d + 1]) ** 2 <= reach) { owner[v] = d; break; }
  }
  // Un triángulo es de un punto si sus tres vértices están dentro del mismo
  const index = new Uint32Array(i.length);
  let head = 0, tail = i.length;
  for (let f = 0; f < i.length; f += 3) {
    const o = owner[i[f]];
    const at = o >= 0 && owner[i[f + 1]] === o && owner[i[f + 2]] === o ? (tail -= 3) : (head += 3) - 3;
    index[at] = i[f]; index[at + 1] = i[f + 1]; index[at + 2] = i[f + 2];
  }
  return { index, plain: head };
}

export function Solid3D() {
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{ render: () => void; setMesh: (p: Float32Array | null, i: Uint32Array | null, dots: { r: number; at: number[] }, size: number[], color: string, refit: boolean) => void } | null>(null);
  const [failed, setFailed] = useState(false);
  const lastSize = useRef('');

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(0.6, 1, 0.8);
    scene.add(sun);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    const material = new THREE.MeshStandardMaterial({ color: '#3b82f6', flatShading: true, roughness: 0.65 });
    // Los puntos de braille van en un tono distinto al de la pieza, para que se vean (solo en pantalla)
    const dotMaterial = new THREE.MeshStandardMaterial({ color: '#1e3a8a', flatShading: true, roughness: 0.65 });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), [material, dotMaterial]);
    mesh.rotation.x = -Math.PI / 2;
    scene.add(mesh);
    const grid = new THREE.GridHelper(100, 10, 0x94a3b8, 0xcbd5e1);
    scene.add(grid);

    const render = () => renderer.render(scene, camera);
    controls.addEventListener('change', render);
    const resize = () => {
      const w = el.clientWidth || 300, h = el.clientHeight || 220;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    three.current = {
      render,
      setMesh(p, i, dots, size, color, refit) {
        mesh.geometry.dispose();
        const g = new THREE.BufferGeometry();
        if (p && i) {
          g.setAttribute('position', new THREE.BufferAttribute(p, 3));
          const { index, plain } = splitDots(p, i, dots);
          g.setIndex(new THREE.BufferAttribute(index, 1));
          g.addGroup(0, plain, 0);
          g.addGroup(plain, index.length - plain, 1);
        }
        mesh.geometry = g;
        mesh.visible = !!p;
        material.color.set(color);
        // Mismo color, mucho más oscuro; si la pieza ya es oscura, mucho más claro
        const hsl = { h: 0, s: 0, l: 0 };
        material.color.getHSL(hsl, THREE.SRGBColorSpace);
        dotMaterial.color.setHSL(hsl.h, hsl.s, hsl.l > 0.3 ? hsl.l * 0.35 : hsl.l + 0.5, THREE.SRGBColorSpace);
        const [w, d, h] = size;
        // Centra la pieza sobre la rejilla (la rejilla marca centímetros).
        mesh.position.set(-w / 2, 0, d / 2);
        const span = Math.max(w, d, 20);
        const cells = Math.ceil((span * 1.4) / 10);
        grid.scale.setScalar((cells * 10) / 100);
        if (refit) {
          const dist = Math.max(span, h * 2) * 1.55;
          camera.position.set(dist * 0.45, dist * 0.6, dist * 0.75);
          controls.target.set(0, h / 2, 0);
          controls.update();
        }
        render();
      },
    };
    resize();
    return () => {
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      three.current = null;
    };
  }, []);

  const solid = built.value.solid;
  const color = doc.value.color;
  useEffect(() => {
    if (!three.current) return;
    const size = solid ? [...solid.size] : [20, 20, 0];
    // Solo reencuadra la cámara cuando el tamaño cambia de verdad, no en cada retoque.
    const key = size.map((v) => Math.round(v / 5)).join('x');
    three.current.setMesh(solid?.positions ?? null, solid?.indices ?? null, solid?.brailleDots ?? { r: 0, at: [] }, size, color, key !== lastSize.current);
    lastSize.current = key;
  }, [solid, color]);

  return (
    <>
      <div class="preview-3d" ref={host}>{failed && <p class="preview-msg">{t('preview.no3d')}</p>}</div>
      <div class="swatches" role="group" aria-label={t('preview.color')}>
        {COLORS.map(([c, name]) => (
          <button
            type="button"
            class={'swatch' + (c === color ? ' on' : '')}
            style={{ background: c }}
            aria-label={`${t('preview.color')}: ${t('color.' + name)}`}
            title={t('color.' + name)}
            aria-pressed={c === color}
            onClick={() => {
              checkpoint();
              doc.value = { ...doc.value, color: c };
            }}
          />
        ))}
      </div>
      {solid && <p class="preview-size">{t('preview.size', { w: num(solid.nominal[0]), d: num(solid.nominal[1]), h: num(solid.nominal[2]) })}</p>}
      {solid && <p class="preview-note">{t('preview.material', { v: num(solid.volume) })}</p>}
    </>
  );
}
