# Auditoría de Forxa — 28 de noviembre de 2026

Alcance: toda la app, con el foco puesto en **que lo fabricado mida lo diseñado**. Las cifras de esta página
están medidas con las pruebas del proyecto (`npm test`, `scripts/medir-importar.mjs`), no estimadas.
Lo que depende de las máquinas reales está marcado como **sin verificar**.

## 1. La cadena de medidas

Una medida pasa por cinco eslabones antes de llegar a la pieza. En cada uno se puede perder precisión.

| Eslabón | Qué se revisó | Estado |
|---|---|---|
| Modelo | Todo se guarda en milímetros, como números reales | Correcto |
| Curvas → tramos rectos | Círculos, esquinas, corazón, texto | **Corregido** (apartado 2) |
| Dibujos importados (SVG) | Tamaño, curvas, esquinas, avisos | **Corregido** (apartado 3) |
| Exportación | STL (impresora) y SVG (cortadora) | STL correcto; SVG **reforzado** (apartado 4) |
| Máquina | Ancho del corte del láser, lo que engorda la impresora | **Nuevo**: corrección calibrable (apartado 5) |

## 2. Curvas: tolerancia fija en milímetros

Las máquinas solo entienden tramos rectos. Antes cada curva tenía un número fijo de lados, así que el error
crecía con el tamaño. Ahora el número de lados se calcula para que ningún tramo se separe de la curva ideal
más de **0,005 mm** (`CURVE_TOL`), mida lo que mida la figura.

| Figura | Antes | Ahora |
|---|---|---|
| Círculo ø20 | 72 lados, 0,010 mm | 100 lados, 0,005 mm |
| Círculo ø100 | 72 lados, 0,048 mm | 224 lados, 0,005 mm |
| Círculo ø200 | 72 lados, 0,095 mm | 316 lados, 0,005 mm |
| Círculo ø400 | 72 lados, 0,190 mm | 448 lados, 0,005 mm |
| Esquina redondeada r10 (área que falta) | 2,01 mm² | 0,21 mm² |
| Corazón de 100 mm (tramo más largo) | 6,3 mm | 1,5 mm |
| Texto de 100 mm de alto («So») | 208 puntos | 850 puntos |

El ancho y el alto de un círculo siguen saliendo exactos (hay un vértice en cada extremo). Los círculos de
menos de 10 mm conservan los 72 lados de siempre: no pierden nada.

En los textos la tolerancia se parte a la mitad cada vez que se dobla el alto de la letra, de modo que el
desvío al aligerar el contorno no pasa de 0,01 mm en letras de hasta 640 mm de alto.

## 3. Dibujos importados

| Caso de prueba | Antes | Ahora |
|---|---|---|
| Círculo ø40 mm (área) | −0,153 % | dentro del 0,014 % |
| Placa 150 × 100 con esquinas r10 (área) | — | −0,005 % |
| Estrella afilada de 80 mm (alto) | 72,360 | 72,360 (exacto) |
| Dibujo de 300 × 200 en la impresora | reducido al 59 % **sin avisar** | reducido **y lo dice** |

- El trazo se recorre empezando con pasos de 1 mm y partiendo cada tramo mientras se separe de la curva más de
  0,004 mm. Las esquinas se localizan a menos de 0,002 mm en vez de redondearse.
- El tamaño importado ya no se redondea a centésimas.
- **Límite conocido:** un SVG sin unidades se lee a 96 puntos por pulgada, que es lo que escriben Inkscape y
  los navegadores. Illustrator escribe a 72: un dibujo suyo sin unidades entrará un 33 % más grande. El alumno
  ve la medida en el panel y puede corregirla.

## 4. Exportación

**STL (impresora 3D).** Medido: una placa de 50 × 20 × 3 mm colocada lejos del origen se exporta como
50,000000 × 20,000000 × 3,000000. Sin cambios.

**SVG (cortadora láser).** El tamaño ya iba declarado en milímetros. El riesgo estaba en los programas que
ignoran los milímetros y suponen 96 puntos por pulgada: con las coordenadas en milímetros dibujan la pieza
3,78 veces más pequeña. Ahora el tamaño sigue declarado en milímetros **y** las coordenadas van a 96 por
pulgada, así que el dibujo mide lo mismo leído de las dos maneras. Hay una prueba que lo comprueba.

**Sin verificar:** cómo lo lee el programa de la Mr Beam, y su convenio de colores (rojo = corte,
negro = grabado). La pieza de prueba de holgura sirve para comprobarlo: la placa debe medir 86 mm de largo.

## 5. Correcciones de máquina (nuevo, en «Máquinas»)

El diseño puede ser exacto y la pieza no, porque cada máquina desvía la medida a su manera.

