// Baut die fertigen Programmordner (Windows und Linux, x64) in electron/out/.
//
// 1. Der Web-Build (../dist) kommt mit der Hülle in die eine Archivdatei resources/app.asar (Ordner game/),
//    nicht mehr offen als resources/dist.
// 2. Fuses (Schalter in der Electron-Programmdatei): die App lädt nur aus app.asar; Wege, fremden Code
//    einzuschleusen (ELECTRON_RUN_AS_NODE, NODE_OPTIONS, --inspect), sind abgeschaltet. Die Prüfsumme des
//    Archivs beim Start (EnableEmbeddedAsarIntegrityValidation) ist bewusst aus: unter Linux prüft Electron
//    sie nicht, und unter Windows wurde sie nicht getestet.
//
// Das versteckt die Dateien, es verschlüsselt sie nicht und schützt sie nicht gegen Veränderung: app.asar lässt sich
// mit @electron/asar auspacken.
import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error(`Kein Web-Build in ${dist}: zuerst "npm run build-game".`);
  process.exit(1);
}

const apps = await packager({
  dir: here,
  name: 'Glowpeg Grove',
  platform: ['win32', 'linux'],
  arch: 'x64',
  out: path.join(here, 'out'),
  overwrite: true,
  icon: path.join(here, 'icons', 'icon'),
  asar: true,
  ignore: [/^\/out($|\/)/, /^\/game($|\/)/, /^\/build-game\.js$/, /^\/pack\.mjs$/, /^\/README\.md$/],
  // der Web-Build kommt als game/ zur Hülle, bevor beides zu app.asar gepackt wird
  afterCopy: [({ buildPath }) => cpSync(dist, path.join(buildPath, 'game'), { recursive: true })],
});

for (const dir of apps) {
  const exe = path.join(dir, dir.includes('win32') ? 'Glowpeg Grove.exe' : 'Glowpeg Grove');
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  });
  console.log(`Fuses gesetzt: ${exe}`);
}
