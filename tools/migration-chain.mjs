// Migration chain test for saved data (CLAUDE.md, "Spielstände sind heilig", rule 5).
//
// Test data (Testprofil / Testdaten, never a player's data) is written by the oldest build with its own code
// (save, Daily Challenge, Wildwood Run, replays, settings). Then every published build that brought a new save
// structure or changed what is stored is started on that browser storage, one after the other, as a player would
// meet them: each build's own storage code runs what its main.ts ran at the start. After every step the stored data
// is checked against the test data. Each step's storage is also opened directly in the newest build (a player who
// skipped updates), and a few targeted cases run on top.
//
//   npm run test:saves          (needs the full git history: git fetch --unshallow)
//
// Builds are taken from git into a temporary folder; the newest step is the working tree.

import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');

/** Every published build with a new save structure or new storage behaviour, oldest first (null: the working tree).
 *  A build that changes what is stored is added here once it is published. */
const CHAIN = [
  { rev: '48d71cf~1', what: 'build 97 before the structure change: saves without a version (v1)' },
  { rev: '48d71cf', what: 'build 97: structure 2 (under glowpeg.slots.v1)' },
  { rev: '6efb807', what: 'build 98: structure 2 under glowpeg.slots.v2' },
  { rev: '47afa36', what: 'build 99: keys glowpeg.saves / glowpeg.replays / glowpeg.settings' },
  { rev: '51fc989', what: 'build 124: structure 3 (herotrail, mastery)' },
  { rev: '488010d', what: 'build 125: structure 4 (progress, coins)' },
  { rev: 'fa6b21e', what: 'build 126: structure 5 (stage)' },
  { rev: '17b40af', what: 'build 159: structure 6 (shrine), backups' },
  { rev: '0d9c52f', what: 'build 160: Quick Play copies taken out' },
  { rev: 'a601f82', what: 'build 161: Level instead of Stage in the code' },
  { rev: 'e42567e', what: 'build 203: ball trail chosen in the settings' },
  { rev: 'bbdf6bb', what: 'build 204: ball trail in the save' },
  { rev: 'c1994f4', what: 'build 207: the last build with structure 6' },
  { rev: '551417a', what: 'build 208: structure 7 (masteryWon from 1)' },
  { rev: '912e850', what: 'build 209: structure 8 (mastery from 1)' },
  { rev: '3dec501', what: 'build 225' },
  { rev: '3243b23', what: 'build 233: the last build with structure 8' },
  { rev: '9e84978', what: 'build 266: the last build with structure 9 (Firefly for Mastery I)' },
  { rev: '3038952', what: 'build 268: the last build with structure 10 (Rival Trail stars)' },
  { rev: null, what: 'working tree' },
];

// ---------------- a browser's localStorage ----------------
class MemStorage {
  constructor(entries = []) { this.m = new Map(entries); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
  snapshot() { return [...this.m.entries()]; }
}
globalThis.location = { origin: 'http://localhost', pathname: '/', search: '', hash: '' };

// ---------------- loading a build's modules ----------------
const work = mkdtempSync(join(tmpdir(), 'glowpeg-chain-'));
const servers = new Map();
async function build(rev) {
  const key = rev ?? 'HEAD+';
  if (servers.has(key)) return servers.get(key);
  let dir = ROOT;
  if (rev) {
    dir = join(work, rev.replace(/\W/g, '_'));
    mkdirSync(dir, { recursive: true });
    execSync(`git -C "${ROOT}" archive ${rev} src | tar -x -C "${dir}"`);
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  }
  const server = await createServer({
    root: dir, configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] },
  });
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const m = {
    storage: await load('storage'),
    replay: await load('replay'),
    version: await load('version'),
    daily: await load('daily'),
    wildwood: await load('wildwood'),
    // (ball trails: since build 203)
    trails: existsSync(join(dir, 'src', 'balltrails.ts')) ? await load('balltrails') : null,
    server,
  };
  servers.set(key, m);
  return m;
}

/** What the build's main.ts did with the storage when the page started. */
async function start(m, rev) {
  const S = m.storage, BUILD = m.version.BUILD;
  if (S.loadSaves) {
    const saves = S.loadSaves();
    let active = saves.active;
    if (active >= 0 && !saves.slots[active]) active = -1;
    S.backupSaves?.(BUILD);
    // since structure 10 the start notes the ball trails each profile has unlocked
    if (m.trails?.noteTrails) for (const x of saves.slots) if (x) m.trails.noteTrails(x);
    S.writeSaves({ active, slots: saves.slots });
    S.saveSettings(S.loadSettings());
    await m.replay.initReplays?.();
  } else {
    S.loadSettings();
    const slots = S.loadSlots();
    S.getActiveIndex();
    // builds 97 (structure 2) and 98 wrote the migrated saves back at the start; the one before did not
    if (rev !== '48d71cf~1') S.writeSlots(slots);
  }
}

// ---------------- the test data, written by the oldest build ----------------
const DAY = '2026-11-01';
async function writeTestData(m) {
  const S = m.storage, W = m.wildwood, D = m.daily, R = m.replay;
  // Testprofil A: a save from before Quick Play had records of its own (no `quick`), with a level saved mid-play
  const a = S.newSlot('Testprofil A');
  a.created = 1700000000000;
  delete a.quick;
  Object.assign(a, {
    unlocked: 3, highscores: { 0: 52000, 1: 61000, 2: 48000 }, cleared: { 0: true, 1: true, 2: true }, aced: { 1: true },
    stars: { 0: 2, 1: 3, 2: 1 }, ach: { 'sweep-1': 1700000100000, 'sig-0': 1700000200000 }, challenges: { 'c-first': 1700000300000 },
    inProgress: { levelId: 3, heroId: 'thistle', seed: 4242, score: 1234, ballsLeft: 7, pegs: [], shotIndex: 3, time: 12, mode: 'adventure' },
    endless: { best: 90000, waves: 4 }, duel: { highscores: { 0: 40000 } }, powerTips: { thistle: 1700000400000 },
    coopUnlocked: 1, coopWon: [0], coop: { highscores: { 0: 77000 }, stars: { 0: 2 } }, coopMastery: { 0: 1 },
  });
  Object.assign(a.totals, { runs: 10, wins: 6, pegs: 500, perfect: 50000, shots: 80, heroRuns: { thistle: 10 }, jackpotStages: [1] });
  // Testprofil B: Quick Play records of its own (one level, not in the Hero Trail's figures)
  const b = S.newSlot('Testprofil B');
  b.created = 1700000500000;
  Object.assign(b, { unlocked: 1, highscores: { 0: 40000 }, cleared: { 0: true }, stars: { 0: 1 }, quick: { highscores: { 0: 12345, 4: 30000 }, stars: { 0: 1, 4: 1 } } });
  S.writeSlots([a, null, b]);
  S.setActiveIndex(0);
  S.saveSettings({ ...S.loadSettings(), musicVolume: 0.33 });
  // Daily Challenge and Wildwood Run of profile A (kept outside the save in this build)
  D.recordDaily(a, DAY, 70000, true);
  const book = W.loadWild(a);
  Object.assign(book, { seeds: 12, tree: ['springsong', 'lastlight'], runs: 3, wins: 1, bestFloor: 6, bestScore: 250000, heatWon: 1, heat: 0 });
  const run = W.newRun(book, 'thistle', undefined, 777);
  Object.assign(run, { floor: 4, node: 0, motes: 33, heat: 1 });
  book.run = run;
  W.saveWild(a, book);
  // two replays: a Hero Trail level, and the day's best Daily try (pointed to by a key per profile and day)
  const rep = (mode, lv, at, title) => ({ h: { v: 1, b: 97, mode, lv, hero: 'thistle', seed: 1, mods: {}, name: 'Testprofil A', title, res: { score: 48000, won: true, shots: 9 }, at, dur: 60000 }, m: [[0, 't', 0]] });
  const id1 = await R.keepReplay(rep('adventure', 2, 1700000600000, 'Testlevel'));
  R.saveReplay(id1);
  const id2 = await R.keepReplay(rep('daily', 5, 1700000700000, 'Testdaily'));
  R.saveReplay(id2);
  localStorage.setItem(`glowpeg.nc.dailyrep.Testprofil A|${a.created}.${DAY}`, id2);
}

