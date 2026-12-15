// A new build by hand: `build-web.sh` / `build-web.bat` (browser) or `build-desktop.sh` / `build-desktop.bat`
// (Electron app), both in the project folder. Steps (CLAUDE.md, "Veröffentlichen"):
//   1. BUILD in src/version.ts goes up by one,
//   2. the game is built (browser: dist/; desktop: dist/ and the program folders in electron/out/),
//      if that fails, src/version.ts gets its old number back and nothing is committed,
//   3. commit "Build N: <what it brings>" with all changes of the working tree,
//   4. push to GitHub, always onto master (GitHub Pages then publishes the browser version); run from another
//      branch, that branch is pushed too and master is moved up to it.
// Before anything changes, the newest master from GitHub is taken in (so the build number follows the newest one);
// if that does not go cleanly (a conflict, master and the branch apart), the script stops and changes nothing.
//
//   node tools/new-build.mjs <web|desktop> ["what the build brings"]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_FILE = join(ROOT, 'src', 'version.ts');
const args = process.argv.slice(2);
const kind = args[0];
const givenText = args.slice(1).join(' ').trim();

const fail = (msg) => { console.error(`\nAbbruch: ${msg}`); process.exit(1); };
if (kind !== 'web' && kind !== 'desktop') fail('erst "web" oder "desktop" angeben (node tools/new-build.mjs web|desktop).');

