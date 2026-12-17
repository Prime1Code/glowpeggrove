// Wildwood: the Skill Tree, where Seeds of Light buy skills. Made by createWildwoodScreens (wildscreens.ts), which
// hands over what they share as `w`.

import { audio } from './audio';
import {
  loadWild, hasSkill, canBuySkill, skillNow, litOnTheWay, skillOpen, skillById, SKILLS, BRANCHES, MASTERY_TIERS, masteryOpen, tierIndex,
} from './wildwood';
import { drawTree, TREE, PEG_ART, type TreeState } from './wildview';
import type { WildCore } from './wildscreens';
import type { WildShop } from './wildshop';
import type { WildCoop } from './wildcoop';

export function createWildTree(w: WildCore & WildShop & WildCoop) {
  const { $, c, esc, h, leaveTree, me, on, run, save, wildHeroPick, wildMenu } = w;
  const { infoBtn, infoDialog, pn, coopHere, coopLeaveAsk } = w;
  function wildTree(sel = 'heart', lit: string | null = null) {
    w.book = loadWild(me());
    const fromRun = w.treeFrom === 'run' && !!(w.co ? coopHere() : w.book.run);
    const coopNew = w.treeFrom === 'coop' && !!w.co?.nr;
    const state = (id: string): TreeState => {
      const n = TREE[id];
      if (n.root) return 'own';
      const s = skillById(id)!;
      return hasSkill(w.book, id) ? 'own' : skillOpen(w.book, s) ? 'avail' : 'locked';
    };
    const masteryTier = coopNew ? w.co!.nr!.mastery : tierIndex(w.book.mastery), msel = sel.startsWith('mastery') ? +sel.slice(7) : -1;
    if (msel < 0 && !TREE[sel]) sel = 'heart';
    const lit0 = SKILLS.filter((s) => hasSkill(w.book, s.id)).length;
    h(`<div class="screen wild-screen">
        ${c.backBtn()}
        <div class="panel wild-tree2">
          <h2>Skill Tree</h2>
          <div class="wt-top">
            <div class="wt-seeds"><span>✦</span><b>${w.book.seeds}</b><small>Seeds of Light</small></div>
            <div class="wt-stat"><b>${lit0} / ${SKILLS.length}</b><small>pegs lit</small></div>
            ${fromRun ? '' : '<button class="btn primary" id="b-wgo">Choose your hero</button>'}
          </div>
          <p class="foot wt-hint">${coopNew ? `A co-op run with ${pn()}: light your skills, then choose your hero. Your skills and relics count on your own shots only.` : fromRun ? 'Skills marked “at once” work in this run straight away; the others count from your next run on.' : 'Light your skills before you set out: they work from the first level on.'}</p>
          <div class="wt-mastery">
            <div class="wt-mhead"><b>Mastery</b><small>${masteryTier >= 0 ? `${MASTERY_TIERS[masteryTier].name} · ${esc(MASTERY_TIERS[masteryTier].title)}` : 'Off · normal runs'}</small></div>
            <div class="wt-mrow" style="--fill:${masteryTier < 0 ? 0 : masteryTier / 4}">
              ${MASTERY_TIERS.map((T, i) => {
                const open = masteryOpen(w.book, i), cls = [open ? 'open' : 'locked', masteryTier >= i ? 'on' : '', masteryTier === i ? 'cur' : '', msel === i ? 'sel' : ''].join(' ');
                return `<button class="wt-m ${cls}" data-m="${i}" aria-label="${T.name} · ${esc(T.title)}${open ? '' : ' (locked)'}"><span class="gem"><img src="${PEG_ART.red}" alt=""/><i>${['I', 'II', 'III', 'IV', 'V'][i]}</i>${open ? '' : `<img class="lk" src="${import.meta.env.BASE_URL}ui/lock.webp" alt=""/>`}</span><small>${esc(T.title)}</small></button>`;
              }).join('')}
            </div>
          </div>
          <div class="wt-layout">
            <div class="wt-box"><div class="wt-scroll" id="wt-scroll"><svg class="wt-svg" role="img" aria-label="Skill tree"></svg></div>${infoBtn('b-wthelp', 'About the Skill Tree')}</div>
            <div class="wm-side"><div class="wm-card" id="wt-info"></div></div>
          </div>
          <div class="foot">Seeds of Light come from every Wildwood Run, more the further you get and the higher your mastery.</div>
        </div></div>`);
    on('#b-back', fromRun ? leaveTree : coopNew ? coopLeaveAsk : wildMenu);
    on('#b-wgo', () => wildHeroPick());
    // the branches and how the tree works: in a dialog behind the info button on the tree
    on('#b-wthelp', () => infoDialog('Skill Tree', `<div class="info-rows">${BRANCHES.map((b) => `<div class="info-row"><img src="${PEG_ART[b.peg]}" alt=""/><div><b style="color:${b.hex}">${b.name}</b><small>${b.theme}</small></div></div>`).join('')}
      <div class="info-row"><img src="${PEG_ART.red}" alt=""/><div><b style="color:#ff6a5a">Mastery</b><small>The red row above the tree: optional harder runs for more Seeds</small></div></div></div>
      <p class="ib-text">Every skill is a peg: light it with Seeds of Light to grow the tree. A bright peg in a golden ring can be lit now; a dark peg with a padlock needs the skill below it first. Skills only work in the Wildwood.</p>`));
    const svg = c.ui.querySelector<SVGSVGElement>('.wt-svg')!;
    drawTree(svg, { state, sel, onSelect: (id) => wildTree(id) }, lit);
    c.ui.querySelectorAll<HTMLElement>('.wt-m').forEach((b) => { b.onclick = () => wildTree('mastery' + b.dataset.m); });
    const box = $('#wt-scroll');
    const keep = wtScroll;
    requestAnimationFrame(() => { box.scrollLeft = keep ?? (box.scrollWidth - box.clientWidth) / 2; });
    box.addEventListener('scroll', () => { wtScroll = box.scrollLeft; });
    // the card for the chosen peg
    const card = $('#wt-info');
    if (msel >= 0) {
      const T = MASTERY_TIERS[msel], open = masteryOpen(w.book, msel);
      card.innerHTML = `<div class="wm-head"><img src="${PEG_ART.red}" alt="" style="${open ? '' : 'opacity:.55'}"/><div><div class="kick">${T.name}</div><h3>${T.title}</h3></div></div><p>${esc(T.desc)}</p>
        <div class="wm-rows"><div><span>Seeds of Light</span><b>+${Math.round(T.bonus * 100)}%</b></div><div><span>Includes</span><span>Every mastery tier below it</span></div><div><span>Opens</span><span>${msel === 0 ? 'Defeat a boss once' : `Win a run on ${MASTERY_TIERS[msel - 1].name}`}</span></div></div>`;
      if (coopNew) card.insertAdjacentHTML('beforeend', `<p class="foot" style="text-align:left;margin-top:8px">${pn() === 'Your friend' ? 'The host' : w.co!.link.host ? 'You' : pn()} chose the mastery tier of this co-op run.</p>`);
      else if (open) {
        const b = document.createElement('button'); b.className = 'btn'; b.textContent = masteryTier === msel ? 'Turn mastery off' : `Run on ${T.name}`;
        // the book keeps the tier's number (0 off)
        b.onclick = () => { w.book.mastery = masteryTier === msel ? 0 : msel + 1; save(); wildTree(sel); }; card.appendChild(b);
        card.insertAdjacentHTML('beforeend', `<p class="foot" style="text-align:left;margin-top:8px">${fromRun ? 'The mastery tier counts from your next new run on.' : 'The mastery tier counts for the run you are about to start.'}</p>`);
      }
      return;
    }
    const n = TREE[sel], st = state(sel);
    if (n.root) {
      card.innerHTML = `<div class="wm-head"><img src="${PEG_ART.orange}" alt=""/><div><div class="kick">Root</div><h3>Heartwood</h3></div></div><p>The seed of the tree. You start with 7 Seeds of Light, enough for two first skills; every Wildwood Run brings more. Light the pegs above with them. Tap any peg to see what it does.</p>`;
    } else {
      const s = skillById(sel)!, br = BRANCHES[s.branch];
      const needs = s.needs.map((x) => skillById(x)!.name);
      card.innerHTML = `<div class="wm-head"><img src="${PEG_ART[br.peg]}" alt="" style="${st === 'locked' ? 'opacity:.55' : ''}"/><div><div class="kick">${br.name}</div><h3>${esc(s.name)}</h3></div></div><p>${esc(s.desc)}</p>
        <div class="wm-rows"><div><span>Cost</span><b>${s.cost} ✦</b></div>${needs.length ? `<div><span>Needs</span><span style="text-align:right">${needs.map(esc).join(s.any ? ' or ' : ' + ')}</span></div>` : ''}<div><span>Status</span><span>${st === 'own' ? 'Lit' : st === 'avail' ? 'Ready' : 'Locked'}</span></div>${fromRun && st !== 'own' ? `<div><span>Lit now</span><span>${skillNow(s.id) ? 'Works at once' : 'From your next run'}</span></div>` : ''}</div>`;
      if (st !== 'own') {
        const b = document.createElement('button'); b.className = 'btn'; b.textContent = `Light it · ${s.cost} ✦`;
        b.disabled = !canBuySkill(w.book, s);
        b.onclick = () => {
          if (!canBuySkill(w.book, s)) return;
          w.book.seeds -= s.cost; w.book.tree.push(s.id);
          if (fromRun) litOnTheWay(run(), s.id);
          audio.play('gem', { volume: 0.6, rate: 1.1 });
          save(); wildTree(sel, sel);
        };
        card.appendChild(b);
        if (st === 'avail' && w.book.seeds < s.cost) card.insertAdjacentHTML('beforeend', `<p class="foot" style="text-align:left;margin-top:8px">${s.cost - w.book.seeds} more Seeds of Light needed.</p>`);
      }
    }
  }
  let wtScroll: number | null = null;

  return { wildTree };
}
export type WildTree = ReturnType<typeof createWildTree>;
