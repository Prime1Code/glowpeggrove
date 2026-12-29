import { STATIONS, trailBalls, trailShots, WHEEL_RULES } from '../src/rivaltrail';
import { RELICS, runMods, curseField, fieldSources } from '../src/wildwood';
import { addFieldPart } from '../src/game/mods';
import { Game } from '../src/game/Game';
import { LEVELS } from '../src/levels';
import { coopLevel, COOP_LEVELS } from '../src/bosses';
import { mulberry32, type GameEvents } from '../src/game/rules';
import { HEROES } from '../src/heroes';
import { think, play, tasteOf, NEUTRAL, RIVAL_STYLES, type Taste, type Worth } from '../src/rivals';
const ev = new Proxy({}, { get: () => () => {} }) as unknown as GameEvents;
const KEYS = ['shots', 'orange', 'longShots', 'bankShots', 'rushes', 'whirls', 'purple', 'greens', 'pegsHit', 'bucket', 'freeBalls'] as const;
export let exact = 0, plans = 0;
const flying = (g: Game) => (g.state as string) === 'shot' || (g.state as string) === 'finale';
const settle = (g: Game) => { while (flying(g)) g.update(0.05); };
const pad = { n: 0, pts: 0, caught: 0, flips: 0, free: 0 };
declare const process: { argv: string[]; env: Record<string, string | undefined> };
export function run(g: Game, side: () => { n: number; taste: Taste; worth?: Worth }, r: () => number) {
  while (g.state !== 'won' && g.state !== 'lost') {
    if (g.state === 'aim') {
      const s = side(), t = think(g, s.n, s.taste, r, s.worth); let x = t.next(); while (!x.done) x = t.next();
      const free0 = g.stats.freeBalls, before = g.score, was = g.shotIndex; play(g, x.value);
      while (g.shotIndex === was) g.update(0.05);
      const up = g.flippersOn; settle(g); if (up) { pad.n++; pad.pts += g.score - before; pad.caught += g.pendingFreeBalls.length; pad.flips += 5 - g.flipsLeft; pad.free += g.stats.freeBalls - free0; }
      plans++; if (g.score - before === x.value.score) exact++;
      g.pilot = null;
    }
    g.update(0.05);
  }
}
const [,, mode, ...a] = process.argv, sum = () => Object.fromEntries(KEYS.map((k) => [k, 0])) as Record<string, number>;
const add = (t: Record<string, number>, s: any) => KEYS.forEach((k) => (t[k] += s[k]));
const t0 = performance.now();
if (mode === 'live') { // live <n> <count>: as in the real game: uneven frames, slow motion, one shot thought through per frame
  const [n, count] = a, r = mulberry32(3); let ok = 0, all = 0, late = 0;
  for (let i = 0; i < +count; i++) {
    const h = HEROES.filter((x) => !['starfall', 'vinechain', 'luckyspin'].includes(x.power))[i % 8].id;
    const g = new Game(LEVELS[(i * 7) % LEVELS.length], h, ev, undefined, 100 + i); g.startDuel([h, h], 5, 0);
    const frame = () => g.update(0.004 + r() * 0.03);
    while (g.state !== 'won' && g.state !== 'lost') {
      if (g.state === 'aim') {
        const t = think(g, +n, RIVAL_STYLES[h].taste, r); let x = t.next(), k = 0; while (!x.done) { if (++k % 12 === 0) frame(); x = t.next(); }
        if (g.step > x.value.step) late++;
        const before = g.score, was = g.shotIndex; play(g, x.value); while (g.shotIndex === was) frame(); while (flying(g)) frame();
        all++; if (g.score - before === x.value.score) ok++; g.pilot = null;
      }
      frame();
    }
  }
  console.log(`live: ${ok}/${all} shots scored exactly as planned, ${late} plans too late, ${Math.round((performance.now() - t0) / 1000)}s`);
}
if (mode === 'station' || mode === 'way') { // station <count> <offset>: every match of the Rival Trail; way <n> <count> <offset>: a wayside match with random relics
  // the computer plays both sides here; counted is whether a shot scored what was planned, and whether the round ended
  const way = mode === 'way', [n, count, off] = way ? a : [0, a[0], a[1]]; let ok = 0, all = 0, ends = 0, rounds = 0; const miss: string[] = [], won: Record<string, number> = {};
  for (let i = +off; i < +off + +count; i++) {
    const s = STATIONS[i % STATIONS.length], r = mulberry32(i + 11), h = HEROES[(i * 5 + 3) % 11].id, luck = (x: string) => ['starfall', 'vinechain', 'luckyspin'].includes(HEROES.find((o) => o.id === x)!.power);
    const rule = s.rule.wheel ? WHEEL_RULES[i % WHEEL_RULES.length] : s.rule;
    const rel = [...RELICS].sort(() => r() - 0.5).slice(0, 5).map((x) => x.id);
    const run = { seed: i, hero: h, map: [], progress: 0, node: 0, balls: 15, coins: 0, relics: rel, curses: i % 2 ? ['racing', 'iron'] : [], skills: [], mastery: i % 3, rerolls: 0 } as any, field: any = {};
    for (const q of fieldSources(run)) addFieldPart(field, q.part);
    for (const first of way ? [0] : [0, 1]) {
      const g = new Game(LEVELS[s.level], first ? s.hero : h, ev, undefined, 700 + i * 2 + first, way ? field : rule.mods); g.settingsSlowMo = false;
      if (way) g.startDuel([h, s.hero], [3, 3], 0, [runMods(run), {}], [curseField(run), {}]); else g.startDuel([h, s.hero], 5, first);
      let steps = 0; rounds++;
      while (g.state !== 'won' && g.state !== 'lost' && ++steps < 60000) {
        if (g.state === 'aim') {
          const side = g.duel!.turn, hero = g.hero.id, t = think(g, way ? +n : trailShots(s, 0), tasteOf(hero), r); let x = t.next(); while (!x.done) x = t.next();
          const before = g.score, was = g.shotIndex; play(g, x.value); while (g.shotIndex === was) g.update(0.02); while (flying(g)) g.update(0.02);
          if (!luck(hero)) { all++; if (g.score - before === x.value.score) ok++; else miss.push(`${way ? 'relics ' + rel.join('+') : rule.id}/${hero}/side${side}: ${x.value.score} -> ${g.score - before}`); }
          g.pilot = null;
        }
        g.update(0.05);
      }
      if (g.state === 'won' || g.state === 'lost') ends++;
    }
  }
  console.log(`${mode}: ${ends}/${rounds} rounds ended, ${ok}/${all} shots scored exactly as planned, ${Math.round((performance.now() - t0) / 1000)}s`); miss.sort((x, y) => +y.includes('side1') - +x.includes('side1')).slice(0, 14).forEach((m) => console.log('  ' + m));
}
if (mode === 'trail') { // trail <tier> <yardstick n> <count> <station offset> <station step> [seed]: is every station equally hard? Its hero on a mastery tier (0: Normal) against a yardstick (another hero each match, no character)
  const [n, y, count, off, by, seed] = a;
  for (let k = +off; k < STATIONS.length; k += +by) {
    const s = STATIONS[k], pts = [0, 0], three = [1, 1.1, 1.25, 1.5, 2].map((f) => ({ f, both: 0, any: 0 })); let wins = 0;
    for (let i = 0; i < +count; i++) {
      const j = i + +(seed ?? 0), r = mulberry32(j * 31 + k), h = HEROES[(j * 4 + 1) % 11].id, m = [0, 0]; let both = true;
      for (const first of [0, 1]) {
        const rule = s.rule.wheel ? WHEEL_RULES[(j + first * 3) % WHEEL_RULES.length] : s.rule;
        const g = new Game(LEVELS[s.level], first ? s.hero : h, ev, undefined, 8000 + j * 2 + first, rule.mods); g.settingsSlowMo = false; g.startDuel([h, s.hero], trailBalls(+n), first as 0 | 1);
        run(g, () => (g.duel!.turn ? { n: trailShots(s, +n), taste: tasteOf(s.hero) } : { n: +y, taste: NEUTRAL }), r);
        g.duelSides.forEach((x, q) => { m[q] += x.score; }); both &&= g.duelSides[0].score > g.duelSides[1].score;
      }
      for (const x of three) if (m[0] > m[1] && m[0] >= x.f * m[1]) { x.any++; if (both) x.both++; }
      pts[0] += m[0]; pts[1] += m[1]; if (m[1] > m[0]) wins++;
    }
    console.log(`${s.hero.padEnd(9)} tier ${n} (${trailShots(s, +n)}) vs ${y}: rival wins ${wins}/${count}, per round ${Math.round(pts[1] / +count / 2)} : ${Math.round(pts[0] / +count / 2)}, ratio ${(pts[1] / pts[0]).toFixed(2)}; the yardstick's matches at x times the points (with both rounds won): ${three.map((x) => `${x.f}: ${x.any} (${x.both})`).join(', ')}`);
  }
  console.log(`${Math.round((performance.now() - t0) / 1000)}s`);
}

