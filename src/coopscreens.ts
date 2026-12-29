// Co-op (the boss maps): choosing a map and its mastery tier, the maps' cards and records, and the end of a local
// Co-op fight. Made by main.ts, which hands over what the screens share as `app`.

import { type GameResult } from './GameView';
import { DUEL_COLORS } from './viewshared';
import { coopLevel, levelById, masteryEvery, COOP_LEVELS, MASTERY_MAX, MASTERY_NAMES } from './bosses';
import type { LevelDef } from './levels';
import type { DuelSide } from './game/rules';
import { PEG_ART } from './wildview';
import { heroById, heroImg } from './heroes';
import { heroMedal } from './screenctx';
import { audio } from './audio';
import { levelCard, masterySheet, roman } from './levelcard';
import { starsFor } from './progress';
import type { App } from './main';
import type { DuelScreens } from './duelscreens';


export function createCoopScreens(app: App & DuelScreens) {
  const { BG, RANDOM_LEVEL, backBtn, closeView, esc, fireworks, h, multiplayerScreen, on, persist, profile, renderer, replays, resolveHero, title, toast, track, ui } = app;
  const { duelHeroes, startDuelRound } = app;
  // ---------------- local co-op ----------------
  /** Co-op on one device: choose one of the boss maps (the same as online). */
  function coopSelect() {
    app.mode = 'duel';
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel levels">
        <h2>Local Co-op · Choose a Boss</h2>
        <div class="level-grid"><div class="level-card random" data-i="${RANDOM_LEVEL}">
          <div class="rnd-face">?</div>
          <div class="name">Random Level</div>
          <div class="sub">One of your open bosses, on the highest mastery open to you</div>
        </div>${coopCards(app.duelRun?.coop ? app.duelRun.level : -1)}</div>
      </div></div>`);
    on('#b-back', multiplayerScreen);
    ui.querySelectorAll<HTMLElement>('.level-card').forEach((el) => el.addEventListener('click', () => {
      if (el.dataset.locked) { toast(lockedCoopText(Number(el.dataset.i))); return; }
      const id = Number(el.dataset.i);
      if (id === RANDOM_LEVEL) { duelHeroes(RANDOM_LEVEL, true); return; }
      pickMastery(id, (m) => duelHeroes(id, true, m));
    }));
  }
  /** Index of the last co-op map this profile has open (they open one by one). */
  const coopOpen = () => Math.min(COOP_LEVELS.length - 1, profile()?.coop.open ?? 0);
  /** "Random Level": one of the bosses open to this profile, on the highest mastery tier open there (none: as it is) */
  function randomBoss() {
    const open = COOP_LEVELS.map((_, i) => i).filter(coopIsOpen), i = open[Math.floor(Math.random() * open.length)] ?? 0;
    return { level: 200 + i, masteryTier: masteryOpen(i) };
  }
  const coopBoss = (id: number) => levelById(id).pegs.find((pg) => pg.boss)!.boss!;
  /** a co-op map's bosses: their names and hit points together ("2 bosses" on a twin map) */
  const coopBossInfo = (id: number) => {
    const bs = levelById(id).pegs.filter((pg) => pg.boss).map((pg) => pg.boss!);
    return { name: bs.length > 1 ? `${bs.length} bosses` : bs[0].name, hp: bs.reduce((a, b) => a + b.hp, 0) };
  };
  /** balls per player on a co-op map */
  const coopBalls = (id: number) => levelById(id).balls;
  /** the co-op maps this profile has won (older profiles: every map before the open one) */
  const coopWonSet = () => {
    const p = profile(), s = new Set(p?.coop.won ?? []);
    for (let i = 0; i < (p?.coop.open ?? 0); i++) s.add(i);
    return s;
  };
  /** A co-op map is open when it is next in this profile's own line, or once it was won (also with a friend further along). */
  const coopIsOpen = (i: number) => i <= coopOpen() || coopWonSet().has(i);
  /** the boss to beat for a locked map: the one before it, or (if that one was won with a friend) this profile's next map */
  const lockedCoopText = (id: number) => {
    const prev = id - 200 - 1;
    return `Defeat ${coopBoss(200 + (coopWonSet().has(prev) ? coopOpen() : prev)).name} first`;
  };
  /** A co-op map was won (by every player in the game, each in their own profile): it counts as won, and this
   *  profile's own line moves on only past maps it has won, so winning a later map with a friend opens that map
   *  but skips nothing. Returns the newly opened next map, if any. */
  function unlockCoop(level: number) {
    const p = profile();
    if (!p || level < 200) return null;
    const i = level - 200;
    const won = p.coop.won;
    if (!won.includes(i)) won.push(i);
    const all = coopWonSet(), before = p.coop.open;
    let u = before;
    while (u + 1 < COOP_LEVELS.length && all.has(u)) u++;
    p.coop.open = u;
    persist();
    return u > before ? COOP_LEVELS[u] : null;
  }
  /** Co-op: the team's score and stars for a map, kept in this player's profile (both players online, each in their own). */
  function recordCoop(level: number, sides: DuelSide[] | undefined, won: boolean, masteryTier = 0) {
    const L = coopLevel(level, masteryTier), i = level - 200;
    const total = (sides ?? []).reduce((a, s) => a + s.score, 0);
    const stars = starsFor(L, total, won);
    let newBest = false, newStars = false, openedMasteryTier = 0;
    const p = profile();
    if (p) {
      const rec = p.coop;
      if (total > (rec.best[i] ?? 0)) { rec.best[i] = total; newBest = true; }
      if (stars > (rec.stars[i] ?? 0)) { rec.stars[i] = stars; newStars = true; }
      // three stars open the next mastery tier
      if (stars === 3) {
        const before = masteryOpen(i), ms = p.coop.mastery;
        ms[i] = Math.max(ms[i] ?? 0, masteryTier);
        if (masteryOpen(i) > before) openedMasteryTier = masteryOpen(i);
      }
      persist();
    }
    return { stars, newBest, newStars, openedMastery: openedMasteryTier };
  }
  /** the highest mastery tier open on a co-op map (index): three stars open the first, three stars on a tier the next */
  const masteryOpen = (i: number) => {
    const p = profile(), won = p?.coop.mastery[i];
    return won !== undefined ? Math.min(MASTERY_MAX, won + 1) : (p?.coop.stars[i] ?? 0) >= 3 ? 1 : 0;
  };
  /** the highest mastery tier won with three stars on a map (-1: none) */
  const masteryDone = (i: number) => profile()?.coop.mastery[i] ?? ((profile()?.coop.stars[i] ?? 0) >= 3 ? 0 : -1);
  /** A co-op map with mastery open: choose the mastery tier first (a small sheet over the map list); without: straight on. */
  function pickMastery(id: number, go: (m: number) => void) {
    const i = id - 200;
    const hp = coopBossInfo(id).hp;
    const hpAt = (m: number) => coopLevel(id, m).pegs.reduce((s, p) => s + (p.boss?.hp ?? 0), 0);
    const line = (m: number) => m === 0 ? `The map as it is · ${hp} HP`
      : `${hpAt(m)} HP · uses a skill every ${masteryEvery(m) === 2 ? '2nd' : masteryEvery(m) === 3 ? '3rd' : '4th'} shot · +${m} red peg${m > 1 ? 's' : ''}${m >= 2 ? ' · +1 green peg' : ''}`;
    masterySheet({ ui, toast, name: levelById(id).name, open: masteryOpen(i), done: masteryDone(i), line, go });
  }
  function coopCards(sel: number) {
    const won = coopWonSet();
    return COOP_LEVELS.map((Lv, i) => {
      const b = coopBossInfo(Lv.id), rec = profile()?.coop;
      return levelCard({
        i: Lv.id, num: i + 1, hero: Lv.heroId, bg: `${BG}${Lv.theme.bg}_thumb.webp`, name: Lv.name, locked: !coopIsOpen(i), sel: Lv.id === sel,
        sub: `${esc(b.name)} · ${b.hp} HP${Lv.red ? ` · <img class="red-dot" src="${PEG_ART.red}" alt="Red pegs" title="Red pegs"/>` : ''}`,
        best: rec?.best[i], note: won.has(i) ? 'Defeated ✦' : 'New!', stars: rec?.stars[i] ?? 0,
        starsTitle: `Team stars at ${Lv.stars.map((t) => t.toLocaleString()).join(' / ')} points`, mastery: { open: masteryOpen(i), done: masteryDone(i) },
      });
    }).join('');
  }
  /** The co-op results card (local and online). */
  function coopCardHTML(o: { masteryTier?: number; level: number; names: [string, string]; heroes: [string, string]; sides?: DuelSide[]; won: boolean; hp?: number; max?: number; boss?: string; me?: number; foot?: string; buttons: string; opened?: LevelDef | null; rec?: CoopRec; replay?: string }) {
    const rows = [0, 1].map((k) => {
      const hr = heroById(o.heroes[k]), s = o.sides?.[k];
      return `<tr style="--pc:${DUEL_COLORS[k]}">
      <th><img src="${heroImg(hr)}" alt=""/><span><b>${esc(o.names[k])}${k === o.me ? ' (you)' : ''}</b><small>${esc(hr.name)}</small></span></th>
      <td>${(s?.stats.boss ?? 0).toLocaleString()}</td><td>${(s?.stats.orange ?? 0).toLocaleString()}</td><td class="tot">${(s?.score ?? 0).toLocaleString()}</td></tr>`;
    }).join('');
    const total = (o.sides ?? []).reduce((a, s) => a + s.score, 0);
    const boss = o.boss ?? 'The boss';
    const hpPct = o.hp !== undefined && o.max ? Math.round((o.hp / o.max) * 100) : 100;
    return `<div class="screen results online-res ${o.won ? 'win' : 'lose'}">
      ${o.won ? '<div class="rays"></div>' : ''}
      <div class="res-card duel-card">
        ${heroMedal(heroById(o.heroes[o.me ?? 0]))}
        <div class="ribbon"><span>${o.won ? 'Victory Together!' : 'The Boss Prevails'}</span></div>
        <div class="level-name">${esc(levelById(o.level).name)} · ${o.masteryTier ? MASTERY_NAMES[o.masteryTier] : 'Co-op'}</div>
        <div class="coop-hp"><div class="coop-hp-bar"><i style="width:${hpPct}%"></i></div><small>${o.won ? `${esc(boss)} ${boss.includes(' & ') ? 'are' : 'is'} defeated` : `${esc(boss)} ${boss.includes(' & ') ? 'have' : 'has'} ${o.hp ?? '?'} of ${o.max ?? '?'} health left`}</small></div>
        ${o.rec ? `<div class="stars-row">${[0, 1, 2].map((k) => `<div class="star-slot"><i class="star ${k < o.rec!.stars ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${(coopLevel(o.level, o.masteryTier ?? 0).stars[k] / 1000).toLocaleString()}K</small></div>`).join('')}</div>` : ''}
        <div class="score-label">Team score</div>
        <div class="big-score done">${total.toLocaleString()}</div>
        ${o.rec?.newBest ? '<div class="newbest">New Best!</div>' : o.rec?.newStars ? '<div class="newbest">New Stars!</div>' : ''}
        <table class="duel-table">
          <thead><tr><th></th><th>Boss damage</th><th>Orange</th><th>Score</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${o.rec?.openedMastery ? `<div class="unlock"><span class="mchip done big">${roman(o.rec.openedMastery)}</span><span><b>${MASTERY_NAMES[o.rec.openedMastery]}</b> is open on this map: a tougher boss, more red pegs!</span></div>` : ''}
        ${o.opened ? `<div class="unlock"><img src="${heroImg(heroById(o.opened.heroId))}" alt=""/><span>New boss map unlocked: <b>${esc(o.opened.name)}</b>!</span></div>` : ''}
        ${o.foot ?? ''}
        ${o.replay ?? ''}
        <div class="row">${o.buttons}</div>
      </div></div>`;
  }
  function coopFireworks(won: boolean) {
    if (!won) return;
    audio.play('win', { volume: 0.4 });
    fireworks('.online-res.win');
  }
  /** Local co-op: the map a defeated boss opened (unlocked the moment the boss fell, shown on the results). */
  let localOpened: { level: number; def: LevelDef } | null = null;
  /** A co-op boss fell (the Grand Finale starts): the next map opens right away, for both players online, so a
   *  connection lost during the celebration cannot cost it. */
  function coopBossDown(level: number) {
    if (level < 200) return; // Wildwood bosses are no co-op maps
    const fresh = unlockCoop(level);
    if (!fresh) return;
    if (app.net && app.net.L.kind === 'coop') app.net.opened = { rid: app.net.L.rid, def: fresh };
    else localOpened = { level: level, def: fresh };
  }
  function localCoopEnd(r: GameResult, idP: Promise<string | null>) {
    const d = app.duelRun!;
    const won = r.won;
    const opened = won ? (unlockCoop(d.level) ?? (localOpened?.level === d.level ? localOpened.def : null)) : null;
    localOpened = null;
    const random = d.levelPick === RANDOM_LEVEL;
    const hasNext = won && !random && d.level - 200 + 1 < COOP_LEVELS.length;
    const rec = recordCoop(d.level, r.duel, won, d.masteryTier ?? 0);
    track('coop', d.heroes[0], won, r.duel?.[0]?.stats, true);
    h(coopCardHTML({
      masteryTier: d.masteryTier, level: d.level, names: d.names, heroes: d.heroes, sides: r.duel, won, hp: r.boss?.hp, max: r.boss?.max, boss: r.boss?.name, opened, rec, replay: replays.replayRowHTML(),
      buttons: `${random && won ? '<button class="btn primary" id="b-crandom">Another Random Boss</button>' : ''}${hasNext ? '<button class="btn primary" id="b-cnext">Next Boss</button>' : ''}${won ? `<button class="btn ${hasNext || random ? 'secondary' : 'primary'}" id="b-cagain">Fight Again</button>` : '<button class="btn primary" id="b-cagain">Try Again</button>'}
      <button class="btn secondary" id="b-csetup">Change Heroes</button><button class="btn secondary" id="b-menu">Menu</button>`,
    }));
    coopFireworks(won);
    const leave = () => closeView();
    replays.wireReplayRow(idP, () => { app.duelRun = null; replays.replaysScreen('recent'); });
    on('#b-cagain', () => { leave(); d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])]; startDuelRound(); });
    on('#b-crandom', () => { leave(); const b = randomBoss(); d.level = b.level; d.masteryTier = b.masteryTier; d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])]; startDuelRound(); });
    on('#b-cnext', () => {
      leave();
      d.level += 1;
      d.masteryTier = 0;
      d.levelPick = d.level;
      d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])];
      startDuelRound();
    });
    on('#b-csetup', () => { leave(); renderer.showMenu(); duelHeroes(d.level, true, d.masteryTier ?? 0); });
    on('#b-menu', () => { leave(); app.duelRun = null; renderer.showMenu(); title(); });
  }

  return { coopSelect, randomBoss, coopBalls, coopWonSet, coopIsOpen, lockedCoopText, unlockCoop, recordCoop, masteryOpen, pickMastery, coopCards, coopCardHTML, coopFireworks, coopBossDown, localCoopEnd };
}
export type CoopScreens = ReturnType<typeof createCoopScreens>;
export type CoopRec = ReturnType<CoopScreens['recordCoop']>;
