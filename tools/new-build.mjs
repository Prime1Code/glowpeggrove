// A new build by hand: `build-web.sh` / `build-web.bat` (browser) or `build-desktop.sh` / `build-desktop.bat`
// (Electron app), both in the project folder. Built and compared is always master (CLAUDE.md, "Veröffentlichen"):
//   0. master with the newest state from GitHub (run from another branch with no open changes: it switches to
//      master; that branch is not part of the build until it is merged into master),
//   1. is there anything new since the last build (the last commit that changed src/version.ts)? Commits since then
//      or open changes: a new version. Nothing: "KEINE NEUE VERSION", the game is still built (with the number it
//      has), but nothing is committed or pushed,
//   2. BUILD in src/version.ts goes up by one, and the desktop app's version with it (electron/package.json and
//      package-lock.json: "<BUILD>.0.0", tools/desktop-version.cjs), for web and desktop builds alike,
//   3. the game is built (browser: dist/; desktop: dist/ and the program folders in electron/out/),
//      if that fails, src/version.ts and the electron files get their old number back and nothing is committed,
//   4. commit "Build N: <what it brings>" with all changes of the working tree,
//   5. push onto master on GitHub (GitHub Pages then publishes the browser version).
//
//   node tools/new-build.mjs <web|desktop> ["what the build brings"]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const { missingPackages } = req('./missing-packages.cjs');
const { syncDesktopVersion } = req('./desktop-version.cjs');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_FILE = join(ROOT, 'src', 'version.ts');
const args = process.argv.slice(2);
const kind = args[0];
const givenText = args.slice(1).join(' ').trim();

const LINE = '='.repeat(64);
/** A result line that stands out in the console. */
const banner = (text) => console.log(`\n${LINE}\n  ${text}\n${LINE}`);
const fail = (msg) => { banner(`ABBRUCH: ${msg}`); process.exit(1); };
if (kind !== 'web' && kind !== 'desktop') fail('erst "web" oder "desktop" angeben (node tools/new-build.mjs web|desktop).');
// Gebaut wird mit derselben Node-Version wie auf GitHub (.nvmrc), sonst wäre der Build hier ein anderer als dort.
const NODE = Number(readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim());
const nodeHere = Number(process.versions.node.split('.')[0]);
if (nodeHere < NODE) fail(`hier läuft Node ${process.versions.node}, gebaut wird mit Node ${NODE} (LTS, steht in .nvmrc). Node ${NODE} installieren (https://nodejs.org), dann erneut. Nichts geändert.`);

