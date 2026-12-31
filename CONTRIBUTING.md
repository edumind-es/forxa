# Cómo colaborar en Forxa

Gracias por acercarte. Este proyecto nace en un aula de Primaria y crece con la gente que lo usa.

**Todo el proyecto —código, comentarios, commits e issues— está en español.** Es una decisión deliberada: quien enseña en España debe poder leer el código que usa en clase. La interfaz va siempre en castellano y gallego a la vez.

## Se puede colaborar sin programar

Es la vía más valiosa y la más escasa. No necesitas saber programar para:

- **Contar cómo te ha ido en clase.** Qué funcionó, qué estorbó, qué esperabas que hiciera y no hacía. Abre un issue con la plantilla *Propuesta*.
- **Contar cómo ha salido la pieza.** Si lo fabricado no mide lo que decía el diseño, dinos con qué máquina, qué material y cuánto se desvía: es justo lo que más ayuda a afinar la app.
- **Reportar un fallo.** Con lo que hiciste, lo que pasó y lo que esperabas basta. Plantilla *Fallo*.
- **Revisar los textos.** Erratas, lenguaje poco claro para 8-12 años, instrucciones que no se entienden.
- **Revisar la accesibilidad**: contraste, tamaños, uso con teclado, lectores de pantalla.

Si no usas GitHub, también por correo: contacto@edumind.es.

## Montar el entorno

Las instrucciones están en el [README](README.md) y en [CLAUDE.md](CLAUDE.md). Hace falta Node 22 o posterior.

```bash
npm install
npm test
```

Ojo: en el servidor de EDUmind, `dist/` es producción. Ver [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Flujo de trabajo

1. Abre un issue antes de ponerte con algo grande. Evita trabajo duplicado y conversaciones tardías.
2. Rama desde `main` con nombre descriptivo: `fix/ranura-no-sigue-el-grosor`, `feat/seleccion-multiple`.
3. Commits en español, que digan qué cambia y por qué.
4. Que pasen `npm test` y `npm run build` en local antes de abrir el PR.
5. Abre el PR contra `main` y rellena la plantilla. `main` está protegida: todo entra por PR con el CI en verde.

## Un cambio no se acepta si

- Rompe las pruebas existentes (`npm test` y los recorridos de `scripts/smoke*.mjs`).
- Añade una dependencia sin justificarla.
- Añade peticiones a terceros, analítica, cuentas o almacenamiento en el navegador: van contra los principios del proyecto.
- Añade un texto en un solo idioma (tiene que ir en castellano y en gallego).
- Incluye secretos, credenciales o datos reales de alumnado, aunque sean de prueba.
- Cambia el comportamiento sin actualizar la documentación que lo describe.

## La línea roja: datos personales

Forxa no recoge ningún dato. Cualquier cambio que haga salir información del dispositivo **debe discutirse antes de escribir código**.

## Licencia de lo que aportas

Al enviar un PR aceptas que tu contribución se publique bajo la licencia doble del proyecto, **AGPL-3.0-or-later** *o* **EUPL-1.2** (ver [LICENSE](LICENSE)).

Puedes compartir gratis el proyecto con el nombre y el logo de EDUmind®. Una versión modificada
que publiques por tu cuenta lleva los tuyos: ver [TRADEMARKS.md](TRADEMARKS.md).

## Dudas

Abre un issue o escribe a contacto@edumind.es. No hay pregunta demasiado básica.
