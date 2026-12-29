// The Replays screens: recording a level, the list of saved and recent replays, watching and sharing one.

import { trailBalls } from './rivaltrail';
import type { DuelSetup, GameResult, LevelExtras } from './GameView';
import type { LevelDef } from './levels';
import { challengeById, challengeLevel } from './progress';
import { coopLevel, levelById } from './bosses';
import { heroById, heroImg } from './heroes';
import { modDiff, mods } from './game/mods';
import { BUILD } from './version';
import {
  ReplayRecorder, ReplayPlayer, keepReplay, saveReplay, deleteReplay, getReplay, listReplays, unpackReplay, importReplayLink, replayLink, shortId, shortLink, fetchShort, isTwoPlayer, replaysReady, shownMods,
  type ReplayHash, type ReplayHeader, type ReplayMode, type ReplaySide, type ReplayStart, type StoredReplay,
} from './replay';
import { fmt, heroMedal, type Ctx } from './screenctx';

/** The line under a replay's title: a challenge shows its current name (replays keep the name it had when recorded). */
const subOf = (hd: ReplayHeader) => (hd.chal ? challengeById(hd.chal)?.name : undefined) ?? hd.sub;

const MODE_NAMES: Record<ReplayMode, string> = { herotrail: 'Hero Trail', quick: 'Quick Play', challenge: 'Challenge', endless: 'Endless', daily: 'Daily', wild: 'Wildwood', duel: 'Duel', coop: 'Co-op', rivals: 'Rival Trail' };

