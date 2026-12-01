import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { challenges, progress } from '../challenges';
import { laserSvg, solidStl } from '../core/exporters';
import { pathData } from '../core/shapes';
import { stampContours, stamps } from '../stamps';
import { big, contrast } from '../a11y';
import { num, t } from '../i18n';
import { addCalibration, addPath, built, canExport, checkpoint, doc, exportCount, patchDoc } from '../state';
import { REPO_URL } from './Footer';
import { Icon } from './Icons';

export function Dialog(p: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Al cerrar, el foco vuelve a donde estaba (si no, quien usa teclado se queda «perdido»).
    const before = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => before?.focus?.();
  }, []);
  return (
    <dialog ref={ref} class="dialog" onClose={p.onClose} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault(); e.stopPropagation(); }} aria-labelledby="dlg-h">
      <header>
        <h2 id="dlg-h">{p.title}</h2>
        <button type="button" class="icon-btn" onClick={p.onClose} aria-label={t('dialog.close')}><Icon name="close" /></button>
      </header>
      {p.children}
    </dialog>
  );
}

export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeName(name: string, fallback: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-').slice(0, 60) || fallback;
}

export function ExportDialog(p: { name: string; setName: (n: string) => void; onClose: () => void }) {
  const [done, setDone] = useState(false);
  const b = built.value;
  const mode = doc.value.mode;
  const ext = mode === 'print' ? 'stl' : 'svg';
  const box = b.laser?.nominal;
  const size = b.solid ? { w: num(b.solid.nominal[0]), d: num(b.solid.nominal[1]) } : { w: num(box ? box.x1 - box.x0 : 0), d: num(box ? box.y1 - box.y0 : 0) };
  const go = () => {
    const name = safeName(p.name, t('export.defaultName'));
    if (mode === 'print' && b.solid) download(`${name}.stl`, solidStl(b.solid), 'model/stl');
    else if (mode === 'laser' && b.laser) download(`${name}.svg`, laserSvg(b.laser), 'image/svg+xml');
    else return;
    exportCount.value += 1;
    setDone(true);
  };
  return (
    <Dialog title={t('export.title')} onClose={p.onClose}>
      {!canExport.value && <p class="hint">{t('export.blocked')}</p>}
      <ul class="checks">
        {b.checks.map((c) => (
          <li class={'check ' + c.level}><Icon name={c.level === 'ok' ? 'check' : c.level} /><span>{t(c.key, c.vars)}</span></li>
        ))}
      </ul>
      {canExport.value && (
        <>
          <div class="field">
            <label for="f-name">{t('export.name')}</label>
            <div class="name-row">
              <input id="f-name" class="text-input" type="text" maxLength={60} value={p.name} placeholder={t('export.defaultName')} onInput={(e) => p.setName(e.currentTarget.value)} />
              <span class="unit">.{ext}</span>
            </div>
          </div>
          <p class="think"><Icon name="ruler" /> <span>{t('export.think', size)}</span></p>
          <button type="button" class="btn primary big" onClick={go}><Icon name="make" /> {t('export.download')}</button>
          <p class="hint" aria-live="polite">{done ? t('export.done') + ' ' : ''}{t(mode === 'print' ? 'export.nextPrint' : 'export.nextLaser')}</p>
        </>
      )}
    </Dialog>
  );
}

/** «Ver mejor»: ajustes para quien ve poco. Se aplican al momento y quedan apuntados en la dirección de la página. */
export function ViewDialog(p: { onClose: () => void }) {
  const row = (icon: string, key: string, on: boolean, flip: () => void) => (
    <button type="button" class="switch" role="switch" aria-checked={on} onClick={flip}>
      <Icon name={icon} />
      <span class="switch-text"><b>{t(`view.${key}`)}</b>{' '}<small>{t(`view.${key}Info`)}</small></span>
      <span class="switch-state" aria-hidden="true">{t(on ? 'view.on' : 'view.off')}</span>
    </button>
  );
  return (
    <Dialog title={t('view.title')} onClose={p.onClose}>
      <p class="hint">{t('view.info')}</p>
      {row('contrast', 'contrast', contrast.value, () => (contrast.value = !contrast.value))}
      {row('bigger', 'big', big.value, () => (big.value = !big.value))}
      <p class="hint">{t('view.keep')}</p>
    </Dialog>
  );
}

