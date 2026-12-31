# Forxa

**Pruébala: <https://forxa.edumind.es>** · [Cómo colaborar](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [Informe de precisión](docs/AUDITORIA_2026-11-28.md)

Diseño para impresora 3D y cortadora láser pensado para el aula (desde 3.º de Primaria).
Se dibuja una vez, en milímetros reales, y se elige con qué máquina fabricar.

- **Local y privado**: es una web estática. Todo el cálculo ocurre en el navegador; no hay
  servidor de aplicación, cuentas, analítica ni peticiones a terceros (fuentes y librerías van incluidas).
- **Crea y edita**: figuras básicas, texto con tres tipos de letra (redonda, de cuento y recta), biblioteca de formas (`src/stamps.ts`), dibujo a mano alzada e importación de siluetas SVG.
- **Varias figuras a la vez**: botón «Elegir varias» (o Mayús + clic, o Ctrl+A) para moverlas, alinearlas, duplicarlas o borrarlas juntas.
- **Formas 3D**: cada pieza termina por arriba plana, en punta o redonda. Con un círculo salen un cono o media esfera; con un cuadrado, una pirámide. Se imprimen sin soportes.
- **Braille**: se escribe un texto corriente y Forxa lo pasa a braille (castellano y gallego) con las medidas oficiales de la Comisión Braille Española. En 3D los puntos salen en relieve sobre la pieza; una «chuleta» enseña qué significa cada celda.
- **Encajes** para piezas de pie (`src/core/joints.ts`): pestaña y ranura en una base, o pie cruzado. Las ranuras salen del grosor del material del proyecto.
- **Exporta** STL (impresora 3D) y SVG en mm (láser: rojo = corte, negro = grabado; se corta de dentro afuera,
  los agujeros antes que el borde de su pieza).
- **Revisión automática** antes de fabricar: tamaño de la máquina, partes demasiado finas, piezas sueltas,
  trozos que se caen dentro de un agujero y huecos más estrechos que el corte del láser.
- **Ver mejor** (baja visión): más contraste y líneas más gruesas, y letra, botones y números más grandes. Arranca solo con más contraste si el dispositivo lo pide; la elección va en la dirección de la página (`#ver=contraste+grande`), no en el dispositivo.
- **Retos guiados** que se comprueban solos. Interfaz en castellano y gallego.

## Desarrollo

```sh
npm install
npm run dev      # servidor de desarrollo, accesible en la red local
npm test         # pruebas del motor de geometría y de la exportación
npm run smoke    # compila y hace un reto completo en un navegador sin pantalla
```

`npm run smoke` necesita Chromium (`npx playwright install chromium`). En máquinas sin sus
librerías de sistema, ver `scripts/env.sh`.

## Despliegue

```sh
npm run build
```

Copiar la carpeta `dist/` al servidor web (nginx, Caddy, Apache…). Funciona en cualquier
ruta sin configuración. El servidor debe servir `.wasm` como `application/wasm`
(nginx y Caddy lo hacen por defecto).

## Estructura

- `src/core/` — modelo, figuras, motor (manifold-3d), exportadores y revisiones. Sin interfaz; probado en `test/`.
- `src/ui/` — interfaz (Preact).
- `src/challenges.ts` — retos guiados. `src/i18n.ts` — textos.

Las medidas por defecto de las máquinas (220 × 220 × 250 mm y 500 × 390 mm) se cambian en
«Máquinas» y están en `src/core/types.ts`.

## Licencia

Código: AGPL-3.0-or-later o EUPL-1.2, a tu elección (ver `LICENSE`, `NOTICE` y `TRADEMARKS.md`).
Librerías y fuentes incluidas (MIT, Apache-2.0 y SIL OFL 1.1): `public/licencias.txt`.
EDUmind® es marca registrada. Puedes usar la app y compartirla gratis con su nombre y su logo, sin pedir permiso. Si publicas una versión modificada, ponle otro nombre y otro logo. Para usar la marca con fines comerciales, pide permiso: ver `TRADEMARKS.md`.

Por Luis Vilela Acuña — maestro de Educación Física.

EDUMIND® · LUIS VILELA ACUÑA
