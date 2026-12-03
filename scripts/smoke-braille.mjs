// Prueba de humo: braille. Se escribe un texto corriente y la app lo pasa a puntos con las medidas oficiales;
// en 3D salen en relieve sobre la pieza de debajo, en láser solo se graban (y se avisa).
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

  const title = () => page.locator('#props-h').textContent();
  const shapes = page.locator('svg.canvas g[role=button]');
  const setField = async (label, value) => {
    const f = page.getByRole('textbox', { name: label, exact: true });
    await f.fill(String(value)); await f.press('Enter');
  };
  const text = page.getByRole('textbox', { name: 'Texto', exact: true });
  const cellCount = () => page.locator('.braille-cell').count();
  const labels = () => page.locator('.braille-cell small').allTextContents();
  const press = async (key, n) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };

  // Una placa de 60 × 20 mm y, encima, el braille
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await setField('Ancho', 60); await setField('Alto', 20);
  const btn = page.getByRole('button', { name: 'Braille', exact: true });
  const bb = await btn.boundingBox();
  check(bb.height >= 44 && bb.width >= 44, `el botón «Braille» mide al menos 44 px (${Math.round(bb.width)} × ${Math.round(bb.height)})`);
  await btn.click();
  check((await title()) === 'Braille', 'al pulsarlo aparece una figura «Braille» elegida');
  check((await text.inputValue()) === 'hola', 'empieza con el texto «hola»');
  check(await cellCount() === 4, 'la chuleta enseña cuatro celdas');
  const aria = await page.locator('.braille-strip').getAttribute('aria-label');
  check(aria.startsWith('h: puntos 1 2 5; o: puntos 1 3 5; l: puntos 1 2 3; a: puntos 1'), `y las describe para el lector de pantalla (${aria})`);
  check(await page.locator('.braille-cell').first().locator('circle.on').count() === 3, 'la «h» tiene tres puntos marcados');

  // Tamaño fijo: no hay medidas que cambiar ni tiradores para estirar
  check(await page.getByRole('textbox', { name: 'Ancho', exact: true }).count() === 0 && await page.getByRole('textbox', { name: 'Alto', exact: true }).count() === 0, 'no ofrece ancho ni alto');
  check(await page.locator('.selection .handle:not(.rotate)').count() === 0 && await page.locator('.selection .handle.rotate').count() === 1, 'no tiene tiradores de tamaño, solo el de girar');
  check(await page.getByRole('group', { name: '¿Qué es esta figura?' }).count() === 0 && await page.getByRole('group', { name: 'Tipo de letra' }).count() === 0 && await page.getByRole('group', { name: 'Por arriba termina' }).count() === 0, 'no ofrece pieza/agujero, tipo de letra ni forma por arriba');
  const dims = await page.locator('.selection .dims text').allTextContents();
  check(dims.join(' | ') === '22 mm | 6,5 mm', `mide lo que marca la norma: ${dims.join(' × ')}`);

  // En 3D: puntos en relieve soldados a la placa
  await page.getByText('Mide 60 × 20 × 3,5 mm').waitFor({ timeout: 4000 });
  check(true, 'la pieza mide 60 × 20 × 3,5 mm: los puntos suben 0,5 mm sobre la placa de 3');
  check(await page.getByText('¡Listo para fabricar!').count() >= 1, 'la revisión la da por buena');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/60-braille.png` });
  await page.locator('.preview').screenshot({ path: `${out}/61-braille-3d.png` });

  // Mayúsculas, números y signos desconocidos
  await text.fill('Hola 2');
  check(await cellCount() === 8, '«Hola 2» ocupa ocho celdas');
  const l = await labels();
  check(l[0] === 'mayús.' && l[6] === 'núm.' && l[7] === '2', `con el signo de mayúscula y el de número (${l.join(' ')})`);
  await text.fill('a§');
  check(await page.getByText('No sé escribir en braille: §').count() === 1, 'avisa de un signo que no sabe escribir');
  await text.fill('');
  check(await page.getByText('Escribe algo arriba para verlo en braille.').count() === 1, 'sin texto, lo dice');
  await text.fill('hola');
  await page.locator('#props-h').click();

  // Tocar entre los puntos elige la figura (los puntos son muy pequeños para el dedo)
  const box = await shapes.nth(1).locator('.braille-box').boundingBox();
  const canvas = await page.locator('svg.canvas').boundingBox();
  await page.mouse.click(canvas.x + canvas.width - 60, canvas.y + 80);
  check((await title()) === 'Medidas', 'tocar el tablero vacío deja de elegirla');
  await page.mouse.click(box.x + box.width / 2 + 3, box.y + box.height / 2 + 6);
  check((await title()) === 'Braille', 'tocar dentro de su caja, entre los puntos, la elige');

  // Sin pieza debajo: aviso
  await press('Shift+ArrowDown', 3);
  await page.getByText(/puntos de braille sin pieza debajo/).first().waitFor({ timeout: 4000 }).catch(() => {});
  check(await page.getByText(/Hay 10 puntos de braille sin pieza debajo/).count() >= 1, 'fuera de la placa avisa de los 10 puntos sueltos');
  await press('Shift+ArrowUp', 3);
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 4000 });

  // Girar con el teclado del panel sigue dejándolo soldado
  await setField('Giro', 90);
  await page.getByText(/sin pieza debajo/).first().waitFor({ timeout: 1500 }).catch(() => {});
  check(await page.getByText(/sin pieza debajo/).count() >= 1, 'girado 90° se sale de la placa de 20 mm y avisa');
  await setField('Giro', 0);
  await page.getByText('¡Listo para fabricar!').first().waitFor({ timeout: 4000 });

  // El STL lleva los puntos
  await page.getByRole('button', { name: 'Fabricar' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar archivo' }).click()]);
  await dl.saveAs(`${out}/braille.stl`);
  const stl = readFileSync(`${out}/braille.stl`);
  const tris = stl.readUInt32LE(80);
  let zMax = 0;
  for (let i = 0; i < tris; i++) for (let v = 0; v < 3; v++) zMax = Math.max(zMax, stl.readFloatLE(84 + i * 50 + 12 + v * 12 + 8));
  check(stl.length === 84 + tris * 50 && tris > 1000 && Math.abs(zMax - 3.5) < 0.001, `el STL lleva los puntos: ${tris} triángulos y ${zMax.toFixed(3)} mm de alto`);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // En láser: se graba y se avisa de que no se nota al tacto
  await page.getByRole('button', { name: 'Cortadora láser' }).click();
  await page.getByText(/no se notan con el dedo/).first().waitFor({ timeout: 4000 }).catch(() => {});
  check(await page.getByText(/El láser solo dibuja los puntos del braille/).count() >= 1, 'en láser avisa de que los puntos no se notan con el dedo');
  check(await page.getByRole('group', { name: '¿Qué hace el láser?' }).count() === 0, 'y no deja elegir entre cortar y grabar');
  await page.screenshot({ path: `${out}/62-braille-laser.png` });
  await page.getByRole('button', { name: 'Impresora 3D' }).click();

  // Guardar y abrir
  const [pj] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar' }).click()]);
  await pj.saveAs(`${out}/braille.forxa.json`);
  const saved = JSON.parse(readFileSync(`${out}/braille.forxa.json`, 'utf8'));
  check(saved.shapes[1].kind === 'braille' && saved.shapes[1].text === 'hola', 'el archivo guarda la figura braille con su texto');
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.locator('input[accept*="json"]').setInputFiles(`${out}/braille.forxa.json`);
  await page.waitForFunction(() => document.querySelectorAll('svg.canvas g[role=button]').length === 2, null, { timeout: 3000 });
  await page.getByText('Mide 60 × 20 × 3,5 mm').waitFor({ timeout: 4000 });
  check(true, 'al abrirlo vuelve a salir la placa con sus puntos');
  await shapes.nth(1).focus(); await page.keyboard.press('Enter');
  check((await title()) === 'Braille', 'con el teclado también se llega a la figura braille');

  // Gallego
  await page.getByRole('button', { name: 'Idioma' }).click();
  check(await page.getByText('O braille sempre mide o mesmo: así pódese ler co dedo.').count() === 1, 'está en gallego');
  await page.getByRole('button', { name: 'Idioma' }).click();

  // «Más grande» y tablet en vertical: la paleta con un botón más y la chuleta siguen cabiendo
  await page.evaluate(() => { location.hash = '#ver=contraste+grande'; });
  await page.waitForFunction(() => document.documentElement.dataset.ver === 'contraste grande');
  await page.setViewportSize({ width: 768, height: 1024 });
  const fit = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    cut: [...document.querySelectorAll('.shape-btn')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim()),
    strip: (() => { const el = document.querySelector('.braille-strip'); return el ? el.scrollWidth > el.clientWidth + 1 : true; })(),
  }));
  check(!fit.wide && fit.cut.length === 0, 'en tablet vertical con «Más grande» la página no se sale y ningún botón de la paleta se corta' + (fit.cut.length ? ': ' + fit.cut.join(', ') : ''));
  check(!fit.strip, 'y la chuleta cabe en el panel');
  await page.screenshot({ path: `${out}/63-braille-grande-tablet.png` });

  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e)); console.log(errors.join('\n'));
} finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
