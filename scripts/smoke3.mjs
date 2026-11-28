// Prueba de humo de los encajes: reto «Un árbol para el parque» completo y pie cruzado.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const out = process.argv[2] ?? '/tmp/forxa-smoke';
mkdirSync(out, { recursive: true });
// Con FORXA_URL se prueba un sitio ya servido (producción, o un servidor local con las cabeceras reales);
// sin ella, se sirve dist/ con `vite preview`.
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const server = process.env.FORXA_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4319', '--strictPort'], { stdio: 'ignore' });
if (server) await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  const setField = async (label, value) => {
    const f = page.getByRole('textbox', { name: label, exact: true });
    await f.fill(String(value));
    await f.blur();
  };
  const step = (n) => page.getByText(`Paso ${n} de 6`).waitFor({ timeout: 3000 });
  const drag = async (locator, dx, dy) => {
    const b = await locator.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 10 });
    await page.mouse.up();
  };

  await page.getByRole('button', { name: 'Retos' }).click();
  await page.locator('.ch-list li', { hasText: 'Un árbol para el parque' }).getByRole('button').click();
  await page.getByRole('button', { name: 'Cortadora láser' }).click();
  await step(2);
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await setField('Ancho', 100);
  await setField('Alto', 60);
  await step(3);
  await page.getByRole('button', { name: 'Ver todo' }).click();
  await page.getByRole('button', { name: 'Más formas' }).click();
  await page.getByRole('button', { name: 'Árbol', exact: true }).click();
  // Saca el árbol del suelo, hacia la derecha
  await drag(page.locator('.shape-hit'), 260, -40);
  await step(4);
  await page.getByRole('button', { name: 'Encajar en una base' }).click();
  await step(5);
  await page.getByRole('heading', { name: 'Ranura de la base' }).waitFor();
  await page.screenshot({ path: `${out}/7-pestana.png` });
  // Arrastra la ranura (queda seleccionada) hasta el centro del suelo
  const ground = await page.locator('path.shape.cut').first().boundingBox();
  const slot = await page.locator('.shape-hit').boundingBox();
  await drag(page.locator('.shape-hit'), ground.x + ground.width / 2 - (slot.x + slot.width / 2), ground.y + ground.height / 2 - (slot.y + slot.height / 2));
  await step(6);
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 3000 });
  await page.screenshot({ path: `${out}/8-parque.png` });
  await page.getByRole('button', { name: 'Fabricar' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar archivo' }).click()]);
  await dl.saveAs(`${out}/parque.svg`);
  const svg = readFileSync(`${out}/parque.svg`, 'utf8');
  console.log('Parque:', svg.split('\n')[1], '| contornos de corte:', (svg.match(/M/g) ?? []).length);
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByText('¡Reto conseguido!').waitFor({ timeout: 3000 });

  // Cambiar el grosor del material adapta la ranura sola
  await page.getByRole('button', { name: 'Máquinas' }).click();
  await page.getByLabel('Grosor', { exact: true }).fill('4');
  await page.getByLabel('Grosor', { exact: true }).blur();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  const [dl2] = await Promise.all([
    page.waitForEvent('download'),
    (async () => { await page.getByRole('button', { name: 'Fabricar' }).click(); await page.getByRole('button', { name: 'Descargar archivo' }).click(); })(),
  ]);
  await dl2.saveAs(`${out}/parque4.svg`);
  console.log('Con 4 mm:', readFileSync(`${out}/parque4.svg`, 'utf8').split('\n')[1]);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // Pie cruzado en una estrella, en 3D
  await page.getByRole('button', { name: 'Impresora 3D' }).click();
  await page.getByRole('button', { name: 'Estrella' }).click();
  await drag(page.locator('.shape-hit'), -300, -200);
  await page.getByRole('button', { name: 'Ponerle un pie' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/9-pie-3d.png` });
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+z');
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+y');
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
