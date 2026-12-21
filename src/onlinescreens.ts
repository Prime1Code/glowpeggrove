// Online Duel and Co-op: the room menu, the lobby, the rounds and the results of two devices in one room. Made by
// main.ts, which hands over what the screens share as `app`.

import { type GameResult } from './GameView';
import { DUEL_COLORS, DUEL_BALLS } from './viewshared';
import { type CoopLink } from './wildscreens';
import { levelById, COOP_LEVELS, MASTERY_NAMES } from './bosses';
import { Room, newRoomKey, validRoomKey, ROOM_CODE, type NetMsg } from './net/room';
import { OnlineDuel } from './net/online';
import qrcode from 'qrcode-generator';
import type { DuelSide } from './game/rules';
import { LEVELS } from './levels';
import { HEROES, heroById, heroImg } from './heroes';
import { heroMedal } from './screenctx';
import { audio } from './audio';
import { ICONS } from './icons';
import { VERSION } from './version';
import { trailFromPeer, wornTrail } from './balltrails';
import { pageUrl } from './desktop';
import type { App, LobbyState } from './main';
import type { CoopScreens } from './coopscreens';
import type { MenuScreens } from './menuscreens';

export function createOnlineScreens(app: App & CoopScreens & MenuScreens) {
  const { $, BG, RANDOM, RANDOM_LEVEL, backBtn, closeView, endRecording, esc, fireworks, h, heroUnlocked, joinsText, multiplayerScreen, on, pause, profile, randomCard, renderer, replays, resolveLevel, resume, revealPicks, startLevel, toast, track, ui, wildwood } = app;
  const { coopBalls, coopIsOpen, lockedCoopText, unlockCoop, recordCoop, masteryOpen, pickMastery, coopCards, coopCardHTML, coopFireworks, settingsScreen } = app;
  const myName = () => profile()?.name ?? 'Player';
  const inviteUrl = (key: string) => `${pageUrl()}#join=${key}`;
  const newLobby = (kind: 'duel' | 'coop' | 'wild' = 'duel'): LobbyState => ({
    phase: 'wait', kind, stage: kind === 'coop' ? 200 : 0, picks: [null, null], heroes: ['thistle', 'thistle'], names: [myName(), ''], round: 1, seed: 0, rid: '', rounds: [],
    pool: HEROES.filter((hr) => heroUnlocked(profile(), hr.id)).map((hr) => hr.id),
  });
  /** A hero from the room's pool ('random' draws one). */
  const poolHero = (id: string, pool: string[]) => (id !== RANDOM && pool.includes(id) ? id : pool[Math.floor(Math.random() * pool.length)] ?? 'thistle');
  const rid = () => Math.random().toString(36).slice(2, 10);
  /** co-op: each player's balls against the boss */

  /** The ball trail the other player in the room wears (from their latest hello; the Standard trail before one came). */
  const peerTrail = (n: NonNullable<typeof app.net>) => trailFromPeer(n.room.peerList.find(([id]) => id === n.peer)?.[1].trail);

  /** Wildwood co-op: what the Wildwood screens get of the room. */
  function coopLink(n: NonNullable<typeof app.net>): CoopLink {
    return {
      host: n.host,
      share: n.host && !!n.share,
      partner: n.host ? n.room.peerList.find(([id]) => id === n.peer)?.[1].name ?? n.L.names[1] : n.L.names[0],
      send: (m) => { if (app.net === n && n.peer && !n.wildGone) n.room.send(m, n.peer); },
      duel: (rid) => (n.link = new OnlineDuel(n.room, n.host ? 0 : 1, rid)),
      partnerTrail: () => peerTrail(n),
      away: () => app.net !== n || peerGone(n),
      leave: (msg) => { if (app.net === n) exitOnline(msg); else { wildwood.coopEnd(); multiplayerScreen(); } },
      live: () => app.net === n,
    };
  }

  /** Online Duel / Online Co-op: open a room of that kind, or join a friend's (an invite link joins whatever the host opened). */
  function onlineMenu(kind?: 'duel' | 'coop' | 'wild') {
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel online-panel" style="max-width:520px">
        <h2>${kind === 'coop' ? 'Online Co-op' : kind === 'wild' ? 'Wildwood Co-op' : kind === 'duel' ? 'Online Duel' : 'Play Online'}</h2>
        <p class="foot" style="margin:-6px 0 14px">${kind === 'coop' ? 'Team up against a boss, each on your own phone or computer' : kind === 'wild' ? 'Walk a Wildwood Run with a friend, each on your own phone or computer' : 'Duel a friend on their own phone or computer'}: open a room and send them the invite link.${kind === 'wild' ? ' To carry on a saved co-op run, open a room with the same friend again.' : ''}</p>
        ${kind === 'wild' ? `<div class="settings" style="margin:0 0 16px">
          <label for="s-share">Friend may pick my heroes</label><input type="checkbox" class="toggle" id="s-share"/>
        </div>` : ''}
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-create">Open a Room</button>
        </div>
        <div class="or-sep"><span>or join a friend</span></div>
        <form class="join-row" id="f-join">
          <input id="i-join" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Paste the invite link" aria-label="Invite link" />
          <button class="btn small" type="submit">Join</button>
        </form>
      </div></div>`);
    on('#b-back', () => { leaveRoom(); multiplayerScreen(); });
    // Wildwood co-op: whether the friend may pick this player's heroes is decided before the room (and its invite) is made
    on('#b-create', () => void openRoom(newRoomKey(), true, kind ?? 'duel', kind === 'wild' && !!ui.querySelector<HTMLInputElement>('#s-share')?.checked));
    $('#f-join').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = ($('#i-join') as HTMLInputElement).value.trim();
      const k = ROOM_CODE.exec(v)?.[0] ?? '';
      if (!validRoomKey(k)) { toast('That is not an invite link'); return; }
      void openRoom(k, false);
    });
  }

  async function openRoom(key: string, host: boolean, kind: 'duel' | 'coop' | 'wild' = 'duel', share = false) {
    leaveRoom();
    // the hello carries the ball trail this player wears, so the friend's game shows it on this player's balls
    const room = new Room(key, () => ({ name: myName(), host, ver: VERSION, trail: wornTrail(profile(), app.settings.ballTrail) }));
    const n = (app.net = {
      room, host, peer: null, L: newLobby(kind), link: null, choice: RANDOM, ended: '', since: Date.now(), verClash: '', share: host && share,
      timer: setInterval(() => {
        if (app.net !== n) return;
        if (n.host && n.peer) sendLobby(); // the host repeats the lobby state now and then (cheap, and heals anything lost)
        if (!app.view && ui.querySelector('.lobby')) lobbyStatus();
      }, 2500),
    });
    if (import.meta.env.DEV) (window as any).__net = n;
    room.onMessage = (from, m) => app.net === n && onNetMsg(from, m);
    room.onPeers = () => app.net === n && onPeers();
    room.onStatus = () => app.net === n && !app.view && lobbyStatus();
    try {
      await room.open();
    } catch {
      toast('This browser cannot open an online room');
      leaveRoom();
      return;
    }
    if (app.net === n) lobby();
  }

  function leaveRoom() {
    if (!app.net) return;
    clearInterval(app.net.timer);
    app.net.room.close();
    app.net = null;
  }

  /** Leave the room and go back to the Multiplayer menu (with a word on why, if the other side ended it). */
  function exitOnline(msg?: string) {
    wildwood.coopEnd();
    leaveRoom();
    app.view?.destroy();
    app.view = null;
    renderer.showMenu();
    audio.playMenu();
    multiplayerScreen();
    if (msg) toast(msg);
  }

  function sendLobby() {
    if (app.net?.host && app.net.peer) app.net.room.send({ t: 'lobby', L: app.net.L }, app.net.peer);
  }

  function onPeers() {
    const n = app.net!;
    const peers = n.room.peerList;
    if (n.host) {
      if (n.peer && !n.room.hasPeer(n.peer)) {
        // the guest left: back to waiting for a player (a co-op fight already won is finished first)
        const name = n.L.names[1];
        if (n.L.kind === 'wild') { n.peer = null; n.wildGone = true; wildwood.coopGone(); return; }
        if (coopWonAlone()) { n.peer = null; toast(`${name || 'Your friend'} left the room`); return; }
        n.peer = null;
        n.L = { ...newLobby(n.L.kind) };
        if (app.view) { app.view.destroy(); app.view = null; renderer.showMenu(); audio.playMenu(); }
        lobby();
        toast(`${name || 'Your friend'} left the room`);
        return;
      }
      for (const [id, info] of peers) {
        if (id === n.peer || info.host) continue;
        if (info.ver !== VERSION) { n.verClash = info.ver; n.room.send({ t: 'version', ver: VERSION }, id); n.room.ignore(id); continue; }
        if (n.peer || n.wildGone) { n.room.send({ t: 'full' }, id); n.room.ignore(id); continue; }
        n.peer = id;
        n.verClash = '';
        n.L.names = [myName(), info.name];
        n.L.phase = 'stage';
        sendLobby();
        audio.play('gem', { volume: 0.5 });
        if (n.L.kind === 'wild') { n.wild = true; wildwood.coopStart(coopLink(n)); continue; }
        lobby();
      }
    } else {
      const hostPeer = peers.find(([, info]) => info.host);
      if (n.peer && !n.room.hasPeer(n.peer)) {
        if (n.wild) { if (!n.wildGone) { n.wildGone = true; wildwood.coopGone(); } return; }
        if (coopWonAlone()) { toast(`${n.L.names[0]} left the room`); return; }
        exitOnline('The host closed the room');
        return;
      }
      if (hostPeer && hostPeer[1].ver !== VERSION) n.verClash = hostPeer[1].ver;
      for (const [id, info] of peers) if (!info.host && id !== n.room.me) n.room.ignore(id); // a third player is not ours to talk to
    }
    awayCheck();
    if (!app.view && ui.querySelector('.lobby')) lobbyStatus();
  }

  /** The other player is gone (away or left) during the play phase. */
  const peerGone = (n: NonNullable<typeof app.net>) => !n.peer || !n.room.hasPeer(n.peer) || !!n.room.peerList.find(([id]) => id === n.peer)?.[1].away;

  /** Co-op: the other player dropped out, but the boss is already down, so the fight is won: finish it on this
   *  device instead of waiting for the rest of the celebration. True when it did. */
  function coopWonAlone() {
    const n = app.net;
    if (!n || n.L.kind !== 'coop' || n.L.phase !== 'play' || n.alone === n.L.rid) return false;
    if (app.view && !app.view.ended && app.view.game.boss && app.view.game.boss.hp <= 0) { n.alone = n.L.rid; app.view.endNow(true); return true; }
    if ((!app.view || app.view.ended) && n.result?.rid === n.L.rid && n.result.r.won) { coopFinishAlone(n.result.r); return true; }
    return false;
  }

  /** In a game: a notice while the other player's connection is gone. */
  function awayCheck() {
    const n = app.net;
    if (!n) return;
    const info = n.room.peerList.find(([id]) => id === n.peer)?.[1];
    if (info?.away && coopWonAlone()) return;
    if (!app.view || app.view.ended) return;
    if (info?.away) {
      app.view.notice(`<b>Waiting for ${esc(info.name)}…</b><small>Their connection dropped. The ${n.wild ? 'level' : 'duel'} goes on as soon as they are back.</small>`,
        [{ id: 'b-nleave', label: 'Leave Room', on: () => exitOnline() }]);
    } else app.view.notice(null);
  }

  function onNetMsg(from: string, m: NetMsg) {
    const n = app.net!;
    if (m.t === 'g' || m.t === 'tk') { if (from === n.peer) n.link?.receive(m); return; }
    // Wildwood co-op: its own messages (they all start with 'w') go to the Wildwood screens
    if (typeof m.t === 'string' && m.t[0] === 'w') { if (n.wild && from === n.peer && !n.wildGone) wildwood.coopMsg(m); return; }
    if (n.host) {
      if (from !== n.peer) return;
      if (m.t === 'pick') {
        if (n.L.phase !== 'heroes') return;
        n.L.picks[1] = typeof m.hero === 'string' && (m.hero === RANDOM || n.L.pool.includes(m.hero)) ? m.hero : null;
        hostMaybeStart();
        if (n.L.phase === 'heroes') { sendLobby(); refreshSlots(); }
      }
      return;
    }
    // guest
    if (m.t === 'full') { exitOnline('This room already has two players'); return; }
    if (m.t === 'version') { exitOnline(`Your friend has version ${String(m.ver)}, you have ${VERSION}. Both of you: reload the game.`); return; }
    if (m.t !== 'lobby') return;
    if (n.peer && from !== n.peer) return;
    n.peer = from; // only a host sends the lobby
    const prev = n.L;
    const L = m.L as LobbyState;
    if (n.wild) return;
    if (L.kind === 'wild') { n.L = L; n.wild = true; wildwood.coopStart(coopLink(n)); return; }
    n.L = L;
    if (L.phase === 'play') {
      if (L.rid !== prev.rid || !app.view) startOnlineRound();
      return;
    }
    if (L.phase === 'between' || L.phase === 'final') {
      // the results come from the host; they wait until this device has played the round to its end too
      if (!app.view || app.view.ended || n.ended === L.rid) { if (JSON.stringify(prev) !== JSON.stringify(L) || !ui.querySelector('.online-res')) onlineResults(); }
      return;
    }
    if (app.view) { app.view.destroy(); app.view = null; renderer.showMenu(); audio.playMenu(); }
    if (JSON.stringify({ ...prev, picks: 0 }) !== JSON.stringify({ ...L, picks: 0 }) || !ui.querySelector('.lobby')) lobby();
    else { lobbyStatus(); refreshSlots(); }
  }

  /** Host: both players are ready, the round begins. */
  function hostMaybeStart() {
    const n = app.net!, L = n.L;
    if (L.phase !== 'heroes' || !L.picks[0] || !L.picks[1]) return;
    // a random pick stays secret until now: the host draws it from the pool as the duel starts
    L.heroes = [poolHero(L.picks[0], L.pool), poolHero(L.picks[1], L.pool)];
    L.round = 1;
    L.rounds = [];
    L.phase = 'play';
    L.seed = Math.floor(Math.random() * 1e9);
    L.rid = rid();
    sendLobby();
    startOnlineRound();
  }

  function startOnlineRound() {
    const n = app.net!, L = n.L, me = n.host ? 0 : 1, first = L.round === 1 ? 0 : 1;
    n.link = new OnlineDuel(n.room, me, L.rid);
    n.ended = '';
    ui.innerHTML = '';
    startLevel(L.stage, L.heroes[first], 'online', undefined, undefined, {
      heroes: L.heroes, names: [me === 0 ? 'You' : L.names[0], me === 1 ? 'You' : L.names[1]], first, round: L.round,
      online: { link: n.link, me, seed: L.seed, trail: () => peerTrail(n) },
      ...(L.kind === 'coop' ? { coop: { balls: coopBalls(L.stage) } } : {}),
    });
    if (L.round === 1) revealPicks(L.picks, L.heroes, [me === 0 ? 'You' : L.names[0], me === 1 ? 'You' : L.names[1]]);
    awayCheck();
  }

  function onlineRoundEnd(r: GameResult) {
    const n = app.net;
    if (!n || !r.duel) return;
    n.ended = n.L.rid;
    // the replay shows both players by name (the game itself calls this device's player "You")
    endRecording(r, n.L.names);
    if (n.host) {
      n.L.rounds[n.L.round - 1] = r.duel;
      n.L.phase = n.L.round >= 2 || n.L.kind === 'coop' ? 'final' : 'between';
      if (n.L.kind === 'coop') n.L.coop = { won: r.won, hp: r.boss?.hp ?? 0, max: r.boss?.max ?? 1, name: r.boss?.name ?? 'The boss' };
      sendLobby();
      onlineResults();
    } else if ((n.L.phase === 'between' || n.L.phase === 'final') && n.L.rounds[n.L.round - 1]) onlineResults();
    else if (n.L.kind === 'coop' && r.won && peerGone(n)) coopFinishAlone(r);
    else {
      n.result = { rid: n.L.rid, r };
      h(`<div class="screen"><div class="panel" style="max-width:380px"><h2>Round Over</h2><p class="foot">Waiting for ${esc(n.L.names[0])}…</p></div></div>`);
    }
  }

  /** The round's (or match's) scores, as the host recorded them. */
  function onlineResults() {
    const n = app.net!, L = n.L, me = n.host ? 0 : 1;
    if (L.kind === 'coop') { coopResults(); return; }
    const final = L.phase === 'final';
    const total = (k: number) => L.rounds.reduce((a, rd) => a + (rd?.[k]?.score ?? 0), 0);
    const t0 = total(0), t1 = total(1);
    const winner = !final ? -1 : t0 === t1 ? 2 : t0 > t1 ? 0 : 1;
    track('duel', L.heroes[me], winner === me, L.rounds[L.round - 1]?.[me]?.stats, final, L.rid);
    const heading = !final ? `Round ${L.round} Complete` : winner === 2 ? "It's a Draw!" : winner === me ? 'You Win!' : `${L.names[winner as 0 | 1]} Wins!`;
    const rows = [0, 1].map((k) => {
      const hr = heroById(L.heroes[k]);
      const cells = [0, 1].map((ri) => `<td>${L.rounds[ri] ? L.rounds[ri][k].score.toLocaleString() : '–'}</td>`).join('');
      const st = L.rounds.filter(Boolean).map((rd) => rd[k].stats);
      const sum = (f: (s: DuelSide['stats']) => number) => st.reduce((a, x) => a + f(x), 0);
      const best = (f: (s: DuelSide['stats']) => number) => st.reduce((a, x) => Math.max(a, f(x)), 0);
      return `<tr class="${winner === k ? 'win' : ''}" style="--pc:${DUEL_COLORS[k]}">
      <th><img src="${heroImg(hr)}" alt=""/><span><b>${esc(L.names[k])}${k === me ? ' (you)' : ''}</b><small>${esc(hr.name)}</small></span></th>${cells}<td class="tot">${total(k).toLocaleString()}</td></tr>
      <tr class="sub"><td colspan="4"><b class="or">Orange ${sum((s) => s.orange ?? 0)}</b> · Pegs ${sum((s) => s.pegsHit)} · Best shot ${best((s) => s.biggestShot).toLocaleString()} · Free balls ${sum((s) => s.freeBalls)}</td></tr>`;
    }).join('');
    const happy = final && winner === me;
    const hostBtn = !final ? `<button class="btn primary" id="b-next">Round 2 · ${esc(L.names[1])} starts</button>` : '<button class="btn primary" id="b-nextlevel">Next Level</button>';
    const wait = !final ? `Waiting for ${esc(L.names[0])} to start round 2…` : `Waiting for ${esc(L.names[0])} to pick the next level…`;
    h(`<div class="screen results online-res ${happy ? 'win' : 'lose'}">
      ${happy ? '<div class="rays"></div>' : ''}
      <div class="res-card duel-card">
        ${heroMedal(heroById(L.heroes[winner === 1 ? 1 : winner === 0 ? 0 : me]))}
        <div class="ribbon"><span>${esc(heading)}</span></div>
        <div class="level-name">${esc(levelById(L.stage).name)} · Online Duel</div>
        <table class="duel-table">
          <thead><tr><th></th><th>Round 1</th><th>Round 2</th><th>Total</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${n.host ? '' : `<p class="foot wait-note">${wait}</p>`}
        ${replays.replayRowHTML(false)}
        <div class="row">
          ${n.host ? hostBtn : ''}
          <button class="btn secondary" id="b-leave">Leave Room</button>
        </div>
      </div></div>`);
    replays.wireReplayRow(app.lastReplay, () => {});
    if (happy) {
      audio.play('win', { volume: 0.4 });
      fireworks('.online-res.win');
    }
    on('#b-next', () => {
      if (!app.net?.peer) return;
      L.round = 2; L.phase = 'play'; L.seed = Math.floor(Math.random() * 1e9); L.rid = rid();
      sendLobby();
      startOnlineRound();
    });
    on('#b-nextlevel', () => {
      closeView(true);
      n.L = { ...newLobby(L.kind), names: L.names, phase: n.peer ? 'stage' : 'wait', stage: L.stage };
      n.choice = RANDOM;
      sendLobby();
      lobby();
    });
    on('#b-leave', () => exitOnline());
  }

  /** Co-op: the other player's connection dropped after the boss fell; this device shows the won fight on its own. */
  function coopFinishAlone(r: GameResult) {
    const n = app.net!, L = n.L;
    if (r.duel) L.rounds[0] = r.duel;
    L.phase = 'final';
    L.coop = { won: true, hp: 0, max: r.boss?.max ?? 1, name: r.boss?.name ?? 'The boss' };
    n.ended = L.rid;
    n.alone = L.rid;
    coopResults();
  }

  /** Co-op: how the fight against the boss went, and who did what. */
  function coopResults() {
    const n = app.net!, L = n.L, me = n.host ? 0 : 1, C = L.coop;
    const won = !!C?.won;
    // a won map opens the next one for both players (each in their own profile)
    const fresh = won ? unlockCoop(L.stage) : null;
    if (fresh) n.opened = { rid: L.rid, def: fresh };
    const opened = n.opened?.rid === L.rid ? n.opened.def : null;
    if (n.rec?.rid !== L.rid) n.rec = { rid: L.rid, r: recordCoop(L.stage, L.rounds[0], won, L.mastery ?? 0) };
    track('coop', L.heroes[me], won, L.rounds[0]?.[me]?.stats, true, L.rid);
    h(coopCardHTML({
      masteryTier: L.mastery, level: L.stage, names: L.names, heroes: L.heroes, sides: L.rounds[0], won, hp: C?.hp, max: C?.max, boss: C?.name, me, opened, rec: n.rec.r, replay: replays.replayRowHTML(false),
      foot: n.alone === L.rid ? `<p class="foot wait-note">${esc(L.names[1 - me])}'s connection dropped during the celebration. The win counts for both of you.</p>`
        : n.host ? '' : `<p class="foot wait-note">Waiting for ${esc(L.names[0])} to pick the next fight…</p>`,
      buttons: `${n.host ? `<button class="btn primary" id="b-nextlevel">${won && L.stage - 200 + 1 < COOP_LEVELS.length ? 'Next Boss' : 'Choose a Fight'}</button>` : ''}<button class="btn secondary" id="b-leave">Leave Room</button>`,
    }));
    coopFireworks(won);
    replays.wireReplayRow(app.lastReplay, () => {});
    on('#b-nextlevel', () => {
      closeView(true);
      const next = won && L.stage - 200 + 1 < COOP_LEVELS.length && coopIsOpen(L.stage - 200 + 1) ? L.stage + 1 : L.stage;
      n.L = { ...newLobby('coop'), names: L.names, phase: n.peer ? 'stage' : 'wait', stage: next };
      n.choice = RANDOM;
      sendLobby();
      lobby();
    });
    on('#b-leave', () => exitOnline());
  }

  function onlinePause() {
    h(`<div class="screen">
      <div class="panel" style="max-width:380px">
        <h2>Menu</h2>
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-cont">Back to the Game</button>
          <button class="btn secondary" id="b-settings">Settings</button>
          <button class="btn danger" id="b-quit">Leave Room</button>
        </div>
        <div class="foot">The game goes on while this menu is open.</div>
      </div></div>`);
    on('#b-cont', resume);
    on('#b-settings', () => settingsScreen(() => pause(true), true));
    on('#b-quit', () => exitOnline());
  }

  /** The room: players, invite, and whatever the current phase asks for. */
  function lobby() {
    const n = app.net;
    if (!n) return;
    const L = n.L, me = n.host ? 0 : 1, p = profile();
    const url = inviteUrl(n.room.key);
    let body = '';
    if (n.host && !n.peer) {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      body = `<div class="invite">
        <p>Send this link to a friend. Whoever opens it joins your room.</p>
        <div class="join-row"><input id="i-url" type="text" readonly value="${esc(url)}" aria-label="Invite link" /><button class="btn small" id="b-copy">Copy</button>${typeof navigator.share === 'function' ? '<button class="btn small" id="b-share">Share…</button>' : ''}</div>
        <div class="qr" aria-label="QR code of the invite link">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
        <small>Or let them scan the code with their phone camera.</small>
      </div>`;
    } else if (!n.peer) {
      body = `<p class="lobby-wait" id="l-wait">Looking for your friend's room…</p>`;
    } else if (L.phase === 'stage') {
      if (n.host && L.kind === 'coop') {
        body = `<h3>Choose the boss</h3>
        <div class="level-grid">${coopCards(L.stage)}</div>`;
      } else if (n.host) {
        const cards = LEVELS.map((Lv, i) => {
          const locked = i > (p?.herotrail.unlocked ?? 0);
          return `<div class="level-card ${locked ? 'locked' : ''} ${i === L.stage ? 'sel' : ''}" data-i="${i}" style="--bgimg:url(${BG}${Lv.theme.bg}_thumb.webp)">
          <div class="num">${i + 1}</div><img class="hero" src="${heroImg(heroById(Lv.heroId))}" alt=""/>
          <div class="name">${Lv.name}</div><div class="sub">${Lv.subtitle}</div>${locked ? `<div class="lock">${ICONS.lock}</div>` : ''}</div>`;
        }).join('');
        body = `<h3>Choose the level</h3>
        <div class="level-grid">
          <div class="level-card random" data-i="${RANDOM_LEVEL}"><div class="rnd-face">?</div><div class="name">Random Level</div><div class="sub">Any of your unlocked levels</div></div>
          ${cards}</div>
        <div class="foot">Both rounds are played on this level, ${DUEL_BALLS} balls each plus free balls. You shoot first in round 1, ${esc(L.names[1])} in round 2.</div>`;
      } else body = `<p class="lobby-wait">${esc(L.names[0])} is choosing ${L.kind === 'coop' ? 'a boss to fight together' : 'the level'}…</p>`;
    } else if (L.phase === 'heroes') {
      const ready = !!L.picks[me];
      body = `<h3>${esc(levelById(L.stage).name)}${L.kind === 'coop' ? ` · ${L.mastery ? MASTERY_NAMES[L.mastery] : 'Co-op'}` : ''} · Choose your hero</h3>
      <p class="foot" style="margin:-6px 0 10px;text-align:center">Both of you choose from the heroes ${n.host ? 'you have' : `${esc(L.names[0])} has`} unlocked.</p>
      <div class="heroes">${randomCard(n.choice === RANDOM)}${HEROES.map((hr) => {
          const locked = !L.pool.includes(hr.id);
          return `<div class="hero-card ${hr.id === n.choice ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}">
          <img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : hr.name}</b><small>${locked ? 'Not unlocked by the host' : hr.title}</small><span class="pw">${locked ? '???' : hr.powerName}</span></div></div>`;
        }).join('')}</div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="b-ready" ${ready ? 'disabled' : ''}>${ready ? 'Ready!' : 'Ready'}</button></div>`;
    } else body = `<p class="lobby-wait">Getting ready…</p>`;

    h(`<div class="screen">
      ${backBtn()}
      <div class="panel lobby levels" style="max-width:900px">
        <h2>${L.kind === 'coop' ? 'Online Co-op' : L.kind === 'wild' ? 'Wildwood Co-op' : 'Online Duel'}</h2>
        <div class="net-status" id="l-status"></div>
        <div class="duel-slots">${lobbySlots()}</div>
        ${body}
        <div class="row" style="margin-top:14px"><button class="btn secondary small" id="b-leave">Leave Room</button></div>
      </div></div>`);
    lobbyStatus();
    on('#b-back', () => exitOnline());
    on('#b-leave', () => exitOnline());
    on('#b-copy', () => {
      const inp = $('#i-url') as HTMLInputElement;
      navigator.clipboard?.writeText(url).then(() => toast('Invite link copied'), () => { inp.select(); toast('Select the link and copy it'); });
    });
    on('#b-share', () => { navigator.share?.({ title: 'Glowpeg Grove', text: 'Join me in Glowpeg Grove!', url }).catch(() => {}); });
    ui.querySelectorAll<HTMLElement>('.lobby .level-card').forEach((el) =>
      el.addEventListener('click', () => {
        const i = Number(el.dataset.i);
        if (i < 100 && i > (p?.herotrail.unlocked ?? 0)) { toast('Unlock it on the Hero Trail first'); return; }
        if (el.dataset.locked) { toast(lockedCoopText(i)); return; }
        if (!app.net?.host || !app.net.peer) return;
        const start = (m: number) => {
          if (!app.net?.host || !app.net.peer) return;
          app.net.L.stage = i >= 100 ? i : resolveLevel(i);
          app.net.L.mastery = i >= 200 ? Math.min(m, masteryOpen(i - 200)) : 0;
          app.net.L.phase = 'heroes';
          app.net.L.picks = [null, null];
          app.net.choice = RANDOM;
          sendLobby();
          lobby();
        };
        if (i >= 200) pickMastery(i, start); else start(0);
      }),
    );
    ui.querySelectorAll<HTMLElement>('.lobby .hero-card').forEach((el) =>
      el.addEventListener('click', () => {
        if (el.dataset.locked === 'true') { toast(app.net?.host ? `${joinsText(el.dataset.id!)} of the Hero Trail.` : 'The host has not unlocked this hero yet'); return; }
        if (!app.net) return;
        app.net.choice = el.dataset.id!;
        // changing the hero after Ready takes the Ready back
        if (app.net.L.picks[me]) { app.net.L.picks[me] = null; if (!app.net.host) app.net.room.send({ t: 'pick', hero: null }); else sendLobby(); refreshSlots(); }
        ui.querySelectorAll<HTMLElement>('.lobby .hero-card').forEach((c) => c.classList.toggle('sel', c === el));
        const b = $('#b-ready') as HTMLButtonElement | null;
        if (b) { b.disabled = false; b.textContent = 'Ready'; }
      }),
    );
    on('#b-ready', () => {
      if (!app.net) return;
      // Random stays Random (for both players) until the duel starts
      const hero = app.net.choice === RANDOM ? RANDOM : poolHero(app.net.choice, app.net.L.pool);
      app.net.L.picks[me] = hero;
      if (app.net.host) { hostMaybeStart(); if (app.net.L.phase === 'heroes') sendLobby(); }
      else app.net.room.send({ t: 'pick', hero });
      if (app.net.L.phase === 'heroes') { refreshSlots(); const b = $('#b-ready') as HTMLButtonElement | null; if (b) { b.disabled = true; b.textContent = 'Ready!'; } }
    });
  }

  /** The two players at the top of the room. */
  function lobbySlots() {
    const n = app.net!, L = n.L, me = n.host ? 0 : 1;
    const slot = (k: number) => {
      const name = L.names[k];
      const pick = L.phase === 'heroes' ? L.picks[k] : L.phase === 'play' ? L.heroes[k] : null;
      if (k !== me && !n.peer) return `<div class="duel-slot empty" style="--pc:${DUEL_COLORS[k]}"><div class="rnd-face">?</div><span><b>${n.host ? 'Waiting for a friend…' : 'Host'}</b><small>&nbsp;</small></span></div>`;
      const sub = L.phase === 'heroes' ? (pick ? `Ready · ${pick === RANDOM ? 'Random hero' : esc(heroById(pick).name)}` : 'Choosing a hero…') : k === 0 ? 'Host' : 'Guest';
      const face = pick === RANDOM ? '<div class="rnd-face">?</div>' : pick ? `<img src="${heroImg(heroById(pick))}" alt=""/>` : '<div class="rnd-face">✦</div>';
      return `<div class="duel-slot" id="l-slot${k}" style="--pc:${DUEL_COLORS[k]}">${face}<span><b>${esc(k === me ? `${myName()} (you)` : name || '…')}</b><small>${sub}</small></span></div>`;
    };
    return `${slot(0)}<span class="vs">${L.kind === 'coop' ? '&amp;' : 'VS'}</span>${slot(1)}`;
  }
  const refreshSlots = () => { const el = ui.querySelector('.lobby .duel-slots'); if (el && app.net) el.innerHTML = lobbySlots(); };

  /** The connection line at the top of the room (refreshed without rebuilding the screen). */
  function lobbyStatus() {
    const n = app.net, el = ui.querySelector<HTMLElement>('#l-status');
    if (!n || !el) return;
    const on = n.room.online;
    const peer = n.peer ? n.room.peerList.find(([id]) => id === n.peer)?.[1] : undefined;
    let txt = on ? `<i class="dot ok"></i>Connected · encrypted` : `<i class="dot"></i>Connecting…`;
    if (peer?.away) txt += ` · <b>${esc(peer.name)}'s connection dropped</b>`;
    if (n.verClash) txt += ` · <b>Your friend has version ${esc(n.verClash)} (you: ${VERSION}). Both should reload the game.</b>`;
    if (!n.host && !n.peer && Date.now() - n.since > 12000) txt += ' · <b>No one is in this room. Check the link, or ask your friend to open the room again.</b>';
    el.innerHTML = txt;
  }

  return { onlineMenu, openRoom, onlineRoundEnd, onlinePause };
}
export type OnlineScreens = ReturnType<typeof createOnlineScreens>;
