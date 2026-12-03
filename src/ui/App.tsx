import { useEffect, useRef, useState } from 'preact/hooks';
import { parseProject, projectJson } from '../core/exporters';
import { mergeContours } from '../core/engine';
import { emptyDoc, type BasicKind } from '../core/types';
import { lang, t } from '../i18n';
import {
  addPath, addShape, canExport, canRedo, canUndo, dirty, doc, duplicateSelected, loadDoc, moveSelected, multi, ready,
  redo, removeSelected, selectAll, selectedIds, setMode, tool, undo,
} from '../state';
import { ChallengeCard, ChallengePicker, download, ExportDialog, safeName, SettingsDialog, StampDialog, ViewDialog } from './Dialogs';
import { importSvg } from './importSvg';
import { Editor } from './Editor';
import { Footer } from './Footer';
import { Icon } from './Icons';
import { Preview } from './Preview';
import { Props } from './Props';

const KINDS: BasicKind[] = ['rect', 'ellipse', 'polygon', 'star', 'heart', 'text', 'braille'];

export function App() {
  const [dialog, setDialog] = useState<null | 'export' | 'settings' | 'challenges' | 'stamps' | 'view'>(null);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.lang = lang.value;
  }, [lang.value]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const mod = e.ctrlKey || e.metaKey;
      // Guardar funciona también mientras se escribe en un campo (si no, el navegador ofrece guardar la página).
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (!document.querySelector('dialog[open]')) save(); return; }
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || document.querySelector('dialog[open]')) return;
      // Con varias figuras elegidas, las flechas, Supr y duplicar actúan sobre todas.
      const any = selectedIds.value.length > 0;
      if (e.key === 'Escape') { tool.value = 'select'; multi.value = false; }
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && any) { e.preventDefault(); removeSelected(); }
      else if (e.key.startsWith('Arrow') && any) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        moveSelected(dx, dy);
      }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty.value) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onLeave);
    };
  });

  const save = () => {
    download(`${safeName(name, t('export.defaultName'))}.forxa.json`, projectJson(doc.value), 'application/json');
    dirty.value = false;
  };
  const fresh = () => {
    if (dirty.value && !confirm(t('new.confirm'))) return;
    loadDoc(emptyDoc(doc.value.mode));
    setName('');
    setChallenge(null);
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    const d = parseProject(await file.text());
    if (!d) return alert(t('open.error'));
    loadDoc(d);
    setName(file.name.replace(/\.forxa\.json$|\.json$/i, ''));
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = importSvg(await file.text());
      const contours = res ? mergeContours(res.groups, 'EvenOdd') : [];
      const scale = res && contours.length ? addPath(contours, 'view') : 0;
      if (!scale) return alert(t('import.empty'));
      // Si no cabía en la máquina se ha reducido: hay que decirlo, porque ya no mide lo que medía.
      if (scale < 0.999) alert(t('import.scaled', { p: Math.round(scale * 100) }));
      if (res!.skipped) alert(t('import.skipped'));
    } catch (e) {
      console.error(e);
      alert(t('import.empty'));
    }
  };

  if (!ready.value) return <p class="loading">{t('app.loading')}</p>;
  const mode = doc.value.mode;

  return (
    <div class="app">
      <header class="top">
        <div class="brand">
          <svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="6" width="52" height="52" rx="14" fill="#0f172a" /><path d="M22 46V18h22M22 32h16" fill="none" stroke="#fafbfc" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" /><circle cx="46" cy="44" r="5" fill="#f59e0b" /></svg>
          <div><h1>Forxa</h1><p>{t('app.tagline')}</p></div>
        </div>

        <div class="segmented mode" role="group" aria-label={t('mode.label')}>
          <button type="button" class={mode === 'print' ? 'on' : ''} aria-pressed={mode === 'print'} onClick={() => setMode('print')}><Icon name="cube" /> {t('mode.print')}</button>
          <button type="button" class={mode === 'laser' ? 'on' : ''} aria-pressed={mode === 'laser'} onClick={() => setMode('laser')}><Icon name="laser" /> {t('mode.laser')}</button>
        </div>

        <nav class="tools" aria-label="Forxa">
          <button type="button" class="tool" onClick={undo} disabled={!canUndo.value} aria-label={t('top.undo')} title={t('top.undo')}><Icon name="undo" /><span>{t('top.undo')}</span></button>
          <button type="button" class="tool" onClick={redo} disabled={!canRedo.value} aria-label={t('top.redo')} title={t('top.redo')}><Icon name="redo" /><span>{t('top.redo')}</span></button>
          <span class="sep" />
          <button type="button" class="tool" onClick={fresh} aria-label={t('top.new')} title={t('top.new')}><Icon name="new" /><span>{t('top.new')}</span></button>
          <button type="button" class="tool" onClick={() => fileRef.current?.click()} aria-label={t('top.open')} title={t('top.open')}><Icon name="open" /><span>{t('top.open')}</span></button>
          <button type="button" class="tool" onClick={save} aria-label={t('top.save')} title={t('top.save')}><Icon name="save" /><span>{t('top.save')}</span></button>
          <span class="sep" />
          <button type="button" class="tool" onClick={() => setDialog('challenges')} aria-label={t('top.challenges')} title={t('top.challenges')}><Icon name="flag" /><span>{t('top.challenges')}</span></button>
          <button type="button" class="tool" onClick={() => setDialog('settings')} aria-label={t('top.settings')} title={t('top.settings')}><Icon name="gear" /><span>{t('top.settings')}</span></button>
          <button type="button" class="tool" onClick={() => setDialog('view')} aria-label={t('top.view')} title={t('top.view')}><Icon name="eye" /><span>{t('top.view')}</span></button>
          <button type="button" class="tool lang" onClick={() => (lang.value = lang.value === 'es' ? 'gl' : 'es')} aria-label={t('top.lang')} title={t('top.lang')}>
            <b>{lang.value === 'es' ? 'ES' : 'GL'}</b><span>{t('top.lang')}</span>
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { open(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
        </nav>

        <button type="button" class={'btn primary make' + (canExport.value ? '' : ' muted')} onClick={() => setDialog('export')}><Icon name="make" /> {t('top.export')}</button>
      </header>

      <nav class="palette" aria-label={t('palette.title')}>
        {KINDS.map((k) => (
          <button type="button" class={'shape-btn k-' + k} onClick={() => addShape(k)}>
            <Icon name={k} />
            <span>{t('kind.' + k)}</span>
          </button>
        ))}
        <span class="palette-sep" />
        <button type="button" class="shape-btn k-more" onClick={() => setDialog('stamps')}><Icon name="more" /><span>{t('palette.more')}</span></button>
        <button type="button" class={'shape-btn k-draw' + (tool.value === 'draw' ? ' on' : '')} aria-pressed={tool.value === 'draw'} onClick={() => (tool.value = tool.value === 'draw' ? 'select' : 'draw')}><Icon name="pencil" /><span>{t('palette.draw')}</span></button>
        <button type="button" class="shape-btn k-import" onClick={() => svgRef.current?.click()}><Icon name="import" /><span>{t('palette.import')}</span></button>
        <input ref={svgRef} type="file" accept=".svg,image/svg+xml" hidden onChange={(e) => { importFile(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      </nav>

      <main class="stage">
        <Editor />
        {challenge && <ChallengeCard key={challenge} id={challenge} onLeave={() => setChallenge(null)} />}
      </main>

      <div class="side">
        <Preview />
        <Props />
        <Footer />
      </div>

      {dialog === 'export' && <ExportDialog name={name} setName={setName} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'view' && <ViewDialog onClose={() => setDialog(null)} />}
      {dialog === 'stamps' && <StampDialog onClose={() => setDialog(null)} />}
      {dialog === 'challenges' && (
        <ChallengePicker
          onClose={() => setDialog(null)}
          onPick={(id) => {
            setChallenge(id);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
