// Dibuja los iconos PNG de la app a partir del logotipo (una sola vez; se guardan en public/icons).
import { chromium } from 'playwright';
const glyph = '<path d="M22 46V18h22M22 32h16" fill="none" stroke="#fafbfc" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="46" cy="44" r="5" fill="#f59e0b"/>';
const redondo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="14" fill="#0f172a"/>${glyph}</svg>`;
// Para iconos «maskable» y de iOS: fondo a sangre y el dibujo dentro de la zona segura.
const lleno = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0f172a"/><g transform="translate(32 32) scale(0.72) translate(-32 -32)">${glyph}</g></svg>`;
const b = await chromium.launch();
const out = process.argv[2];
for (const [name, svg, size] of [['icon-192', redondo, 192], ['icon-512', redondo, 512], ['icon-maskable-512', lleno, 512], ['apple-touch-icon', lleno, 180]]) {
  const page = await b.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: `${out}/${name}.png`, omitBackground: true });
  await page.close();
}
await b.close();