if (mode === 'solo') { // solo <hero|all> <n> <count> <offset> [ball] [orange]
  const [hero, n, count, off, ball, orange] = a; const tot = sum(); let sc = 0, won = 0, stars = 0; const list: number[] = []; let bs = 0;
  for (let i = 0; i < +count; i++) {
    const k = i + +off, L = LEVELS[k % LEVELS.length], h = hero === 'all' ? HEROES[(k * 3) % 11].id : hero;
    const g = new Game(L, h, ev, undefined, 9000 + k); g.settingsSlowMo = false;
    run(g, () => ({ n: +n, taste: NEUTRAL, worth: ball ? { ball: +ball, orange: +orange } : undefined }), mulberry32(k + 77));
    while (g.takeBallBonus()) ;
    const w = g.state === 'won'; won += +w; stars += w ? (g.stats.shots === 1 ? 3 : L.stars.filter((t) => g.score >= t).length) : 0; sc += g.score; list.push(g.score); add(tot, g.stats); bs = Math.max(bs, g.stats.biggestShot);
  }
  list.sort((x, y) => x - y);
  console.log(JSON.stringify({ hero, n: +n, worth: ball ? [ball, orange] : 0, games: +count, off: +off, won, stars: +(stars / +count).toFixed(2), avg: Math.round(sc / +count), median: list[list.length >> 1], ptsPerShot: Math.round(sc / tot.shots), bestShot: bs, paddleShots: pad.n ? { n: pad.n, flips: +(pad.flips / pad.n).toFixed(1), pts: Math.round(pad.pts / pad.n), free: +(pad.free / pad.n).toFixed(2) } : 0, perGame: Object.fromEntries(KEYS.map((k) => [k, +(tot[k] / +count).toFixed(1)])), exact: `${exact}/${plans}`, sec: Math.round((performance.now() - t0) / 1000) }));
}
if (mode === 'taste') { // taste <hero> <n> <count> <offset>: the same positions, the hero's choice next to a neutral one
  const [hero, n, count, off] = a, F: Record<string, [number, number]> = {}; let N = 0; const pts = [0, 0];
  for (let i = 0; i < +count; i++) {
    const k = i + +off, r = mulberry32(k + 5), g = new Game(LEVELS[(k * 7) % LEVELS.length], hero, ev, undefined, 4000 + k); g.settingsSlowMo = false; g.startDuel([hero, hero], 5, 0);
    while (g.state !== 'won' && g.state !== 'lost') {
      if (g.state === 'aim') {
        const seed = Math.floor(r() * 1e9), get = (t: Taste) => { const q = think(g, +n, t, mulberry32(seed)); let x = q.next(); while (!x.done) x = q.next(); return x.value; };
        const mine = get(RIVAL_STYLES[hero].taste), plain = get(NEUTRAL); N++; pts[0] += mine.score; pts[1] += plain.score;
        for (const f of Object.keys(mine.feats!)) { const e = (F[f] ??= [0, 0]); e[0] += (mine.feats as any)[f]; e[1] += (plain.feats as any)[f]; }
        play(g, N % 2 ? mine : plain); const was = g.shotIndex; while (g.shotIndex === was) g.update(0.05); settle(g); g.pilot = null;
      }
      g.update(0.05);
    }
  }
  console.log(hero, `n=${n} positions=${N}`, 'pts/shot', pts.map((x) => Math.round(x / N)).join(' vs '), '|', Object.entries(F).map(([k, [x, y]]) => `${k} ${(x / N).toFixed(2)}/${(y / N).toFixed(2)}`).join(', '), `${Math.round((performance.now() - t0) / 1000)}s`);
}
if (mode === 'step') { // step <n> <n> <count> <offset>: two strengths against each other, same hero, no character
  const [na, nb, count, off] = a, pts = [0, 0]; let wins = 0, shots = 0;
  for (let i = 0; i < +count; i++) {
    const k = i + +off, h = HEROES[k % 11].id, r = mulberry32(k + 5), m = [0, 0];
    for (const first of [0, 1]) {
      const g = new Game(LEVELS[(k * 7) % LEVELS.length], h, ev, undefined, 6000 + k * 2 + first); g.settingsSlowMo = false; g.startDuel([h, h], 5, first);
      run(g, () => ({ n: g.duel!.turn ? +nb : +na, taste: NEUTRAL }), r);
      g.duelSides.forEach((s, j) => { m[j] += s.score; shots += s.stats.shots; });
    }
    if (m[0] > m[1]) wins++; pts[0] += m[0]; pts[1] += m[1];
  }
  console.log(`${na} vs ${nb}: ${wins}/${count} wins, points ${pts.map((x) => Math.round(x / +count)).join(' : ')}, shots per player and round ${(shots / +count / 4).toFixed(1)}, ${Math.round((performance.now() - t0) / 1000)}s`);
}
if (mode === 'char') { // char <hero> <n> <count> <offset>: its character against the same hero without one
  const [hero, n, count, off] = a; const T = [sum(), sum()], pts = [0, 0]; let wins = 0;
  for (let i = 0; i < +count; i++) {
    const k = i + +off, r = mulberry32(k + 5), m = [0, 0];
    for (const first of [0, 1]) {
      const g = new Game(LEVELS[(k * 7) % LEVELS.length], hero, ev, undefined, 4000 + k * 2 + first); g.settingsSlowMo = false; g.startDuel([hero, hero], 5, first);
      run(g, () => ({ n: +n, taste: g.duel!.turn === 0 ? RIVAL_STYLES[hero].taste : NEUTRAL }), r);
      g.duelSides.forEach((s, j) => { add(T[j], s.stats); m[j] += s.score; });
    }
    if (m[0] > m[1]) wins++; pts[0] += m[0]; pts[1] += m[1];
  }
  console.log(JSON.stringify({ hero, n: +n, games: +count, wins, pts: pts.map((x) => Math.round(x / +count)), per100shots: Object.fromEntries(KEYS.slice(1).map((k) => [k, T.map((t) => +(100 * t[k] / t.shots).toFixed(0))])), shotsPerRound: T.map((t) => +(t.shots / +count / 2).toFixed(1)), exact: `${exact}/${plans}`, sec: Math.round((performance.now() - t0) / 1000) }));
}
if (mode === 'coop') { // coop <n> <n> <count> <offset> [mastery] [boss] [ball] [orange]: two strengths side by side against a boss
  const [na, nb, count, off, m, boss, ball, orange] = a; let won = 0, hp = 0, bal = 0; const lines: string[] = [];
  for (let i = 0; i < +count; i++) {
    const k = i + +off, L = coopLevel(200 + (k % COOP_LEVELS.length), +(m ?? 0)), r = mulberry32(k + 5), hs: [string, string] = [HEROES[k % 11].id, HEROES[(k * 4 + 3) % 11].id];
    const g = new Game(L, hs[0], ev, undefined, 3000 + k); g.settingsSlowMo = false; g.coop = true; g.startDuel(hs, L.balls, k % 2);
    run(g, () => ({ n: g.duel!.turn ? +nb : +na, taste: RIVAL_STYLES[g.hero.id].taste, worth: boss ? { boss: +boss, ball: +ball, orange: +orange } : undefined }), r);
    const w = g.state === 'won'; won += +w; hp += g.bossHp / g.bossMax; bal += w ? g.ballBonusLeft : 0;
    lines.push(`${L.name}:${w ? 'won' : g.bossHp + '/' + g.bossMax}`);
  }
  console.log(`co-op ${na}+${nb} mastery ${m ?? 0} worth ${boss ? [boss, ball, orange] : 'default'}: ${won}/${count} won, boss health left ${(100 * hp / +count).toFixed(0)}%, balls left when won ${(bal / Math.max(1, won)).toFixed(1)}, exact ${exact}/${plans}, ${Math.round((performance.now() - t0) / 1000)}s | ${lines.join(', ')}`);
}
if (mode === 'goal') { // goal <tier> <player n> <count> <station offset> <station step> [seed]: the player's points in each match of a station (negative: lost)
  const [tier, n, count, off, by, seed] = a;
  for (let k = +off; k < STATIONS.length; k += +by) {
    const s = STATIONS[k], all: number[] = [], t = sum();
    for (let i = 0; i < +count; i++) {
      const j = i + +(seed ?? 0), r = mulberry32(j * 31 + k), h = HEROES[(j * 4 + 1) % 11].id, m = [0, 0];
      for (const first of [0, 1]) {
        const rule = s.rule.wheel ? WHEEL_RULES[(j + first * 3) % WHEEL_RULES.length] : s.rule;
        const g = new Game(LEVELS[s.level], first ? s.hero : h, ev, undefined, 8000 + j * 2 + first, rule.mods); g.settingsSlowMo = false; g.startDuel([h, s.hero], trailBalls(+tier), first as 0 | 1);
        run(g, () => (g.duel!.turn ? { n: trailShots(s, +tier), taste: tasteOf(s.hero) } : { n: +n, taste: NEUTRAL }), r);
        g.duelSides.forEach((x, q) => { m[q] += x.score; add(t, x.stats); });
      }
      all.push(m[0] > m[1] ? m[0] : -m[0]);
    }
    console.log(JSON.stringify({ hero: s.hero, tier: +tier, n: +n, points: all, longShots: t.longShots, bankShots: t.bankShots }));
  }
}
if (mode === 'ends') { // ends <duel|own|coop> <n> <tries> <hero offset> <hero step>: does a round end? Few orange pegs left, the other player with and without balls
  const [kind, n, tries, off, by] = a;
  for (let k = +off; k < HEROES.length; k += +by) {
    const h = HEROES[k].id; let games = 0, open = 0, most = 0, all = 0, idle = 0;
    for (let i = 0; i < +tries; i++) for (const left of [1, 3]) for (const other of [0, 2]) {
      const coop = kind === 'coop', j = i * 13 + k * 7 + left, L = coop ? coopLevel(200 + (j % COOP_LEVELS.length), 0) : LEVELS[j % LEVELS.length], r = mulberry32(j + other * 100);
      const g = new Game(L, h, ev, undefined, 5000 + j, i % 2 ? { bucketScale: 1.4 } : {}); g.settingsSlowMo = false; if (coop) g.coop = true;
      g.startDuel([h, h], coop ? L.balls : kind === 'own' ? 3 : 5, 1);
      // all but a few orange pegs already gone, and most of the blue ones
      let keep = left; for (const p of g.pegs) if (!p.def.boss && !p.removed && (p.kind === 'orange' ? keep-- <= 0 : r() < 0.6)) { p.lit = true; p.removed = true; }
      const ws = g.buildWorld(g.captureState(), false, false); g.world = ws.world; g.bucketBody = ws.bucket; g.adoptWorld(ws);
      g.duel!.sides[0].balls = other; let shots = 0, dry = 0, run0 = 0; games++;
      while (g.state !== 'won' && g.state !== 'lost' && shots < 60) {
        if (g.state === 'aim') {
          const cpu = g.duel!.turn === 1, t = think(g, cpu ? +n : 4, cpu ? tasteOf(h) : NEUTRAL, r); let x = t.next(); while (!x.done) x = t.next();
          const was = g.shotIndex, before = g.score; play(g, x.value); while (g.shotIndex === was) g.update(0.05); settle(g); g.pilot = null; shots++;
          if (cpu) { run0 = g.score - before <= 100 ? run0 + 1 : 0; dry = Math.max(dry, run0); }
        }
        g.update(0.05);
      }
      if (shots >= 60) open++; most = Math.max(most, shots); all += shots; idle = Math.max(idle, dry);
    }
    console.log(`${kind} n=${n} ${h.padEnd(9)} not ended after 60 shots: ${open}/${games}, shots ${(all / games).toFixed(1)} on average, ${most} at most, longest run of empty shots ${idle}`);
  }
  console.log(`${Math.round((performance.now() - t0) / 1000)}s`);
}
if (mode === 'cost') { // cost <n>: how long thinking takes, and the longest single step of it
  const n = +a[0]; let all = 0, max = 0, turns = 0; const steps: number[] = [];
  for (let i = 0; i < 12; i++) {
    const L = i < 8 ? LEVELS[(i * 5) % LEVELS.length] : COOP_LEVELS[i % COOP_LEVELS.length], h = HEROES[i % 11].id, g = new Game(L, h, ev, undefined, 50 + i); if (i >= 8) g.coop = true; g.startDuel([h, h], 5, 0);
    const t = think(g, n, RIVAL_STYLES[h].taste, mulberry32(i)); let done = false; turns++;
    while (!done) { const s = performance.now(); done = !!t.next().done; const e = performance.now() - s; steps.push(e); all += e; max = Math.max(max, e); }
  }
  steps.sort((x, y) => x - y);
  console.log(`cost n=${n}: ${(all / turns).toFixed(0)} ms per turn, steps median ${steps[steps.length >> 1].toFixed(2)} ms, 99% ${steps[Math.floor(steps.length * 0.99)].toFixed(1)} ms, longest ${max.toFixed(1)} ms`);
}
export { think, play };