- **Cortadora — «Ancho del corte».** El rayo se come material a los dos lados de la línea: una pieza dibujada
  de 50 mm sale de 50 menos el ancho del corte, y los agujeros salen más grandes. Con el dato puesto, el
  recorrido se aparta medio ancho hacia fuera en el borde y hacia dentro en los agujeros.
  Probado: con 0,2 mm, una placa de 50 × 20 se recorre a 50,2 × 20,2 y su agujero de 10 × 6 a 9,8 × 5,8.
- **Impresora — «Lo que engorda».** Al revés: el plástico se expande. Con el dato puesto, el contorno se encoge
  la mitad por cada lado y los agujeros se agrandan lo mismo.
  Probado: con 0,2 mm, una placa de 50 × 20 se envía como 49,8 × 19,8.

Los dos valen 0 de fábrica: sin calibrar, la app no cambia nada. Lo que se enseña al alumnado («Mide…»)
es siempre la medida de la pieza terminada, no el recorrido corregido.

### Cómo calibrar (una vez por máquina y material)

1. En «Máquinas», pon el grosor real del material medido con un calibre y pulsa «Crear pieza de prueba de holgura».
2. Fabrícala.
3. Mide con el calibre el **ancho de la pieza pequeña**, que debe ser 10,00 mm.
   - Cortadora: si mide 9,85, el «Ancho del corte» es 0,15.
   - Impresora: si mide 10,20, «Lo que engorda» es 0,20.
4. Mide el **largo de la placa**: debe ser 86 mm. Si sale muy distinto (por ejemplo 22,8 mm, que es 86 ÷ 3,78),
   el programa de la máquina está leyendo mal la escala del archivo: no es cosa de la holgura.
5. Prueba la pieza pequeña en las cinco ranuras: la que entre justa da la «Holgura».
6. Guarda el proyecto: las correcciones viajan con él.

Conviene hacer primero los pasos 3 y 4, poner el ancho del corte, y repetir la pieza para el paso 5:
con el corte ya corregido, la holgura que salga será la real.

## 6. Lo que la app no puede corregir

- **El ancho del corte cambia** con el material, la potencia, la velocidad y el enfoque. Una calibración vale
  para un material y unos ajustes.
- **El grosor del tablero** rara vez es el nominal (un contrachapado «de 3» puede medir entre 2,7 y 3,2).
  Los encajes dependen de ese dato: hay que medirlo.
- **Alturas en 3D:** la impresora trabaja por capas (a menudo de 0,2 mm). Una altura de 0,5 mm saldrá de 0,4
  o de 0,6. Las alturas múltiplo de la capa salen exactas.
- **Primera capa:** suele salir algo más ancha («pie de elefante»). Se corrige en el laminador.
- **Esquinas muy afiladas** (menos de unos 29°): al corregir el corte se achaflanan en vez de alargarse en punta.
- **El grabado** no se corrige con el ancho del corte.
- **El alto de un texto** es el de las letras que tiene: «ola» y «Ola» con el mismo alto no usan el mismo
  tamaño de letra.
- **Arrastrar con el dedo** ajusta a medios milímetros. Para una medida exacta, se escribe en el panel.

## 7. Resto de la auditoría

| Área | Resultado |
|---|---|
| Seguridad | CSP estricta sin `unsafe-inline`; SVG y proyectos ajenos validados; denegación por defecto en nginx; 0 vulnerabilidades en dependencias |
| Privacidad | Sin servidor, cuentas, analítica ni almacenamiento de datos; el service worker guarda solo ficheros de la app |
| Legal | Licencia doble AGPL-3.0-or-later / EUPL-1.2, avisos de terceros servidos en `/licencias.txt`, marca aparte (apartado siguiente) |
| Accesibilidad | Teclado, foco y nombres accesibles revisados. Los `alert`/`confirm` del navegador siguen siendo nativos |
| Idiomas | Castellano y gallego con las mismas claves, comprobado por una prueba |
| Rendimiento | Cálculo aplazado si es lento; la vista 3D se carga aparte. Las curvas más finas añaden puntos: un círculo de 200 mm pasa de 72 a 316 lados |
| Pruebas | 39 del motor; 6 recorridos de navegador; medición de importación |

**Sin verificar en ningún caso:** tablets y Chromebooks reales, y las dos máquinas.

## 8. Licencia

Igual que el resto de apps EDUmind: `LICENSE` (elección entre AGPL-3.0-or-later y EUPL-1.2), `NOTICE`,
`COPYRIGHT`, `AUTHORS`, `TRADEMARKS.md`, `SECURITY.md` y `CONTRIBUTING.md`. Titular y contacto únicos:
Luis Vilela Acuña, contacto@edumind.es. Mientras no haya repositorio público, el código se facilita a quien
lo pida (AGPL, artículo 13). Pendiente del autor: subir el paquete a Safe Creative.

EDUMIND® · LUIS VILELA ACUÑA
