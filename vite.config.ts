import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

/** Ficheros de public/ (rutas relativas), para guardarlos también sin conexión. */
function publicFiles(dir = 'public', base = ''): string[] {
  return readdirSync(dir).flatMap((f) => {
    const rel = base ? `${base}/${f}` : f;
    return statSync(join(dir, f)).isDirectory() ? publicFiles(join(dir, f), rel) : [rel];
  });
}

/**
 * Funcionamiento sin conexión: al compilar se escribe sw.js con la lista de ficheros de ESA compilación.
 * La versión es una huella del contenido, así que cada publicación estrena su propia copia guardada.
 */
function offline(): Plugin {
  return {
    name: 'forxa-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const pub = publicFiles();
      const hash = createHash('sha256');
      for (const f of pub) hash.update(f).update(readFileSync(join('public', f)));
      const built: string[] = [];
      for (const [name, item] of Object.entries(bundle)) {
        hash.update(name);
        if (item.type === 'asset' && name === 'index.html') hash.update(item.source);
        // Las fuentes .woff son solo para navegadores antiguos; la de Fredoka sí hace falta (dibuja los textos).
        if (name !== 'index.html' && (!name.endsWith('.woff') || name.includes('fredoka'))) built.push(name);
      }
      const files = ['./', ...pub.filter((f) => f !== 'sw.js'), ...built].sort();
      const source = readFileSync('src/sw.template.js', 'utf8')
        .replace("'__VERSION__'", JSON.stringify('forxa-' + hash.digest('hex').slice(0, 12)))
        .replace("'__FILES__'", JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// base './' : la carpeta dist/ funciona en cualquier ruta del servidor, sin configurar nada.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  plugins: [preact(), offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  optimizeDeps: { exclude: ['manifold-3d'] },
});