// Only npm goes through the shell (Windows starts npm.cmd no other way); its arguments have no spaces. git runs
// without a shell, so the commit message reaches it as one argument, spaces and all.
const WIN = process.platform === 'win32';
const npm = WIN ? 'npm.cmd' : 'npm';
const opts = (cmd, cwd) => ({ cwd, shell: WIN && cmd === npm });
/** Runs a command; returns its exit code (output goes straight to the console). */
const run = (cmd, cmdArgs, cwd = ROOT) => spawnSync(cmd, cmdArgs, { ...opts(cmd, cwd), stdio: 'inherit' }).status ?? 1;
/** Runs a command and returns its output (trimmed), or null if it failed. */
const read = (cmd, cmdArgs) => {
  const r = spawnSync(cmd, cmdArgs, { ...opts(cmd, ROOT), encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};

// Answers are queued line by line (also when they come piped in); the end of input answers "" (so: no, stop).
const rl = createInterface({ input: process.stdin });
const lines = [], waiting = [];
let ended = false;
rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
rl.on('close', () => { ended = true; while (waiting.length) waiting.shift()(''); });
const ask = async (q) => {
  process.stdout.write(q);
  const l = lines.length ? lines.shift() : ended ? '' : await new Promise((r) => waiting.push(r));
  if (!process.stdin.isTTY) process.stdout.write(`${l}\n`);
  return l.trim();
};
const yes = async (q) => /^(j|ja|y|yes)$/i.test(await ask(`${q} (j/n) `));

try {
  // ---------- check first, change nothing yet ----------
  if (read('git', ['rev-parse', '--is-inside-work-tree']) !== 'true') fail('kein git-Ordner.');
  const branch = read('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branch || branch === 'HEAD') fail('kein Branch ausgecheckt (detached HEAD).');
  // the newest master first, so the new number follows the newest build
  console.log('Hole den neuesten Stand von GitHub (git fetch) ...');
  if (run('git', ['fetch', 'origin', 'master']) !== 0) fail('git fetch ist fehlgeschlagen (Netz?). Nichts geändert.');
  if (branch === 'master') {
    if (run('git', ['merge', '-q', '--ff-only', 'origin/master']) !== 0) fail('master hier und auf GitHub sind auseinander (git merge --ff-only origin/master geht nicht). Erst zusammenführen, nichts geändert.');
  } else if (run('git', ['merge', '-q', '--no-edit', 'origin/master']) !== 0) {
    run('git', ['merge', '--abort']);
    fail(`origin/master lässt sich nicht in ${branch} mergen (Konflikt?). Merge abgebrochen, nichts geändert.`);
  }
  const source = readFileSync(VERSION_FILE, 'utf8');
  const m = source.match(/export const BUILD = (\d+);/);
  if (!m) fail('in src/version.ts steht keine Zeile "export const BUILD = <Zahl>;".');
  const old = Number(m[1]), next = old + 1;

  console.log(`Neuer Build (${kind === 'web' ? 'Browser' : 'Desktop-App'}): ${old} -> ${next}, Branch ${branch}`);
  if (branch !== 'master') console.log(`Nicht auf master: ${branch} wird gepusht und master danach auf denselben Stand gebracht.`);

  const changes = read('git', ['status', '--short']);
  if (changes) {
    console.log(`\nDiese Änderungen kommen mit in den Commit "Build ${next}":\n${changes}\n`);
    if (!(await yes('Alle mit committen?'))) fail('nichts geändert.');
  }
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  if (!readme.includes(`since build ${next}`)) {
    console.log(`\nIn der README steht noch kein Eintrag "since build ${next}".`);
    if (!(await yes('Trotzdem weiter?'))) fail('nichts geändert. Erst die README-Einträge schreiben.');
  }
  const text = givenText || (await ask(`\nWas bringt Build ${next}? (kurz, für die Commit-Nachricht) `));
  if (!text) fail('ohne Beschreibung kein Commit. Nichts geändert.');

  // ---------- 1. version ----------
  writeFileSync(VERSION_FILE, source.replace(`export const BUILD = ${old};`, `export const BUILD = ${next};`));
  const restore = (why) => { writeFileSync(VERSION_FILE, source); fail(`${why} src/version.ts steht wieder auf ${old}, nichts committet.`); };

  // ---------- 2. build ----------
  if (kind === 'web') {
    if (!existsSync(join(ROOT, 'node_modules'))) { console.log('\nPakete fehlen: npm ci ...'); if (run(npm, ['ci']) !== 0) restore('npm ci ist fehlgeschlagen.'); }
    console.log('\nBaue die Browser-Version (dist/) ...');
    if (run(npm, ['run', 'build']) !== 0) restore('der Build ist fehlgeschlagen.');
  } else {
    const el = join(ROOT, 'electron');
    if (!existsSync(join(el, 'node_modules'))) { console.log('\nPakete der Desktop-App fehlen: npm install in electron/ ...'); if (run(npm, ['install'], el) !== 0) restore('npm install in electron/ ist fehlgeschlagen.'); }
    console.log('\nBaue die Desktop-App (dist/ und electron/out/) ...');
    if (run(npm, ['run', 'pack'], el) !== 0) restore('der Build der Desktop-App ist fehlgeschlagen.');
  }

  // ---------- 3. commit ----------
  if (run('git', ['add', '-A']) !== 0) restore('git add ist fehlgeschlagen.');
  if (run('git', ['commit', '-q', '-m', `Build ${next}: ${text}`]) !== 0) {
    run('git', ['reset', '-q']);
    restore('git commit ist fehlgeschlagen (Änderungen sind wieder ungestaged).');
  }
  console.log(`\nCommit "Build ${next}: ${text}" angelegt.`);

  // ---------- 4. push, always onto master ----------
  const later = `Der Commit "Build ${next}" ist lokal da.`;
  if (branch !== 'master') {
    console.log(`Push nach GitHub (origin ${branch}) ...`);
    if (run('git', ['push', '-u', 'origin', branch]) !== 0) fail(`Push von ${branch} fehlgeschlagen. ${later} Später erneut: git push -u origin ${branch}`);
    // master moves up to the branch (it already holds the newest master, so this is a fast-forward)
    console.log(`Push nach GitHub (origin master) ...`);
    if (run('git', ['push', 'origin', `${branch}:master`]) !== 0) fail(`Push auf master fehlgeschlagen (hat sich master auf GitHub inzwischen geändert?). ${later} Den Branch dann erneut starten oder mergen.`);
    if (read('git', ['rev-parse', '--verify', '-q', 'refs/heads/master']) !== null) run('git', ['fetch', '-q', 'origin', 'master:master']);
  } else {
    console.log(`Push nach GitHub (origin master) ...`);
    if (run('git', ['push', '-u', 'origin', 'master']) !== 0) fail(`Push auf master fehlgeschlagen. ${later} Später erneut: git push origin master`);
  }
  console.log('GitHub Pages baut und veröffentlicht die Browser-Version jetzt (Actions → "Deploy to GitHub Pages").');
  if (kind === 'desktop') console.log(`Die Programmordner liegen in electron/out/.`);
  console.log(`\nFertig: Build ${next}.`);
} finally {
  rl.close();
}
