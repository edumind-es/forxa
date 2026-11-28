// Prueba de humo en un navegador real: hace el reto del llavero de principio a fin.
// Uso: npm run build && node scripts/smoke.mjs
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  await page.getByRole('button', { name: 'Retos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).first().click();

  const setField = async (label, value) => {
    const f = page.getByRole('textbox', { name: label, exact: true });
    await f.fill(String(value));
    await f.blur();
  };
  const step = async (n) => page.getByText(`Paso ${n} de 5`).waitFor({ timeout: 3000 });

  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await setField('Ancho', 50);
  await setField('Alto', 20);
  await step(2);
  await setField('Esquinas redondas', 4);
  await step(3);

  await page.getByRole('button', { name: 'Círculo' }).click();
  await setField('Ancho', 5);
  await setField('Alto', 5);
  await page.getByRole('button', { name: 'Agujero' }).click();
  // Arrastra el agujero hacia la izquierda de la placa con el ratón.
  const hole = page.locator('path.shape.hole');
  const hb = await hole.boundingBox();
  const plate = await page.locator('path.shape.solid').first().boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(plate.x + plate.width * 0.12, plate.y + plate.height / 2, { steps: 8 });
  await page.mouse.up();
  await step(4);

  await page.getByRole('button', { name: 'Texto' }).click();
  await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('Uxía');
  await setField('Tamaño de letra', 9);
  await page.keyboard.press('ArrowLeft'); // con el foco fuera de los campos, mueve la figura 1 mm
  await step(5);
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 3000 });
  await page.screenshot({ path: `${out}/1-print.png` });
  await page.locator('.preview').screenshot({ path: `${out}/1b-3d.png` });

  await page.getByRole('button', { name: 'Fabricar' }).click();
  await page.getByLabel('Nombre del archivo').fill('llavero uxia');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar archivo' }).click()]);
  await dl.saveAs(`${out}/${dl.suggestedFilename()}`);
  const stl = readFileSync(`${out}/${dl.suggestedFilename()}`);
  console.log('STL', dl.suggestedFilename(), stl.length, 'bytes,', stl.readUInt32LE(80), 'triángulos');
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByText('¡Reto conseguido!').waitFor({ timeout: 3000 });

  await page.getByRole('button', { name: 'Cortadora láser' }).click();
  await page.screenshot({ path: `${out}/2-laser.png` });
  await page.getByRole('button', { name: 'Fabricar' }).click();
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar archivo' }).click()]);
  await dl2.saveAs(`${out}/${dl2.suggestedFilename()}`);
  console.log('SVG', readFileSync(`${out}/${dl2.suggestedFilename()}`, 'utf8').split('\n')[1]);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // Deshacer hasta el principio y rehacer no debe romper nada.
  for (let i = 0; i < 30; i++) await page.keyboard.press('Control+z');
  for (let i = 0; i < 30; i++) await page.keyboard.press('Control+y');

  // Tablet en vertical y gallego
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.getByRole('button', { name: 'Idioma' }).click();
  await page.screenshot({ path: `${out}/3-tablet-gl.png` });
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores de consola');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e));
  console.log(errors.join('\n'));
} finally {
  await browser.close();
  server?.kill();
}
process.exit(errors.length ? 1 : 0);
