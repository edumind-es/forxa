import { effect, signal } from '@preact/signals';

/**
 * «Ver mejor»: ajustes para quien ve poco (baja visión).
 * No se guardan en el dispositivo (ni localStorage ni cookies): van en la dirección de la página,
 * por ejemplo `#ver=contraste+grande`, que se puede guardar en favoritos.
 */
export interface Sight { contrast: boolean; big: boolean }

const WORDS = { contrast: 'contraste', big: 'grande' } as const;

/** Lee la elección de la dirección. Si no dice nada, manda lo que pida el dispositivo (`system`). */
export function parseSight(hash: string, system: boolean): Sight {
  const m = /[#&]ver=([^&]*)/.exec(hash);
  if (!m) return { contrast: system, big: false };
  const words = m[1].toLowerCase().split(/[^a-z]+/);
  return { contrast: words.includes(WORDS.contrast), big: words.includes(WORDS.big) };
}

/** Lo que hay que poner en la dirección; vacío cuando la elección es la que saldría sin poner nada. */
export function sightHash(s: Sight, system: boolean): string {
  if (s.contrast === system && !s.big) return '';
  const words = [s.contrast && WORDS.contrast, s.big && WORDS.big].filter(Boolean);
  return '#ver=' + (words.join('+') || 'normal');
}

const inBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
/** El dispositivo ya pide más contraste en sus ajustes de accesibilidad. */
const systemContrast = () => inBrowser && typeof matchMedia === 'function' && matchMedia('(prefers-contrast: more)').matches;

const start = parseSight(inBrowser ? location.hash : '', systemContrast());
/** Más contraste: letras y bordes más oscuros, líneas del tablero más gruesas. */
export const contrast = signal(start.contrast);
/** Más grande: letra, botones y números del tablero. */
export const big = signal(start.big);

if (inBrowser) {
  effect(() => {
    const s = { contrast: contrast.value, big: big.value };
    // Un solo atributo en <html>; los estilos se enganchan con [data-ver~='contraste'] y [data-ver~='grande'].
    document.documentElement.dataset.ver = [s.contrast && WORDS.contrast, s.big && WORDS.big].filter(Boolean).join(' ');
    const hash = sightHash(s, systemContrast());
    const ours = !location.hash || location.hash.startsWith('#ver=');
    if (ours && hash !== location.hash) history.replaceState(history.state, '', location.pathname + location.search + hash);
  });
  // Si alguien cambia la dirección a mano (o abre un favorito en la misma pestaña), se aplica.
  window.addEventListener('hashchange', () => {
    const s = parseSight(location.hash, systemContrast());
    contrast.value = s.contrast;
    big.value = s.big;
  });
}
