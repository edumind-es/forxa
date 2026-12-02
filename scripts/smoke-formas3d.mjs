// Prueba de humo: formas 3D. Una pieza termina por arriba plana, en punta o redonda; se ve en la vista 3D,
// gasta menos plástico, se guarda en el proyecto y sale en el STL.
// Necesita la app ya servida: FORXA_URL, o `npx vite preview --port 4319` en otra terminal.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const out = process.argv[2] ?? '/tmp/forxa-smoke';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const check = (ok, msg) => { console.log((ok ? 'ok  ' : 'MAL ') + msg); if (!ok) errors.push(msg); };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);

  const group = () => page.getByRole('group', { name: 'Por arriba termina' });
  const top = (name) => group().getByRole('button', { name, exact: true });
  const pressed = async (name) => (await top(name).getAttribute('aria-pressed')) === 'true';
  // «Gasta como mucho 3,14 cm³ de plástico.» → 3.14 (espera a que la vista previa se ponga al día)
  const volume = async (differentFrom) => {
    const read = async () => parseFloat(((await page.getByText(/Gasta como mucho/).first().textContent()).match(/[\d.,]+/) ?? ['0'])[0].replace(',', '.'));
    for (let i = 0; i < 40; i++) { const v = await read(); if (differentFrom === undefined || v !== differentFrom) return v; await page.waitForTimeout(100); }
    return read();
  };
  const setField = async (label, value) => {
    const f = page.getByRole('textbox', { name: label, exact: true });
    await f.fill(String(value)); await f.press('Enter');
  };

  // Un círculo de 20 mm y 30 de alto
  await page.getByRole('button', { name: 'Círculo' }).click();
  await setField('Ancho', 20); await setField('Alto', 20); await setField('Altura al imprimir', 30);
  check(await group().getByRole('button').count() === 3, 'una pieza ofrece tres formas de terminar por arriba');
  check(await pressed('Plana'), 'empieza plana, como siempre');
  for (const name of ['Plana', 'En punta', 'Redonda']) {
    const b = await top(name).boundingBox();
    check(b.height >= 44 && b.width >= 44, `el botón «${name}» mide al menos 44 px (${Math.round(b.width)} × ${Math.round(b.height)})`);
  }
  await page.getByText('Mide 20 × 20 × 30 mm').waitFor({ timeout: 3000 });
  const flat = await volume();
  // La app enseña el volumen con un decimal.
  check(Math.abs(flat - 9.42) < 0.06, `plana gasta lo que un cilindro (${flat} cm³; teórico 9,42)`);

  await top('En punta').click();
  const point = await volume(flat);
  check(await pressed('En punta'), '«En punta» queda marcada');
  check(Math.abs(point - 3.14) < 0.06, `en punta es un cono: gasta un tercio (${point} cm³; teórico 3,14)`);
  check(await page.getByText('Mide 20 × 20 × 30 mm').count() === 1, 'y sigue midiendo 20 × 20 × 30 mm');
  await page.waitForTimeout(600);
  await page.locator('.preview').screenshot({ path: `${out}/50-cono.png` });

  await setField('Altura al imprimir', 10);
  await top('Redonda').click();
  const round = await volume(point);
  check(Math.abs(round - 2.09) < 0.06, `redonda con la altura de su radio es media esfera (${round} cm³; teórico 2,09)`);
  await page.waitForTimeout(600);
  await page.locator('.preview').screenshot({ path: `${out}/51-media-esfera.png` });
  check(await page.getByText('¡Listo para fabricar!').count() >= 1, 'la revisión la da por buena');

  // Deshacer
  await page.getByRole('button', { name: 'Deshacer' }).click();
  check(await pressed('En punta'), 'Deshacer vuelve a «En punta»');
  await page.getByRole('button', { name: 'Rehacer' }).click();
  check(await pressed('Redonda'), 'Rehacer vuelve a «Redonda»');

  // Agujeros y hundidos no tienen forma por arriba; en láser tampoco se ofrece
  await page.getByRole('button', { name: 'Agujero', exact: true }).click();
  check(await group().count() === 0, 'un agujero no ofrece forma por arriba');
  await page.getByRole('button', { name: 'Pieza', exact: true }).click();
  check(await pressed('Redonda'), 'al volver a pieza sigue redonda');
  await page.getByRole('button', { name: 'Cortadora láser' }).click();
  check(await group().count() === 0, 'en láser no se ofrece: la pieza es plana');
  await page.getByRole('button', { name: 'Impresora 3D' }).click();
  check(await pressed('Redonda'), 'de vuelta en la impresora sigue redonda');

  // Sobre una base: una sola pieza
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await setField('Ancho', 40); await setField('Alto', 40);
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 3000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/52-cupula-sobre-base.png` });

  // El STL sale con la cúpula: muchos más triángulos que dos piezas planas
  await page.getByRole('button', { name: 'Fabricar' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar archivo' }).click()]);
  await dl.saveAs(`${out}/formas3d.stl`);
  const stl = readFileSync(`${out}/formas3d.stl`);
  const tris = stl.readUInt32LE(80);
  check(stl.length === 84 + tris * 50 && tris > 1000, `el STL es coherente y lleva la cúpula (${tris} triángulos)`);
  let zMax = 0;
  for (let i = 0; i < tris; i++) for (let v = 0; v < 3; v++) zMax = Math.max(zMax, stl.readFloatLE(84 + i * 50 + 12 + v * 12 + 8));
  check(Math.abs(zMax - 10) < 0.001, `la pieza del STL mide 10 mm de alto (${zMax.toFixed(3)})`);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // Guardar y abrir conserva la forma
  const [pj] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar' }).click()]);
  await pj.saveAs(`${out}/formas3d.forxa.json`);
  const saved = JSON.parse(readFileSync(`${out}/formas3d.forxa.json`, 'utf8'));
  check(saved.shapes[0].top === 'round' && !('top' in saved.shapes[1]), 'el archivo guarda «round» en el círculo y nada en la base');
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.locator('input[accept*="json"]').setInputFiles(`${out}/formas3d.forxa.json`);
  const shapes = page.locator('svg.canvas g[role=button]');
  await page.waitForFunction(() => document.querySelectorAll('svg.canvas g[role=button]').length === 2, null, { timeout: 3000 });
  await shapes.first().focus(); await page.keyboard.press('Enter');
  if (await group().count() === 0) await shapes.first().click();
  check(await pressed('Redonda'), 'al abrir el archivo el círculo sigue redondo');

  // Gallego
  await page.getByRole('button', { name: 'Idioma' }).click();
  check(await page.getByRole('group', { name: 'Por arriba remata' }).getByRole('button', { name: 'En punta', exact: true }).count() === 1, 'está en gallego («Por arriba remata»)');
  await page.getByRole('button', { name: 'Idioma' }).click();

  // «Más grande» y tablet en vertical: los botones caben sin cortarse
  const cut = () => page.evaluate(() => [...document.querySelectorAll('.segmented.tops button')]
    .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent.trim()));
  check((await cut()).length === 0, 'a 1280 px ningún botón corta su nombre');
  await page.evaluate(() => { location.hash = '#ver=contraste+grande'; });
  await page.waitForFunction(() => document.documentElement.dataset.ver === 'contraste grande');
  await page.setViewportSize({ width: 768, height: 1024 });
  check((await cut()).length === 0, 'ni en tablet vertical con «Más contraste» y «Más grande»');
  await top('Redonda').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/53-formas3d-grande-tablet.png` });

  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e)); console.log(errors.join('\n'));
} finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
