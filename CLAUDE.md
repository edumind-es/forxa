# Forxa

App web de diseño para impresora 3D y cortadora láser, para alumnado desde 3.º de Primaria.
«Forxa» es un nombre provisional. Lee también `README.md`.

## Principios (decididos por el autor, no negociables)

- **Local first, privacy first, open source.** Web 100 % estática: sin backend, sin cuentas, sin analítica,
  sin peticiones a terceros. Fuentes y librerías van dentro del build (nada de CDN ni Google Fonts).
- **Sin `localStorage` ni `sessionStorage`.** Los proyectos se guardan como archivo `.forxa.json`.
- **Usuario final: niños de 8 a 12 años**, en tablets, Chromebooks y ordenadores (no móviles).
  Objetivos táctiles ≥ 44 px, lenguaje llano, todo usable con dedo, ratón y teclado.
- **Castellano y gallego** siempre a la vez: cada texto nuevo va en los dos diccionarios de `src/i18n.ts`.
- Estilo visual EDUmind-Alumno (tokens en `src/styles.css`): Fraunces + Space Grotesk, radios y sombras suaves.
- Todas las medidas son milímetros reales.

## Comandos

```sh
npm install
npm run dev      # desarrollo, accesible en red local
npm test         # motor de geometría, exportación y encajes (vitest, rápido)
npm run build    # comprueba tipos y genera dist/
npm run smoke    # build + tres recorridos en Chromium sin pantalla (scripts/smoke*.mjs)
```

`npm run smoke` necesita `npx playwright install chromium`. Si la máquina no tiene las librerías de sistema
de Chromium ni permisos para instalarlas, ver `scripts/env.sh`.

Antes de dar un cambio por bueno: `npm test` y `npm run smoke` sin errores.

**Compilar no publica.** nginx no sirve `dist/`: sirve `/var/www/forxa_versiones/actual`, un enlace a la versión
publicada. `npm run build` y `npm run smoke` solo cambian `dist/` en la carpeta de trabajo. Publicar lo hace el lanzador
del servidor (no es IA) cuando Luis da la orden `/desplegar forxa [commit]`, con el commit en `main` y su CI en verde;
`/revertir forxa` vuelve a la versión anterior. Ninguna IA publica ni toca `forxa_versiones`: si se pide un despliegue,
dejar el commit listo en `main` y decirle a Luis la orden exacta.
Para probar una compilación sin tocar `dist/`, compilar en otra carpeta (`npx vite build --outDir …`), servirla y pasar las pruebas con
`FORXA_URL=http://…/ node scripts/smoke.mjs`. Además de los tres recorridos hay `scripts/smoke-teclado.mjs`
(teclado, foco, avisos, tablet vertical), `scripts/smoke-offline.mjs` (arranque sin conexión),
`scripts/smoke-colocar.mjs` (hundido, centrar, espejo, orden, pieza de prueba), `scripts/smoke-varias.mjs`
(elegir varias figuras, moverlas, alinearlas, duplicarlas y borrarlas) `scripts/smoke-vista.mjs` («Ver mejor»:
contraste medido, tamaño, tablets, zoom del navegador al 200 %), `scripts/smoke-letras.mjs` (tipo de letra de un texto,
deshacer, guardar y abrir) `scripts/smoke-formas3d.mjs` (pieza en punta y redonda: volumen, STL, guardar y abrir) y `scripts/smoke-braille.mjs`
(texto a braille, tamaño fijo, puntos en relieve, avisos, láser, guardar y abrir). Ver `docs/DESPLIEGUE.md`.

## Arquitectura

