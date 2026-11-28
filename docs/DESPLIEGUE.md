# Despliegue de forxa.edumind.es

Nada de esto se aplica solo. Los pasos que tocan `/etc` los hace Luis o un script de `/var/www/.edumind_ops/` aprobado expresamente.

1. **DNS**: registro de `forxa.edumind.es` hacia el servidor, en Cloudflare, como el resto de subdominios (el vhost incluye `cloudflare-origin-guard.inc`).
2. **Compilar**: `npm test` y `npm run build`. La raíz web es `dist/`.
3. **Certificado y nginx**, con un único script, idempotente, que revierte si `nginx -t` falla:
   ```bash
   python3 /var/www/.edumind_ops/forxa_site_install.py
   ```
   ```bash
   sudo python3 /var/www/.edumind_ops/forxa_site_install.py
   ```
   El primero es una simulación: comprueba y cuenta lo que haría, sin tocar nada. El segundo emite el certificado (con un vhost temporal para el reto ACME), instala el vhost y las cabeceras de `deploy/`, recarga nginx y verifica el resultado.
   Para cambios posteriores en `deploy/`, volver a lanzarlo: se salta la emisión si el certificado ya existe.
4. **Comprobar a mano** (el script ya hace lo mismo desde el servidor):
   - `curl -sI https://forxa.edumind.es/` → 200 y cabecera CSP;
   - `curl -s https://forxa.edumind.es/healthz` → `forxa ok`;
   - `curl -sI https://forxa.edumind.es/package.json` → 404 (denegación por defecto);
   - abrir la app y hacer un reto entero.

## Publicar una versión nueva

nginx sirve `dist/` directamente, así que **compilar es publicar**: `npm test && npm run build`. No hay más pasos.
Los ficheros de `assets/` llevan una huella en el nombre y se cachean un año; `index.html` se revalida siempre.

## Cabeceras (CSP)

`deploy/forxa-security-headers.inc`. Para probar un cambio de CSP antes de instalarlo, servir `dist/` en local con
esas cabeceras y pasar `scripts/smoke*.mjs`. Con la CSP puesta, `smoke2` anota un error de consola al importar su
SVG de prueba: es la propia CSP bloqueando el `onload` malicioso de ese fichero, no un fallo de la app.
