# Cabeceras de seguridad de forxa.edumind.es.
# Se incluye DENTRO de cada location que declare add_header propio: nginx
# descarta las cabeceras heredadas del server en cuanto un bloque hijo declara la suya.
#
# CSP estricta: la app no tiene JS ni CSS inline, no carga nada de terceros y solo
# pide a su propio origen el motor (.wasm) y la fuente del texto.
# 'wasm-unsafe-eval' es lo mínimo para compilar el WebAssembly de manifold-3d;
# no permite eval() ni new Function().
# manifest-src y worker-src: el manifiesto y el service worker que la guardan para usarla sin conexión.
# Sin Trusted Types a propósito: importar un SVG usa DOMParser, que esa política bloquea.

add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), interest-cohort=(), browsing-topics=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Resource-Policy "same-origin" always;
add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; object-src 'none'; upgrade-insecure-requests" always;
