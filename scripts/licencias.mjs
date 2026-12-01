// Reúne en public/licencias.txt las licencias de las librerías y fuentes que van dentro de la app compilada.
// (MIT, Apache-2.0 y SIL OFL piden que su aviso viaje con las copias.) Uso: node scripts/licencias.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const incluidas = [
  ['preact', 'Interfaz'], ['@preact/signals', 'Estado'], ['@preact/signals-core', 'Estado'], ['three', 'Vista 3D'],
  ['manifold-3d', 'Motor de geometría'], ['opentype.js', 'Lectura de las fuentes de los textos'],
  ['@fontsource/fraunces', 'Fuente Fraunces (interfaz y textos fabricables)'], ['@fontsource/space-grotesk', 'Fuente Space Grotesk (interfaz y textos fabricables)'], ['@fontsource/fredoka', 'Fuente Fredoka (textos fabricables)'],
];
const raya = '='.repeat(78);
let out = `Forxa — licencias de las librerías y fuentes incluidas\n\nForxa es software libre de Luis Vilela Acuña (AGPL-3.0-or-later o EUPL-1.2).\nDentro de la aplicación van, además, estas obras de terceros, cada una con su licencia:\n\n`;
const partes = [];
for (const [name, uso] of incluidas) {
  const dir = `node_modules/${name}`;
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  if (!file) throw new Error(`${name}: no encuentro su fichero de licencia`);
  out += `  - ${name} ${pkg.version} — ${pkg.license} — ${uso}\n`;
  partes.push(`${raya}\n${name} ${pkg.version} (${pkg.license})\n${raya}\n\n${readFileSync(`${dir}/${file}`, 'utf8').trim()}\n`);
}
writeFileSync('public/licencias.txt', out + '\n' + partes.join('\n'));
console.log('public/licencias.txt:', incluidas.length, 'obras');
