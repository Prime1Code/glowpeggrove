// Baut das Spiel (npm run build im Projektordner) für die Desktop-App. Fehlen dort die Pakete (z. B. nach dem
// ersten Klonen, wenn nur in electron/ "npm install" lief), werden sie vorher mit "npm ci" installiert.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const run = (args) => {
  const r = spawnSync('npm', args, { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

const tsc = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
if (!fs.existsSync(tsc)) {
  console.log('Pakete des Spiels fehlen: npm ci im Projektordner ...');
  run(['ci']);
}
run(['run', 'build']);
