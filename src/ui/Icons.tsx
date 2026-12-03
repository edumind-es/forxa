import type { JSX } from 'preact';

/** Pictogramas propios, todos con la misma retícula y el mismo trazo. */
const paths: Record<string, JSX.Element> = {
  rect: <rect x="10" y="18" width="44" height="28" rx="3" />,
  ellipse: <circle cx="32" cy="32" r="21" />,
  polygon: <path d="M32 10 51 21v22L32 54 13 43V21Z" />,
  star: <path d="m32 9 6.6 14.6 15.9 1.8-11.8 10.8 3.2 15.7L32 44.9l-13.9 8 3.2-15.7L9.5 26.4l15.9-1.8Z" />,
  heart: <path d="M32 52C18 42 10 34 10 24.5a11 11 0 0 1 22-3 11 11 0 0 1 22 3C54 34 46 42 32 52Z" />,
  text: <path d="M14 18v-6h36v6M32 12v40M24 52h16" />,
  // Una celda braille: seis puntos, cuatro de ellos en relieve.
  braille: <><circle cx="22" cy="13" r="5" fill="currentColor" /><circle cx="42" cy="13" r="5" /><circle cx="22" cy="32" r="5" fill="currentColor" /><circle cx="42" cy="32" r="5" fill="currentColor" /><circle cx="22" cy="51" r="5" /><circle cx="42" cy="51" r="5" fill="currentColor" /></>,
  undo: <path d="M22 16 10 28l12 12M10 28h28a14 14 0 0 1 0 28H26" />,
  redo: <path d="M42 16l12 12-12 12M54 28H26a14 14 0 0 0 0 28h12" />,
  new: <path d="M18 8h20l10 10v38H18ZM38 8v10h10M33 30v16M25 38h16" />,
  open: <path d="M8 50V14h18l5 6h25v8M8 50l8-22h42l-8 22Z" />,
  save: <path d="M32 8v30M20 27l12 12 12-12M10 46v10h44V46" />,
  flag: <path d="M16 56V10M16 12h30l-7 10 7 10H16" />,
  gear: <><circle cx="32" cy="32" r="8" /><path d="M32 8v8M32 48v8M8 32h8M48 32h8M15 15l6 6M43 43l6 6M49 15l-6 6M21 43l-6 6" /></>,
  plus: <path d="M32 14v36M14 32h36" />,
  center: <><circle cx="32" cy="32" r="7" /><path d="M32 8v12M32 44v12M8 32h12M44 32h12" /></>,
  flipH: <path d="M32 8v48M24 20 10 32l14 12ZM40 20l14 12-14 12Z" />,
  flipV: <path d="M8 32h48M20 24 32 10l12 14ZM20 40l12 14 12-14Z" />,
  front: <path d="M32 54V22M18 36l14-14 14 14M12 10h40" />,
  back: <path d="M32 10v32M18 28l14 14 14-14M12 54h40" />,
  ruler: <path d="M8 24h48v16H8ZM18 24v7M28 24v9M38 24v7M48 24v9" />,
  minus: <path d="M14 32h36" />,
  fit: <path d="M10 24V10h14M40 10h14v14M54 40v14H40M24 54H10V40" />,
  copy: <><rect x="20" y="20" width="34" height="34" rx="4" /><path d="M44 20V10H10v34h10" /></>,
  trash: <path d="M12 18h40M24 18v-8h16v8M18 18l3 38h22l3-38M27 28v18M37 28v18" />,
  check: <path d="m12 34 13 13 27-30" />,
  warn: <path d="M32 8 58 54H6ZM32 26v14M32 46v2" />,
  stop: <><circle cx="32" cy="32" r="24" /><path d="M22 22l20 20M42 22 22 42" /></>,
  close: <path d="M16 16l32 32M48 16 16 48" />,
  make: <path d="M32 8v32M20 28l12 12 12-12M10 50h44" />,
  equal: <><rect x="12" y="12" width="40" height="40" rx="4" /><path d="M24 27h16M24 37h16" /></>,
  cube: <path d="M32 8 54 20v24L32 56 10 44V20ZM10 20l22 12 22-12M32 32v24" />,
  pencil: <path d="M10 54l4-14L44 10l10 10-30 30ZM38 16l10 10M14 40l10 10" />,
  more: <><rect x="10" y="10" width="18" height="18" rx="3" /><circle cx="45" cy="19" r="9" /><path d="M19 36 29 54H9ZM45 36v18M36 45h18" /></>,
  import: <path d="M32 40V10M20 22l12-12 12 12M10 40v14h44V40" />,
  path: <path d="M12 44c0-20 10-32 22-32s12 12 4 18 14 2 14 14-12 12-22 10-18 2-18-10Z" />,
  tab: <path d="M12 12h40v28H40v12H24V40H12Z" />,
  foot: <path d="M26 8h12v34M26 8v34M8 56c0-10 8-14 18-14h12c10 0 18 4 18 14Z" />,
  laser: <path d="M32 6v22M24 28h16l-8 12ZM8 54h48M18 48l-6 6M46 48l6 6M32 44v10" />,
  multi: <><path d="M10 18v-8h8M28 10h8M46 10h8v8M54 28v8M54 46v8h-8M36 54h-8M18 54h-8v-8M10 36v-8" /><circle cx="25" cy="26" r="5" /><rect x="33" y="33" width="10" height="10" rx="2" /></>,
  alignLeft: <path d="M10 8v48M18 16h30v12H18ZM18 36h18v12H18Z" />,
  alignCenterX: <path d="M32 8v48M16 16h32v12H16ZM23 36h18v12H23Z" />,
  alignRight: <path d="M54 8v48M46 16H16v12h30ZM46 36H28v12h18Z" />,
  alignTop: <path d="M8 10h48M16 18v30h12V18ZM36 18v18h12V18Z" />,
  alignCenterY: <path d="M8 32h48M16 16v32h12V16ZM36 23v18h12V23Z" />,
  eye: <><path d="M6 32c7-11 16-17 26-17s19 6 26 17c-7 11-16 17-26 17S13 43 6 32Z" /><circle cx="32" cy="32" r="8" /></>,
  contrast: <><circle cx="32" cy="32" r="22" /><path d="M32 10a22 22 0 0 1 0 44Z" fill="currentColor" /></>,
  bigger: <path d="M6 50l8-22 8 22M9 42h10M28 50l13-36 13 36M32.5 38h17" />,
  alignBottom: <path d="M8 54h48M16 46V16h12v30ZM36 46V28h12v18Z" />,
  // Perfil de la pieza vista de lado: plana, en punta y redonda.
  topFlat: <path d="M6 54h52M14 54V22h36v32" />,
  topPoint: <path d="M6 54h52M14 54 32 14l18 40" />,
  topRound: <path d="M6 54h52M14 54a18 34 0 0 1 36 0" />,
};

export function Icon({ name, label }: { name: string; label?: string }) {
  return (
    <svg class="icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-hidden={label ? undefined : 'true'}>
      {label && <title>{label}</title>}
      {paths[name]}
    </svg>
  );
}