- `src/core/` — sin interfaz, probado en `test/core.test.ts`:
  - `types.ts` modelo (`Doc`, `Shape`, `Joint`). `shapes.ts` contornos de cada figura.
  - Tipos de letra de los textos: lista `FONTS` en `types.ts` (`round` Fredoka, `story` Fraunces, `plain` Space Grotesk).
    Un texto sin `font` usa el primero. Para añadir uno: su id en `FONTS`, su archivo `.woff` en `main.tsx`
    (y en `test/core.test.ts`) y su nombre `font.<id>` en los dos diccionarios.
  - `engine.ts` booleanas y extrusión con manifold-3d (WASM). Todo objeto WASM pasa por `Scope` y se libera.
  - `braille.ts` braille en castellano y gallego: `toBraille` pasa un texto a celdas (mayúsculas, números, tildes,
    puntuación) y `BRAILLE` lleva las medidas oficiales en mm. Fuentes: documentos técnicos B 1 (medidas, v2 de 2024)
    y B 2 (signos, v3 de 2023) de la Comisión Braille Española. **No cambiar medidas ni signos sin volver a esos documentos.**
  - `joints.ts` encajes (pestaña/ranura de base, pie cruzado); las ranuras derivan de `doc.thickness` + `doc.fit`.
  - `exporters.ts` SVG láser (rojo = corte, negro = grabado), STL binario, proyecto JSON (validado al abrir).
  - `checks.ts` revisión antes de fabricar.
  - `arrange.ts` alinear varias figuras entre sí (solo cambia la posición).
- `src/state.ts` — señales (Preact signals). `built` se calcula a partir de `buildDoc`: si el último cálculo fue
  lento, espera a una pausa (`stale` avisa de que la vista previa va por detrás).
   Llamar a `checkpoint()` ANTES de cada cambio para el deshacer.
  Los cambios de figuras pasan por `setShapes`/`patchShape`/`patchDoc`, que mantienen los encajes al día.
  La selección es una lista (`selectedIds`); `selected` solo tiene valor cuando hay exactamente una figura elegida
  (medidas, encajes, espejo y orden van de una en una). `multi` es el modo «Elegir varias» para el dedo.
- `src/ui/` — Preact. `Editor.tsx` tablero SVG; `Preview.tsx` simulación láser y revisión; `Solid3D.tsx` vista 3D
  (three.js, en carga diferida; pinta los puntos de braille de otro tono con `brailleDots`, solo en pantalla:
  la malla y el STL no cambian);
  `importSvg.ts` copia solo geometría del SVG ajeno (nunca insertar el archivo tal cual).
- `src/a11y.ts` — «Ver mejor» (baja visión): señales `contrast` y `big`. Ponen `data-ver` en `<html>` (los estilos
  cuelgan de `[data-ver~='contraste']` y `[data-ver~='grande']`) y se apuntan en la dirección (`#ver=contraste+grande`),
  nunca en el dispositivo. Los colores del tablero son variables de `styles.css` (`--grid-10`, `--cut`…): no poner
  colores fijos en `Editor.tsx`. Allí, `line()` es para grosores de línea y `u()` para números y tiradores.
- `src/stamps.ts` biblioteca de formas; `src/challenges.ts` retos guiados que se comprueban solos.

Modelo mental: cada figura es **pieza**, **agujero** o (solo en 3D) **hundido** (`sunk`: rebaja la pieza desde arriba;
en láser es una figura grabada). `flip` es el espejo. La pieza de prueba de holgura sale de `calibrationShapes`.
Cada figura es **pieza** o **agujero**. En 3D cada pieza sube hasta su `height` y los agujeros
lo atraviesan todo. Una pieza puede terminar por arriba plana, en punta o redonda (`top`, lista `TOPS`): la silueta
encoge hacia el centro de la figura (`taperedSolid` en `engine.ts`); círculo + punta = cono, círculo + redonda con
altura igual al radio = media esfera. Las piezas con encaje van siempre planas y en láser `top` no cambia nada.
La figura **braille** (`kind: 'braille'`) no es pieza ni agujero: tiene tamaño fijo (no se estira ni se voltea), en 3D
cada punto es una cúpula de 0,5 mm sobre la pieza plana que tenga debajo (`brailleLoose` cuenta los que no tienen) y en
láser solo se graba, con aviso de que no se nota al tacto. En láser cada pieza se **corta** o se **graba**. El eje Y del editor va hacia abajo y se
invierte al construir el sólido.

