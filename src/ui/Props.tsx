import type { ComponentChildren } from 'preact';
import type { Align } from '../core/arrange';
import { toBraille } from '../core/braille';
import { fitText, localContours, makeShape, pathData } from '../core/shapes';
import { FONTS, TOPS } from '../core/types';
import type { FontId, Shape } from '../core/types';
import { num, t } from '../i18n';
import { alignSelected, centerSelected, checkpoint, doc, duplicateSelected, flipSelected, footSelected, multi, orderSelected, patchDoc, patchShape, removeSelected, selected, selectedShapes, tabSelected, unjointSelected } from '../state';
import { Icon } from './Icons';

function Stepper(p: { label: string; value: number; step?: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  const step = p.step ?? 1;
  const set = (v: number) => {
    if (!isFinite(v)) return;
    const clamped = Math.min(p.max, Math.max(p.min, +v.toFixed(2)));
    if (clamped === p.value) return;
    checkpoint();
    p.onChange(clamped);
  };
  const id = 'f-' + p.label.replace(/\W+/g, '-');
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      <div class="stepper">
        <button type="button" onClick={() => set(p.value - step)} aria-label={`${p.label} −`} disabled={p.value <= p.min}><Icon name="minus" /></button>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={num(p.value, 2)}
          onChange={(e) => {
            const el = e.currentTarget;
            set(parseFloat(el.value.replace(',', '.').replace('−', '-')));
            el.value = num(p.value, 2);
          }}
        />
        {p.unit && <span class="unit">{p.unit}</span>}
        <button type="button" onClick={() => set(p.value + step)} aria-label={`${p.label} +`} disabled={p.value >= p.max}><Icon name="plus" /></button>
      </div>
    </div>
  );
}

/** «Aa» dibujado con el contorno real de ese tipo de letra: lo mismo que luego se corta o se imprime. */
function FontSample(p: { font: FontId }) {
  const s = fitText({ ...makeShape('text', 0, 0), text: 'Aa', font: p.font, h: 10 });
  return (
    <svg class="font-sample" viewBox={`${-s.w / 2} -5 ${s.w} 10`} aria-hidden="true">
      <path d={pathData(localContours(s), 2)} />
    </svg>
  );
}

/** «Chuleta»: cada celda braille del texto, con lo que significa debajo. Solo es una ayuda en pantalla. */
function BrailleStrip(p: { text: string }) {
  const { cells, unknown } = toBraille(p.text);
  const name = (c: (typeof cells)[number]) => (c.mark ? t('braille.' + c.mark) : c.label === ' ' ? t('braille.space') : c.label);
  return (
    <div class="field">
      <span class="field-label">{t('braille.reads')}</span>
      {cells.length === 0 && <p class="hint">{t('braille.empty')}</p>}
      {cells.length > 0 && (
        <div class="braille-strip" role="img" aria-label={cells.map((c) => `${name(c)}: ${c.dots.length ? t('braille.dots') + ' ' + c.dots.join(' ') : '—'}`).join('; ')}>
          {cells.map((c) => (
            <span class="braille-cell">
              <svg viewBox="0 0 10 15" aria-hidden="true">
                {[1, 2, 3, 4, 5, 6].map((d) => <circle class={c.dots.includes(d) ? 'on' : ''} cx={d > 3 ? 7.2 : 2.8} cy={3 + ((d - 1) % 3) * 4.5} r="1.6" />)}
              </svg>
              <small>{c.mark ? t('braille.' + c.mark) : c.label}</small>
            </span>
          ))}
        </div>
      )}
      {unknown.length > 0 && <p class="hint warn-text" role="status">{t('braille.unknown', { c: unknown.join(' ') })}</p>}
      <p class="hint">{t('braille.fixed')}</p>
    </div>
  );
}

