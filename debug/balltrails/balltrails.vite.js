// Serves or builds the ball trail preview (debug/README.md). It changes two places of the renderer on the fly, in the
// preview only: spawnMote asks the drafts first, and motes grow with the camera's zoom (close-up).
const swap = (code, from, to) => { if (!code.includes(from)) throw new Error('balltrails.vite.js: not found: ' + from); return code.replace(from, to); };
export default {
  root: 'debug/balltrails', base: './', publicDir: '../../public',
  server: { fs: { allow: ['../..'] } },
  build: { chunkSizeWarningLimit: 3000 },
  plugins: [{
    name: 'ball-trail-drafts', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/render/trailfx.ts')) return swap(code, '  switch (id) {', '  const own = globalThis.__draftMotes?.[id];\n  if (own) return Object.assign(q, own(vx, vy));\n  switch (id) {');
      if (id.endsWith('/render/trails.ts')) return swap(code, 'mat.uniforms.uScale.value = this.pMat.uniforms.uScale.value;', 'mat.uniforms.uScale.value = this.pMat.uniforms.uScale.value * this.camZoom;');
    },
  }],
};