export function SettingsDialog(p: { onClose: () => void }) {
  const d = doc.value;
  const field = (label: string, value: number, apply: (v: number) => void, min = 50, max = 2000, step = 1) => (
    <label class="mini-field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const raw = parseFloat(e.currentTarget.value);
          const v = Math.min(max, Math.max(min, isFinite(raw) ? raw : value));
          checkpoint();
          apply(v);
        }}
      />
    </label>
  );
  return (
    <Dialog title={t('settings.title')} onClose={p.onClose}>
      <fieldset>
        <legend>{t('settings.printer')}</legend>
        {field(t('settings.w'), d.printer.w, (w) => (doc.value = { ...doc.value, printer: { ...doc.value.printer, w } }))}
        {field(t('settings.d'), d.printer.d, (v) => (doc.value = { ...doc.value, printer: { ...doc.value.printer, d: v } }))}
        {field(t('settings.h'), d.printer.h, (h) => (doc.value = { ...doc.value, printer: { ...doc.value.printer, h } }))}
        {field(t('settings.grow'), d.grow, (grow) => patchDoc({ grow }), -0.5, 0.5, 0.01)}
      </fieldset>
      <fieldset>
        <legend>{t('settings.laser')}</legend>
        {field(t('settings.w'), d.laser.w, (w) => (doc.value = { ...doc.value, laser: { ...doc.value.laser, w } }))}
        {field(t('settings.d'), d.laser.d, (v) => (doc.value = { ...doc.value, laser: { ...doc.value.laser, d: v } }))}
        {field(t('settings.kerf'), d.kerf, (kerf) => patchDoc({ kerf }), 0, 1, 0.01)}
      </fieldset>
      <fieldset>
        <legend>{t('settings.material')}</legend>
        {field(t('settings.thickness'), d.thickness, (thickness) => patchDoc({ thickness }), 1, 20, 0.1)}
        {field(t('settings.fit'), d.fit, (fit) => patchDoc({ fit }), -1, 1, 0.05)}
      </fieldset>
      <p class="hint">{t('settings.fitNote')}</p>
      <button type="button" class="btn" onClick={() => { addCalibration(); p.onClose(); }}><Icon name="ruler" /> {t('settings.calib')}</button>
      <p class="hint">{t('settings.calibNote')}</p>
      <p class="hint">{t('settings.exactNote')}</p>
      <p class="hint">{t('settings.note')}</p>
      <p class="hint">{t('settings.about')}</p>
      <p class="hint">
        {t('settings.license')}{' '}
        <a href="./licencias.txt" target="_blank" rel="noopener">{t('settings.thirdParty')}</a>
        {' · '}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">{t('settings.source')}</a>
      </p>
      <p class="brand-line">EDUMIND® · LUIS VILELA ACUÑA</p>
    </Dialog>
  );
}

export function StampDialog(p: { onClose: () => void }) {
  return (
    <Dialog title={t('stamps.title')} onClose={p.onClose}>
      <p class="hint">{t('stamps.intro')}</p>
      <div class="stamp-grid">
        {stamps.map((s) => {
          const contours = stampContours(s.id);
          return (
            <button
              type="button"
              class="stamp"
              onClick={() => {
                addPath(contours, 'view', 40);
                p.onClose();
              }}
            >
              <svg viewBox="-4 -4 108 108" aria-hidden="true"><path d={pathData(contours, 1)} fill-rule="nonzero" /></svg>
              <span>{t('stamp.' + s.id)}</span>
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}

export function ChallengePicker(p: { onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Dialog title={t('ch.title')} onClose={p.onClose}>
      <p class="hint">{t('ch.intro')}</p>
      <ul class="ch-list">
        {challenges.map((c) => (
          <li>
            <div>
              <h3>{t(`ch.${c.id}.title`)}</h3>
              <p>{t(`ch.${c.id}.desc`)}</p>
            </div>
            <button type="button" class="btn primary" onClick={() => p.onPick(c.id)}>{t('ch.start')}</button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function ChallengeCard(p: { id: string; onLeave: () => void }) {
  const ch = challenges.find((c) => c.id === p.id)!;
  const at = progress(ch, { doc: doc.value, built: built.value, exports: exportCount.value });
  const total = ch.steps.length;
  // Un reto conseguido se queda conseguido aunque después se siga cambiando el diseño.
  const won = useRef(false);
  if (at >= total) won.current = true;
  const finished = won.current;
  return (
    <aside class={'challenge' + (finished ? ' finished' : '')} aria-live="polite">
      <header>
        <strong>{t(`ch.${ch.id}.title`)}</strong>
        <button type="button" class="icon-btn small" onClick={p.onLeave} aria-label={t('ch.leave')} title={t('ch.leave')}><Icon name="close" /></button>
      </header>
      <ol class="dots" aria-label={t('ch.step', { n: Math.min(at + 1, total), total })}>
        {ch.steps.map((_, i) => <li class={finished || i < at ? 'done' : i === at ? 'now' : ''} />)}
      </ol>
      {finished ? (
        <p class="ch-text"><span aria-hidden="true">🎉</span> {t('ch.done')}</p>
      ) : (
        <p class="ch-text"><span class="ch-n">{t('ch.step', { n: at + 1, total })}</span>{t(`ch.${ch.id}.${at + 1}`)}</p>
      )}
    </aside>
  );
}