function Choice<T extends string>(p: { label: string; value: T; options: [T, ComponentChildren][]; onChange: (v: T) => void; class?: string }) {
  return (
    <div class="field">
      <span class="field-label">{p.label}</span>
      <div class={'segmented ' + (p.class ?? '')} role="group" aria-label={p.label}>
        {p.options.map(([v, text]) => (
          <button
            type="button"
            class={v === p.value ? 'on' : ''}
            aria-pressed={v === p.value}
            onClick={() => {
              if (v === p.value) return;
              checkpoint();
              p.onChange(v);
            }}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Encajes: lo que hace que una pieza plana se quede de pie. */
function JointBox({ s }: { s: Shape }) {
  const j = s.joint;
  const setJoint = (patch: Partial<NonNullable<Shape['joint']>>) => patchShape(s.id, { joint: { ...j!, ...patch } });
  const thickness = (
    <Stepper label={t('joint.thickness')} value={doc.value.thickness} step={0.5} min={1} max={20} unit="mm" onChange={(v) => patchDoc({ thickness: v })} />
  );
  if (!j) {
    if (s.hole || s.sunk || s.kind === 'text' || s.kind === 'braille') return null;
    return (
      <div class="joint-box">
        <h3>{t('joint.title')}</h3>
        <button type="button" class="btn" onClick={tabSelected}><Icon name="tab" /> {t('joint.tab')}</button>
        <button type="button" class="btn" onClick={footSelected}><Icon name="foot" /> {t('joint.foot')}</button>
      </div>
    );
  }
  const info = { tab: 'joint.tabInfo', slot: 'joint.slotInfo', notch: 'joint.footInfo', socket: 'joint.socketInfo' }[j.type];
  const reach = Math.floor(s.w / 2);
  return (
    <div class="joint-box">
      <h3>{t('joint.title')}</h3>
      <p class="hint">{t(info)}</p>
      {j.type === 'tab' && <Stepper label={t('joint.width')} value={j.w} min={3} max={Math.max(3, Math.floor(s.w))} unit="mm" onChange={(w) => setJoint({ w })} />}
      {j.type !== 'socket' && <Stepper label={t('joint.pos')} value={j.x} min={-reach} max={reach} unit="mm" onChange={(x) => setJoint({ x })} />}
      {thickness}
      <button type="button" class="btn" onClick={unjointSelected}><Icon name="close" /> {t('joint.remove')}</button>
    </div>
  );
}

const ALIGN: [Align, string][] = [
  ['left', 'alignLeft'], ['centerX', 'alignCenterX'], ['right', 'alignRight'],
  ['top', 'alignTop'], ['centerY', 'alignCenterY'], ['bottom', 'alignBottom'],
];

export function Props() {
  const s = selected.value;
  const many = selectedShapes.value.length;
  const mode = doc.value.mode;
  let body: ComponentChildren = <p class="hint">{t(multi.value ? 'multi.hint' : 'props.none')}</p>;
  let title = t('props.title');
  if (many > 1) {
    // Varias figuras a la vez: se colocan y se copian juntas; las medidas se cambian de una en una.
    title = t('multi.title', { n: many });
    body = (
      <>
        <p class="hint">{t('multi.info')}</p>
        <div class="field">
          <span class="field-label">{t('multi.align')}</span>
          <div class="align-grid" role="group" aria-label={t('multi.align')}>
            {ALIGN.map(([how, icon]) => (
              <button type="button" class="btn" onClick={() => alignSelected(how)} aria-label={t('multi.' + icon)} title={t('multi.' + icon)}>
                <Icon name={icon} /> {t('multi.' + how)}
              </button>
            ))}
          </div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn" onClick={duplicateSelected}><Icon name="copy" /> {t('props.duplicate')}</button>
          <button type="button" class="btn danger" onClick={removeSelected}><Icon name="trash" /> {t('props.delete')}</button>
        </div>
      </>
    );
  } else if (s) {
    const set = (patch: Partial<Shape>) => patchShape(s.id, patch);
    const socket = s.joint?.type === 'socket';
    const foot = s.joint?.type === 'notch';
    title = socket ? t('kind.socket') : foot ? t('kind.foot') : t('kind.' + s.kind);
    const braille = s.kind === 'braille';
    body = (
      <>
        {(s.kind === 'text' || braille) && (
          <div class="field">
            <label for="f-text">{t('props.text')}</label>
            <input
              id="f-text"
              class="text-input"
              type="text"
              maxLength={40}
              value={s.text}
              onFocus={() => checkpoint()}
              onInput={(e) => set({ text: e.currentTarget.value })}
            />
          </div>
        )}
        {braille && <BrailleStrip text={s.text ?? ''} />}
        {braille && mode === 'print' && <p class="hint">{t('braille.onPiece')}</p>}
        {s.kind === 'text' && (
          <Choice
            class="fonts"
            label={t('props.font')}
            value={s.font ?? FONTS[0]}
            options={FONTS.map((f) => [f, <><FontSample font={f} /><span>{t('font.' + f)}</span></>])}
            onChange={(f) => set({ font: f === FONTS[0] ? undefined : f })}
          />
        )}
        {s.kind === 'text' && <Stepper label={t('props.size')} value={s.h} min={2} max={300} unit="mm" onChange={(h) => set({ h })} />}
        {s.kind !== 'text' && !braille && !socket && <Stepper label={t('props.width')} value={s.w} min={1} max={1000} unit="mm" onChange={(w) => set({ w })} />}
        {/* El alto de un pie y el tamaño de una ranura dependen del encaje: no se cambian a mano. */}
        {s.kind !== 'text' && !braille && !socket && !foot && <Stepper label={t('props.height')} value={s.h} min={1} max={1000} unit="mm" onChange={(h) => set({ h })} />}
        {s.kind === 'rect' && !socket && (
          <Stepper label={t('props.radius')} value={s.radius ?? 0} min={0} max={Math.floor(Math.min(s.w, s.h) / 2)} unit="mm" onChange={(radius) => set({ radius })} />
        )}
        {(s.kind === 'polygon' || s.kind === 'star') && (
          <Stepper label={t(s.kind === 'star' ? 'props.points' : 'props.sides')} value={s.sides ?? 5} min={3} max={12} onChange={(sides) => set({ sides })} />
        )}
        <Stepper label={t('props.rot')} value={s.rot} step={15} min={-360} max={360} unit="°" onChange={(rot) => set({ rot })} />
        {!s.joint && !braille && (
          <Choice
            label={t('props.role')}
            value={s.hole ? 'hole' : s.sunk && mode === 'print' ? 'sunk' : 'solid'}
            // «Hundido» solo existe al imprimir en 3D; en láser esa misma figura es una figura grabada.
            options={mode === 'print' ? [['solid', t('props.solid')], ['sunk', t('props.sunk')], ['hole', t('props.hole')]] : [['solid', t('props.solid')], ['hole', t('props.hole')]]}
            onChange={(v) => set(v === 'sunk' ? { hole: false, sunk: 1, laser: 'engrave' } : { hole: v === 'hole', sunk: mode === 'print' || v === 'hole' ? undefined : s.sunk })}
          />
        )}
        {!s.hole && !!s.sunk && mode === 'print' && (
          <Stepper label={t('props.depth')} value={s.sunk} step={0.5} min={0.5} max={50} unit="mm" onChange={(sunk) => set({ sunk })} />
        )}
        {!s.hole && !s.sunk && !braille && mode === 'print' && (
          <Stepper label={t('props.tall')} value={s.height} min={0.2} max={doc.value.printer.h} unit="mm" onChange={(height) => set({ height })} />
        )}
        {/* Formas 3D: la pieza sube recta, en punta (cono, pirámide) o redonda (cúpula). Las de encaje van siempre planas. */}
        {!s.hole && !s.sunk && !s.joint && !braille && mode === 'print' && (
          <Choice
            class="tops"
            label={t('props.top')}
            value={s.top ?? TOPS[0]}
            options={TOPS.map((v) => [v, <><Icon name={'top' + v[0].toUpperCase() + v.slice(1)} /><span>{t('top3d.' + v)}</span></>])}
            onChange={(v) => set({ top: v === TOPS[0] ? undefined : v })}
          />
        )}
        {!s.hole && !s.joint && !braille && mode === 'laser' && (
          <Choice
            label={t('props.laser')}
            value={s.laser}
            options={[['cut', t('props.cut')], ['engrave', t('props.engrave')]]}
            onChange={(laser) => set({ laser, sunk: laser === 'cut' ? undefined : s.sunk })}
          />
        )}
        <JointBox s={s} />
        <div class="field">
          <span class="field-label">{t('props.arrange')}</span>
          <div class="row-actions arrange">
            <button type="button" class="btn" onClick={centerSelected} title={t('props.centerHint')}><Icon name="center" /> {t('props.center')}</button>
            {!socket && !braille && <button type="button" class="btn" onClick={() => flipSelected(false)} aria-label={t('props.flipH')} title={t('props.flipH')}><Icon name="flipH" /> {t('props.flip')}</button>}
            {!socket && !braille && <button type="button" class="btn" onClick={() => flipSelected(true)} aria-label={t('props.flipV')} title={t('props.flipV')}><Icon name="flipV" /> {t('props.flip')}</button>}
            <button type="button" class="btn" onClick={() => orderSelected(true)} title={t('props.orderHint')}><Icon name="front" /> {t('props.front')}</button>
            <button type="button" class="btn" onClick={() => orderSelected(false)} title={t('props.orderHint')}><Icon name="back" /> {t('props.back')}</button>
          </div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn" onClick={duplicateSelected}><Icon name="copy" /> {t('props.duplicate')}</button>
          <button type="button" class="btn danger" onClick={removeSelected}><Icon name="trash" /> {t('props.delete')}</button>
        </div>
      </>
    );
  }
  return (
    <section class="panel props" aria-labelledby="props-h">
      <h2 id="props-h">{title}</h2>
      {body}
    </section>
  );
}
