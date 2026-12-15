// Which packages of a folder's package.json are not installed as package-lock.json wants them? A node_modules
// folder alone says nothing: after a pull with a new or updated package it is there but incomplete.
// Used by tools/new-build.mjs and electron/build-game.js before they build.
const fs = require('node:fs');
const path = require('node:path');

/**
 * The direct dependencies of `dir` (dependencies and devDependencies) that are missing in node_modules or have
 * another version than package-lock.json names, as "name (why)". Empty: nothing to install. Without a readable
 * package.json or package-lock.json every dependency counts as missing (better one install too many).
 */
function missingPackages(dir) {
  let pkg, lock;
  try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return ['package.json (unlesbar)']; }
  try { lock = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8')); } catch { lock = null; }
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  const out = [];
  for (const name of names) {
    let installed = null;
    try { installed = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', name, 'package.json'), 'utf8')).version; } catch { /* missing */ }
    const wanted = lock?.packages?.[`node_modules/${name}`]?.version ?? null;
    if (!installed) out.push(`${name} (fehlt)`);
    else if (!wanted) out.push(`${name} (nicht in package-lock.json)`);
    else if (installed !== wanted) out.push(`${name} (${installed} statt ${wanted})`);
  }
  return out;
}

module.exports = { missingPackages };
