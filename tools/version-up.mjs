// Zieht die Version überall hoch, ohne zu bauen, zu committen oder zu pushen: für eine Veröffentlichung, die man selbst
// hochlädt (zum Beispiel zusammen mit den Exporten des Relic-Editors). Aufruf: `version-up.sh` / `version-up.bat`
// (Projektordner) oder `npm run version-up -- [Editor-Exporte …] ["was die Version bringt"]`.
//   1. Editor-Exporte (relics.json, skills.json, mastery.json, trails.json): als Argument angegeben, oder schon nach src/data kopiert
//      (dort erkennt man sie an ihrer Änderungsliste `changes`). Sie gehen durch den Import (tools/import-effects.mjs):
//      Prüfung mit den Regeln des Spiels, Änderungsliste raus, nach src/data, Editor-Daten neu. Ein Fehler: Abbruch,
//      nichts geändert.
//   2. BUILD in src/version.ts +1, die Version der Desktop-App mit (electron/package.json, package-lock.json).
//   3. README: Eintrag "Since build N" mit dem Text und der Änderungsliste der Exporte (wenn es ihn noch nicht gibt).
// Danach: die geänderten Dateien committen und auf master pushen (oder hochladen); die Liste steht am Ende.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';

const req = createRequire(import.meta.url);
const { syncDesktopVersion } = req('./desktop-version.cjs');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_FILE = join(ROOT, 'src', 'version.ts');
const README = join(ROOT, 'README.md');
const KINDS = { 'glowpeg-relics': 'Relics', 'glowpeg-skills': 'Skills', 'glowpeg-mastery': 'Mastery', 'glowpeg-trails': 'Ball trails' };
const fail = (msg) => { console.error(`\nABBRUCH: ${msg}`); process.exit(1); };

const args = process.argv.slice(2);
const files = args.filter((a) => /\.json$/i.test(a)).map((f) => resolve(process.cwd(), f));
let text = args.filter((a) => !/\.json$/i.test(a)).join(' ').trim();

// ---------- 1. Editor-Exporte ----------
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { fail(`${f}: kein lesbares JSON (${e.message}). Nichts geändert.`); } };
for (const f of files) if (!existsSync(f)) fail(`${f} gibt es nicht. Nichts geändert.`);
// ohne Argumente: Exporte, die schon in src/data liegen (nur die mit Änderungsliste, die übrigen sind schon importiert)
if (!files.length) for (const k of ['relics', 'skills', 'mastery', 'trails']) {
  const f = join(ROOT, 'src', 'data', `${k}.json`);
  if (Array.isArray(readJson(f).changes)) files.push(f);
}
const changes = [];
for (const f of files) {
  const d = readJson(f);
  if (!KINDS[d?.format]) fail(`${f}: kein Export des Relic-Editors (format "${d?.format}"). Nichts geändert.`);
  if (Array.isArray(d.changes) && d.changes.length) changes.push(`${KINDS[d.format]}: ${d.changes.join('; ')}`);
}
if (files.length) {
  console.log(`Importiere ${files.map((f) => f.replace(ROOT, '.')).join(', ')} ...`);
  const r = spawnSync(process.execPath, ['tools/import-effects.mjs', ...files], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) fail('der Import hat Fehler gefunden (siehe oben). Nichts geändert, auch die Version nicht.');
} else console.log('Keine Editor-Exporte (src/data ist schon importiert): nur die Version.');

// ---------- 2. Version ----------
const source = readFileSync(VERSION_FILE, 'utf8');
const m = source.match(/export const BUILD = (\d+);/);
if (!m) fail('in src/version.ts steht keine Zeile "export const BUILD = <Zahl>;".');
const old = Number(m[1]), next = old + 1;

// ---------- 3. README (Text vorher erfragen, damit ein Abbruch nichts halb ändert) ----------
const readme = readFileSync(README, 'utf8');
const has = readme.includes(`**Since build ${next}**`);
if (!has && !text) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  text = (await rl.question(`Was bringt Build ${next}? (kurz, für die README; leer: nur die Änderungsliste) `)).trim();
  rl.close();
}
if (!has && !text && !changes.length) fail(`ohne Text und ohne Änderungsliste kein README-Eintrag. Die Daten sind importiert, die Version steht noch auf ${old}.`);

writeFileSync(VERSION_FILE, source.replace(`export const BUILD = ${old};`, `export const BUILD = ${next};`));
const desktop = syncDesktopVersion(ROOT).version;
console.log(`\nBuild ${old} -> ${next} (src/version.ts), Desktop-App ${desktop} (electron/package.json, package-lock.json).`);

if (has) console.log(`README: der Eintrag "Since build ${next}" steht schon da, unverändert.`);
else {
  const parts = [text && (/[.!?]$/.test(text) ? text : `${text}.`), changes.length && `From the relic editor: ${changes.join(' — ')}`].filter(Boolean);
  const entry = `- **Since build ${next}**: ${parts.join(' ')}\n`;
  const at = readme.indexOf('- **Since build ');
  writeFileSync(README, at >= 0 ? readme.slice(0, at) + entry + readme.slice(at) : `${readme.trimEnd()}\n\n${entry}`);
  console.log(`README: Eintrag "Since build ${next}" angelegt.`);
}

const st = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
console.log(`\nFERTIG: Build ${next}. Geänderte Dateien (zusammen committen bzw. hochladen, auf master):`);
console.log(st.status === 0 ? st.stdout.trimEnd() : '(git nicht gefunden)');
console.log(`Commit-Nachricht: "Build ${next}: …"`);
