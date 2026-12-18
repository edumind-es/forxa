// Prueba de humo: biblioteca de formas, dibujo a mano e importación de SVG.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const out = process.argv[2] ?? '/tmp/forxa-smoke';
mkdirSync(out, { recursive: true });
// Archivo de prueba: 60 × 40 mm, un marco con hueco (subtrazos relativos), un círculo dentro de un grupo
// transformado, y cosas que NO deben entrar: script, manejador onload, imagen externa y texto.
writeFileSync(`${out}/prueba.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="40mm" viewBox="0 0 600 400" onload="window.__pwned=1">
  <script>window.__pwned=1</script>
  <image href="http://localhost:4319/espia.png" width="10" height="10"/>
  <path d="M0 0h400v400h-400z m100 100 200 0 0 200 -200 0z" fill="none" stroke="red"/>
  <g transform="translate(400 0)"><circle cx="100" cy="200" r="100"/></g>
  <text x="10" y="20">hola</text>
</svg>`);
// Con FORXA_URL se prueba un sitio ya servido (producción, o un servidor local con las cabeceras reales);
// sin ella, se sirve dist/ con `vite preview`.
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const server = process.env.FORXA_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4319', '--strictPort'], { stdio: 'ignore' });
if (server) await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const requests = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // Con la CSP de producción, el navegador anota que ha bloqueado el `onload` del SVG de prueba:
  // es justo lo que se quiere, no un fallo.
  page.on('console', (m) => m.type() === 'error' && !/inline event handler/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => requests.push(r.url()));
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await page.goto(base);
  const size = () => page.locator('.preview-size').textContent();

  // 1. Importar
  await page.locator('input[accept*="svg"]').setInputFiles(`${out}/prueba.svg`);
  await page.getByText('Mide 60 × 40 × 3 mm').waitFor({ timeout: 3000 });
  console.log('Importado:', await size(), '| aviso:', dialogs[0]);
  const vol = await page.evaluate(() => window.__pwned);
  if (vol) errors.push('¡El SVG importado ejecutó código!');
  if (requests.some((u) => u.includes('espia'))) errors.push('¡El SVG importado hizo una petición externa!');
  await page.screenshot({ path: `${out}/4-import.png` });
  await page.keyboard.press('Delete');

  // 2. Biblioteca
  await page.getByRole('button', { name: 'Más formas' }).click();
  await page.screenshot({ path: `${out}/5-formas.png` });
  await page.getByRole('button', { name: 'Pino' }).click();
  console.log('Pino:', await size());

  // 3. Dibujo a mano: un óvalo al lado del pino
  await page.getByRole('button', { name: 'Dibujar' }).click();
  await page.getByText('Dibuja el borde').waitFor();
  const box = await page.locator('svg.canvas').boundingBox();
  const cx = box.x + box.width * 0.75, cy = box.y + box.height * 0.5;
  await page.mouse.move(cx + 80, cy);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(cx + 80 * Math.cos((i / 40) * 6.2), cy + 50 * Math.sin((i / 40) * 6.2));
  await page.mouse.up();
  await page.getByRole('heading', { name: 'Dibujo' }).waitFor({ timeout: 3000 });
  console.log('Dibujo a mano:', await page.getByRole('textbox', { name: 'Ancho', exact: true }).inputValue(), '×', await page.getByRole('textbox', { name: 'Alto', exact: true }).inputValue(), 'mm');
  await page.screenshot({ path: `${out}/6-dibujo.png` });

  // 3b. Un trazo que acaba justo donde empezó también es una figura; un toque solo da un aviso
  await page.getByRole('button', { name: 'Dibujar' }).click();
  const before = await page.locator('path.shape').count();
  const ox = box.x + box.width * 0.3, oy = box.y + box.height * 0.3;
  await page.mouse.move(ox + 40, oy);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(ox + 40 * Math.cos((i / 40) * 2 * Math.PI), oy + 30 * Math.sin((i / 40) * 2 * Math.PI));
  await page.mouse.up();
  await page.getByRole('heading', { name: 'Dibujo' }).waitFor({ timeout: 3000 });
  if (await page.locator('path.shape').count() !== before + 1) errors.push('el trazo cerrado justo en el inicio no creó figura');
  else console.log('Trazo cerrado justo en el inicio: crea figura');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  const drawBtn = page.getByRole('button', { name: 'Dibujar' });
  if (await drawBtn.getAttribute('aria-pressed') !== 'true') await drawBtn.click();
  await page.mouse.click(ox, oy);
  await page.getByText('Ese trazo es muy pequeño').waitFor({ timeout: 3000 });
  if (await page.locator('path.shape').count() !== before) errors.push('un toque creó una figura');
  else console.log('Un toque: aviso «Ese trazo es muy pequeño» y ninguna figura');
  await page.keyboard.press('Escape');

  // 4. Guardar y volver a abrir conserva los dibujos
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar' }).click()]);
  await dl.saveAs(`${out}/proyecto.forxa.json`);
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.locator('input[accept*="json"]').setInputFiles(`${out}/proyecto.forxa.json`);
  await page.waitForFunction(() => document.querySelectorAll('path.shape').length === 2, null, { timeout: 3000 });
  console.log('Proyecto reabierto con', await page.locator('path.shape').count(), 'figuras,', readFileSync(`${out}/proyecto.forxa.json`).length, 'bytes');
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e));
  console.log(errors.join('\n'));
} finally {
  await browser.close();
  server?.kill();
}
process.exit(errors.length ? 1 : 0);
