// Prueba de humo: elegir el tipo de letra de un texto, deshacer, guardar y volver a abrir.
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
  // Privacidad: todo lo que se pide (también los tipos de letra) sale del propio servidor.
  const foreign = [];
  page.on('request', (r) => { if (!r.url().startsWith(new URL(base).origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url()); });
  await page.goto(base);

  const shapes = page.locator('svg.canvas g[role=button]');
  // Ancho del texto en el tablero, en píxeles, y su dibujo: cambian con el tipo de letra.
  const width = async () => (await shapes.first().boundingBox()).width;
  const drawing = () => shapes.first().locator('path').first().getAttribute('d');
  const font = (name) => page.getByRole('group', { name: 'Tipo de letra' }).getByRole('button', { name, exact: true });
  const pressed = async (name) => (await font(name).getAttribute('aria-pressed')) === 'true';

  await page.getByRole('button', { name: 'Texto' }).click();
  check(await page.getByRole('group', { name: 'Tipo de letra' }).getByRole('button').count() === 3, 'un texto ofrece tres tipos de letra');
  check(await pressed('Redonda'), 'empieza con la redonda, la de siempre');
  for (const name of ['Redonda', 'De cuento', 'Recta']) {
    const b = await font(name).boundingBox();
    check(b.height >= 44 && b.width >= 44, `el botón «${name}» mide al menos 44 px (${Math.round(b.width)} × ${Math.round(b.height)})`);
  }
  const samples = await page.locator('.font-sample path').evaluateAll((els) => els.map((el) => el.getAttribute('d')));
  check(samples.length === 3 && new Set(samples).size === 3 && samples.every((d) => d.length > 50), 'cada botón enseña «Aa» dibujado con su propia letra');

  const round = { w: await width(), d: await drawing() };
  await font('De cuento').click();
  const story = { w: await width(), d: await drawing() };
  check(await pressed('De cuento') && !(await pressed('Redonda')), '«De cuento» queda marcada');
  check(story.d !== round.d && Math.abs(story.w - round.w) > 1, `el texto cambia de forma y de ancho (${Math.round(round.w)} → ${Math.round(story.w)} px)`);
  await page.screenshot({ path: `${out}/40-letra-cuento.png` });
  await font('Recta').click();
  const plain = { w: await width(), d: await drawing() };
  check(plain.d !== story.d && plain.d !== round.d, '«Recta» da un tercer dibujo distinto');
  await page.screenshot({ path: `${out}/41-letra-recta.png` });

  // Deshacer vuelve al tipo de letra anterior
  await page.getByRole('button', { name: 'Deshacer' }).click();
  check(await pressed('De cuento') && (await drawing()) === story.d, 'Deshacer vuelve a «De cuento»');

  // Escribir otra cosa conserva el tipo de letra
  await page.getByRole('textbox', { name: 'Texto' }).fill('Ñandú');
  check(await pressed('De cuento') && (await drawing()) !== story.d, 'al escribir otro texto sigue con «De cuento»');

  // Otras figuras no ofrecen tipo de letra; varias a la vez tampoco
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  check(await page.getByRole('group', { name: 'Tipo de letra' }).count() === 0, 'un rectángulo no ofrece tipo de letra');
  await page.keyboard.press('Control+a');
  check(await page.getByRole('group', { name: 'Tipo de letra' }).count() === 0, 'con varias figuras elegidas tampoco');

  // Guardar y volver a abrir conserva el tipo de letra
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar' }).click()]);
  await dl.saveAs(`${out}/letras.forxa.json`);
  const saved = JSON.parse(readFileSync(`${out}/letras.forxa.json`, 'utf8'));
  check(saved.shapes[0].font === 'story' && !('font' in saved.shapes[1]), 'el archivo guarda «story» en el texto y nada en el rectángulo');
  const before = await drawing();
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.locator('input[accept*="json"]').setInputFiles(`${out}/letras.forxa.json`);
  await page.waitForFunction(() => document.querySelectorAll('svg.canvas g[role=button]').length === 2, null, { timeout: 3000 });
  check((await drawing()) === before, 'al abrir el archivo el texto sale con el mismo dibujo');
  await shapes.first().focus(); await page.keyboard.press('Enter');
  if (await page.getByRole('group', { name: 'Tipo de letra' }).count() === 0) await shapes.first().click();
  check(await pressed('De cuento'), 'y el panel marca «De cuento»');

  // Gallego
  await page.getByRole('button', { name: 'Idioma' }).click();
  check(await page.getByRole('group', { name: 'Tipo de letra' }).getByRole('button', { name: 'De conto', exact: true }).count() === 1, 'los tipos de letra están en gallego («De conto»)');
  await page.getByRole('button', { name: 'Idioma' }).click();

  // «Más grande» y tablet en vertical: los tres botones caben sin cortarse
  const cut = () => page.evaluate(() => [...document.querySelectorAll('.segmented.fonts button')]
    .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent.trim()));
  check((await cut()).length === 0, 'a 1280 px ningún botón de letra corta su nombre');
  await page.evaluate(() => { location.hash = '#ver=contraste+grande'; });
  await page.waitForFunction(() => document.documentElement.dataset.ver === 'contraste grande');
  check((await cut()).length === 0, 'con «Más grande» tampoco');
  await page.setViewportSize({ width: 768, height: 1024 });
  check((await cut()).length === 0, 'ni en tablet vertical con «Más grande»');
  await font('Recta').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/42-letra-grande-tablet.png` });

  check(foreign.length === 0, 'ninguna petición sale del propio servidor' + (foreign.length ? ': ' + foreign.join(', ') : ''));
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e)); console.log(errors.join('\n'));
} finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