export function createReplayScreens(c: Ctx) {
  const { h, on, toast, esc } = c;
  const { $ } = c;
  /** the active profile (the menus are only reached with one) */
  const me = () => c.profile()!;
  const myName = () => me().name;

  /** A recorder for a level about to start (its seed is set: a replay starts from the same one). */
  function recorder(mode: ReplayMode, L: LevelDef, extra: LevelExtras, title: string, more: Partial<ReplayStart> = {}) {
    return new ReplayRecorder({
      mode, stage: L.id, mods: modDiff(mods(extra.mods ?? {})),
      ...(extra.balls !== undefined ? { balls: extra.balls } : {}), ...(extra.score !== undefined ? { score: extra.score } : {}),
      ...(extra.carry ? { carry: true } : {}), title, ...more,
    });
  }
  /** Finish a recording and keep it among the recent replays. `names`: the players as the game showed them
   *  (a solo level: this profile's player). */
  function finishRecording(rec: ReplayRecorder | null | undefined, r: GameResult, names: readonly string[] = [myName()]): Promise<string | null> {
    if (!rec || !rec.game) return Promise.resolve(null);
    const played = (st: GameResult['stats']) => Object.fromEntries(Object.entries(st).filter(([, v]) => v)) as Partial<GameResult['stats']>;
    const players: ReplaySide[] = r.duel
      ? r.duel.map((sd, i) => ({ name: names[i] ?? `Player ${i + 1}`, hero: sd.heroId, score: sd.score, stats: played(sd.stats) }))
      : [{ name: names[0], hero: r.hero, score: r.score, stats: played(r.stats) }];
    const sum = (f: (p: ReplaySide) => number) => players.reduce((a, p) => a + f(p), 0);
    const rep = rec.finish(players, { score: r.duel ? sum((p) => p.score) : r.score, won: r.won, shots: sum((p) => p.stats?.shots ?? 0) });
    return keepReplay(rep).catch(() => null);
  }

  /** "Watch / Save / Share" for the replay of the level just played (on a results screen). */
  const replayRowHTML = (watch = true) => `<div class="row replay-row">${watch ? '<button class="btn secondary small" id="b-rwatch">▶ Watch Replay</button>' : ''}<button class="btn secondary small" id="b-rsave">Save Replay</button><button class="btn secondary small" id="b-rshare">Share</button></div>`;
  function wireReplayRow(idP: Promise<string | null>, back: () => void) {
    on('#b-rwatch', () => void idP.then((id) => { const r = id && getReplay(id); if (r) watch(r, back); else toast('No replay for this level'); }));
    on('#b-rsave', () => void idP.then((id) => {
      if (id && saveReplay(id)) { toast('Replay saved'); const b = $('#b-rsave') as HTMLButtonElement | null; if (b) { b.disabled = true; b.textContent = 'Saved'; } }
      else toast('Could not save (storage full?)');
    }));
    on('#b-rshare', () => void idP.then((id) => { const r = id && getReplay(id); if (r) share(r); }));
  }

  /** Share a replay: as a short link where the replay server keeps it, else as the long link with the whole replay. */
  async function share(r: StoredReplay, text?: string) {
    const msg = text ?? (r.h.players.length > 1 ? `Watch ${whoPlayed(r.h)} on ${r.h.title} in Glowpeg Grove: ${fmt(r.h.res.score)} points!` : `Watch my ${r.h.title} run in Glowpeg Grove: ${fmt(r.h.res.score)} points!`);
    const link = (id: string | null) => (id ? shortLink(id) : replayLink(r.d));
    const up = shortId(r.d);
    // the browser opens its share menu only right after a tap: wait briefly, else a second tap shares
    const quick = await Promise.race([up, new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 700))]);
    if (quick !== undefined) return shareLink(msg, link(quick));
    const el = document.createElement('div');
    el.className = 'share-box';
    el.innerHTML = `<div class="panel"><h3>Share</h3><p class="share-wait">Preparing the link…</p><div class="row"><button class="btn small" id="b-sbgo" disabled>Share</button><button class="btn small secondary" id="b-sbclose">Close</button></div></div>`;
    c.ui.appendChild(el);
    el.querySelector<HTMLElement>('#b-sbclose')!.onclick = () => el.remove();
    const id = await up;
    if (!el.isConnected) return; // closed meanwhile
    el.querySelector('.share-wait')!.textContent = id ? 'The link is ready.' : 'The replay server cannot be reached: the link holds the whole replay and is long.';
    const go = el.querySelector<HTMLButtonElement>('#b-sbgo')!;
    go.disabled = false;
    go.onclick = () => { el.remove(); void shareLink(msg, link(id)); };
  }
  async function shareLink(msg: string, url: string) {
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: 'Glowpeg Grove replay', text: msg, url }); return; }
      catch (e) { if ((e as Error)?.name === 'AbortError') return; /* closed by the player: nothing more; other errors: copy instead */ }
    }
    try { await navigator.clipboard.writeText(`${msg}\n${url}`); toast('Replay link copied'); }
    catch { shareBox(`${msg}\n${url}`); }
  }
  /** Where nothing can be copied for the player: the text to select by hand. */
  function shareBox(text: string) {
    const el = document.createElement('div');
    el.className = 'share-box';
    el.innerHTML = `<div class="panel"><h3>Share</h3><textarea readonly>${esc(text)}</textarea><div class="row"><button class="btn small" id="b-sbclose">Close</button></div></div>`;
    c.ui.appendChild(el);
    el.querySelector('textarea')!.select();
    el.querySelector<HTMLElement>('#b-sbclose')!.onclick = () => el.remove();
  }

  /** Who played a replay, for its labels ("Ana", "Ana & Ben"). */
  const whoPlayed = (hd: ReplayHeader) => hd.players.map((p) => p.name).join(' & ');

  /** Play a stored replay; `back` returns to where it was opened from. */
  async function watch(s: StoredReplay, back: () => void) {
    await replaysReady();
    const rep = await unpackReplay(getReplay(s.id)?.d ?? s.d);
    if (!rep) { toast('This replay cannot be read'); return; }
    const hd = rep.h, two = isTwoPlayer(hd);
    if (hd.b !== BUILD) toast(`Recorded with v${hd.b}: it may play out a little differently`);
    const L0 = hd.mode === 'coop' ? coopLevel(hd.stage, hd.mastery ?? 0) : levelById(hd.stage);
    const chal = hd.chal ? challengeById(hd.chal) : undefined;
    const L = challengeLevel(L0, chal, hd.b);
    const player = new ReplayPlayer(rep);
    const again = () => void watch(s, back);
    const P = hd.players, first = hd.first ?? 0;
    // Duel and Co-op play back as on one device: both players' turns, in the order they were taken
    const duel: DuelSetup | undefined = two && P.length === 2 ? {
      heroes: [P[0].hero, P[1].hero], names: [P[0].name, P[1].name], first, round: hd.round ?? 1,
      ...(hd.mode === 'coop' ? { coop: { balls: hd.balls ?? L.balls } } : {}),
      // the computer's side (it wore the Standard ball trail): the names the game gives in matches with it
      ...(P[1].name === 'Computer' || P[0].name === 'You' ? { rival: { side: 1, shots: 0 } } : {}),
      ...(hd.mode === 'duel' && hd.mastery ? { own: { balls: trailBalls(hd.mastery) } } : {}),
    } : undefined;
    c.startExtraLevel(L, P[two ? first : 0].hero, 'replay', {
      seed: hd.seed, mods: shownMods(hd.mods), ...(two ? {} : { balls: hd.balls, score: hd.score, carry: hd.carry }), replay: player,
      label: `Replay · ${whoPlayed(hd)}`, intro: [two ? `${whoPlayed(hd)}` : `${P[0].name}'s replay`, `${hd.title}${subOf(hd) ? ` · ${subOf(hd)}` : ''}`],
    }, (r) => replayEnd(s, r, again, back), { exit: () => { c.leaveLevel(); back(); }, restart: again, challenge: chal, duel });
  }
  function replayEnd(s: StoredReplay, r: GameResult, again: () => void, back: () => void) {
    const hd = s.h, P = hd.players;
    const scores = r.duel && P.length === 2
      ? `<div class="daily-stats">${r.duel.map((sd, i) => `<div><b>${fmt(sd.score)}</b><small>${esc(P[i].name)}</small></div>`).join('')}</div>` : '';
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        <div class="res-card">
          ${heroMedal(heroById(P[0].hero))}
          <div class="ribbon"><span>Replay Over</span></div>
          <div class="level-name">${esc(hd.title)}${subOf(hd) ? ` · ${esc(subOf(hd)!)}` : ''}</div>
          <div class="score-label">${P.length > 1 ? (hd.mode === 'coop' ? 'Team score' : 'Both scores') : `${esc(P[0].name)}'s score`}</div>
          <div class="big-score done">${fmt(r.duel ? r.duel.reduce((a, sd) => a + sd.score, 0) : r.score)}</div>
          ${scores}
          <div class="row">
            <button class="btn primary" id="b-again">Watch Again</button>
            ${s.saved ? '' : '<button class="btn secondary" id="b-rsave">Save</button>'}
            <button class="btn secondary" id="b-rshare">Share</button>
            <button class="btn secondary" id="b-back2">Back</button>
          </div>
        </div></div>`);
    on('#b-again', again);
    on('#b-rsave', () => { if (saveReplay(s.id)) { toast('Replay saved'); s.saved = true; ($('#b-rsave') as HTMLButtonElement).disabled = true; } });
    on('#b-rshare', () => void share(s));
    on('#b-back2', () => { c.leaveLevel(); back(); });
  }

  function replaysScreen(tab: 'saved' | 'recent' = 'saved') {
    const all = listReplays();
    const list = all.filter((r) => (tab === 'saved' ? r.saved : !r.saved));
    const row = (r: StoredReplay) => {
      const hd = r.h, hr = heroById(hd.players[0].hero);
      const when = new Date(hd.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return `<div class="replay-item" data-id="${r.id}">
          <img src="${heroImg(hr)}" alt=""/>
          <div class="ri-txt"><b>${esc(hd.title)}</b><small>${esc(subOf(hd) ?? MODE_NAMES[hd.mode])} · ${esc(whoPlayed(hd))} · <span class="nowrap">${when}</span></small><span>${fmt(hd.res.score)} ${hd.res.won ? '✦ cleared' : ''}</span></div>
          <div class="ri-btns"><button class="btn small" data-act="watch">▶</button>${r.saved ? '' : '<button class="btn small secondary" data-act="save">Save</button>'}<button class="btn small secondary" data-act="share">Share</button><button class="btn small danger" data-act="del">✕</button></div>
        </div>`;
    };
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel" style="max-width:720px">
          <h2>Replays</h2>
          <div class="tabs"><button class="tab ${tab === 'saved' ? 'on' : ''}" id="t-saved">Saved (${all.filter((r) => r.saved).length})</button><button class="tab ${tab === 'recent' ? 'on' : ''}" id="t-recent">Recent (${all.filter((r) => !r.saved).length})</button></div>
          <div class="replay-list">${list.length ? list.map(row).join('') : `<p class="foot">${tab === 'saved' ? 'No saved replays yet. After a level, tap “Save” to keep its replay, or open a replay link a friend sent you.' : 'Your last few games show up here.'}</p>`}</div>
        </div></div>`);
    on('#b-back', c.home);
    on('#t-saved', () => replaysScreen('saved'));
    on('#t-recent', () => replaysScreen('recent'));
    c.ui.querySelectorAll<HTMLElement>('.replay-item [data-act]').forEach((b) => b.addEventListener('click', () => {
      const id = b.closest<HTMLElement>('.replay-item')!.dataset.id!, r = getReplay(id);
      if (!r) return;
      const act = b.dataset.act;
      if (act === 'watch') void watch(r, () => replaysScreen(tab));
      else if (act === 'save') { if (saveReplay(id)) { toast('Replay saved'); replaysScreen(tab); } else toast('Could not save (storage full?)'); }
      else if (act === 'share') void share(r);
      else if (act === 'del') {
        if (b.dataset.sure) { deleteReplay(id); replaysScreen(tab); }
        else { b.dataset.sure = '1'; b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕'; } }, 2500); }
      }
    }));
  }

  /** The page was opened with a replay link: show it (and keep it among the saved ones). */
  async function openReplayLink(link: ReplayHash) {
    let d: string;
    if ('id' in link) {
      toast('Loading the replay…');
      const got = await fetchShort(link.id);
      if (got === null || got === 'missing') {
        toast(got === 'missing' ? 'This replay is no longer kept on the replay server' : 'The replay server cannot be reached: try the link again later');
        c.home(); return;
      }
      d = got;
    } else d = link.d;
    const rep = await unpackReplay(d);
    if (!rep) { toast('This replay link is incomplete or broken: it may have been cut off when it was sent'); c.home(); return; }
    const id = await importReplayLink(rep, d);
    const s = getReplay(id);
    if (s) void watch(s, () => replaysScreen('saved'));
  }

  return { replaysScreen, openReplayLink, recorder, finishRecording, replayRowHTML, wireReplayRow, share, shareBox };
}
export type ReplayScreens = ReturnType<typeof createReplayScreens>;
