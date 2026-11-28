import '@fontsource/fraunces/700.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import fontUrl from '@fontsource/fredoka/files/fredoka-latin-600-normal.woff?url';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import opentype from 'opentype.js';
import { render } from 'preact';
import { initEngine } from './core/engine';
import { setFont } from './core/shapes';
import { ready } from './state';
import './styles.css';
import { App } from './ui/App';

render(<App />, document.getElementById('app')!);

// Todo se carga desde el propio servidor: ni fuentes ni librerías externas.
Promise.all([
  initEngine(wasmUrl),
  fetch(fontUrl).then((r) => r.arrayBuffer()).then((buf) => setFont(opentype.parse(buf))),
]).then(
  () => (ready.value = true),
  (e) => {
    console.error(e);
    document.getElementById('app')!.textContent = 'No se ha podido iniciar Forxa. Recarga la página.';
  },
);
