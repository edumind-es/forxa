// Prueba: todo el recorrido básico solo con teclado, foco de los diálogos y tablet en vertical.
import { chromium } from 'playwright';
// Necesita la app ya servida: FORXA_URL, o `npx vite preview --port 4319` en otra terminal.
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const check = (ok, msg) => { console.log((ok ? 'ok  ' : 'MAL ') + msg); if (!ok) errors.push(msg); };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  await page.getByRole('button', { name: 'Rectángulo' }).click();
  await page.getByRole('button', { name: 'Círculo' }).click();
  // Deseleccionar y volver a elegir una figura solo con el teclado
  await page.locator('svg.canvas').click({ position: { x: 60, y: 500 } });
  check(await page.getByText('Toca una figura del tablero').count() === 1, 'al tocar el fondo no queda nada seleccionado');
  const rect = page.getByRole('button', { name: /^Rectángulo: 40 por 25 milímetros/ });
  check(await rect.count() === 1, 'la figura se anuncia con nombre y medidas');
  await rect.focus();
  check(await page.getByRole('heading', { name: 'Rectángulo' }).count() === 1, 'al recibir el foco queda seleccionada');
  const antes = await page.locator('path.shape.solid').first().boundingBox();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  const despues = await page.locator('path.shape.solid').first().boundingBox();
  check(despues.x > antes.x, 'las flechas la mueven');
  await page.keyboard.press('Tab');
  check(await page.getByRole('heading', { name: 'Círculo' }).count() === 1, 'el tabulador pasa a la figura siguiente');
  // Figura tapada: círculo dentro del rectángulo, misma altura
  for (const campo of ['Ancho', 'Alto']) {
    const f = page.getByRole('textbox', { name: campo, exact: true });
    await f.fill('10');
    await f.blur();
  }
  await page.getByText('queda tapada por otra').first().waitFor({ timeout: 3000 }).then(() => check(true, 'avisa de la figura tapada'), () => check(false, 'avisa de la figura tapada'));
  // Ctrl+S con el cursor en un campo: descarga el proyecto
  await page.getByRole('textbox', { name: 'Ancho', exact: true }).focus();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), page.keyboard.press('Control+s')]);
  check(!!dl && dl.suggestedFilename().endsWith('.forxa.json'), 'Ctrl+S guarda el proyecto desde un campo');
  // Foco al cerrar un diálogo
  const maq = page.getByRole('button', { name: 'Máquinas' });
  await maq.focus(); await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  check(await maq.evaluate((el) => el === document.activeElement), 'al cerrar el diálogo el foco vuelve a su botón');
  check(await page.getByRole('button', { name: 'Color: azul' }).count() === 1, 'los colores tienen nombre');
  // Fabricar: pregunta de la regla y material
  await page.getByRole('button', { name: 'Fabricar' }).click();
  await page.getByRole('dialog').waitFor();
  check(await page.getByText('coge una regla').count() === 1, 'antes de fabricar invita a medir con una regla');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  check(await page.getByText(/Gasta como mucho .* cm³/).count() === 1, 'dice cuánto material gasta');
  // Pie oficial de EDUmind: autoría, licencia y enlace al código
  const pie = page.locator('footer.edumind-footer');
  check(await pie.count() === 1 && /EDUmind® por\s*Luis Vilela Acuña/.test(await pie.innerText()), 'el pie oficial de EDUmind muestra la autoría');
  check(await pie.getByRole('link', { name: 'Código fuente en GitHub' }).getAttribute('href') === 'https://github.com/edumind-es/forxa', 'y enlaza al repositorio');
  check(/v\d+\.\d+\.\d+ · Beta/.test(await pie.innerText()), 'con la versión de la app');
  await pie.scrollIntoViewIfNeeded();
  await page.locator('.side').screenshot({ path: (process.argv[2] ?? '/tmp/forxa-smoke') + '/pie.png' });
  // Tablet en vertical: toda la paleta visible
  await page.setViewportSize({ width: 768, height: 1024 });
  const imp = await page.getByRole('button', { name: 'Traer dibujo' }).boundingBox();
  check(imp.x + imp.width <= 768, `en tablet vertical cabe toda la paleta (último botón acaba en ${Math.round(imp.x + imp.width)} de 768)`);
  const tam = await page.locator('.shape-btn').evaluateAll((els) => Math.min(...els.map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))));
  check(tam >= 44, `los botones de la paleta siguen midiendo al menos 44 px (mínimo ${Math.round(tam)})`);
  await page.screenshot({ path: (process.argv[2] ?? '/tmp/forxa-smoke') + '/tablet-vertical.png' });
  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores');
} catch (e) { errors.push(String(e)); console.log(errors.join('\n')); }
finally { await browser.close(); }
process.exit(errors.length ? 1 : 0);