// ---------------- what is stored, in the words of any build ----------------
const parse = (k) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return undefined; } };
const sortObj = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).sort()) : o);
function facts() {
  const saves = parse('glowpeg.saves');
  const slots = saves ? saves.slots : (parse('glowpeg.slots.v2') ?? parse('glowpeg.slots.v1') ?? []);
  const active = saves ? saves.active : parse('glowpeg.active.v1');
  const ncDaily = parse('glowpeg.nc.daily.v1') ?? {}, ncWild = parse('glowpeg.nc.wild.v1') ?? {};
  const profiles = (slots ?? []).map((s) => {
    if (!s) return null;
    const legacy = s.v === undefined, key = `${s.name}|${s.created}`;
    const t = legacy ? { best: s.highscores, stars: s.stars, cleared: s.cleared, aced: s.aced, unlocked: s.unlocked, inProgress: s.inProgress } : (s.herotrail ?? s.adventure);
    const w = (legacy ? ncWild[key] : s.wild) ?? {}, r = w.run;
    const ip = t.inProgress;
    return {
      name: s.name, created: s.created,
      herotrail: { best: sortObj(t.best), stars: sortObj(t.stars), cleared: sortObj(t.cleared), aced: sortObj(t.aced), unlocked: t.unlocked,
        inProgress: ip ? { level: ip.stageId ?? ip.levelId, mode: ip.mode === 'adventure' ? 'herotrail' : ip.mode, seed: ip.seed, score: ip.score } : null },
      quick: sortObj(legacy ? s.quick?.highscores : s.quick?.best) ?? {},
      achievements: Object.keys(legacy ? s.ach : s.achievements).sort(),
      challenges: Object.keys(s.challenges ?? {}).sort(),
      stats: (({ runs, wins, pegs, perfect, shots }) => ({ runs, wins, pegs, perfect, shots }))(legacy ? s.totals : s.stats),
      endless: s.endless?.best ?? 0, duel: sortObj(legacy ? s.duel?.highscores : s.duel?.best),
      coop: legacy ? { best: sortObj(s.coop?.highscores ?? {}), open: s.coopUnlocked ?? 0, won: s.coopWon ?? [], mastery: sortObj(s.coopMastery ?? {}) }
        : { best: sortObj(s.coop?.best), open: s.coop?.open, won: s.coop?.won, mastery: sortObj(s.coop?.mastery) },
      daily: sortObj((legacy ? ncDaily[key]?.days : s.daily) ?? {}),
      wild: {
        seeds: w.seeds, tree: (w.tree ?? []).map((x) => (x === 'springsong' ? 'shrineblessing' : x === 'lastlight' ? 'forkshot' : x)), runs: w.runs, wins: w.wins,
        bestProgress: w.bestProgress ?? w.bestFloor, bestScore: w.bestScore,
        // the highest Mastery tier won, as its number: until structure 6 stored as an index (0 = Mastery I)
        masteryWon: ((x) => (typeof x !== 'number' ? x : (s.v ?? 0) >= 7 ? x : x + 1))(w.masteryWon ?? w.heatWon),
        // the tier chosen for new runs, as its number: until structure 7 stored as an index (0 = Mastery I, -1 off)
        mastery: ((x) => (typeof x !== 'number' ? x : (s.v ?? 0) >= 8 ? x : x + 1))(w.mastery ?? w.heat),
        run: r ? { progress: r.progress ?? r.floor, node: r.node, coins: r.coins ?? r.motes, seed: r.seed, hero: r.hero,
          mastery: ((x) => (typeof x !== 'number' ? x : (s.v ?? 0) >= 8 ? x : x + 1))(r.mastery ?? r.heat),
          stops: r.map.flat().map((n) => `${n.kind === 'spring' ? 'shrine' : n.kind}:${n.stage ?? n.level}`).join(' ') } : null,
      },
    };
  });
  const repl = parse('glowpeg.replays');
  const list = repl ? repl.list : (parse('glowpeg.nc.replays.v1') ?? []);
  const pointers = new Map();
  for (const [k, v] of localStorage.snapshot()) { const mm = k.match(/^glowpeg\.nc\.dailyrep\.(.+)\.(\d{4}-\d{2}-\d{2})$/); if (mm) pointers.set(v, [mm[1], mm[2]]); }
  const replays = list.map((x) => ({
    mode: x.h.mode === 'adventure' ? 'herotrail' : x.h.mode, level: x.h.stage ?? x.h.lv, saved: x.saved,
    player: x.h.players ? x.h.players[0].name : x.h.name, score: x.h.res.score,
    day: x.h.day ?? pointers.get(x.id)?.[1], by: x.by ?? pointers.get(x.id)?.[0],
  })).sort((p, q) => p.mode.localeCompare(q.mode));
  const settings = parse('glowpeg.settings') ?? parse('glowpeg.settings.v1');
  return { active, profiles, replays, music: settings?.musicVolume };
}

