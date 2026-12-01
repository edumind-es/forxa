// Prueba de humo: «Ver mejor» (baja visión). Más contraste, más grande, se conserva en la dirección de la página.
// Necesita la app ya servida: FORXA_URL, o `npx vite preview --port 4319` en otra terminal.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const out = process.argv[2] ?? '/tmp/forxa-smoke';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const check = (ok, msg) => { console.log((ok ? 'ok  ' : 'MAL ') + msg); if (!ok) errors.push(msg); };
const watch = (page) => {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
};

// Contraste (WCAG) entre el color de un texto y el fondo que tiene detrás. `bg` fuerza el fondo (para textos SVG).
const ratio = (page, sel, bg) => page.evaluate(([sel, bg]) => {
  const nums = (s) => s.match(/[\d.]+/g).map(Number);
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const el = document.querySelector(sel);
  if (!el) return 0;
  const cs = getComputedStyle(el);
  const fg = nums(el instanceof SVGElement ? cs.fill : cs.color);
  let back = bg ? nums(bg) : [255, 255, 255];
  if (!bg) for (let n = el; n; n = n.parentElement) { const b = nums(getComputedStyle(n).backgroundColor); if (b.length < 4 || b[3] > 0.9) { back = b; break; } }
  const a = lum(fg), b = lum(back);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}, [sel, bg]);
// Contraste de una variable de color contra el blanco (bordes y líneas).
const varRatio = (page, name) => page.evaluate((name) => {
  const probe = document.createElement('i'); probe.style.color = `var(${name})`; document.body.append(probe);
  const c = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number); probe.remove();
  const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}, name);
