// Mide la fidelidad de «Traer dibujo»: importa figuras de tamaño conocido y compara área y medidas.
// Necesita la app ya servida (FORXA_URL). Uso: FORXA_URL=http://… node scripts/medir-importar.mjs [carpeta]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.env.FORXA_URL ?? 'http://localhost:4319/';
const out = process.argv[2] ?? '/tmp/forxa-smoke';
mkdirSync(out, { recursive: true });
const casos = [
  ['cuadrado 50 mm (trazo)', '<path d="M5 5h50v50h-50z"/>', 2500, 50, 50],
  ['rectángulo 30×20 mm', '<rect x="5" y="5" width="30" height="20"/>', 600, 30, 20],
  ['círculo ø40 mm', '<circle cx="30" cy="30" r="20"/>', Math.PI * 400, 40, 40],
  ['triángulo 60×40 mm (polígono)', '<polygon points="5,45 65,45 35,5"/>', 1200, 60, 40],
  ['placa 150×100 mm con esquinas r10', '<rect x="5" y="5" width="150" height="100" rx="10"/>', 150 * 100 - (4 - Math.PI) * 100, 150, 100],
  ['elipse 120×30 mm girada 30°', '<ellipse cx="110" cy="110" rx="60" ry="15" transform="rotate(30 110 110)"/>', Math.PI * 60 * 15, null, null],
  ['placa 300×200 mm (no cabe en la impresora: debe avisar)', '<rect x="5" y="5" width="300" height="200"/>', null, 300, 200],
  ['estrella afilada 80 mm', `<path d="M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 12 : 40; return `${(45 + r * Math.cos(a)).toFixed(4)} ${(45 + r * Math.sin(a)).toFixed(4)}`; }).join('L')}Z"/>`, null, null, null],
];
// Área exacta de la estrella (10 triángulos iguales)
casos.find((c) => c[0].startsWith('estrella'))[2] = 10 * 0.5 * 40 * 12 * Math.sin(Math.PI / 5);
const browser = await chromium.launch();
let peor = 0;
try {
  for (const [name, body, areaIdeal, w, h] of casos) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const avisos = [];
    page.on('dialog', (d) => { avisos.push(d.message()); d.accept(); });
    await page.goto(base);
    const file = `${out}/medir.svg`;
    writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" width="320mm" height="220mm" viewBox="0 0 320 220">${body}</svg>`);
    await page.locator('input[accept*="svg"]').setInputFiles(file);
    await page.locator('path.shape').first().waitFor();
    const r = await page.locator('path.shape').first().evaluate((el) => {
      const pts = el.getAttribute('d').replace(/^M|Z$/g, '').split('L').map((p) => p.split(',').map(Number));
      let a = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
      return { n: pts.length, area: Math.abs(a) / 2, w: x1 - x0, h: y1 - y0 };
    });
    if (areaIdeal === null) {
      const ok = avisos.some((a) => /reducido al \d+ %/.test(a));
      console.log(`${name}: mide ${r.w.toFixed(1)} × ${r.h.toFixed(1)}; aviso: ${avisos[0] ?? 'NINGUNO'}`);
      if (!ok) peor = 100;
      await page.close();
      continue;
    }
    const dA = r.area - areaIdeal;
    // El error de área repartido por el contorno da cuánto se «come» de media la figura
    console.log(`${name}: ${r.n} puntos, área ${dA >= 0 ? '+' : ''}${dA.toFixed(3)} mm² (${(100 * dA / areaIdeal).toFixed(3)} %)` + (w ? `, mide ${r.w.toFixed(3)} × ${r.h.toFixed(3)} (ideal ${w} × ${h})` : `, mide ${r.w.toFixed(3)} × ${r.h.toFixed(3)}`));
    peor = Math.max(peor, Math.abs(100 * dA / areaIdeal));
    await page.close();
  }
  console.log(`Peor desvío de área: ${peor.toFixed(3)} %`);
} finally { await browser.close(); }
process.exit(peor > 0.05 ? 1 : 0);
