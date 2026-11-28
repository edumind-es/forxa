// Prueba de humo: hundido, centrar, espejo, orden y pieza de prueba de holgura.
// Necesita la app ya servida: FORXA_URL, o `npx vite preview --port 4319` en otra terminal.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const out = process.argv[2] ?? '/tmp/forxa-smoke';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const check = (ok, msg) => { console.log((ok ? 'ok  ' : 'MAL ') + msg); if (!ok) errors.push(msg); };
const center = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  const setField = async (label, value) => { const f = page.getByRole('textbox', { name: label, exact: true }); await f.fill(String(value)); await f.blur(); };
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await setField('Ancho', 70); await setField('Alto', 30);
  const size0 = await page.getByText(/^Mide /).first().textContent();

  // Hundido: el texto rebaja la placa en vez de sobresalir
  await page.getByRole('button', { name: 'Texto' }).click();
  await page.getByRole('button', { name: 'Hundido' }).click();
  check(await page.getByRole('textbox', { name: 'Profundidad', exact: true }).count() === 1, 'al elegir «Hundido» aparece la profundidad');
  check(await page.getByRole('textbox', { name: 'Altura al imprimir', exact: true }).count() === 0, 'y desaparece la altura');
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 3000 });
  // (la vista previa puede tardar un instante en ponerse al día)
  check(await page.getByText(size0, { exact: true }).first().waitFor({ timeout: 3000 }).then(() => true, () => false), `la pieza sigue midiendo lo mismo (${size0})`);

  // Centrar: sobre la placa que tiene debajo
  await page.getByRole('button', { name: 'Centrar' }).click();
  const plate = page.locator('path.shape.solid').first();
  const [px, py] = await center(plate);
  const [tx, ty] = await center(page.locator('path.shape.sunk'));
  check(Math.abs(px - tx) < 2 && Math.abs(py - ty) < 2, 'Centrar coloca el texto en el centro de la placa');

  // Espejo: el texto cambia de forma pero no de sitio ni de tamaño
  const d0 = await page.locator('path.shape.sunk').getAttribute('d');
  await page.getByRole('button', { name: 'Espejo de lado a lado' }).click();
  const d1 = await page.locator('path.shape.sunk').getAttribute('d');
  const [mx, my] = await center(page.locator('path.shape.sunk'));
  check(d0 !== d1 && Math.abs(mx - tx) < 1 && Math.abs(my - ty) < 1, 'Espejo voltea el texto sin moverlo');
  await page.locator('.preview').screenshot({ path: `${out}/10-hundido-espejo.png` });
  await page.getByRole('button', { name: 'Espejo de lado a lado' }).click();
  check((await page.locator('path.shape.sunk').getAttribute('d')) === d0, 'dos espejos lo dejan como estaba');

  // Orden: al fondo y al frente
  const order = () => page.locator('svg.canvas g[role=button]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').split(':')[0].split(' ')[0]));
  check((await order()).join() === 'Rectángulo,Texto', 'el texto empieza delante');
  await page.getByRole('button', { name: 'Al fondo' }).click();
  check((await order()).join() === 'Texto,Rectángulo', '«Al fondo» lo manda detrás');
  await page.getByRole('button', { name: 'Al frente' }).click();
  check((await order()).join() === 'Rectángulo,Texto', '«Al frente» lo devuelve delante');

  // En láser el hundido es un grabado
  await page.getByRole('button', { name: 'Cortadora láser' }).click();
  check(await page.locator('path.shape.engrave').count() === 1, 'en láser el texto hundido se ve como grabado');
  check(await page.getByRole('button', { name: 'Grabar' }).getAttribute('aria-pressed') === 'true', 'y aparece marcado «Grabar»');

  // Pieza de prueba de holgura
  await page.getByRole('button', { name: 'Nuevo' }).click().catch(() => {});
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.getByRole('button', { name: 'Máquinas' }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Crear pieza de prueba de holgura' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  check(await page.locator('svg.canvas g[role=button]').count() === 12, 'la pieza de prueba añade 12 figuras (placa, 5 ranuras, 5 rótulos y la pieza)');
  await page.screenshot({ path: `${out}/11-holgura.png` });
  await page.getByRole('button', { name: 'Fabricar' }).click();
  await page.getByRole('dialog').waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar archivo' }).click()]);
  await dl.saveAs(`${out}/holgura.svg`);
  const svg = readFileSync(`${out}/holgura.svg`, 'utf8');
  check(svg.includes('id="corte"') && svg.includes('id="grabado"'), 'se exporta con corte y grabado');

  // Gallego
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Idioma' }).click();
  await page.getByRole('button', { name: 'Impresora 3D' }).click();
  await page.locator('svg.canvas g[role=button]').first().focus();
  check(await page.getByRole('button', { name: 'Afundido' }).count() === 1 && await page.getByRole('button', { name: 'Ao fondo' }).count() === 1, 'las opciones nuevas están en gallego');
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e)); console.log(errors.join('\n'));
} finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