const ver = (page) => page.evaluate(() => document.documentElement.dataset.ver ?? '');
const hash = (page) => page.evaluate(() => location.hash);
// Nada se sale por los lados, y ningún botón corta su texto.
const overflow = (page) => page.evaluate(() => {
  const wide = document.documentElement.scrollWidth > window.innerWidth + 1;
  const cut = [...document.querySelectorAll('.btn, .shape-btn, .tool, .segmented button, .panel h2')]
    .filter((el) => el.offsetParent && el.scrollWidth > el.clientWidth + 1)
    .map((el) => el.textContent.trim().slice(0, 24));
  return { wide, cut };
});
const f1 = (n) => n.toFixed(1).replace('.', ',');

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  watch(page);
  await page.goto(base);
  const open = page.getByRole('button', { name: 'Ver mejor' });
  const sw = (name) => page.getByRole('switch', { name });
  const close = () => page.getByRole('button', { name: 'Cerrar' }).click();

  // De partida: sin ajustes, y el botón está a la vista
  check((await ver(page)) === '' && (await hash(page)) === '', 'de partida no hay ningún ajuste puesto ni nada en la dirección');
  const ob = await open.boundingBox();
  check(ob.width >= 44 && ob.height >= 44, `el botón «Ver mejor» mide al menos 44 px (${Math.round(ob.width)} × ${Math.round(ob.height)})`);
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  const shape = page.locator('svg.canvas g[role=button]').first();
  const strokeW = async () => parseFloat(await shape.getAttribute('stroke-width'));
  // Alto en pantalla de un número de la regla (el ancho del tablero cambia con «Más grande», así que se mide en píxeles)
  const rulerFont = () => page.locator('svg.canvas').evaluate((svg) => {
    const mm = parseFloat(svg.querySelector('.ruler').getAttribute('font-size'));
    return mm * svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
  });
  const w0 = await strokeW(), f0 = await rulerFont();
  const base3 = await ratio(page, '.ruler text', 'rgb(255,255,255)');

  // Más contraste
  await open.click();
  check(await sw('Más contraste').getAttribute('aria-checked') === 'false', 'el cuadro se abre con «Más contraste» sin poner');
  const sb = await sw('Más contraste').boundingBox();
  check(sb.height >= 56, `los interruptores son grandes (${Math.round(sb.height)} px de alto)`);
  await sw('Más contraste').click();
  check(await sw('Más contraste').getAttribute('aria-checked') === 'true', '«Más contraste» queda puesto');
  check((await ver(page)) === 'contraste' && (await hash(page)) === '#ver=contraste', 'se aplica al momento y se apunta en la dirección (#ver=contraste)');
  await page.screenshot({ path: `${out}/35-ver-mejor.png` });
  const hr = await ratio(page, '.dialog .hint');
  check(hr >= 7, `contraste de los textos de ayuda: ${f1(hr)} a 1 (mínimo 7)`);
  await close();
  for (const [sel, what] of [['.tool', 'botones de la barra'], ['.field label', 'rótulos de las medidas'], ['.unit', 'unidades (mm)'], ['.shape-btn', 'botones de figuras']]) {
    const r = await ratio(page, sel);
    check(r >= 7, `contraste de ${what}: ${f1(r)} a 1 (mínimo 7)`);
  }
  const rr = await ratio(page, '.ruler text', 'rgb(255,255,255)');
  check(rr >= 7 && rr > base3, `números de las reglas: ${f1(rr)} a 1 (antes ${f1(base3)})`);
  for (const [name, what, min] of [['--line', 'bordes de botones y campos', 3], ['--board-edge', 'borde del tablero', 7], ['--grid-10', 'cuadrícula de 10 mm', 3], ['--cut', 'línea de corte', 4.5], ['--accent', 'selección y foco', 7]]) {
    const r = await varRatio(page, name);
    check(r >= min, `${what}: ${f1(r)} a 1 sobre blanco (mínimo ${min})`);
  }
  const w1 = await strokeW();
  check(w1 > w0 * 1.5, `el contorno de las figuras engorda (× ${f1(w1 / w0)})`);
  await page.screenshot({ path: `${out}/30-contraste.png` });

  // Más grande
  await open.click();
  await sw('Más grande').click();
  check((await ver(page)) === 'contraste grande' && (await hash(page)) === '#ver=contraste+grande', 'las dos cosas a la vez: #ver=contraste+grande');
  await close();
  const rootPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  check(rootPx === 20, `la letra crece un 25 % (${rootPx} px de base)`);
  const f1x = await rulerFont();
  check(Math.abs(f1x / f0 - 1.25) < 0.02, `los números de las reglas crecen un 25 % (de ${f1(f0)} a ${f1(f1x)} px)`);
  let o = await overflow(page);
  check(!o.wide && !o.cut.length, 'a 1280 px nada se sale ni se corta' + (o.cut.length ? ': ' + o.cut.join(' | ') : ''));
  await page.screenshot({ path: `${out}/31-grande.png` });

  // Varias figuras elegidas: el panel de alinear es lo más apretado
  await page.getByRole('button', { name: 'Círculo' }).click();
  await page.keyboard.press('Control+a');
  o = await overflow(page);
  check(!o.wide && !o.cut.length, 'con «Más grande» los botones de alinear caben' + (o.cut.length ? ': ' + o.cut.join(' | ') : ''));
  await page.screenshot({ path: `${out}/36-grande-alinear.png` });

  // Tablets: en horizontal y en vertical
  for (const [w, h, name] of [[1024, 768, 'tablet horizontal'], [768, 1024, 'tablet vertical']]) {
    await page.setViewportSize({ width: w, height: h });
    o = await overflow(page);
    check(!o.wide && !o.cut.length, `${name} con las dos cosas: nada se sale ni se corta` + (o.cut.length ? ': ' + o.cut.join(' | ') : ''));
    const st = await page.locator('svg.canvas').boundingBox();
    check(st.width >= 300 && st.height >= 260, `${name}: el tablero conserva sitio (${Math.round(st.width)} × ${Math.round(st.height)} px)`);
    await page.screenshot({ path: `${out}/32-grande-${w}.png` });
  }
  check(await page.getByRole('button', { name: 'Deshacer' }).count() === 1 && await page.getByRole('button', { name: 'Máquinas' }).count() === 1, 'en pantalla estrecha los botones de la barra conservan su nombre aunque no se vea el texto');
  await page.setViewportSize({ width: 1280, height: 1000 });

  // Se conserva al recargar (va en la dirección) y no se guarda nada en el dispositivo
  await page.reload();
  await page.getByRole('button', { name: 'Ver mejor' }).waitFor();
  check((await ver(page)) === 'contraste grande', 'al recargar la página siguen puestas las dos cosas');
  check(await page.evaluate(() => localStorage.length + sessionStorage.length) === 0, 'no se guarda nada en el dispositivo');

  // Gallego
  await page.getByRole('button', { name: 'Idioma' }).click();
  await page.getByRole('button', { name: 'Ver mellor' }).click();
  await page.getByRole('switch').first().waitFor();
  check(await page.getByRole('switch', { name: 'Máis contraste' }).count() === 1 && await page.getByRole('switch', { name: 'Máis grande' }).count() === 1, '«Ver mellor» está en gallego');
  await page.getByRole('switch', { name: 'Máis contraste' }).click();
  await page.getByRole('switch', { name: 'Máis grande' }).click();
  check((await ver(page)) === '' && (await hash(page)) === '', 'al quitar las dos cosas la dirección vuelve a quedar limpia');
  await page.close();

  // El dispositivo ya pide más contraste en sus ajustes: Forxa arranca con él
  const sys = await browser.newPage({ viewport: { width: 1280, height: 1000 }, contrast: 'more' });
  watch(sys);
  await sys.goto(base);
  await sys.getByRole('button', { name: 'Ver mejor' }).waitFor();
  check((await ver(sys)) === 'contraste' && (await hash(sys)) === '', 'si el dispositivo pide más contraste, arranca con él sin tocar la dirección');
  await sys.getByRole('button', { name: 'Ver mejor' }).click();
  await sys.getByRole('switch', { name: 'Más contraste' }).click();
  check((await ver(sys)) === '' && (await hash(sys)) === '#ver=normal', 'y se puede quitar: queda apuntado como #ver=normal');
  await sys.close();

  // Colores forzados (alto contraste de Windows): solo captura para revisar a ojo
  const forced = await browser.newPage({ viewport: { width: 1280, height: 1000 }, forcedColors: 'active' });
  watch(forced);
  await forced.goto(base);
  await forced.getByRole('button', { name: 'Rectángulo' }).click();
  await forced.screenshot({ path: `${out}/33-colores-forzados.png` });
  await forced.close();

  // Zoom del navegador al 200 % en un portátil de 1280 × 800: equivale a 640 × 400
  const zoom = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 });
  watch(zoom);
  await zoom.goto(base);
  await zoom.getByRole('button', { name: 'Rectángulo' }).click();
  o = await overflow(zoom);
  check(!o.wide, 'con el zoom del navegador al 200 % no hay que desplazarse de lado');
  const pal = await zoom.getByRole('button', { name: 'Círculo' }).boundingBox();
  const row = await zoom.locator('.palette').boundingBox();
  check(pal.height >= 44 && pal.y + pal.height <= row.y + row.height + 1, `con el zoom al 200 % los botones de figuras se ven enteros (${Math.round(pal.height)} px de alto)`);
  const reach = await zoom.evaluate(() => {
    const el = document.querySelector('.props'); if (!el) return false;
    el.scrollIntoView(); const b = el.getBoundingClientRect();
    return b.top < window.innerHeight && b.bottom > 0;
  });
  check(reach, 'con el zoom al 200 % se puede llegar al panel de medidas');
  await zoom.screenshot({ path: `${out}/34-zoom-200.png`, fullPage: true });
  await zoom.close();
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}/fallo.png` });
  errors.push(String(e)); console.log(errors.join('\n'));
} finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