// Only npm goes through the shell (Windows starts npm.cmd no other way), as one command line (its arguments have no
// spaces; passing them separately with a shell is deprecated, DEP0190). git runs without a shell, so the commit
// message reaches it as one argument, spaces and all.
const WIN = process.platform === 'win32';
const npm = WIN ? 'npm.cmd' : 'npm';
const spawn = (cmd, cmdArgs, o) => (WIN && cmd === npm ? spawnSync([cmd, ...cmdArgs].join(' '), { ...o, shell: true }) : spawnSync(cmd, cmdArgs, o));
const opts = (cwd) => ({ cwd });
/** Runs a command; returns its exit code (output goes straight to the console). */
const run = (cmd, cmdArgs, cwd = ROOT) => spawn(cmd, cmdArgs, { ...opts(cwd), stdio: 'inherit' }).status ?? 1;
/** Runs a command and returns its output (trimmed), or null if it failed. */
const read = (cmd, cmdArgs) => {
  const r = spawn(cmd, cmdArgs, { ...opts(ROOT), encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trimEnd() : null;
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

/** Installs the packages of `dir` when one is missing or has another version than package-lock.json (not only when
 *  node_modules is missing: after a pull with a new package it is there but incomplete). Whether that worked. */
function packagesReady(dir, label) {
  const miss = missingPackages(dir);
  if (!miss.length) return true;
  console.log(`\nPakete ${label} fehlen oder sind veraltet: ${miss.join(', ')}. npm ci ...`);
  return run(npm, ['ci'], dir) === 0;
}
/** Builds the game (browser: dist/; desktop: dist/ and the program folders in electron/out/). Whether it worked. */
function build() {
  if (!packagesReady(ROOT, 'des Spiels')) return false;
  if (kind === 'web') {
    console.log('\nBaue die Browser-Version (dist/) ...');
    return run(npm, ['run', 'build']) === 0;
  }
  const el = join(ROOT, 'electron');
  if (!packagesReady(el, 'der Desktop-App')) return false;
  console.log('\nBaue die Desktop-App (dist/ und electron/out/) ...');
  return run(npm, ['run', 'pack'], el) === 0;
}
const where = kind === 'web' ? 'dist/' : 'electron/out/';

try {
  console.log(`Neuer Build (${kind === 'web' ? 'Browser' : 'Desktop-App'}), gebaut und verglichen wird master.`);

  // ---------- 0. master with the newest state from GitHub (nothing is changed before that went cleanly) ----------
  if (read('git', ['rev-parse', '--is-inside-work-tree']) !== 'true') fail('kein git-Ordner.');
  const branch = read('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branch || branch === 'HEAD') fail('kein Branch ausgecheckt (detached HEAD).');
  if (branch !== 'master') {
    if (read('git', ['status', '--porcelain'])) fail(`du bist auf ${branch} und hast offene Änderungen. Erst committen und in master mergen; gebaut wird nur master. Nichts geändert.`);
    console.log(`Du bist auf ${branch}: wechsle zu master (${branch} ist nur im Build, wenn er in master gemergt ist).`);
    if (run('git', ['checkout', '-q', 'master']) !== 0) fail('Wechsel zu master ist fehlgeschlagen. Nichts geändert.');
  }
  console.log('Hole den neuesten Stand von master von GitHub (git fetch) ...');
  if (run('git', ['fetch', '-q', 'origin', 'master']) !== 0) fail('git fetch ist fehlgeschlagen (Netz?). Nichts geändert.');
  if (run('git', ['merge', '-q', '--ff-only', 'origin/master']) !== 0) fail('master hier und auf GitHub sind auseinander (git merge --ff-only origin/master geht nicht). Erst zusammenführen. Nichts geändert.');

  // ---------- 1. anything new since the last build? ----------
  const source = readFileSync(VERSION_FILE, 'utf8');
  const m = source.match(/export const BUILD = (\d+);/);
  if (!m) fail('in src/version.ts steht keine Zeile "export const BUILD = <Zahl>;".');
  const old = Number(m[1]), next = old + 1;
  const lastBuild = read('git', ['log', '-1', '--format=%h', '--', 'src/version.ts']);
  if (!lastBuild) fail('kein Commit gefunden, der src/version.ts geändert hat.');
  const commits = read('git', ['log', '--oneline', `${lastBuild}..HEAD`]) ?? '';
  const open = read('git', ['status', '--porcelain']) ?? '';
  const nCommits = commits ? commits.split('\n').length : 0;
  console.log(`\nLetzter Build auf master: ${old} (Commit ${lastBuild}).`);
  if (!commits && !open) {
    banner(`KEINE NEUE VERSION: seit Build ${old} hat sich auf master nichts geändert.`);
    console.log(`Gebaut wird trotzdem, mit der Nummer ${old}; nichts committet, nichts gepusht.`);
    if (!build()) fail(`der Build ist fehlgeschlagen. Keine neue Version, nichts geändert.`);
    banner(`GEBAUT ohne neue Version: Build ${old} in ${where}`);
    process.exit(0);
  }
  banner(`NEUE VERSION: Build ${old} -> ${next}`);
  if (commits) console.log(`${nCommits} Commit(s) seit Build ${old}:\n${commits}`);
  if (open) console.log(`${commits ? '\n' : ''}Offene Änderungen (kommen mit in den Commit "Build ${next}"):\n${open}`);
  if (open && !(await yes(`\nOffene Änderungen mit committen?`))) fail(`keine neue Version, nichts geändert.`);

  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  if (!readme.includes(`since build ${next}`)) {
    console.log(`\nIn der README steht noch kein Eintrag "since build ${next}".`);
    if (!(await yes('Trotzdem weiter?'))) fail('keine neue Version, nichts geändert. Erst die README-Einträge schreiben.');
  }
  const text = givenText || (await ask(`\nWas bringt Build ${next}? (kurz, für die Commit-Nachricht) `));
  if (!text) fail('ohne Beschreibung kein Commit. Keine neue Version, nichts geändert.');

  // ---------- 2. version ----------
  const ELECTRON_FILES = ['package.json', 'package-lock.json'].map((f) => join(ROOT, 'electron', f));
  const electronBefore = ELECTRON_FILES.map((f) => readFileSync(f, 'utf8'));
  const restore = (why) => {
    writeFileSync(VERSION_FILE, source);
    ELECTRON_FILES.forEach((f, i) => writeFileSync(f, electronBefore[i]));
    fail(`${why} Keine neue Version: src/version.ts und electron/package.json stehen wieder auf ${old}, nichts committet.`);
  };
  writeFileSync(VERSION_FILE, source.replace(`export const BUILD = ${old};`, `export const BUILD = ${next};`));
  try {
    console.log(`Version der Desktop-App: ${syncDesktopVersion(ROOT).version}`);
  } catch (e) {
    restore(`die Version der Desktop-App ließ sich nicht setzen (${e.message}).`);
  }

  // ---------- 3. build ----------
  if (!build()) restore('der Build ist fehlgeschlagen.');

  // ---------- 4. commit ----------
  if (run('git', ['add', '-A']) !== 0) restore('git add ist fehlgeschlagen.');
  if (run('git', ['commit', '-q', '-m', `Build ${next}: ${text}`]) !== 0) {
    run('git', ['reset', '-q']);
    restore('git commit ist fehlgeschlagen (Änderungen sind wieder ungestaged).');
  }
  console.log(`\nCommit "Build ${next}: ${text}" angelegt.`);

  // ---------- 5. push onto master ----------
  console.log('Push nach GitHub (origin master) ...');
  if (run('git', ['push', '-u', 'origin', 'master']) !== 0) fail(`Push auf master fehlgeschlagen. Der Commit "Build ${next}" ist lokal da; später erneut: git push origin master`);
  banner(`NEUE VERSION Build ${next} ist auf master (GitHub), gebaut in ${where}`);
  console.log('GitHub Pages baut und veröffentlicht die Browser-Version jetzt (Actions → "Deploy to GitHub Pages").');
} finally {
  rl.close();
}
