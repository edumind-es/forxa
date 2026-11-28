// Prueba: tras una primera visita, la app arranca y calcula SIN conexión (service worker).
import { chromium } from 'playwright';
// Necesita la app ya servida: FORXA_URL, o `npx vite preview --port 4319` en otra terminal.
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  await page.getByRole('button', { name: 'Rectángulo' }).waitFor();
  const info = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    const files = await (await caches.open(keys[0])).keys();
    return { scope: reg.scope, keys, n: files.length, bytes: 0 };
  });
  console.log('Service worker listo:', JSON.stringify(info));
  const man = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  console.log('Manifiesto:', man.name, man.display, man.icons.length, 'iconos');
  await ctx.setOffline(true);
  errors.length = 0;
  await page.reload();
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 8000 });
  await page.locator('.preview-3d canvas').waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: 'Texto' }).click();
  await page.getByRole('textbox', { name: 'Texto', exact: true }).waitFor();
  await page.screenshot({ path: (process.argv[2] ?? '/tmp/forxa-smoke') + '/sin-conexion.png' });
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin conexión: arranca, dibuja, calcula el 3D y escribe texto. Sin errores');
} catch (e) { errors.push(String(e)); console.log(errors.join('\n')); }
finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
