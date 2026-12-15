// Baut das Spiel (npm run build im Projektordner) für die Desktop-App. Fehlt dort ein Paket oder hat es eine andere
// Version als package-lock.json (z. B. nach dem ersten Klonen oder nach einem Pull mit neuem Paket), wird vorher
// "npm ci" ausgeführt.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { missingPackages } = require('../tools/missing-packages.cjs');

const root = path.resolve(__dirname, '..');
const want = Number(require('node:fs').readFileSync(path.join(root, '.nvmrc'), 'utf8').trim());
if (Number(process.versions.node.split('.')[0]) < want) console.warn(`Achtung: hier läuft Node ${process.versions.node}, das Projekt baut mit Node ${want} (.nvmrc).`);
// eine Befehlszeile über die Shell (Windows startet npm.cmd nur so; Argumente einzeln mit Shell: DEP0190)
const run = (args) => {
  const r = spawnSync(`npm ${args.join(' ')}`, { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

const miss = missingPackages(root);
if (miss.length) {
  console.log(`Pakete des Spiels fehlen oder sind veraltet: ${miss.join(', ')}. npm ci im Projektordner ...`);
  run(['ci']);
}
run(['run', 'build']);
