// Prueba de humo: elegir varias figuras, moverlas juntas, alinearlas, duplicarlas y borrarlas.
// Necesita la app ya servida: FORXA_URL, o `npx vite preview --port 4319` en otra terminal.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const out = process.argv[2] ?? '/tmp/forxa-smoke';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const check = (ok, msg) => { console.log((ok ? 'ok  ' : 'MAL ') + msg); if (!ok) errors.push(msg); };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  const shapes = page.locator('svg.canvas g[role=button]');
  const boxes = () => shapes.evaluateAll((els) => els.map((el) => { const b = el.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; }));
  const mid = (b) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const same = (vals, tol = 1.5) => Math.max(...vals) - Math.min(...vals) < tol;
  const title = () => page.locator('#props-h').textContent();
  const press = async (key, n) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };

  // Tres figuras separadas (cada una nace elegida; las flechas con Mayúsculas la apartan 10 mm por pulsación)
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  check(await page.getByRole('button', { name: 'Elegir varias' }).count() === 0, 'con una sola figura no se ofrece «Elegir varias»');
  await press('Shift+ArrowLeft', 5); await press('Shift+ArrowUp', 3);
  await page.getByRole('button', { name: 'Círculo' }).click();
  await press('Shift+ArrowRight', 5);
  await page.getByRole('button', { name: 'Estrella' }).click();
  await press('Shift+ArrowDown', 4);
  check(await shapes.count() === 3, 'hay tres figuras en el tablero');

  // Elegir varias con el botón (dedo)
  const toggle = page.getByRole('button', { name: 'Elegir varias' });
  const size = await toggle.boundingBox();
  check(size.height >= 44 && size.width >= 44, `el botón «Elegir varias» mide al menos 44 px (${Math.round(size.height)})`);
  await toggle.click();
  check(await toggle.getAttribute('aria-pressed') === 'true', '«Elegir varias» queda activado');
  const notice = () => page.locator('.draw-hint').textContent();
  check((await notice()).startsWith('1 figura elegida.'), 'con una elegida el aviso dice «1 figura elegida»');
  const langBtn = page.locator('button.lang');
  await langBtn.click();
  check((await notice()).startsWith('1 figura escollida.'), 'en galego: «1 figura escollida»');
  await langBtn.click();
  let b = await boxes();
  await page.mouse.click(...mid(b[0]));
  check((await title()) === '2 figuras', 'tocar otra figura la añade a la que ya estaba elegida: «2 figuras»');
  check((await notice()).startsWith('2 figuras elegidas.'), 'con dos el aviso dice «2 figuras elegidas»');
  await langBtn.click();
  check((await notice()).startsWith('2 figuras escollidas.'), 'en galego: «2 figuras escollidas»');
  await langBtn.click();
  await page.mouse.click(...mid(b[1]));
  check((await title()) === '3 figuras', 'y otra más: «3 figuras»');
  await page.mouse.click(...mid(b[1]));
  check((await title()) === '2 figuras', 'tocarla otra vez la quita');
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  check((await title()) === '3 figuras', '«Todas» elige las tres');
  await page.screenshot({ path: `${out}/20-varias.png` });

  // Alinear
  const alignBtn = page.getByRole('button', { name: 'Alinear a la izquierda' });
  const ab = await alignBtn.boundingBox();
  check(ab.height >= 44, `los botones de alinear miden al menos 44 px de alto (${Math.round(ab.height)})`);
  await alignBtn.click();
  b = await boxes();
  check(same(b.map((x) => x.x0)), 'Izquierda: los tres bordes izquierdos coinciden');
  await page.getByRole('button', { name: 'Alinear al centro, de lado a lado' }).click();
  b = await boxes();
  check(same(b.map((x) => mid(x)[0])), 'Centro: los tres centros coinciden de lado a lado');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  b = await boxes();
  check(!same(b.map((x) => x.x0), 20), 'Deshacer dos veces devuelve las figuras a su sitio');
  check((await title()) === '3 figuras', 'y siguen las tres elegidas');

  // Mover juntas: arrastrando una, y con las flechas
  const before = b.map(mid);
  const [sx, sy] = before[1];
  await page.mouse.move(sx, sy); await page.mouse.down();
  await page.mouse.move(sx + 30, sy + 20, { steps: 5 }); await page.mouse.move(sx + 60, sy + 40, { steps: 5 });
  await page.mouse.up();
  let after = (await boxes()).map(mid);
  const d = after.map((p, i) => [p[0] - before[i][0], p[1] - before[i][1]]);
  check(d.every((v) => Math.abs(v[0] - d[0][0]) < 1.5 && Math.abs(v[1] - d[0][1]) < 1.5) && d[0][0] > 40, `arrastrar una mueve las tres lo mismo (${d[0].map(Math.round).join(', ')} px)`);
  check((await title()) === '3 figuras', 'tras arrastrar siguen las tres elegidas');
  await page.keyboard.press('Shift+ArrowLeft');
  const nudged = (await boxes()).map(mid);
  check(nudged.every((p, i) => p[0] < after[i][0] - 5), 'las flechas mueven las tres');

  // Tocar una elegida la quita; duplicar y borrar actúan sobre las que quedan
  await page.mouse.click(...nudged[2]);
  check((await title()) === '2 figuras', 'tocar una figura elegida la quita de la selección');
  await page.getByRole('button', { name: 'Duplicar' }).click();
  check(await shapes.count() === 5 && (await title()) === '2 figuras', 'Duplicar copia las dos y deja elegidas las copias');
  await page.getByRole('button', { name: 'Borrar' }).click();
  check(await shapes.count() === 3, 'Borrar quita las dos copias');
  check((await title()) === 'Medidas', 'y no queda ninguna elegida');

  // Teclado y ratón: Escape sale del modo; Mayúsculas + clic añade; Ctrl+A las elige todas
  await page.keyboard.press('Escape');
  check(await toggle.getAttribute('aria-pressed') === 'false', 'Escape sale de «Elegir varias»');
  b = await boxes();
  await page.mouse.click(...mid(b[0]));
  check((await title()) === 'Rectángulo', 'sin el modo, un clic elige solo esa figura');
  await page.keyboard.down('Shift'); await page.mouse.click(...mid(b[2])); await page.keyboard.up('Shift');
  check((await title()) === '2 figuras', 'Mayúsculas + clic añade otra');
  await page.mouse.click(...mid(b[1]));
  check((await title()) === 'Círculo', 'un clic normal en otra figura vuelve a elegir solo una');
  await page.keyboard.press('Control+a');
  check((await title()) === '3 figuras', 'Ctrl+A elige todas');

  // Solo con teclado: el botón va antes que las figuras; Espacio añade la figura enfocada
  const board = await page.locator('svg.canvas').boundingBox();
  await page.mouse.click(board.x + board.width - 60, board.y + 80);
  check((await title()) === 'Medidas', 'tocar el tablero vacío deja de elegirlas');
  await toggle.focus(); await page.keyboard.press('Enter');
  await shapes.nth(0).focus(); await page.keyboard.press('Space');
  await shapes.nth(1).focus(); await page.keyboard.press('Space');
  check((await title()) === '2 figuras', 'con teclado: el botón y luego Espacio en cada figura eligen dos');
  await page.keyboard.press('Space');
  check((await title()) === 'Rectángulo', 'Espacio otra vez quita la figura enfocada');

  // Gallego
  await page.keyboard.press('Control+a');
  await page.getByRole('button', { name: 'Idioma' }).click();
  check(await page.getByRole('button', { name: 'Aliñar á esquerda' }).count() === 1 && await page.getByRole('button', { name: 'Escoller varias' }).count() === 1, 'la selección múltiple está en gallego');
  await page.getByRole('button', { name: 'Idioma' }).click();

  // Tablet en vertical: los botones flotantes no se pisan
  await page.setViewportSize({ width: 768, height: 1024 });
  const pick = await page.locator('.pick').boundingBox();
  const zoom = await page.locator('.zoom').boundingBox();
  check(pick.x + pick.width < zoom.x, `en tablet vertical «Elegir varias» no pisa los botones de zoom (${Math.round(pick.x + pick.width)} < ${Math.round(zoom.x)})`);
  await page.screenshot({ path: `${out}/21-varias-tablet.png` });
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e)); console.log(errors.join('\n'));
} finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
