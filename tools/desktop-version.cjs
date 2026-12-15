// The desktop app's version follows the game's: BUILD in src/version.ts (e.g. 190) is "190.0.0" in
// electron/package.json and package-lock.json (npm needs three numbers) and so in the app's details (Windows file
// version 190.0.0.0, macOS bundle version). Used by tools/new-build.mjs (with every new build) and electron/pack.mjs
// (before packing), so the two never part.
const fs = require('node:fs');
const path = require('node:path');

/** BUILD from src/version.ts; throws if the line is missing. */
function readBuild(root) {
  const m = fs.readFileSync(path.join(root, 'src', 'version.ts'), 'utf8').match(/export const BUILD = (\d+);/);
  if (!m) throw new Error('in src/version.ts steht keine Zeile "export const BUILD = <Zahl>;"');
  return Number(m[1]);
}

/** Sets electron/package.json and package-lock.json to "<BUILD>.0.0". Returns the version and whether a file changed. */
function syncDesktopVersion(root) {
  const version = `${readBuild(root)}.0.0`;
  let changed = false;
  const edit = (file, apply) => {
    const p = path.join(root, 'electron', file);
    const text = fs.readFileSync(p, 'utf8');
    const json = JSON.parse(text);
    apply(json);
    const next = JSON.stringify(json, null, 2) + '\n';
    if (next !== text) { fs.writeFileSync(p, next); changed = true; }
  };
  edit('package.json', (j) => { j.version = version; });
  edit('package-lock.json', (j) => { j.version = version; if (j.packages?.['']) j.packages[''].version = version; });
  return { version, changed };
}

module.exports = { readBuild, syncDesktopVersion };
