import '@fontsource/fraunces/700.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import storyUrl from '@fontsource/fraunces/files/fraunces-latin-700-normal.woff?url';
import roundUrl from '@fontsource/fredoka/files/fredoka-latin-600-normal.woff?url';
import plainUrl from '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff?url';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import opentype from 'opentype.js';
import { render } from 'preact';
import { initEngine } from './core/engine';
import { setFont } from './core/shapes';
import type { FontId } from './core/types';
import { t } from './i18n';
import { ready } from './state';
import './styles.css';
import { App } from './ui/App';

render(<App />, document.getElementById('app')!);

// Tipos de letra de los textos: los mismos archivos que ya usa la interfaz, más la redonda.
const FONT_URLS: Record<FontId, string> = { round: roundUrl, story: storyUrl, plain: plainUrl };

// Todo se carga desde el propio servidor: ni fuentes ni librerías externas.
Promise.all([
  initEngine(wasmUrl),
  ...(Object.keys(FONT_URLS) as FontId[]).map((id) =>
    fetch(FONT_URLS[id]).then((r) => r.arrayBuffer()).then((buf) => setFont(opentype.parse(buf), id)),
  ),
]).then(
  () => (ready.value = true),
  (e) => {
    console.error(e);
    document.getElementById('app')!.textContent = t('app.failed');
  },
);

// Sin conexión: tras la primera visita, la app entera queda guardada en el dispositivo (solo sus propios
// ficheros; ningún dato del alumnado). En desarrollo no se registra para no servir código viejo.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