// ---------------- checks ----------------
let failures = 0;
const results = [];
function check(label, cond, detail = '') {
  results.push(`${cond ? '  ok  ' : '  FAIL'} ${label}${detail && !cond ? `\n         ${detail}` : ''}`);
  if (!cond) failures++;
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Quick Play: the records of the profile's own must all stay; others may only be copies of the Hero Trail's. */
function quickOk(p, own) {
  const extra = Object.entries(p.quick).filter(([k]) => !(k in own));
  return Object.entries(own).every(([k, v]) => p.quick[k] === v) && extra.every(([k, v]) => p.herotrail.best[k] === v);
}
function compare(label, want, got, { quickCopies } = {}) {
  check(`${label}: active profile`, got.active === want.active, `${got.active} != ${want.active}`);
  check(`${label}: settings`, got.music === want.music, `${got.music} != ${want.music}`);
  for (const i of [0, 2]) {
    const w = want.profiles[i], g = got.profiles[i];
    if (!g) { check(`${label}: slot ${i} ${w.name}`, false, 'missing'); continue; }
    for (const part of ['name', 'created', 'herotrail', 'achievements', 'challenges', 'stats', 'endless', 'duel', 'coop', 'daily', 'wild']) {
      check(`${label}: ${w.name} ${part}`, eq(w[part], g[part]), `got ${JSON.stringify(g[part])}\n         want ${JSON.stringify(w[part])}`);
    }
    const own = i === 2 ? { 0: 12345, 4: 30000 } : {};
    check(`${label}: ${w.name} Quick Play (own records kept)`, quickOk(g, own), JSON.stringify(g.quick));
    if (quickCopies !== undefined && i === 0) check(`${label}: ${w.name} Quick Play copies of the Hero Trail ${quickCopies ? 'still there' : 'taken out'}`, (Object.keys(g.quick).length > 0) === quickCopies, JSON.stringify(g.quick));
  }
  check(`${label}: slot 1 empty`, got.profiles[1] === null);
  check(`${label}: replays`, eq(want.replays, got.replays), `got ${JSON.stringify(got.replays)}\n         want ${JSON.stringify(want.replays)}`);
}
/** The newest build reads every slot (nothing kept unread) and the stored names are the current ones. */
async function newestReads(label, m, from = null) {
  const raw = parse('glowpeg.saves');
  const ok = raw.slots.map((s, i) => [i, s, s && m.storage.loadSlot(JSON.parse(JSON.stringify(s)))]);
  check(`${label}: every save readable by the newest build`, ok.every(([, s, r]) => !s || !!r));
  check(`${label}: saves stored at structure ${m.storage.SAVE_VERSION}`, raw.slots.every((s) => !s || s.v === m.storage.SAVE_VERSION));
  const txt = localStorage.getItem('glowpeg.saves');
  check(`${label}: no old names left in the saves`, !/"(adventure|floor|bestFloor|motes|heat|heatWon|levelId|level|springsong|lastlight)"|"kind":"spring"/.test(txt));
  // saves under the keys from before build 99 are not copied into the backups: those keys are left as they were
  const oldKeys = from && from.filter(([k]) => /^glowpeg\.(slots\.v[12]|active\.v1|nc\.)/.test(k));
  if (oldKeys?.length) check(`${label}: the keys from before build 99 left as they were`, oldKeys.every(([k, v]) => localStorage.getItem(k) === v));
  else check(`${label}: a backup was kept`, (parse('glowpeg.backups') ?? []).length > 0);
}

// ---------------- the run ----------------
async function main() {
  try { execSync(`git -C "${ROOT}" cat-file -e ${CHAIN[0].rev}`); } catch { console.error('The git history is incomplete: run git fetch --unshallow first.'); process.exit(2); }
  globalThis.localStorage = new MemStorage();
  const first = await build(CHAIN[0].rev);
  await writeTestData(first);
  const want = facts();
  check('test data: Mastery II won (stored as heatWon 1 by the oldest build)', want.profiles[0]?.wild.masteryWon === 2, JSON.stringify(want.profiles[0]?.wild));
  check('test data: Mastery I chosen for new runs (heat 0), the run on Mastery II (heat 1)', want.profiles[0]?.wild.mastery === 1 && want.profiles[0]?.wild.run?.mastery === 2, JSON.stringify(want.profiles[0]?.wild));
  check('test data written by the oldest build', want.profiles[0]?.wild.run && want.replays.length === 2 && want.profiles[0].wild.run.stops.includes('shrine'),
    JSON.stringify(want.profiles[0]?.wild));

  // 1. the chain, step by step
  const snaps = [];
  const newest = await build(null);
  for (const step of CHAIN) {
    const m = await build(step.rev);
    await start(m, step.rev);
    const label = `chain ${step.rev ?? 'working tree'} (${step.what}, BUILD ${m.version.BUILD})`;
    const passed160 = CHAIN.indexOf(step) >= CHAIN.findIndex((x) => x.rev === '0d9c52f');
    compare(label, want, facts(), { quickCopies: CHAIN.indexOf(step) === 0 ? false : !passed160 });
    snaps.push([step, localStorage.snapshot()]);
  }
  await newestReads('chain end', newest);
  // a second start of the newest build changes nothing in the saves
  const before = localStorage.getItem('glowpeg.saves');
  await start(newest, null);
  check('chain end: a second start of the newest build leaves the saves as they were', localStorage.getItem('glowpeg.saves') === before);

  // 2. every step as the starting point, opened directly in the newest build (a player who skipped updates)
  for (const [step, snap] of snaps.slice(0, -1)) {
    globalThis.localStorage = new MemStorage(snap);
    await start(newest, null);
    const label = `skip ${step.rev} -> working tree`;
    // copies of the Hero Trail in Quick Play are taken out when a save of structure 2 to 5 is brought to 6
    const v6 = ['17b40af'].includes(step.rev);
    compare(label, want, facts(), { quickCopies: v6 });
    await newestReads(label, newest, snap);
  }

  // 3. targeted cases on top
  // 3a. a save of the current structure whose Quick Play record equals the Hero Trail's (builds 160 and 161 took it out)
  {
    globalThis.localStorage = new MemStorage();
    const S = newest.storage, s = { ...S.newSlot('Testprofil C'), v: 6 }; // structure 6: what builds 160 and 161 read
    s.herotrail.best = { 0: 50000 }; s.herotrail.stars = { 0: 2 }; s.herotrail.cleared = { 0: true }; s.quick = { best: { 0: 50000 }, stars: { 0: 2 } };
    localStorage.setItem('glowpeg.saves', JSON.stringify({ active: 0, slots: [s, null, null] }));
    for (const rev of ['0d9c52f', 'a601f82']) {
      const keep = localStorage.snapshot();
      await start(await build(rev), rev);
      results.push(`  info build ${rev}: Quick Play record equal to the Hero Trail's ${parse('glowpeg.saves').slots[0].quick.best[0] === undefined ? 'taken out (the bug)' : 'kept'}`);
      globalThis.localStorage = new MemStorage(keep);
    }
    await start(newest, null); await start(newest, null);
    check('v6 save: a Quick Play record equal to the Hero Trail\'s stays (two starts)', parse('glowpeg.saves').slots[0].quick.best[0] === 50000);
    check('v6 save: imported again it stays', S.loadSlot(JSON.parse(JSON.stringify(s))).quick.best[0] === 50000);
  }
  // 3b. a save of a newer structure and a damaged one are kept as they were
  {
    globalThis.localStorage = new MemStorage();
    const S = newest.storage, s = S.newSlot('Testprofil D');
    const future = { ...s, v: S.SAVE_VERSION + 1, extra: { kept: true } }, damaged = { name: 'Testprofil E', v: 'x' };
    localStorage.setItem('glowpeg.saves', JSON.stringify({ active: 1, slots: [s, future, damaged] }));
    await start(newest, null);
    const o = parse('glowpeg.saves');
    check('newer save kept byte for byte', eq(o.slots[1], future));
    check('damaged save kept byte for byte', eq(o.slots[2], damaged));
    check('the newer save stays the active profile', o.active === 1);
  }
  // 3c. backups: the copy with the most progress stays among the five
  {
    const keepBackups = newest.storage.keepBackups;
    const copy = (at, cleared) => ({ at, b: 160, saves: JSON.stringify({ active: 0, slots: [{ v: 6, name: 'T', herotrail: { cleared: Object.fromEntries(Array.from({ length: cleared }, (_, i) => [i, true])) } }] }) });
    const list = [copy(9, 0), copy(8, 0), copy(7, 0), copy(6, 0), copy(5, 0), copy(1, 12)];
    const kept = keepBackups(list, 5);
    check('backups: five kept, the newest among them', kept.length === 5 && kept[0].at === 9);
    check('backups: the copy with the most progress (the oldest here) stays', kept.some((x) => x.at === 1));
    check('backups: room for one keeps the newest', keepBackups(list, 1)[0].at === 9);
    const legacy = { at: 2, b: 98, saves: JSON.stringify([{ name: 'L', unlocked: 2, cleared: { 0: true, 1: true }, ach: { a: 1 }, totals: { runs: 40 } }]) };
    check('backups: progress is read from old structures too', keepBackups([copy(9, 0), copy(8, 0), legacy], 2).some((x) => x.at === 2));
  }

  // 3d. replays with the old rule names (hydra, split, twinBalls, lastSplit), stored by build 171, are rewritten
  //     once at the start (since build 176 straight into `rewards`); one without them and one that cannot be read
  //     stay byte for byte
  {
    globalThis.localStorage = new MemStorage();
    const old = await build('bf3e515'), R = old.replay;
    const head = (at, mods) => ({ v: 2, b: 171, mode: 'wild', stage: 3, seed: 5, mods, players: [{ name: 'Testprofil F', hero: 'lumi', score: 1000 }], title: 'Testlevel', res: { score: 1000, won: false, shots: 2 }, at, dur: 1000 });
    const oldMods = { hydra: true, split: [{ color: 'any', at: 1, balls: 1 }], twinBalls: [{ color: 'green', n: 2 }], lastSplit: true, gravity: 0.9 };
    const idOld = await R.keepReplay({ h: head(1700000800000, oldMods), m: [[0, 't', 0]] });
    R.saveReplay(idOld);
    const idPlain = await R.keepReplay({ h: head(1700000900000, { gravity: 0.9 }), m: [[0, 't', 0]] });
    const raw0 = parse('glowpeg.replays');
    // a third one with old names whose packed replay is damaged
    raw0.list.push({ id: 'broken', h: head(1700001000000, { hydra: true }), d: 'zNotAReplay', saved: true });
    localStorage.setItem('glowpeg.replays', JSON.stringify(raw0));
    const before = parse('glowpeg.replays');
    await start(newest, null);
    const after = parse('glowpeg.replays'), N = newest.replay;
    const get = (id) => after.list.find((x) => x.id === id), was = (id) => before.list.find((x) => x.id === id);
    const want = { gravity: 0.9, rewards: [
      { when: 'lastBall', perLevel: 1, give: 'clones', n: 1, direction: 'mirror', label: 'Last Light!' },
      { when: 'peg', color: 'any', at: 1, give: 'clones', n: 1, direction: 'random', label: 'Hydra!' },
      { when: 'peg', color: 'any', at: 1, give: 'clones', n: 1, direction: 'random', label: 'Hydra!' },
      { when: 'peg', color: 'green', power: 'twinspark', give: 'clones', n: 2, direction: 'random', label: 'Twin Flame!' }] };
    const unpacked = await N.unpackReplay(get(idOld).d);
    check('replays 171 -> now: three replays, none lost', after.list.length === 3);
    check('replays 171 -> now: old names in the header rewritten', eq(get(idOld).h.mods, want), JSON.stringify(get(idOld).h.mods));
    check('replays 171 -> now: old names in the packed replay rewritten', !!unpacked && eq(unpacked.h.mods, want), JSON.stringify(unpacked?.h.mods));
    check('replays 171 -> now: the moves and the rest of the header unchanged', !!unpacked && eq(unpacked.m, [[0, 't', 0]]) && eq({ ...unpacked.h, mods: 0 }, { ...head(1700000800000, 0), mods: 0 }));
    check('replays 171 -> now: saved stays saved', get(idOld).saved === true && get(idPlain).saved === false);
    check('replays 171 -> now: a replay without old names byte for byte', eq(get(idPlain), was(idPlain)));
    check('replays 171 -> now: an unreadable one byte for byte', eq(get('broken'), was('broken')));
    const once = localStorage.getItem('glowpeg.replays');
    await start(newest, null);
    check('replays 171 -> now: a second start changes nothing', localStorage.getItem('glowpeg.replays') === once);
    check('replays 171 -> now: no old names left (but the unreadable one)', after.list.filter((x) => x.id !== 'broken').every((x) => !/"(hydra|split|twinBalls|lastSplit|ballClones|lastLight)"/.test(JSON.stringify(x.h))));
    // step by step: build 175 (09971f0) first rewrites them to ballClones / lastLight, then the working tree to rewards
    {
      globalThis.localStorage = new MemStorage([['glowpeg.replays', JSON.stringify(before)]]);
      await start(await build('09971f0'), '09971f0');
      const m175 = parse('glowpeg.replays').list.find((x) => x.id === idOld).h.mods;
      check('replays 171 -> 175: rewritten to ballClones / lastLight', !!m175.ballClones && m175.lastLight === true);
      await start(newest, null);
      const step = parse('glowpeg.replays'), o = step.list.find((x) => x.id === idOld), u = await N.unpackReplay(o.d);
      check('replays 171 -> 175 -> now: three replays, header and packed replay as rewards', step.list.length === 3 && eq(o.h.mods, want) && !!u && eq(u.h.mods, want), JSON.stringify(o.h.mods));
      check('replays 171 -> 175 -> now: the others byte for byte', eq(step.list.find((x) => x.id === idPlain), was(idPlain)) && eq(step.list.find((x) => x.id === 'broken'), was('broken')));
    }
    // a replay recorded while the rewriting is still going on is kept
    globalThis.localStorage = new MemStorage([['glowpeg.replays', JSON.stringify(before)]]);
    const going = N.initReplays();
    const idNew = await N.keepReplay({ h: head(1700001100000, { gravity: 0.8 }), m: [[0, 't', 0]] });
    await going;
    const mid = parse('glowpeg.replays');
    check('replays 171 -> now: a replay recorded meanwhile is kept, the old one still rewritten', mid.list.length === 4 && mid.list.some((x) => x.id === idNew) && eq(mid.list.find((x) => x.id === idOld).h.mods, want));
  }

  // 3e. build 176: replays stored by build 175 with the fields ballClones, lastLight, bucketCharge, chargePoints,
  //     chargeOnHit, echo, echoPoints and goldCoins are rewritten once into rewards
  {
    globalThis.localStorage = new MemStorage();
    const old = await build('09971f0'), R = old.replay;
    await R.initReplays(); // this build's modules were used above: read the empty storage
    const head = (at, mods) => ({ v: 2, b: 175, mode: 'wild', stage: 3, seed: 7, mods, players: [{ name: 'Testprofil G', hero: 'lumi', score: 1000 }], title: 'Testlevel', res: { score: 1000, won: true, shots: 3 }, at, dur: 1000 });
    const oldMods = { bucketCharge: 2, chargePoints: 3000, chargeOnHit: [{ color: 'orange', n: 1 }], echo: true, echoPoints: 4000, goldCoins: 5, lastLight: true,
      ballClones: [{ color: 'green', n: 3, direction: 'degree', degree: 30, label: 'Twin Flame!', power: 'twinspark' }], scoreMult: 1.2 };
    const id = await R.keepReplay({ h: head(1700002000000, oldMods), m: [[0, 't', 0], [1, 's', 0.5]] });
    R.saveReplay(id);
    const idPlain = await R.keepReplay({ h: head(1700002100000, { scoreMult: 1.2 }), m: [[0, 't', 0]] });
    const before = parse('glowpeg.replays');
    await start(newest, null);
    const after = parse('glowpeg.replays'), N = newest.replay, get = (x) => after.list.find((r) => r.id === x);
    const want = { scoreMult: 1.2, rewards: [
      { when: 'lastBall', perLevel: 1, give: 'clones', n: 1, direction: 'mirror', label: 'Last Light!' },
      { when: 'peg', color: 'green', power: 'twinspark', give: 'clones', n: 3, direction: 'degree', degree: 30, label: 'Twin Flame!' },
      { when: 'peg', color: 'orange', finale: false, give: 'charges', n: 1 },
      { when: 'peg', color: 'green', perLevel: 1, give: 'charges', n: 1, instant: 'points', points: 4000, label: 'Echo: +1 charge' },
      { when: 'bucket', give: 'charges', n: 2, instant: 'points', points: 6000 },
      { when: 'peg', color: 'gold', give: 'coins', n: 5 }] };
    const unpacked = await N.unpackReplay(get(id).d);
    check('replays 175 -> now: two replays, none lost', after.list.length === 2);
    check('replays 175 -> now: header as rewards', eq(get(id).h.mods, want), JSON.stringify(get(id).h.mods));
    check('replays 175 -> now: packed replay as rewards, moves unchanged', !!unpacked && eq(unpacked.h.mods, want) && eq(unpacked.m, [[0, 't', 0], [1, 's', 0.5]]));
    check('replays 175 -> now: saved stays saved, the plain one byte for byte', get(id).saved === true && get(idPlain).saved === false && eq(get(idPlain), before.list.find((r) => r.id === idPlain)));
    const once = localStorage.getItem('glowpeg.replays');
    await start(newest, null);
    check('replays 175 -> now: a second start changes nothing', localStorage.getItem('glowpeg.replays') === once);
    // a replay link from build 175 (its packed replay) comes in with its rules brought up to date
    const keep = localStorage.snapshot();
    globalThis.localStorage = new MemStorage();
    await R.initReplays();
    const idLink = await R.keepReplay({ h: head(1700002200000, { goldCoins: 2 }), m: [[0, 't', 0]] });
    const link = parse('glowpeg.replays').list.find((r) => r.id === idLink).d;
    globalThis.localStorage = new MemStorage(keep);
    await N.initReplays();
    const rep = await N.unpackReplay(link);
    await N.importReplayLink(rep, link);
    const all = parse('glowpeg.replays').list, got = all.find((r) => r.h.at === 1700002200000), gotU = got && await N.unpackReplay(got.d);
    check('replay link from 175: kept with rewards, the others still there', all.length === 3 && !!got && eq(got.h.mods, { rewards: [{ when: 'peg', color: 'gold', give: 'coins', n: 2 }] }) && !!gotU && eq(gotU.h.mods, got.h.mods), JSON.stringify(got?.h.mods));
  }

  // 3f. build 204: the ball trail is kept in the profile's save (SaveSlot.ballTrail, optional, structure 6 stays);
  //     build 203 kept it in the settings, still read for a profile without a choice of its own
  {
    const S = newest.storage, T = await newest.server.ssrLoadModule('/src/balltrails.ts');
    const prof = (name, trail, won) => { const s = S.newSlot(name); s.wild = { masteryWon: won }; if (trail !== undefined) s.ballTrail = trail; return s; };
    // Testprofil H chose Aurora Veil (Mastery III won), I chose nothing (Mastery II won), J chose a trail no build knows yet
    const slots = [prof('Testprofil H', 'aurora', 3), prof('Testprofil I', undefined, 2), prof('Testprofil J', 'nova', 5)];
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 0, slots })], ['glowpeg.settings', JSON.stringify({ musicVolume: 0.4, ballTrail: 'bloom' })]]);
    await start(newest, null);
    let o = parse('glowpeg.saves');
    check('ball trail: kept in the save by the newest build', o.slots[0].ballTrail === 'aurora' && o.slots[2].ballTrail === 'nova' && !('ballTrail' in o.slots[1]));
    check(`ball trail: structure ${S.SAVE_VERSION}`, o.slots.every((x) => x.v === S.SAVE_VERSION));
    check('ball trail: build 203\'s choice in the settings left as it was', parse('glowpeg.settings').ballTrail === 'bloom');
    const L = (i) => S.loadSlot(JSON.parse(JSON.stringify(o.slots[i])));
    check('ball trail: worn from the save, not the settings', T.wornTrail(L(0), 'bloom') === 'aurora');
    check('ball trail: no choice of its own: build 203\'s settings choice (unlocked)', T.wornTrail(L(1), 'bloom') === 'bloom');
    check('ball trail: no choice anywhere: Standard', T.wornTrail(L(1), undefined) === 'standard');
    check('ball trail: an unknown trail: Standard, but kept stored', T.wornTrail(L(2), 'bloom') === 'standard' && L(2).ballTrail === 'nova');
    check('ball trail: a trail not unlocked: Standard', T.wornTrail({ ...L(1), ballTrail: 'aurora' }, undefined) === 'standard' && T.wornTrail({ ...L(0), ballTrail: 'gold' }, undefined) === 'standard');
    check('ball trail: export and import keep it', S.loadSlot(JSON.parse(JSON.stringify(L(0)))).ballTrail === 'aurora');
    // back to build 203 (a player going back a version; it cannot read structure 7 and keeps the saves as they are)
    // and forward again: the field stays
    await start(await build('e42567e'), 'e42567e');
    o = parse('glowpeg.saves');
    check('ball trail: build 203 keeps the save with the field', o.slots[0].ballTrail === 'aurora' && o.slots[2].ballTrail === 'nova');
    await start(newest, null);
    o = parse('glowpeg.saves');
    check('ball trail: now -> 203 -> now keeps it', o.slots[0].ballTrail === 'aurora' && o.slots[2].ballTrail === 'nova' && o.active === 0);
    check('ball trail: unlock count from the save (H: 3, I: 2, J: 5)', T.trailsOf(L(0)).size === 3 && T.trailsOf(L(1)).size === 2 && T.trailsOf(L(2)).size === 5);
  }

  // 3g. build 208 (structure 7): `masteryWon` counts from 1 (Mastery I) instead of 0; brought over once
  {
    const S = newest.storage, T = await newest.server.ssrLoadModule('/src/balltrails.ts'), W = newest.wildwood;
    const v6 = (name, won) => { const x = { ...S.newSlot(name), v: 6 }; x.wild = won === undefined ? { wins: 1 } : { wins: 1, masteryWon: won }; return x; };
    const cases = [['Testprofil M', 0, 1], ['Testprofil N', -1, 0], ['Testprofil O', 4, 5]];
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 2, slots: cases.map(([n, w]) => v6(n, w)) })]]);
    await start(newest, null);
    let o = parse('glowpeg.saves');
    check('masteryWon v6 -> 7: Mastery I (0) is 1, none (-1) is 0, Mastery V (4) is 5', cases.every(([, , want], i) => o.slots[i].wild.masteryWon === want) && o.slots.every((x) => x.v === S.SAVE_VERSION), JSON.stringify(o.slots.map((x) => x.wild)));
    check('masteryWon v6 -> 7: the rest of the book and the active profile unchanged', o.slots.every((x) => x.wild.wins === 1) && o.active === 2);
    const once = localStorage.getItem('glowpeg.saves');
    await start(newest, null); await start(newest, null);
    check('masteryWon v6 -> 7: further starts add nothing', localStorage.getItem('glowpeg.saves') === once);
    check('masteryWon v6 -> 7: a backup of the v6 saves was kept', (parse('glowpeg.backups') ?? []).some((b) => /"masteryWon":-1/.test(b.saves)));
    const M = S.loadSlot(JSON.parse(JSON.stringify(o.slots[0]))), O = S.loadSlot(JSON.parse(JSON.stringify(o.slots[2])));
    check('masteryWon 1 (Mastery I won): one ball trail by reward and one kept, Mastery II open, Mastery III not', T.trailsOf(M).size === 2 && W.masteryOpen(W.loadWild(M), 1) && !W.masteryOpen(W.loadWild(M), 2));
    check('masteryWon 5 (Mastery V won): all five Mastery trails and Firefly', T.trailsOf(O).size === 6);
    check('masteryWon 0: no ball trail, Mastery I open after a win', T.trailsOf(S.loadSlot(JSON.parse(JSON.stringify(o.slots[1])))).size === 0 && W.masteryOpen(W.loadWild(S.loadSlot(JSON.parse(JSON.stringify(o.slots[1])))), 0));
    // without the field, or with something that is not a number: left as it is
    const odd = { ...v6('Testprofil P'), wild: { wins: 1, masteryWon: 'x' } };
    check('masteryWon v6 -> 7: missing stays missing, not a number stays as it is', !('masteryWon' in S.loadSlot(v6('Testprofil Q')).wild) && S.loadSlot(odd).wild.masteryWon === 'x');
    // an exported file: structure 6 is brought over, structure 7 is taken as it is
    check('masteryWon: import of a v6 file +1, of a v7 file unchanged', S.loadSlot(JSON.parse(JSON.stringify(v6('Testprofil R', 2)))).wild.masteryWon === 3 && S.loadSlot(JSON.parse(JSON.stringify({ ...v6('Testprofil S', 2), v: 7 }))).wild.masteryWon === 2);
    // build 207 (structure 6) -> now -> back to 207 (keeps the structure-7 saves as they are) -> now
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 0, slots: [v6('Testprofil T', 2), null, null] })]]);
    const b207 = await build('c1994f4');
    await start(b207, 'c1994f4');
    check('masteryWon 207: stays 2 (structure 6)', parse('glowpeg.saves').slots[0].wild.masteryWon === 2);
    await start(newest, null);
    const now = localStorage.getItem('glowpeg.saves');
    check('masteryWon 207 -> now: 3', parse('glowpeg.saves').slots[0].wild.masteryWon === 3);
    await start(b207, 'c1994f4');
    check('masteryWon now -> 207: the structure-7 save kept byte for byte, still active', JSON.stringify(parse('glowpeg.saves').slots[0]) === JSON.stringify(JSON.parse(now).slots[0]) && parse('glowpeg.saves').active === 0);
    await start(newest, null);
    check('masteryWon now -> 207 -> now: still 3', parse('glowpeg.saves').slots[0].wild.masteryWon === 3);
  }

  // 3h. build 209 (structure 8): the tier chosen for new runs and a run's tier count from 1 (Mastery I), 0 off
  {
    const S = newest.storage, W = newest.wildwood;
    const v7 = (name, wild) => ({ ...S.newSlot(name), v: 7, wild });
    const run = (m) => ({ ...(m === undefined ? {} : { mastery: m }), relics: [], map: [], progress: 2, coins: 5 });
    const slots = [
      v7('Testprofil U', { wins: 2, masteryWon: 3, mastery: 2, run: run(1), coopRun: { id: 'x', partner: 'P', ok: [], run: run(4) } }),
      v7('Testprofil V', { wins: 1, masteryWon: 1, mastery: -1, run: run(-1) }),
      v7('Testprofil W', { wins: 0, run: run(undefined) }),
    ];
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 1, slots })]]);
    await start(newest, null);
    let o = parse('glowpeg.saves');
    const [u, v, x] = o.slots.map((q) => q.wild);
    check('mastery v7 -> 8: book 2 -> 3, run 1 -> 2, co-op run 4 -> 5', u.mastery === 3 && u.run.mastery === 2 && u.coopRun.run.mastery === 5, JSON.stringify(u));
    check('mastery v7 -> 8: off (-1) -> 0 in book and run', v.mastery === 0 && v.run.mastery === 0, JSON.stringify(v));
    check('mastery v7 -> 8: missing stays missing', !('mastery' in x) && !('mastery' in x.run), JSON.stringify(x));
    check('mastery v7 -> 8: masteryWon, the rest of the book and the active profile unchanged', u.masteryWon === 3 && v.masteryWon === 1 && u.wins === 2 && u.run.coins === 5 && u.coopRun.id === 'x' && o.active === 1 && o.slots.every((q) => q.v === S.SAVE_VERSION));
    const once = localStorage.getItem('glowpeg.saves');
    await start(newest, null); await start(newest, null);
    check('mastery v7 -> 8: further starts add nothing', localStorage.getItem('glowpeg.saves') === once);
    check('mastery v7 -> 8: a backup of the v7 saves was kept', (parse('glowpeg.backups') ?? []).some((b) => /"v":7/.test(b.saves)));
    // what the game makes of it
    check('tierIndex: 3 is Mastery III (index 2), 0 and none off', W.tierIndex(3) === 2 && W.tierIndex(0) === -1 && W.tierIndex(undefined) === -1 && W.tierIndex(-1) === -1);
    const U = S.loadSlot(JSON.parse(JSON.stringify(o.slots[0]))), bookU = W.loadWild(U);
    const nr = W.newRun(bookU, 'thistle', undefined, 99);
    check('a new run from the migrated book is on Mastery III (stored 3)', nr.mastery === 3);
    const nr0 = W.newRun(W.loadWild(S.loadSlot(JSON.parse(JSON.stringify(o.slots[1])))), 'thistle', undefined, 99);
    check('a new run with mastery off is stored 0', nr0.mastery === 0);
    check('Seeds of Light: a run on Mastery II (stored 2) gets its +50 %', W.seedsFor({ ...run(2), stages: 4, elites: 0, progress: 4 }, true) === Math.round(18 * 1.5) && W.seedsFor({ ...run(0), stages: 4, elites: 0, progress: 4 }, true) === 18);
    // exported files: structure 7 is brought over (+1), structure 8 taken as it is; a v6 file goes through both steps
    check('mastery: import of a v7 file +1, of a v8 file unchanged', S.loadSlot(JSON.parse(JSON.stringify(v7('Testprofil X', { mastery: 1 })))).wild.mastery === 2 && S.loadSlot(JSON.parse(JSON.stringify({ ...v7('Testprofil Y', { mastery: 1 }), v: 8 }))).wild.mastery === 1);
    const six = S.loadSlot(JSON.parse(JSON.stringify({ ...v7('Testprofil Z', { mastery: 0, masteryWon: 0, run: run(0) }), v: 6 })));
    check('mastery: a v6 file: masteryWon and mastery each +1 once', six.v === S.SAVE_VERSION && six.wild.masteryWon === 1 && six.wild.mastery === 1 && six.wild.run.mastery === 1, JSON.stringify(six.wild));
    // build 208 (structure 7) -> now -> back to 208 (keeps the structure-8 saves as they are) -> now
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 0, slots: [v7('Testprofil U', { wins: 2, masteryWon: 3, mastery: 2, run: run(1) }), null, null] })]]);
    const b208 = await build('551417a');
    await start(b208, '551417a');
    check('mastery 208: stays 2 (structure 7)', parse('glowpeg.saves').slots[0].wild.mastery === 2);
    await start(newest, null);
    const now = localStorage.getItem('glowpeg.saves');
    check('mastery 208 -> now: 3, run 2', parse('glowpeg.saves').slots[0].wild.mastery === 3 && parse('glowpeg.saves').slots[0].wild.run.mastery === 2);
    await start(b208, '551417a');
    check('mastery now -> 208: the structure-8 save kept byte for byte, still active', JSON.stringify(parse('glowpeg.saves').slots[0]) === JSON.stringify(JSON.parse(now).slots[0]) && parse('glowpeg.saves').active === 0);
    await start(newest, null);
    check('mastery now -> 208 -> now: still 3', parse('glowpeg.saves').slots[0].wild.mastery === 3 && parse('glowpeg.saves').slots[0].wild.run.mastery === 2);
  }

  // 3i. build 234 (structure 9): the skill Last Light is Fork Shot, its id 'lastlight' is 'forkshot' in the Skill Tree,
  // the run and the Wildwood co-op run; brought over once
  {
    const S = newest.storage, W = newest.wildwood;
    const v8 = (name, wild) => ({ ...S.newSlot(name), v: 8, wild });
    const run = (skills) => ({ ...(skills ? { skills } : {}), relics: [], map: [], progress: 3, coins: 7, mastery: 2 });
    const slots = [
      v8('Testprofil AA', { seeds: 9, wins: 2, mastery: 2, masteryWon: 2, tree: ['pockets1', 'lastlight', 'reroll1'], run: run(['pockets1', 'lastlight']), coopRun: { id: 'y', partner: 'P', ok: [true], run: run(['lastlight']) } }),
      v8('Testprofil AB', { seeds: 3, wins: 0, tree: ['pockets1', 'unknownskill'], run: run(undefined) }),
      v8('Testprofil AC', { seeds: 1, tree: 'x' }),
    ];
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 2, slots })]]);
    await start(newest, null);
    let o = parse('glowpeg.saves');
    const [aa, ab, ac] = o.slots.map((q) => q.wild);
    check('forkshot v8 -> 9: Skill Tree, run and co-op run', eq(aa.tree, ['pockets1', 'forkshot', 'reroll1']) && eq(aa.run.skills, ['pockets1', 'forkshot']) && eq(aa.coopRun.run.skills, ['forkshot']), JSON.stringify(aa));
    check('forkshot v8 -> 9: the rest of the book and the run unchanged', aa.seeds === 9 && aa.wins === 2 && aa.mastery === 2 && aa.masteryWon === 2 && aa.run.coins === 7 && aa.run.progress === 3 && aa.run.mastery === 2 && aa.coopRun.id === 'y' && eq(aa.coopRun.ok, [true]));
    check('forkshot v8 -> 9: other ids, unknown ids and a run without skills left as they were', eq(ab.tree, ['pockets1', 'unknownskill']) && !('skills' in ab.run) && ab.seeds === 3, JSON.stringify(ab));
    check('forkshot v8 -> 9: a tree that is not a list left as it is', ac.tree === 'x' && ac.seeds === 1);
    check('forkshot v8 -> 9: current structure, the active profile unchanged', o.slots.every((q) => q.v === S.SAVE_VERSION) && o.active === 2);
    const once = localStorage.getItem('glowpeg.saves');
    await start(newest, null); await start(newest, null);
    check('forkshot v8 -> 9: further starts change nothing', localStorage.getItem('glowpeg.saves') === once);
    check('forkshot v8 -> 9: a backup of the v8 saves was kept', (parse('glowpeg.backups') ?? []).some((b) => /"lastlight"/.test(b.saves) && /"v":8/.test(b.saves)));
    // what the game makes of it: the skill counts in a new run and in the run under way
    const A = S.loadSlot(JSON.parse(JSON.stringify(o.slots[0]))), bookA = W.loadWild(A);
    check('forkshot: the skill is known and lit in the book', !!W.skillById('forkshot') && W.hasSkill(bookA, 'forkshot') && !W.skillById('lastlight'));
    const nr = W.newRun(bookA, 'thistle', undefined, 99);
    check('forkshot: a new run from the migrated book carries it', nr.skills.includes('forkshot'));
    // exported files: structure 8 brought over, structure 9 taken as it is; a v7 file goes through every later step
    check('forkshot: import of a v8 file renamed, of a v9 file unchanged', eq(S.loadSlot(JSON.parse(JSON.stringify(v8('Testprofil AD', { tree: ['lastlight'] })))).wild.tree, ['forkshot'])
      && eq(S.loadSlot(JSON.parse(JSON.stringify({ ...v8('Testprofil AE', { tree: ['lastlight'] }), v: 9 }))).wild.tree, ['lastlight']));
    const seven = S.loadSlot(JSON.parse(JSON.stringify({ ...v8('Testprofil AF', { mastery: 1, masteryWon: 1, tree: ['lastlight'], run: run(['lastlight']) }), v: 7 })));
    check('forkshot: a v7 file: mastery +1 once, masteryWon kept, renamed', seven.v === S.SAVE_VERSION && seven.wild.mastery === 2 && seven.wild.masteryWon === 1 && eq(seven.wild.tree, ['forkshot']) && eq(seven.wild.run.skills, ['forkshot']), JSON.stringify(seven.wild));
    // build 233 (structure 8) -> now -> back to 233 (keeps the structure-9 save byte for byte, unread) -> now
    globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active: 0, slots: [v8('Testprofil AA', { seeds: 9, wins: 2, tree: ['pockets1', 'lastlight'], run: run(['lastlight']) }), null, null] })]]);
    const b233 = await build('3243b23');
    await start(b233, '3243b23');
    check('forkshot 233: stays lastlight (structure 8)', eq(parse('glowpeg.saves').slots[0].wild.tree, ['pockets1', 'lastlight']));
    await start(newest, null);
    const now = localStorage.getItem('glowpeg.saves');
    check('forkshot 233 -> now: forkshot in the tree and the run', eq(parse('glowpeg.saves').slots[0].wild.tree, ['pockets1', 'forkshot']) && eq(parse('glowpeg.saves').slots[0].wild.run.skills, ['forkshot']));
    await start(b233, '3243b23');
    check('forkshot now -> 233: the structure-9 save kept byte for byte, still active', JSON.stringify(parse('glowpeg.saves').slots[0]) === JSON.stringify(JSON.parse(now).slots[0]) && parse('glowpeg.saves').active === 0);
    await start(newest, null);
    check('forkshot now -> 233 -> now: still forkshot', eq(parse('glowpeg.saves').slots[0].wild.tree, ['pockets1', 'forkshot']));
  }
  // 3j. replays recorded with Last Light: stored as they are, shown as Fork Shot when played back
  {
    const R = newest.replay;
    const old = { rewards: [{ when: 'lastBall', perLevel: 1, give: 'clones', n: 1, direction: 'mirror', label: 'Last Light!' }, { when: 'peg', color: 'gold', give: 'coins', n: 2 }] };
    const shown = R.shownMods(old);
    check('replay rules: "Last Light!" shown as "Fork Shot!", the rule itself and the others unchanged', shown.rewards[0].label === 'Fork Shot!' && eq({ ...shown.rewards[0], label: 0 }, { ...old.rewards[0], label: 0 }) && eq(shown.rewards[1], old.rewards[1]));
    check('replay rules: the stored rules are not changed', old.rewards[0].label === 'Last Light!');
    check('replay rules: rules without it returned as they are', R.shownMods({ gravity: 1 }).gravity === 1 && R.shownMods({}) !== undefined);
  }

  // 3k. build 267 (structure 10): the save lists the ball trails unlocked (`trails`); what a profile had by the old rule
  // (Mastery I to V: Firefly, Blossom Drift, Aurora Veil, Sungold, Starlight Comet) is brought over once
  {
    const S = newest.storage, T = newest.trails, OLD = ['firefly', 'bloom', 'aurora', 'gold', 'star'], b266 = await build('9e84978');
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const v9 = (name, won, ballTrail) => { const s = { ...S.newSlot(name), v: 9 }; delete s.trails; if (won !== undefined) s.wild = { wins: 1, seeds: 4, masteryWon: won }; if (ballTrail) s.ballTrail = ballTrail; return s; };
    const store = (slots, active = 0, settings) => { globalThis.localStorage = new MemStorage([['glowpeg.saves', JSON.stringify({ active, slots })], ...(settings ? [['glowpeg.settings', JSON.stringify(settings)]] : [])]); };
    const slotsNow = () => parse('glowpeg.saves').slots;
    // every Mastery tier, each trail build 266 let the profile wear: the same is worn after the update
    let had = 0, kept = 0, worn = 0;
    for (let won = 0; won <= 5; won++) for (const t of [undefined, ...OLD]) {
      const before = clone(v9('Testprofil BA', won, t)), open = b266.trails.trailsOpen(b266.storage.loadSlot(clone(before))), wore = b266.trails.wornTrail(b266.storage.loadSlot(clone(before)));
      store([before, null, null]);
      await start(b266, '9e84978'); await start(newest, null);
      const s = S.loadSlot(clone(slotsNow()[0])), mine = T.trailsOf(s);
      had++; if (OLD.slice(0, open).every((x) => mine.has(x) && s.trails.includes(x))) kept++;
      if (wore === 'standard' || T.wornTrail(s) === wore) worn++;
    }
    check(`trails 266 -> now: every trail build 266 had unlocked is still there and listed in the save (${had} cases: no Mastery to V, each choice)`, kept === had, `${kept}/${had}`);
    check('trails 266 -> now: the trail worn in build 266 is still worn (same cases)', worn === had, `${worn}/${had}`);
    // the case of the swap: Mastery I won, Firefly worn, Hero Trail not complete; the other profile chose in build 203's settings
    store([v9('Testprofil BB', 1, 'firefly'), v9('Testprofil BC', 1), v9('Testprofil BD', undefined)], 1, { ballTrail: 'firefly' });
    await start(newest, null);
    let [bb, bc, bd] = slotsNow().map((x) => S.loadSlot(clone(x)));
    check('trails: Mastery I with Firefly: keeps Firefly, wears it, gets Evergreen Vine as well', T.wornTrail(bb) === 'firefly' && eq([...T.trailsOf(bb)].sort(), ['firefly', 'vine']) && bb.ballTrail === 'firefly');
    check('trails: Firefly chosen only in build 203\'s settings: still worn', T.wornTrail(bc, 'firefly') === 'firefly' && !('ballTrail' in bc));
    check('trails: no Mastery won: no trail, an empty list', eq(bd.trails, []) && T.trailsOf(bd).size === 0 && T.wornTrail(bd, 'firefly') === 'standard');
    check('trails: the current structure, the active profile and the rest of the book unchanged', slotsNow().every((x) => x.v === S.SAVE_VERSION) && parse('glowpeg.saves').active === 1 && bb.wild.masteryWon === 1 && bb.wild.seeds === 4 && bb.wild.wins === 1);
    check('trails: a backup of the structure-9 saves was kept', (parse('glowpeg.backups') ?? []).some((b) => /"v":9/.test(b.saves) && /Testprofil BB/.test(b.saves)));
    const once = localStorage.getItem('glowpeg.saves');
    await start(newest, null); await start(newest, null);
    check('trails: further starts change nothing', localStorage.getItem('glowpeg.saves') === once);
    // a player going back to 266 and forward again: the save is kept byte for byte, the list with it
    await start(b266, '9e84978');
    check('trails now -> 266: the structure-10 saves kept byte for byte, still active', eq(slotsNow(), JSON.parse(once).slots) && parse('glowpeg.saves').active === 1);
    await start(newest, null);
    check('trails now -> 266 -> now: unchanged', eq(slotsNow(), JSON.parse(once).slots));
    // Sungold was Mastery III's until build 207: a structure-6 save with III won keeps it next to Aurora Veil
    const six = { ...v9('Testprofil BE', 2, 'gold'), v: 6 }, sixS = S.loadSlot(clone(six));
    check('trails: a v6 save with Mastery III (index 2) keeps Sungold and Aurora Veil, Sungold worn', ['firefly', 'bloom', 'aurora', 'gold'].every((x) => sixS.trails.includes(x)) && !sixS.trails.includes('star') && T.wornTrail(sixS) === 'gold');
    // ... also step by step through every build since
    store([clone(six), null, null]);
    for (const rev of ['c1994f4', '551417a', '912e850', '3dec501', '3243b23', '9e84978', null]) await start(await build(rev), rev);
    const step = S.loadSlot(clone(slotsNow()[0]));
    check('trails: Sungold chosen in build 207 (Mastery III), step by step to now: unlocked and worn again', step.ballTrail === 'gold' && step.wild.masteryWon === 3 && T.wornTrail(step) === 'gold' && eq([...step.trails].sort(), ['aurora', 'bloom', 'firefly', 'gold', 'vine']), JSON.stringify(step.trails));
    // odd data: nothing is lost, nothing breaks
    const odd = S.loadSlot({ ...v9('Testprofil BF', 'x', 'nova'), trails: undefined }), odd2 = S.loadSlot({ ...S.newSlot('Testprofil BG'), trails: ['nova', 'vine', 'vine'] });
    T.noteTrails(odd2);
    check('trails: a masteryWon that is no number: no trail, the unknown choice stays stored', eq(odd.trails, []) && odd.ballTrail === 'nova' && T.wornTrail(odd) === 'standard');
    check('trails: an unknown id in the list stays stored, is not offered', odd2.trails.includes('nova') && eq([...T.trailsOf(odd2)], ['vine']));
    check('trails: import of a v9 file brought over, of a v10 file unchanged', eq(S.loadSlot(clone(v9('Testprofil BH', 2))).trails, ['firefly', 'bloom']) && eq(S.loadSlot(clone({ ...S.newSlot('Testprofil BI'), wild: { masteryWon: 2 }, trails: ['raven'] })).trails, ['raven']));
    // rewards: all Hero Trail levels cleared unlock Firefly, one missing does not; a Mastery win and what is announced
    const n = 20, hero = S.newSlot('Testprofil BJ'); for (let i = 0; i < n; i++) hero.herotrail.cleared[i] = true;
    const less = clone(hero); delete less.herotrail.cleared[7];
    check('trails: the Hero Trail complete unlocks Firefly, 19 of 20 levels do not', T.trailsOf(hero).has('firefly') && !T.trailsOf(less).has('firefly'));
    const before = T.trailsOf(less); less.herotrail.cleared[7] = true;
    check('trails: the last level\'s results announce Firefly once', /Firefly/.test(T.newTrailsHTML(before, less)) && T.newTrailsHTML(T.trailsOf(less), less) === '');
    // dealt out anew in a later build: what the list holds stays, a trail without a reward too
    const later = clone(S.newSlot('Testprofil BK')); later.trails = ['raven', 'firefly']; later.ballTrail = 'raven';
    check('trails: a listed trail stays unlocked, worn and offered without its reward', T.wornTrail(later) === 'raven' && T.trailChoices(later).some((c) => c.trail.id === 'raven' && c.open) && T.trailChoices(later).some((c) => c.trail.id === 'firefly' && c.open));
{
      // 3h. build 267, structure 10 too: the Rival Trail's stars (SaveSlot.rivals) and a Wildwood run's match and ambush
      const RT = await newest.server.ssrLoadModule('/src/rivaltrail.ts'), all = RT.STATIONS.map((x) => x.hero), stars = Object.fromEntries(all.map((x, k) => [x, 1 + (k % 3)]));
      check('rivals: a structure-9 save comes in with none beaten, nothing else lost', eq(S.loadSlot(v9('Testprofil BM', 2, 'bloom')).rivals, { stars: {}, mastery: {} }) && T.wornTrail(S.loadSlot(v9('Testprofil BM', 2, 'bloom'))) === 'bloom');
      const ten = S.newSlot('Testprofil BN'); ten.rivals.stars = { ...stars }; delete ten.rivals.stars.nyx;
      const W2 = newest.wildwood, book = W2.loadWild(ten); book.run = W2.newRun(book, 'thistle', undefined, 4711);
      Object.assign(book.run, { match: { hero: 'nyx', strength: 2, level: 6, lost: true }, ambush: '2:0>1', trail: { f: 3, i: 1 }, relics: ['acorns'] }); ten.wild = book;
      const older = S.newSlot('Testprofil BO'), oldBook = W2.loadWild(older); oldBook.run = W2.newRun(oldBook, 'lumi', undefined, 4712, false); older.wild = oldBook;
      store([clone(ten), clone(older), null]);
      await start(newest, null); await start(newest, null);
      const [a, b] = slotsNow();
      check('rivals: ten beaten, stored and read again after two starts', eq(a.rivals, ten.rivals) && RT.STATIONS.filter((x) => RT.rivalStars(S.loadSlot(clone(a)), x.hero)).length === 10 && !T.trailsOf(S.loadSlot(clone(a))).has('banner'));
      check('rivals: a run with a lost match, an ambush and its rivals on the map stays as it was', eq(a.wild.run, JSON.parse(JSON.stringify(ten.wild.run))) && a.wild.run.map.flat().flatMap((n) => n.ways ?? []).filter((x) => x.kind === 'rival').length === 3);
      check('rivals: a run without rivals on its map stays as it was', eq(b.wild.run, JSON.parse(JSON.stringify(older.wild.run))) && !JSON.stringify(b.wild.run.map).includes('rival'));
      const eleven = S.loadSlot(clone(a)), had = T.trailsOf(eleven); eleven.rivals.stars.nyx = 1;
      check('rivals: the eleventh unlocks Champion\'s Banner, announced once', RT.allRivalsBeaten(eleven) && T.trailsOf(eleven).has('banner') && /Champion/.test(T.newTrailsHTML(had, eleven)) && T.newTrailsHTML(T.trailsOf(eleven), eleven) === '');
      const weird = S.loadSlot({ ...clone(ten), rivals: { stars: { nyx: 'x', lumi: 9, nova: 2 }, extra: 1 } }), none = S.loadSlot({ ...clone(ten), rivals: 5 });
      check('rivals: odd values: read as not beaten or 3 stars at most, unknown ones stay stored', RT.rivalStars(weird, 'nyx') === 0 && RT.rivalStars(weird, 'lumi') === 3 && weird.rivals.stars.nova === 2 && weird.rivals.extra === 1 && eq(none.rivals.stars, {}));
      check('rivals: stars of a match', RT.matchStars([[5, 6], [3, 1]]) === 1 && RT.matchStars([[5, 4], [3, 1]]) === 2 && RT.matchStars([[9, 5], [3, 1]]) === 3 && RT.matchStars([[5, 5], [3, 3]]) === 0 && RT.matchStars([[1, 9], [2, 1]]) === 0);
      check('rivals: stars of a match on Mastery I: both rounds and 1.25 times the points', RT.matchStars([[6, 5], [4, 3]], 1) === 3 && RT.matchStars([[6, 5], [3, 2.9]], 1) === 2 && RT.matchStars([[4, 5], [20, 3]], 1) === 1);
      // 3l. build 269 (structure 11): the highest mastery tier won with three stars against each rival (`rivals.mastery`)
      const v10 = { ...clone(ten), v: 10, name: 'Testprofil BP', trails: ['firefly'], ballTrail: 'firefly' }; delete v10.rivals.mastery;
      store([clone(v10), null, null]); await start(newest, null);
      const c1 = slotsNow()[0], { v: _v, updated: _u, rivals: r1, ...rest1 } = c1, { v: _w, updated: _x, rivals: r0, ...rest0 } = v10;
      check('rival mastery v10 -> 11: stars kept, an empty list added, all else unchanged', c1.v === S.SAVE_VERSION && eq(r1, { stars: r0.stars, mastery: {} }) && eq({ ...rest1, trails: 0 }, { ...rest0, trails: 0 }) && rest1.trails.includes('firefly'));
      check('rival mastery: a backup of the structure-10 saves was kept', (parse('glowpeg.backups') ?? []).some((q) => /"v":10/.test(q.saves) && /Testprofil BP/.test(q.saves)));
      const p1 = S.loadSlot(clone(c1)), three = all.find((x) => r0.stars[x] === 3), one = all.find((x) => r0.stars[x] === 1);
      check('rival mastery: three stars (of any build) open Mastery I, one star none, a tier stored by build 269 the next', RT.rivalMasteryOpen(p1, three) === 1 && RT.rivalMasteryOpen(p1, one) === 0 && RT.rivalMasteryOpen({ rivals: { stars: { [one]: 3 }, mastery: { [one]: 0 } } }, one) === 1 && RT.rivalMasteryOpen({ rivals: { stars: { [one]: 3 }, mastery: { [one]: 1 } } }, one) === 2);
      check('rivals: a wayside match saved by build 267 or 268 gets a strength of today', eq([0, 1, 2, 3, 4, 'x'].map(W2.readStrength), [0, 0, 0, 1, 2, 0]) && eq([0, 1, 2].map((q) => W2.readStrength(W2.storeStrength(q))), [0, 1, 2]));
      p1.rivals.mastery[three] = 2; p1.rivals.mastery.nova = 1; store([clone(p1), null, null]); await start(newest, null); await start(newest, null);
      const p2 = S.loadSlot(clone(slotsNow()[0]));
      check('rival mastery: stored and read again after two starts, an unknown rival stays', eq(p2.rivals.mastery, { [three]: 2, nova: 1 }) && RT.rivalMasteryOpen(p2, three) === 3);
      check('rival mastery: odd values are read as none', RT.rivalMasteryDone(S.loadSlot({ ...clone(p2), rivals: { stars: {}, mastery: { nyx: 'x' } } }), 'nyx') === -1 && eq(S.loadSlot({ ...clone(p2), rivals: { stars: {}, mastery: 7 } }).rivals.mastery, {}));
    }
    // Restore: from the backups of build 266
    store([v9('Testprofil BL', 3, 'aurora'), null, null]);
    await start(newest, null);
    const back = S.loadSlot(JSON.parse(parse('glowpeg.backups')[0].saves).slots[0]);
    check('trails: a profile restored from the structure-9 backup has its trails', T.wornTrail(back) === 'aurora' && eq(back.trails, ['firefly', 'bloom', 'aurora']));
  }

  for (const m of servers.values()) await m.server.close();
  rmSync(work, { recursive: true, force: true });
  console.log(results.join('\n'));
  const n = results.filter((r) => /^\s+(ok|FAIL)/.test(r)).length;
  console.log(`\n${n - failures} of ${n} checks passed${failures ? `, ${failures} FAILED` : ''} (Testdaten: Testprofil A to BO).`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); rmSync(work, { recursive: true, force: true }); process.exit(1); });
