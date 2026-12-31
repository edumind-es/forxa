# Forxa

[![Forxa. Dibuja una pieza. Sácala de la pantalla.](docs/capturas/portada.jpg)](https://forxa.edumind.es)

Una aplicación para que el alumnado, desde 3.º de Primaria, diseñe piezas para la impresora 3D o la cortadora láser.
Se abre en el navegador de una tableta o un ordenador y no pide cuenta.

**[Abrir Forxa](https://forxa.edumind.es)** · [Tus datos](#dónde-están-los-datos) · [Escribir a Luis](mailto:contacto@edumind.es)

## Hacer un llavero con tu nombre

![Se pone un rectángulo, se le hace un agujero, se escribe un nombre encima y el llavero gira en 3D](docs/capturas/llavero.gif)

Pones una placa, le haces un agujero y escribes el nombre. Todo se mide en milímetros reales.
Al lado ves cómo quedará y si está listo para fabricar.

[Ver el vídeo, 55 segundos](https://t.me/EDUmind_es/192)

## Así es por dentro

| | |
|---|---|
| [![Llavero con un nombre en el tablero y su vista en 3D](docs/capturas/llavero.png)](docs/capturas/llavero.png)<br>**Tablero y vista en 3D**<br>Dibujas a la izquierda y ves la pieza a la derecha. | [![Paisaje con una casa, dos árboles, una nube y una luna](docs/capturas/formas.png)](docs/capturas/formas.png)<br>**Figuras y formas**<br>Se juntan, se estiran y cada una tiene su altura. |
| [![Medalla con una estrella en relieve, dentro de un reto](docs/capturas/medalla.png)](docs/capturas/medalla.png)<br>**Relieve**<br>Dos alturas distintas y la estrella sobresale. | [![Placa con la palabra hola en braille](docs/capturas/braille.png)](docs/capturas/braille.png)<br>**Braille**<br>Escribes un texto y sale en puntos, en castellano o gallego. |
| [![Árbol de madera y su base con una ranura, para la cortadora láser](docs/capturas/laser.png)](docs/capturas/laser.png)<br>**Cortadora láser**<br>Cortar, grabar y encajar piezas para que se tengan de pie. | [![Lista con los cinco retos guiados](docs/capturas/retos.png)](docs/capturas/retos.png)<br>**Retos**<br>Cinco proyectos por pasos, que se marcan solos. |

Los nombres y los datos de las capturas son inventados.

## Qué más hace

- **Avisa antes de fabricar** si algo no cabe en la máquina, es demasiado fino o se va a quedar suelto.
- **Deja dibujar a mano** y traer dibujos hechos en otro programa, en formato SVG.
- **Se ve mejor si hace falta.** Un botón sube el contraste y otro agranda letras, botones y números.
- **Habla castellano y gallego**, y se cambia con un toque.
- **Funciona sin conexión** después de abrirla una vez.

## Dónde están los datos

En tu aparato. Forxa no tiene cuentas ni recoge estadísticas de uso, y lo que dibujas no se envía a ningún sitio.

Tampoco se guarda solo: **si cierras sin pulsar «Guardar», el diseño se pierde**. «Guardar» descarga un archivo que puedes abrir otro día o en otro ordenador. Si la pieza lleva el nombre de un niño o una niña, ese archivo también lo lleva: guárdalo donde guardes el resto de su trabajo.

## ¿Qué necesitas?

| Tu caso | Ve aquí |
|---|---|
| Quiero probarla ahora | [Ábrela](https://forxa.edumind.es), pulsa «Retos» y empieza por el llavero |
| Tengo impresora 3D | Descargas un archivo STL y lo abres en el programa de tu impresora |
| Tengo cortadora láser | Descargas un archivo SVG: lo rojo se corta y lo negro se graba |
| No tengo ninguna de las dos | Puedes diseñar igual, y llevar el archivo a quien las tenga |
| Solo tengo el móvil | En una pantalla tan pequeña se trabaja mal. Usa tableta u ordenador |
| Es mi primera pieza | Pon las medidas de tu máquina en «Máquinas» y haz antes una prueba pequeña |
| Voy a usar el braille | Pide a una persona que lo lea que revise la pieza. Esa comprobación está pendiente |
| Algo falla o no se entiende | [Cuéntalo aquí](https://github.com/edumind-es/forxa/issues), sin datos de alumnado |

## ¿Puedo usarla en mi clase?

Sí. Es gratis y no tienes que pedir permiso. Úsala con tu alumnado y compártela con tu claustro y con quien quieras.

**¿Puedo adaptarla?** También. Si publicas tu versión, mantén la misma licencia libre y cita el original.

**¿Y el logo de EDUmind?** Déjalo tal cual. Puedes usar la app y compartirla gratis con su nombre y su logo, sin pedir permiso ni deber nada. Si la modificas y publicas tu versión, ponle [otro nombre y otro logo](TRADEMARKS.md), para que se sepa que es tuya. Si quieres vender algo con la marca EDUmind, escríbeme antes.

Forxa es un proyecto personal, no un producto oficial de ninguna administración.

**EDUmind® · Luis Vilela Acuña**

<sub>[Software libre](LICENSE): AGPL-3.0 o posterior, o EUPL-1.2, a tu elección. EDUmind® es marca registrada; puedes compartir gratis la app original con su nombre y su logo.</sub>

<details>
<summary><b>Para quien programa</b></summary>

Web estática con Preact, Vite, manifold-3d (WASM) y three.js. Sin servidor de aplicación ni peticiones a terceros: fuentes y librerías van dentro.

### Desarrollo

```sh
npm install
npm run dev      # servidor de desarrollo, accesible en la red local
npm test         # pruebas del motor de geometría y de la exportación
npm run smoke    # compila y hace un reto completo en un navegador sin pantalla
```

`npm run smoke` necesita Chromium (`npx playwright install chromium`). En máquinas sin sus
librerías de sistema, ver `scripts/env.sh`.

### Despliegue

```sh
npm run build
```

Copiar la carpeta `dist/` al servidor web (nginx, Caddy, Apache…). Funciona en cualquier
ruta sin configuración. El servidor debe servir `.wasm` como `application/wasm`
(nginx y Caddy lo hacen por defecto).

### Estructura

- `src/core/` — modelo, figuras, motor (manifold-3d), exportadores y revisiones. Sin interfaz; probado en `test/`.
- `src/ui/` — interfaz (Preact).
- `src/challenges.ts` — retos guiados. `src/i18n.ts` — textos.

Las medidas por defecto de las máquinas (220 × 220 × 250 mm y 500 × 390 mm) se cambian en
«Máquinas» y están en `src/core/types.ts`.

### Documentos

| Documento | Para qué |
|---|---|
| [CONTRIBUTING.md](CONTRIBUTING.md) | Cómo colaborar |
| [Informe de precisión](docs/AUDITORIA_2026-11-28.md) | Cuánto se parece lo fabricado a lo diseñado, y cómo calibrar |
| [DESPLIEGUE.md](docs/DESPLIEGUE.md) | Instalación en un servidor |
| [SECURITY.md](SECURITY.md) | Cómo avisar de un fallo de seguridad |
| [NOTICE](NOTICE) y [licencias.txt](public/licencias.txt) | Librerías y fuentes incluidas |
| [CLAUDE.md](CLAUDE.md) | Contexto técnico y lo que falta por verificar |

</details>
