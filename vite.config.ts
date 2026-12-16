import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/** Writes dist/sw.js with a precache list of every built file (music is cached on first play instead). */
function pwa(): Plugin {
  let outDir = 'dist';
  return {
    name: 'glowpeg-pwa',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of readdirSync(d)) {
          const p = join(d, f);
          if (statSync(p).isDirectory()) walk(p);
          else files.push(relative(outDir, p).split('\\').join('/'));
        }
      };
      walk(outDir);
      const precache = files
        .filter((f) => f !== 'sw.js' && !f.startsWith('audio/music/') && !f.startsWith('trailer/') && !f.startsWith('editor/') && !f.endsWith('.woff'))
        .sort();
      const hash = createHash('sha256');
      for (const f of precache) hash.update(f).update(readFileSync(join(outDir, f)));
      const sw = readFileSync(resolve(__dirname, 'pwa/sw.js'), 'utf8')
        .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__PRECACHE__', JSON.stringify(['./', ...precache]))
        .replace('__MUSIC__', JSON.stringify(files.filter((f) => f.startsWith('audio/music/')).sort()));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 2000 }, plugins: [pwa()] });
