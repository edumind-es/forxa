import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { pathData } from '../core/shapes';
import { num, t } from '../i18n';
import { built, checkpoint, doc, stale } from '../state';
import { Icon } from './Icons';

const COLORS: [string, string][] = [['#3b82f6', 'blue'], ['#10b981', 'green'], ['#f59e0b', 'orange'], ['#ec4899', 'pink'], ['#8b5cf6', 'purple'], ['#f1f5f9', 'white'], ['#334155', 'dark']];

function Solid3D() {
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{ render: () => void; setMesh: (p: Float32Array | null, i: Uint32Array | null, size: number[], color: string, refit: boolean) => void } | null>(null);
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
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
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
      setMesh(p, i, size, color, refit) {
        mesh.geometry.dispose();
        const g = new THREE.BufferGeometry();
        if (p && i) {
          g.setAttribute('position', new THREE.BufferAttribute(p, 3));
          g.setIndex(new THREE.BufferAttribute(i, 1));
        }
        mesh.geometry = g;
        mesh.visible = !!p;
        material.color.set(color);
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
    three.current.setMesh(solid?.positions ?? null, solid?.indices ?? null, size, color, key !== lastSize.current);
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
      {solid && <p class="preview-size">{t('preview.size', { w: num(solid.size[0]), d: num(solid.size[1]), h: num(solid.size[2]) })}</p>}
      {solid && <p class="preview-note">{t('preview.material', { v: num(solid.volume) })}</p>}
    </>
  );
}

function Laser2D() {
  const r = built.value.laser;
  const b = r?.box;
  const pad = 4;
  return (
    <>
      <div class="preview-laser">
        {r && b && (
          <svg viewBox={`${b.x0 - pad} ${b.y0 - pad} ${b.x1 - b.x0 + pad * 2} ${b.y1 - b.y0 + pad * 2}`} aria-hidden="true">
            <path d={pathData(r.cut)} fill="#e7c796" fill-rule="evenodd" stroke="none" />
            <path d={pathData(r.engrave)} fill="#6b4423" fill-rule="evenodd" opacity="0.85" />
            <path d={pathData(r.cut)} fill="none" stroke="#ef4444" stroke-width="1.5" vector-effect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      <p class="legend"><span class="key cut" /> {t('preview.legendCut')} <span class="key engrave" /> {t('preview.legendEngrave')}</p>
      {b && <p class="preview-size">{t('preview.sizeLaser', { w: num(b.x1 - b.x0), d: num(b.y1 - b.y0) })}</p>}
      {b && <p class="preview-note">{t('preview.board', { a: num(((b.x1 - b.x0) * (b.y1 - b.y0)) / 100) })}</p>}
    </>
  );
}

export function Preview() {
  return (
    <section class={'panel preview' + (stale.value ? ' stale' : '')} aria-labelledby="preview-h" aria-busy={stale.value}>
      <h2 id="preview-h">{t('preview.title')}</h2>
      {doc.value.mode === 'print' ? <Solid3D /> : <Laser2D />}
      <ul class="checks" aria-live="polite" aria-label={t('check.title')}>
        {built.value.checks.map((c) => (
          <li class={'check ' + c.level}>
            <Icon name={c.level === 'ok' ? 'check' : c.level} />
            <span>{t(c.key, c.vars)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
