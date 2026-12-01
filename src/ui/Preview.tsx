import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { pathData } from '../core/shapes';
import { contrast } from '../a11y';
import { num, t } from '../i18n';
import { built, doc, stale } from '../state';
import { Icon } from './Icons';

/** Vista 3D en carga diferida: three.js solo se descarga cuando hace falta. */
function Solid3DLazy() {
  const [Solid, setSolid] = useState<FunctionComponent | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    import('./Solid3D').then(
      (m) => alive && setSolid(() => m.Solid3D),
      () => alive && setFailed(true),
    );
    return () => { alive = false; };
  }, []);
  if (Solid) return <Solid />;
  return <div class="preview-3d"><p class="preview-msg">{t(failed ? 'preview.no3d' : 'app.loading')}</p></div>;
}

function Laser2D() {
  const r = built.value.laser;
  const b = r?.box;
  // Las medidas que se enseñan son las del diseño (lo que medirá la pieza), no el recorrido corregido de la máquina.
  const m = r?.nominal;
  const pad = 4;
  return (
    <>
      <div class="preview-laser">
        {r && b && (
          <svg viewBox={`${b.x0 - pad} ${b.y0 - pad} ${b.x1 - b.x0 + pad * 2} ${b.y1 - b.y0 + pad * 2}`} aria-hidden="true">
            <path class="wood" d={pathData(r.cut)} fill-rule="evenodd" stroke="none" />
            <path class="burn" d={pathData(r.engrave)} fill-rule="evenodd" opacity="0.85" />
            <path class="cut-line" d={pathData(r.cut)} fill="none" stroke-width={contrast.value ? 3 : 1.5} vector-effect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      <p class="legend"><span class="key cut" /> {t('preview.legendCut')} <span class="key engrave" /> {t('preview.legendEngrave')}</p>
      {m && <p class="preview-size">{t('preview.sizeLaser', { w: num(m.x1 - m.x0), d: num(m.y1 - m.y0) })}</p>}
      {m && <p class="preview-note">{t('preview.board', { a: num(((m.x1 - m.x0) * (m.y1 - m.y0)) / 100) })}</p>}
    </>
  );
}

export function Preview() {
  return (
    <section class={'panel preview' + (stale.value ? ' stale' : '')} aria-labelledby="preview-h" aria-busy={stale.value}>
      <h2 id="preview-h">{t('preview.title')}</h2>
      {doc.value.mode === 'print' ? <Solid3DLazy /> : <Laser2D />}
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
