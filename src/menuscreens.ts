// The menus' own screens: achievements, challenges, profiles, settings, statistics, heroes, how to play, credits and
// how to install. Made by main.ts, which hands over what the screens share as `app`.

import { desktop } from './desktop';
import { COOP_LEVELS, MASTERY_MAX } from './bosses';
import { ACED_BONUS } from './game/rules';
import { LEVELS } from './levels';
import { PEG_ART } from './wildview';
import { loadWild, PROGRESS_STEPS } from './wildwood';
import { BALL_TRAILS, STANDARD_TRAIL, trailsOpen, trailUnlockText, wornTrail } from './balltrails';
import { chipTip } from './viewshared';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import { installMode } from './pwa';
import { totalStars, syncAchievements, MODE_NAMES, ACHIEVEMENTS, CHALLENGES, challengeById, type Challenge, type Achievement } from './progress';
import {
  saveSettings, saveProfile, newSlot, exportSlot, importSlotFile, SLOT_COUNT, totalScore, unreadSlot, releaseSlot, type SaveSlot, type Settings,
} from './storage';
import { findRestorable, type Restorable } from './restore';
import type { App } from './main';
import type { CoopScreens } from './coopscreens';

export function createMenuScreens(app: App & CoopScreens) {
  const { $, BG, backBtn, esc, fpsMeter, h, heroLevel, heroUnlocked, joinsText, modesScreen, on, persist, profile, renderer, startLevel, title, toast, ui } = app;
  const { coopWonSet } = app;
  /** Round medallion badge for an achievement (locked ones are greyed, counters show progress). */
  function achBadge(a: Achievement, got: boolean, prog?: [number, number], k = 0) {
    const pr = !got && prog ? `<div class="ach-prog"><i style="width:${(prog[0] / prog[1]) * 100}%"></i><span>${prog[0].toLocaleString()} / ${prog[1].toLocaleString()}</span></div>` : '';
    return `<div class="ach ${got ? 'got' : ''}" style="--k:${k}" title="${esc(a.desc)}"><div class="ach-medal ${a.level === undefined ? 'grove' : `lv${a.level}`}"><i>${got ? '✦' : '?'}</i></div><div class="ach-txt"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span>${pr}</div></div>`;
  }  /** the achievements a game unlocked, for its results screen ('' when none) */
  const achUnlocked = (fresh: Achievement[]) => fresh.length ? `<div class="ach-new"><div class="ach-new-title">Achievement${fresh.length > 1 ? 's' : ''} unlocked!</div>${fresh.map((a, k) => achBadge(a, true, undefined, k)).join('')}</div>` : '';


  function achievementsScreen() {
    const p = profile()!;
    const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
    const sec = (title: string, list: Achievement[]) => `<h3 class="ach-sec">${title} <small>${list.filter((a) => p.achievements[a.id]).length} / ${list.length}</small></h3>
    <div class="ach-grid">${list.map((a) => achBadge(a, !!p.achievements[a.id], a.progress?.(p))).join('')}</div>`;
    const grove = ACHIEVEMENTS.filter((a) => a.level === undefined);
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel wide">
        <h2>Achievements</h2>
        <p class="foot" style="margin:-6px 0 10px">${got} of ${ACHIEVEMENTS.length} unlocked · ★ ${totalStars(p)} / ${LEVELS.length * 3} stars</p>
        <div class="ach-scroll">
          ${sec('The Grove', grove)}
          ${LEVELS.map((L, i) => sec(`Level ${i + 1} · ${esc(L.name)}`, ACHIEVEMENTS.filter((a) => a.level === i))).join('')}
        </div>
      </div></div>`);
    on('#b-back', title);
  }

  /** A challenge opens once the Hero Trail has unlocked both its level and its hero (index of the level needed). */
  const challengeLevel = (c: Challenge) => Math.max(c.level, heroLevel(c.hero));

  function challengesScreen() {
    const p = profile()!;
    app.mode = 'challenge';
    const done = CHALLENGES.filter((c) => p.challenges[c.id]).length;
    const cards = CHALLENGES.map((c) => {
      const L = LEVELS[c.level], hr = heroById(c.hero);
      const ok = !!p.challenges[c.id];
      const need = challengeLevel(c);
      const locked = need > p.herotrail.unlocked;
      const heroKnown = heroUnlocked(p, c.hero);
      return `<div class="chal-card ${ok ? 'ok' : ''} ${locked ? 'locked' : ''}" data-id="${c.id}" style="--bgimg:url(${BG}${L.theme.bg}_thumb.webp)">
      <img class="hero" src="${heroImg(hr)}" alt=""/>
      <div class="chal-txt"><b>${esc(c.name)}</b><span>${esc(c.desc)}</span><small>${locked
          ? `Unlocks with level ${need + 1} of the Hero Trail`
          : `${esc(L.name)} · ${heroKnown ? esc(hr.name) : '???'}${c.balls ? ` · ${c.balls} balls` : ''}${c.green ? ` · +${c.green.n} green peg${c.green.n > 1 ? 's' : ''}` : ''}`}</small></div>
      <div class="chal-state">${locked ? '<i class="lock"></i>' : ok ? '✓' : '▶'}</div>
    </div>`;
    }).join('');
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel wide">
        <h2>Challenges</h2>
        <p class="foot" style="margin:-6px 0 10px">${done} of ${CHALLENGES.length} completed · Pull off special shots, combos and catches. The run ends as soon as the goal is met. New challenges open as you progress on the Hero Trail.</p>
        <div class="chal-list">${cards}</div>
      </div></div>`);
    on('#b-back', modesScreen);
    ui.querySelectorAll<HTMLElement>('.chal-card').forEach((el) => el.addEventListener('click', () => {
      const c = challengeById(el.dataset.id!)!;
      if (challengeLevel(c) > p.herotrail.unlocked) { toast(`Reach level ${challengeLevel(c) + 1} on the Hero Trail first!`); return; }
      startLevel(c.level, c.hero, 'challenge', undefined, c);
    }));
  }

  function profilesScreen(first: boolean) {
    const restorable = findRestorable(app.slots);
    const rows = Array.from({ length: SLOT_COUNT }, (_, i) => {
      const s = app.slots[i], unread = unreadSlot(i);
      if (!s && unread === 'newer') return `<div class="slot"><div class="info"><b>Slot ${i + 1}: saved by a newer version</b>
      <small>This copy of the game is out of date. Reload to play this profile; it stays as it is.</small></div>
      <button class="btn small" data-reload>Reload</button></div>`;
      if (!s && unread) return `<div class="slot"><div class="info"><b>Slot ${i + 1}: this save cannot be read</b>
      <small>It is kept as it is. Try Restore below, or delete it to free the slot.</small></div>
      <button class="btn small danger" data-del="${i}">Delete</button></div>`;
      if (!s) return `<div class="slot"><div class="info"><b>Empty slot ${i + 1}</b><small>Start a fresh game</small></div>
      <button class="btn small" data-new="${i}">New Game</button></div>`;
      const cleared = Object.keys(s.herotrail.cleared).length;
      return `<div class="slot ${i === app.active ? 'active' : ''}">
      <div class="info"><b>${esc(s.name)}</b><small>${cleared}/${LEVELS.length} levels · ${bestScores(s).reduce((t, [, v]) => t + v, 0).toLocaleString()} pts${s.herotrail.inProgress ? ' · saved mid-level' : ''}</small>
      <small>Last played ${new Date(s.updated).toLocaleString()}</small></div>
      <button class="btn small" data-load="${i}">${i === app.active ? 'Active' : 'Load'}</button>
      <button class="btn small secondary" data-exp="${i}">Export</button>
      <button class="btn small danger" data-del="${i}">Delete</button></div>`;
    }).join('');
    h(`<div class="screen">
      ${first ? '' : backBtn()}
      <div class="panel" style="max-width:640px">
        <h2>${first ? 'Create Your Profile' : 'Save / Load'}</h2>
        <div class="slots">${rows}</div>
        <div class="row" style="margin-top:14px"><button class="btn small secondary" id="b-import">Import save file…</button>
          ${restorable.length ? `<button class="btn small secondary" id="b-restore">Restore (${restorable.length})…</button>` : ''}</div>
      </div></div>`);
    on('#b-back', title);
    ui.querySelectorAll<HTMLElement>('[data-new]').forEach((b) => b.addEventListener('click', () => newProfile(Number(b.dataset.new))));
    ui.querySelectorAll<HTMLElement>('[data-load]').forEach((b) => b.addEventListener('click', () => { app.active = Number(b.dataset.load); persist(); toast(`Loaded ${app.slots[app.active]!.name}`); title(); }));
    ui.querySelectorAll<HTMLElement>('[data-exp]').forEach((b) => b.addEventListener('click', () => exportSlot(app.slots[Number(b.dataset.exp)]!)));
    ui.querySelectorAll<HTMLElement>('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.del);
      if (!confirm(`Delete profile "${app.slots[i]?.name ?? `in slot ${i + 1}`}"? This cannot be undone.`)) return;
      app.slots[i] = null;
      releaseSlot(i);
      if (app.active === i) app.active = app.slots.findIndex((s) => !!s);
      persist();
      profilesScreen(!profile());
    }));
    on('#b-import', async () => {
      const s = await importSlotFile();
      if (!s) { toast('That file is not a valid save.'); return; }
      if (!placeSlot(s)) return;
      toast(`Imported ${s.name}`);
      profilesScreen(false);
    });
    on('#b-restore', () => restoreScreen(restorable, first));
    on('[data-reload]', () => location.reload());
  }

  /** Put a save into the first free slot (or, if the player agrees, over the last one) and make it the active profile. */
  function placeSlot(s: SaveSlot) {
    let i = app.slots.findIndex((x, k) => !x && !unreadSlot(k));
    if (i < 0) { if (!confirm(`All slots are full. Overwrite slot ${SLOT_COUNT}?`)) return false; i = SLOT_COUNT - 1; }
    releaseSlot(i);
    app.slots[i] = s;
    app.active = i;
    persist();
    return true;
  }

  /** Saves still found on this device for profiles that were lost (backups, older versions' keys, replays). */
  function restoreScreen(list: Restorable[], first: boolean) {
    const rows = list.map((r, k) => {
      const s = r.slot, cleared = Object.values(s.herotrail.cleared).filter(Boolean).length;
      return `<div class="slot"><div class="info"><b>${esc(s.name)}</b>
      <small>${cleared}/${LEVELS.length} levels · ${totalScore(s).toLocaleString()} pts · last played ${s.updated ? new Date(s.updated).toLocaleString() : 'unknown'}</small>
      <small>${esc(r.from)}${r.partial ? ' · only best scores, stars and levels cleared' : ''}</small></div>
      <button class="btn small" data-restore="${k}">Restore</button></div>`;
    }).join('');
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel" style="max-width:640px">
        <h2>Restore</h2>
        <p>Saves still found on this device. Restoring puts a copy into a free slot; nothing else changes.</p>
        <div class="slots">${rows}</div>
      </div></div>`);
    on('#b-back', () => profilesScreen(first && !profile()));
    ui.querySelectorAll<HTMLElement>('[data-restore]').forEach((b) => b.addEventListener('click', () => {
      const r = list[Number(b.dataset.restore)];
      if (!placeSlot(JSON.parse(JSON.stringify(r.slot)) as SaveSlot)) return;
      toast(`Restored ${r.slot.name}`);
      profilesScreen(false);
    }));
  }

  function newProfile(i: number) {
    h(`<div class="screen"><div class="panel" style="max-width:420px">
      <h2>New Profile</h2>
      <p>What shall the grove call you?</p>
      <input type="text" id="name" maxlength="18" placeholder="Your name" value="Player ${i + 1}"/>
      <div class="row" style="margin-top:14px">
        <button class="btn secondary" id="b-cancel">Cancel</button>
        <button class="btn primary" id="b-ok">Create</button>
      </div></div></div>`);
    const input = $<HTMLInputElement>('#name');
    input.focus();
    input.select();
    const ok = () => {
      const name = input.value.trim() || `Player ${i + 1}`;
      releaseSlot(i);
      app.slots[i] = newSlot(name);
      app.active = i;
      persist();
      title();
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
    on('#b-ok', ok);
    on('#b-cancel', () => profilesScreen(!profile()));
  }

  function settingsScreen(back: () => void, _inGame = false) {
    const s = app.settings;
    const tog = (id: keyof Settings, label: string) => `<label for="s-${id}">${label}</label><input type="checkbox" class="toggle" id="s-${id}" ${s[id] ? 'checked' : ''}/>`;
    h(`<div class="screen">
      <div class="panel" style="max-width:520px">
        <h2>Settings</h2>
        <div class="settings">
          <label for="s-music">Music volume</label><input type="range" id="s-music" min="0" max="1" step="0.05" value="${s.musicVolume}"/>
          <label for="s-sfx">Sound effects</label><input type="range" id="s-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}"/>
          <label for="s-quality">Graphics quality</label>
          <select id="s-quality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
          ${tog('antialias', 'Anti-aliasing (smooth edges)')}
          ${tog('bloom', 'Bloom glow')}
          ${tog('screenShake', 'Screen shake')}
          ${tog('slowMo', 'Final-peg slow motion')}
          ${tog('aimGuide', 'Aiming guide')}
          ${tog('colorblind', 'Colour-blind peg marks')}
          <label for="s-fpsLimit">Frame rate limit</label>
          <select id="s-fpsLimit"><option value="30">30 FPS (saves battery)</option><option value="60">60 FPS</option><option value="120">120 FPS</option></select>
          ${tog('showFps', 'Show frame rate (FPS)')}
          <label>Fullscreen</label><button class="btn small secondary" id="s-fs">Toggle</button>
          <label>Ball trail</label><div class="trail-chips" id="s-trails"></div>
        </div>
        <div class="row" style="margin-top:18px"><button class="btn primary" id="b-done">Done</button></div>
      </div></div>`);
    $<HTMLSelectElement>('#s-quality').value = s.quality;
    $<HTMLSelectElement>('#s-fpsLimit').value = String(s.fpsLimit);
    // ball trails: Standard and one per Mastery tier won; a locked one shows what unlocks it (as relic chips do)
    const p = profile(), open = trailsOpen(p);
    const trailChips = () => {
      const worn = wornTrail(p, app.settings.ballTrail);
      $('#s-trails').innerHTML = [STANDARD_TRAIL, ...BALL_TRAILS].map((t, k) => {
        const i = k - 1, locked = i >= open, label = i < 0 ? 'Standard' : `Mastery ${['I', 'II', 'III', 'IV', 'V'][i]}${locked ? ' · Locked' : ''}`;
        const desc = locked ? trailUnlockText(i) : t.desc;
        return `<button type="button" class="relic trail-chip ${locked ? 'locked' : ''} ${t.id === worn ? 'on' : ''}" data-id="${t.id}" data-locked="${locked}"
          aria-label="${esc(`${t.name}: ${desc}`)}" aria-pressed="${t.id === worn}" data-tip="r${i < 0 ? 1 : i + 1}" data-name="${esc(t.name)}" data-label="${esc(label)}" data-desc="${esc(desc)}">${t.glyph}</button>`;
      }).join('');
    };
    trailChips();
    let tip: HTMLElement | null = null;
    const hideTip = () => { tip?.remove(); tip = null; };
    const showTip = (el: HTMLElement) => { hideTip(); tip = chipTip(el, ui); };
    const hover = matchMedia('(hover: hover) and (pointer: fine)');
    $('#s-trails').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.trail-chip');
      if (!el) return;
      if (el.dataset.locked !== 'true' && p) {
        // the choice goes into the profile's save (the settings' old choice is left as it is)
        p.ballTrail = el.dataset.id;
        saveProfile();
        renderer.ballTrail = wornTrail(p, app.settings.ballTrail);
        trailChips();
        audio.play('note05', { volume: 0.6 });
      }
      const now = $('#s-trails').querySelector<HTMLElement>(`[data-id="${el.dataset.id}"]`);
      if (now) showTip(now);
    });
    $('#s-trails').addEventListener('mouseover', (e) => { const el = (e.target as HTMLElement).closest<HTMLElement>('.trail-chip'); if (el && hover.matches) showTip(el); });
    $('#s-trails').addEventListener('mouseleave', () => { if (hover.matches) hideTip(); });
    const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.trail-chip')) hideTip(); };
    document.addEventListener('pointerdown', away, true);
    const apply = () => {
      app.settings = {
        ...app.settings, // what this screen does not show (the install hint, build 203's ball trail) stays
        musicVolume: Number($<HTMLInputElement>('#s-music').value),
        musicLast: Number($<HTMLInputElement>('#s-music').value) || app.settings.musicLast,
        sfxVolume: Number($<HTMLInputElement>('#s-sfx').value),
        quality: $<HTMLSelectElement>('#s-quality').value as Settings['quality'],
        bloom: $<HTMLInputElement>('#s-bloom').checked,
        antialias: $<HTMLInputElement>('#s-antialias').checked,
        screenShake: $<HTMLInputElement>('#s-screenShake').checked,
        slowMo: $<HTMLInputElement>('#s-slowMo').checked,
        aimGuide: $<HTMLInputElement>('#s-aimGuide').checked,
        colorblind: $<HTMLInputElement>('#s-colorblind').checked,
        showFps: $<HTMLInputElement>('#s-showFps').checked,
        fpsLimit: Number($<HTMLSelectElement>('#s-fpsLimit').value) as Settings['fpsLimit'],
      };
      fpsMeter.hidden = !app.settings.showFps;
      saveSettings(app.settings);
      audio.setVolumes(app.settings.musicVolume, app.settings.sfxVolume);
      renderer.applySettings(app.settings);
      app.view?.applySettings(app.settings);
      app.view?.layoutHud();
    };
    ui.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', apply));
    $('#s-sfx').addEventListener('change', () => audio.play('note05', { volume: 0.8 }));
    on('#s-fs', () => {
      const shell = desktop();
      if (shell) { shell.toggleFullscreen(); return; } // the desktop app's window itself, not the page in it
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen not available'));
    });
    on('#b-done', () => { hideTip(); document.removeEventListener('pointerdown', away, true); back(); });
  }

  /** The best scores the playable modes keep in the save, read afresh each time: Hero Trail and Quick Play (per level),
   *  Wildwood (best run), duels and co-op (per level or map). */
  function bestScores(p: SaveSlot): [string, number][] {
    const sum = (o: Record<string | number, number> | undefined) => Object.values(o ?? {}).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    const w = loadWild(p), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return [['Hero Trail', sum(p.herotrail.best)], ['Quick Play', sum(p.quick?.best)],
      ['Wildwood Runs', num(w.bestScore)],
      ['Duels', sum(p.duel?.best)], ['Co-op', sum(p.coop?.best)]];
  }

  function statsScreen() {
    const p = profile();
    // achievements the profile already qualifies for are counted before showing them
    if (p && syncAchievements(p).length) persist();
    const t = p?.stats;
    const n = (v: number | undefined) => (v ?? 0).toLocaleString();
    const row = (label: string, value: string) => `<div class="st-row"><span>${label}</span><b>${value}</b></div>`;
    const group = (name: string, rows: string) => `<section class="st-group"><h3>${name}</h3>${rows}</section>`;
    const fav = t ? Object.entries(t.heroRuns).sort((a, b) => b[1] - a[1])[0] : undefined;
    const cleared = p ? Object.values(p.herotrail.cleared).filter(Boolean).length : 0;
    // games of the modes left out (Endless, the Daily Challenge) are taken off the totals, as far as they were counted per mode
    const gone = (['endless', 'daily'] as const).map((k) => t?.modes[k] ?? { played: 0, won: 0 });
    const played = Math.max(0, (t?.runs ?? 0) - gone.reduce((a, m) => a + m.played, 0)), wonN = Math.max(0, (t?.wins ?? 0) - gone.reduce((a, m) => a + m.won, 0));
    const winRate = played ? `${Math.round((wonN / played) * 100)}%` : '–';
    const body = !p || !t ? '<p class="foot">Create a profile to keep statistics.</p>' : `<div class="stats-grid">
      ${group('Best scores', bestScores(p).map(([k, v]) => row(k, n(v))).join('') + row('<b>Total score</b>', n(bestScores(p).reduce((a, [, v]) => a + v, 0))))}
      ${group('Hero Trail', row('Stars', `${totalStars(p)} / ${LEVELS.length * 3}`) + row('Levels cleared', `${cleared} / ${LEVELS.length}`)
          + row('Aced', `${Object.keys(p.herotrail.aced).length} levels`) + row('Achievements', `${ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length} / ${ACHIEVEMENTS.length}`) + row('Challenges', `${CHALLENGES.filter((c) => p.challenges[c.id]).length} / ${CHALLENGES.length}`))}
      ${group('Play', row('Games played', n(played)) + row('Games won', n(wonN)) + row('Win rate', winRate) + row('Balls shot', n(t.shots))
          + row('Pegs hit', n(t.pegs)) + row('Biggest shot', n(t.bestShot)) + row('Best combo', n(t.bestCombo)))}
      ${group('Tricks', row('Long shots', n(t.longShots)) + row('Bank shots', n(t.bankShots)) + row('Orange rushes', n(t.rushes)) + row('Whirlwinds', n(t.whirls)) + row('Bucket catches', n(t.bucket)) + row('Free balls', n(t.freeBalls))
          + row('Lucky coins won', n(t.coinWins)) + row('Purple pegs', n(t.purple)) + row('Powers used', n(t.powers)) + row('Shields shattered', n(t.shields))
          + row('Aced', `${n(Math.round(t.perfect / ACED_BONUS))} games`) + row('100K bowl levels', n(t.jackpotStages.length)))}
      ${group('Games per mode', MODE_NAMES.filter(([k]) => k !== 'daily' && k !== 'endless').map(([k, name]) => { const m = t.modes[k]; return row(name, `${n(m?.played)} played · ${n(m?.won)} won`); }).join(''))}
      ${group('Co-op', row('Maps won', `${coopWonSet().size} / ${COOP_LEVELS.length}`) + row('Stars', `${Object.values(p.coop.stars).reduce((a, b) => a + b, 0)} / ${COOP_LEVELS.length * 3}`)
          + row('Mastery with 3 stars', `${Object.values(p.coop.mastery).reduce((a, b) => a + b, 0)} / ${COOP_LEVELS.length * MASTERY_MAX}`)
          + row('Best team score', n(Math.max(0, ...Object.values(p.coop.best)))))}
      ${(() => { const w = loadWild(p); return group('Wildwood', row('Runs', n(w.runs)) + row('Runs won', n(w.wins))
          + row('Best progress', `${w.wins > 0 ? PROGRESS_STEPS : Math.max(0, Math.min(PROGRESS_STEPS - 1, w.bestProgress - 1))} / ${PROGRESS_STEPS}`) + row('Seeds of Light', n(w.seeds))); })()}
      ${group('Heroes', row('Favourite hero', fav ? `${esc(heroById(fav[0]).name)} (${fav[1]})` : '–') + row('Heroes with a win', `${t.heroWins.length} / ${HEROES.length}`))}
    </div>`;
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel stats-panel">
        <h2>Statistics</h2>
        ${p ? `<p class="foot" style="margin:-8px 0 14px">${esc(p.name)}</p>` : ''}
        ${body}
      </div></div>`);
    on('#b-back', title);
  }

  function heroesScreen() {
    const p = profile();
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Heroes of the Grove</h2>
        <div class="heroes">${HEROES.map((hr) => {
            const locked = !heroUnlocked(p, hr.id);
            return `<div class="hero-card ${locked ? 'locked' : ''}"><img src="${heroImg(hr)}" alt=""/>
            <div><b>${locked ? '???' : hr.name}</b><small>${locked ? joinsText(hr.id) : hr.title}</small>
            <span class="pw">${locked ? '???' : hr.powerName}</span><small>${locked ? '???' : hr.description}</small></div></div>`;
          }).join('')}</div>
      </div></div>`);
    on('#b-back', title);
  }

  function howTo() {
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel howto">
        <h2>How to Play</h2>
        <ul>
          <li><b>Aim</b> with the mouse or by dragging, <b>shoot</b> with a click or FIRE (keys: ←/→, Space).</li>
          <li>Hit every <b>orange peg</b> to clear the level. The <b>bucket</b> catches you a free ball.</li>
          <li>The last orange peg starts the <b>Grand Finale</b>: land in a bowl for bonus points.</li>
        </ul>
        <ul class="howto-pegs">
          <li><img src="${PEG_ART.orange}" alt=""/><span><b>Orange</b>: hit them all to win.</span></li>
          <li><img src="${PEG_ART.blue}" alt=""/><span><b>Blue</b>: points.</span></li>
          <li><img src="${PEG_ART.purple}" alt=""/><span><b>Purple</b>: big bonus, moves every turn.</span></li>
          <li><img src="${PEG_ART.green}" alt=""/><span><b>Green</b>: your hero's power.</span></li>
        </ul>
      </div></div>`);
    on('#b-back', title);
  }

  function credits() {
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Credits</h2>
        <div class="credits">
          <p><b>Glowpeg Grove</b> is an original game. Levels, gameplay and shaders were made for this project.</p>
          <div class="homage">
            <p>Inspired by <b>Peggle</b> by <b>PopCap Games</b>.</p>
            <p class="fine">Glowpeg Grove is a fan project and is not affiliated with or endorsed by PopCap Games or Electronic Arts. Peggle is a trademark of its owner.</p>
          </div>
          <h3>2D art (CraftPix.net free assets)</h3>
          <ul>
            <li>Backgrounds: Free Cartoon Forest 2D Backgrounds, Free Fairy-Tale 2D Backgrounds, Free Horizontal Game Backgrounds, Underwater World Parallax Game Backgrounds, Elven Land Game Battle Backgrounds, Free Cartoon Game Backgrounds</li>
            <li>Interface: Free Jungle Cartoon GUI, Buttons PNG</li>
            <li>Pegs: Crystals PNG, Buttons PNG (recoloured)</li>
            <li>Heroes: Free Wizard Sprite, Free 2D Fairy Sprite Sheets, Free Elf Character Sprites, Free 2D Elf Sprite Sheets, 2D Trolls Free Sprite, Free 2D Pirate Sprites</li>
          </ul>
          <p style="font-size:14px;color:var(--muted)">From craftpix.net, used under the CraftPix free licence.</p>
          <h3>Music</h3>
          <ul>
            <li>"Divertimento K131", "Monkeys Spinning Monkeys", "Dance of the Sugar Plum Fairy", "Glitter Blast", "March of the Spoons", "Teddy Bear Waltz", "Frost Waltz (Alternate)", "Fairytale Waltz", "Hall of the Mountain King", "Merry Go", "Carefree", "Fluffing a Duck", "Sneaky Snitch", "Scheming Weasel (faster version)", "Galway", "Adventures in Adventureland", "Enchanted Valley", "Aquarium", "Industrious Ferret", "Dreamy Flashback", "Marty Gots a Plan", "Run Amok", "Call to Adventure", "Sergio's Magic Dustbin" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 License</li>
            <li>Grand Finale: Beethoven, Symphony No. 9 (“Freude, schöner Götterfunken”), Pro Musica Orchester &amp; Chor Wien, J. Horenstein, 1956 – Public Domain (archive.org)</li>
          </ul>
          <h3>Sound effects (CC0)</h3>
          <ul>
            <li>Built from instrument samples of VS Chamber Orchestra: Community Edition (Versilian Studios, CC0)</li>
          </ul>
          <h3>Libraries</h3>
          <ul><li>three.js (MIT)</li><li>planck.js, a Box2D port (MIT)</li><li>Vite (MIT)</li><li>Fonts: Lilita One and Nunito (SIL Open Font License)</li></ul>
        </div>
      </div></div>`);
    on('#b-back', title);
  }

  /** Step-by-step install help for browsers without an install dialog. */
  function installHelp(back: () => void) {
    const mode = installMode();
    const steps = mode === 'inapp'
      ? `<p>This page is open inside another app (for example WhatsApp), which cannot install games.</p>
       <ol>
         <li>Tap the menu (<b>⋮</b> or <b>…</b>) at the top or bottom of the screen.</li>
         <li>Choose <b>Open in browser</b> (or <b>Open in Chrome</b> / <b>Open in Safari</b>).</li>
         <li>In the browser, install it from the bar or menu it offers, or use <b>Get the app</b> on the start screen.</li>
       </ol>`
      : mode === 'ios'
        ? `<ol>
           <li>Open this page in <b>Safari</b>.</li>
           <li>Tap the <b>Share</b> button (the square with the arrow).</li>
           <li>Choose <b>Add to Home Screen</b>, then tap <b>Add</b>.</li>
         </ol>`
        : `<ol>
           <li>Open the browser menu (<b>⋮</b> top right in Chrome, <b>≡</b> in Samsung Internet or Firefox).</li>
           <li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li>
           <li>Confirm with <b>Install</b> / <b>Add</b>.</li>
         </ol>`;
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel" style="max-width:460px">
        <h2>Install App</h2>
        <div class="howto">
          <p>Play Glowpeg Grove like an app: full screen, from your home screen, even offline.</p>
          ${steps}
        </div>
      </div></div>`);
    on('#b-back', back);
  }

  return { achBadge, achUnlocked, achievementsScreen, challengesScreen, profilesScreen, settingsScreen, statsScreen, heroesScreen, howTo, credits, installHelp };
}
export type MenuScreens = ReturnType<typeof createMenuScreens>;
