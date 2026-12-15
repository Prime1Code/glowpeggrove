// Baut die fertigen Programme in electron/out/:
//   Windows x64:  Glowpeg Grove-win32-x64/            (Ordner mit Glowpeg Grove.exe)
//   Linux x64:    Glowpeg Grove-linux-x64/ und Glowpeg Grove-linux-x64.tar.gz
//   macOS:        Glowpeg Grove-darwin-universal/ und Glowpeg Grove-darwin-universal.zip (Intel und Apple Silicon)
//                 nur auf einem Mac (das Programm muss mit codesign signiert werden, das gibt es nur dort). Sonst baut
//                 es GitHub (.github/workflows/desktop.yml), zusammen mit Windows und Linux.
//
// 1. Version: BUILD aus src/version.ts als "<BUILD>.0.0" (tools/desktop-version.cjs); electron/package.json wird
//    angeglichen, falls es abweicht. In den Programmdetails: Windows Dateiversion <BUILD>.0.0.0, macOS Info.plist.
// 2. Hersteller und Copyright: MaxIt Studios (Windows: Details der .exe; macOS: Info.plist).
// 3. Der Web-Build (../dist) kommt mit der Hülle in die eine Archivdatei resources/app.asar (Ordner game/).
// 4. Fuses (Schalter in der Electron-Programmdatei): die App lädt nur aus app.asar; Wege, fremden Code
//    einzuschleusen (ELECTRON_RUN_AS_NODE, NODE_OPTIONS, --inspect), sind abgeschaltet. Die Prüfsumme des
//    Archivs beim Start (EnableEmbeddedAsarIntegrityValidation) ist bewusst aus.
// 5. Linux: gestartet wird das Skript "Glowpeg Grove" (LINUX_START unten), das Programm selbst heißt
//    glowpeg-grove-bin. Das .tar.gz hält die Ausführrechte fest (Skript, Programm, chrome-sandbox,
//    chrome_crashpad_handler, .so), auch wenn unter Windows gebaut wird, wo der Ordner sie verliert. Unter Linux also
//    das .tar.gz weitergeben.
//
// Das versteckt die Dateien, es verschlüsselt sie nicht: app.asar lässt sich mit @electron/asar auspacken.
import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import { chmodSync, cpSync, existsSync, lstatSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const NAME = 'Glowpeg Grove';
const COMPANY = 'MaxIt Studios';
const COPYRIGHT = `© ${new Date().getFullYear()} ${COMPANY}`;
const LINUX_BIN = 'glowpeg-grove-bin';
// Chromiums Sandbox braucht unter Linux unprivilegierte User-Namespaces oder ein chrome-sandbox, das root gehört und
// das Setuid-Bit hat. Manche Systeme erlauben keins von beiden (Ubuntu ab 24.04 sperrt die Namespaces per AppArmor,
// ebenso die Steam Linux Runtime); dann bricht Electron sofort mit "The SUID sandbox helper binary was found, but is
// not configured correctly" ab, noch bevor main.js läuft. Nur in diesem Fall startet das Skript ohne Sandbox.
const LINUX_START = `#!/bin/sh
# Startet Glowpeg Grove. Ohne Sandbox nur, wenn das System sie nicht zulässt (siehe electron/pack.mjs).
here=$(dirname "$(readlink -f "$0")")
bin="$here/${LINUX_BIN}"
sandbox="$here/chrome-sandbox"
# als root lässt Chromium sich nur ohne Sandbox starten
if [ "$(id -u)" = 0 ]; then exec "$bin" --no-sandbox "$@"; fi
if [ -u "$sandbox" ] && [ "$(stat -c %u "$sandbox" 2>/dev/null)" = 0 ]; then exec "$bin" "$@"; fi
if command -v unshare >/dev/null 2>&1 && unshare -Ur true >/dev/null 2>&1; then exec "$bin" "$@"; fi
exec "$bin" --no-sandbox "$@"
`;

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dist = path.join(root, 'dist');
const out = path.join(here, 'out');
const fail = (msg) => { console.error(msg); process.exit(1); };
if (!existsSync(path.join(dist, 'index.html'))) fail(`Kein Web-Build in ${dist}: zuerst "npm run build-game".`);

// ---------- Version ----------
const { syncDesktopVersion } = createRequire(import.meta.url)('../tools/desktop-version.cjs');
const { version, changed } = syncDesktopVersion(root);
if (changed) console.log(`electron/package.json auf ${version} gesetzt (wie BUILD in src/version.ts).`);
console.log(`Version ${version}, ${COPYRIGHT}`);

const onMac = process.platform === 'darwin';
const targets = [['win32', 'x64'], ['linux', 'x64'], ...(onMac ? [['darwin', 'universal']] : [])];
if (!onMac) console.log('macOS wird hier nicht gebaut (nur auf einem Mac oder auf GitHub: Actions → "Desktop-App bauen").');

const common = {
  dir: here,
  name: NAME,
  out,
  overwrite: true,
  icon: path.join(here, 'icons', 'icon'), // .ico (Windows), .icns (macOS); Linux nimmt das Fenster-Icon aus main.js
  asar: true,
  appVersion: version,
  buildVersion: version,
  appCopyright: COPYRIGHT,
  win32metadata: {
    CompanyName: COMPANY,
    ProductName: NAME,
    FileDescription: NAME,
    InternalName: NAME,
    OriginalFilename: `${NAME}.exe`,
  },
  appBundleId: 'com.maxitstudios.glowpeggrove',
  appCategoryType: 'public.app-category.games',
  ignore: [/^\/out($|\/)/, /^\/game($|\/)/, /^\/build-game\.js$/, /^\/pack\.mjs$/, /^\/README\.md$/],
  // der Web-Build kommt als game/ zur Hülle, bevor beides zu app.asar gepackt wird
  afterCopy: [({ buildPath }) => cpSync(dist, path.join(buildPath, 'game'), { recursive: true })],
};

const fuses = {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
};

/** Runs a command; stops the whole build if it fails. */
const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} ist fehlgeschlagen.`);
};

for (const [platform, arch] of targets) {
  const [dir] = await packager({ ...common, platform, arch, ...(platform === 'linux' ? { executableName: LINUX_BIN } : {}) });
  if (platform === 'win32') {
    await flipFuses(path.join(dir, `${NAME}.exe`), fuses);
  } else if (platform === 'linux') {
    await flipFuses(path.join(dir, LINUX_BIN), fuses);
    const start = path.join(dir, NAME);
    writeFileSync(start, LINUX_START);
    chmodSync(start, 0o755);
    const tgz = `${dir}.tar.gz`;
    writeFileSync(tgz, gzipSync(tarOf(dir)));
    console.log(`Linux-Archiv: ${tgz}`);
  } else {
    // macOS: nach den Fuses stimmt die Signatur nicht mehr; ohne Signatur startet die App auf Apple Silicon gar nicht.
    // "-" ist eine Ad-hoc-Signatur (ohne Apple-Entwicklerkonto, nicht notarisiert).
    const appDir = path.join(dir, `${NAME}.app`);
    await flipFuses(path.join(appDir, 'Contents', 'MacOS', NAME), fuses);
    run('codesign', ['--force', '--deep', '--sign', '-', appDir]);
    run('codesign', ['--verify', '--deep', '--strict', appDir]);
    const zip = `${dir}.zip`;
    rmSync(zip, { force: true });
    run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', appDir, zip]); // hält Symlinks und Rechte fest
    console.log(`macOS-Archiv: ${zip}`);
  }
  console.log(`Fertig: ${dir}`);
}

/** A tar archive (ustar) of `dir`, under its folder name. Modes are set here, not read from the disk: Windows keeps
 *  no execute bit, and a Linux program without one does not start. */
function tarOf(dir) {
  const isExec = (name) => name === NAME || name === LINUX_BIN || name === 'chrome-sandbox' || name === 'chrome_crashpad_handler' || /\.so(\.\d+)*$/.test(name);
  const mtime = Math.floor(Date.now() / 1000);
  const blocks = [];
  const header = (full, size, mode, type) => {
    let name = full, prefix = '';
    if (Buffer.byteLength(name) > 100) {
      const cut = name.lastIndexOf('/', name.endsWith('/') ? name.length - 2 : name.length - 1);
      prefix = name.slice(0, cut); name = name.slice(cut + 1);
      if (cut < 0 || Buffer.byteLength(name) > 100 || Buffer.byteLength(prefix) > 155) fail(`Pfad zu lang fürs tar-Archiv: ${full}`);
    }
    const h = Buffer.alloc(512);
    const put = (s, at, len) => h.write(s, at, len, 'utf8');
    const oct = (n, len) => n.toString(8).padStart(len - 1, '0') + '\0';
    put(name, 0, 100);
    put(oct(mode, 8), 100, 8);
    put(oct(0, 8), 108, 8); // uid
    put(oct(0, 8), 116, 8); // gid
    put(oct(size, 12), 124, 12);
    put(oct(mtime, 12), 136, 12);
    put(' '.repeat(8), 148, 8); // checksum: counted as spaces, filled in below
    put(type, 156, 1);
    put('ustar\0', 257, 6);
    put('00', 263, 2);
    put(prefix, 345, 155);
    let sum = 0;
    for (const b of h) sum += b;
    put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
    blocks.push(h);
  };
  const walk = (abs, rel) => {
    header(`${rel}/`, 0, 0o755, '5');
    for (const name of readdirSync(abs).sort()) {
      const a = path.join(abs, name), r = `${rel}/${name}`;
      const st = lstatSync(a);
      if (st.isDirectory()) walk(a, r);
      else if (st.isFile()) {
        const data = readFileSync(a);
        header(r, data.length, isExec(name) ? 0o755 : 0o644, '0');
        blocks.push(data);
        if (data.length % 512) blocks.push(Buffer.alloc(512 - (data.length % 512)));
      } else fail(`Unerwartete Datei (kein Ordner, keine normale Datei) im Linux-Build: ${a}`);
    }
  };
  walk(dir, path.basename(dir));
  blocks.push(Buffer.alloc(1024)); // end of archive
  return Buffer.concat(blocks);
}
