# Despliegue de forxa.edumind.es

Nada de esto se aplica solo. Los pasos que tocan `/etc` los hace Luis o un script de `RUTA_OPS/` aprobado expresamente (`RUTA_OPS` es un marcador: la carpeta privada de scripts de administración).

1. **DNS**: registro de `forxa.edumind.es` hacia el servidor, en Cloudflare, como el resto de subdominios (el vhost incluye `cloudflare-origin-guard.inc`).
2. **Compilar**: `npm test` y `npm run build`. La raíz web es `dist/`.
3. **Certificado y nginx**, con un único script, idempotente, que revierte si `nginx -t` falla:
   ```bash
   python3 RUTA_OPS/forxa_site_install.py
   ```
   ```bash
   sudo python3 RUTA_OPS/forxa_site_install.py
   ```
   El primero es una simulación: comprueba y cuenta lo que haría, sin tocar nada. El segundo emite el certificado (con un vhost temporal para el reto ACME), instala el vhost y las cabeceras de `deploy/`, recarga nginx y verifica el resultado.
   Para cambios posteriores en `deploy/`, volver a lanzarlo: se salta la emisión si el certificado ya existe.
4. **Comprobar a mano** (el script ya hace lo mismo desde el servidor):
   - `curl -sI https://forxa.edumind.es/` → 200 y cabecera CSP;
   - `curl -s https://forxa.edumind.es/healthz` → `forxa ok`;
   - `curl -sI https://forxa.edumind.es/package.json` → 404 (denegación por defecto);
   - abrir la app y hacer un reto entero.

## Publicar una versión nueva

nginx no sirve la carpeta de trabajo: sirve `/var/www/forxa_versiones/actual`, un enlace a la versión publicada.
Compilar en el repo ya **no** publica nada.

Una versión se publica así:

1. El cambio llega a `main` por PR, con el CI en verde.
2. Luis da la orden (`/desplegar forxa [commit]`). Sin esa orden no se publica nada.
3. El lanzador del servidor, que no es IA, comprueba en GitHub que el commit está en `main` y que su CI está en
   verde; descarga ese commit en una caja aislada, sin acceso al resto del servidor, y ejecuta
   `scripts/desplegar.sh`, que solo hace `npm ci` y `npm run build` y comprueba que existe `dist/index.html`.
4. El lanzador copia `dist/` a una carpeta de versión con el nombre del commit, cambia el enlace `actual` y
   comprueba que la web responde con la versión nueva. Si no responde, vuelve solo a la anterior.

Volver a la versión anterior: `/revertir forxa`. Se conservan las cinco últimas versiones.

`scripts/desplegar.sh` no toca nginx, ni enlaces, ni nada fuera de la carpeta del repo: eso es cosa del lanzador.
Los ficheros de `assets/` llevan una huella en el nombre y se cachean un año; `index.html` se revalida siempre.

Para probar sin publicar, compilar en local (`npm run build`) y pasar las pruebas de humo con `FORXA_URL`.

## Sin conexión

Al compilar se genera `dist/sw.js` (plantilla en `src/sw.template.js`, lista de ficheros en `vite.config.ts`).
Tras la primera visita la app funciona sin red y se puede instalar. Cada compilación tiene su propia versión
guardada; la anterior se borra cuando se cierran las pestañas que la usaban. La portada se pide siempre a la
red, así que con conexión la versión nueva se ve al recargar. Solo se guardan ficheros de la app, nunca diseños.

## Cabeceras (CSP)

`deploy/forxa-security-headers.inc`. Para probar un cambio de CSP antes de instalarlo, servir `dist/` en local con
esas cabeceras y pasar `scripts/smoke*.mjs`. Con la CSP puesta, `smoke2` anota un error de consola al importar su
SVG de prueba: es la propia CSP bloqueando el `onload` malicioso de ese fichero, no un fallo de la app.