## Precisión (lo fabricado debe medir lo diseñado)

- Curvas: el número de lados sale de `CURVE_TOL` (0,005 mm) en `core/shapes.ts`; nunca poner un número fijo de lados.
- `doc.kerf` (ancho del corte del láser) y `doc.grow` (lo que engorda la impresora) corrigen el recorrido en
  `core/engine.ts`. Los resultados llevan `nominal` (medida de la pieza terminada, la que se enseña) además de
  `box`/`size` (lo que recorre la máquina).
- El SVG declara el tamaño en mm y lleva las coordenadas a 96 por pulgada (`SVG_UNITS_PER_MM`): mide lo mismo
  en programas que respetan los mm y en los que suponen 96 ppp. No volver a coordenadas en mm.
- `scripts/medir-importar.mjs` mide la fidelidad de «Traer dibujo». Informe y calibración: `docs/AUDITORIA_2026-11-28.md`.

## Repositorio

Público en <https://github.com/edumind-es/forxa>, rama `main` protegida: los cambios entran por rama + PR con el CI
en verde (`.github/workflows/ci.yml`: pruebas + compilación; nunca despliega). `/var/www/forxa` es la fuente.
El pie de la app (`src/ui/Footer.tsx` + `footer.css`) es el oficial de EDUmind portado a Preact desde
`@edumind/footer`: su diseño no se toca aquí.

## Despliegue

`npm run build` y servir `dist/` como estático en cualquier ruta (`base: './'`). El `.wasm` debe servirse
como `application/wasm`. En forxa.edumind.es eso lo hace el lanzador: ver «Publicar una versión nueva» en
`docs/DESPLIEGUE.md`.

## Pendiente y sin verificar

- **No probado en máquinas reales.** Falta cortar/imprimir una prueba: convenio de colores en el software de
  Mr Beam, y holgura real de los encajes (`fit`, ahora 0).
- Medidas de máquina supuestas: impresora 220 × 220 × 250 mm, láser 500 × 390 mm (`src/core/types.ts`).
  Confirmar modelo exacto de la Creality y de la Mr Beam dreamcut [x].
- Licencia: doble AGPL-3.0-or-later / EUPL-1.2, como el resto de apps EDUmind (decidido por el autor el 2026-11-28).
  Titular y contacto únicos: Luis Vilela Acuña, contacto@edumind.es. Al añadir o quitar una dependencia que acabe
  en el build, regenerar `public/licencias.txt` con `node scripts/licencias.mjs` y actualizar `NOTICE`.
- Sin conexión: `src/sw.template.js` + plugin de `vite.config.ts` (lista de ficheros por compilación). Los iconos
  de `public/icons` salen de `scripts/iconos.mjs`.
- **Braille sin validar por una persona que lo lea**, y sin imprimir: falta comprobar que un punto de 0,5 mm sale bien
  con capas de 0,2 mm. Solo una línea por figura; sobre piezas en punta o redondas los puntos no se apoyan bien.
  Existe una versión 4 (2025) del documento B 2 que no se ha podido consultar.
- «Hundido» sobre una pieza en punta o redonda no está afinado: la profundidad se cuenta desde la altura total
  de la pieza, no desde la superficie inclinada.
- Ideas siguientes: una letra de plantilla (stencil) para recortar textos sin que se caigan los huecos de las letras
  (necesita una fuente nueva: pedir permiso), dos pestañas en piezas anchas, girar y cambiar de tamaño varias figuras a la vez, elegir
  arrastrando un marco, repartir figuras a la misma distancia, más retos
  (uno con «Hundido» y otro con la pieza de prueba de holgura). IA local: solo como módulo opcional, nunca requisito.
