// Rewards in a Wildwood Run outside a level: a run starts, a level starts (balls), a level is won or lost, the player
// rests at a shrine, a won level had a colour lit in full. Each reward block counts on its own; RunRewards adds them
// up per trigger and keeps the names of the relics and skills they came from (for the lines after a level).

import type { PegColor } from '../game/mods';
import type { Effect, Gift, LevelKind, RunTrigger } from './types';

/** An entry with effects: a skill, a relic or a Mastery Tier, by its name. */
export interface EffectSource { name: string; effects: readonly Effect[] }
/** A sum, and the names of the entries it came from (in their order: skills, relics, Mastery). */
export interface RewardSum { n: number; names: string[] }
/** What a reward's trigger is checked against. */
export interface RewardFilter { kind?: LevelKind; elite?: boolean; color?: PegColor }

export class RunRewards {
  constructor(private readonly sources: readonly EffectSource[]) {}

  /** The reward blocks of a trigger that count here (a won level's kind, an elite level, a cleared colour). */
  private blocks(when: RunTrigger, give: Gift, f: RewardFilter) {
    const out: { e: Effect; name: string }[] = [];
    for (const s of this.sources) for (const e of s.effects) {
      if (e.key !== 'reward' || e.when !== when || e.give !== give) continue;
      if (when === 'levelWon' && e.kinds?.length && (!f.kind || !e.kinds.includes(f.kind))) continue;
      if (when === 'levelStart' && e.elite && !f.elite) continue;
      if (when === 'colorCleared' && (e.color ?? 'green') !== f.color) continue;
      out.push({ e, name: s.name });
    }
    return out;
  }
  private static sum(list: { e: Effect; name: string }[], v: (e: Effect) => number): RewardSum {
    const names: string[] = [];
    let n = 0;
    for (const { e, name } of list) { const k = v(e); if (!k) continue; n += k; if (!names.includes(name)) names.push(name); }
    return { n, names };
  }

  /** Whether any reward goes off on this trigger. */
  has(when: RunTrigger) { return this.sources.some((s) => s.effects.some((e) => e.key === 'reward' && e.when === when)); }
  /** Balls (counts add up; negative ones take balls away). */
  balls(when: RunTrigger, f: RewardFilter = {}) { return RunRewards.sum(this.blocks(when, 'balls', f), (e) => e.n ?? 0); }
  /** Coins as a count. */
  coins(when: RunTrigger, f: RewardFilter = {}) { return RunRewards.sum(this.blocks(when, 'coins', f), (e) => (e.pct ? 0 : e.n ?? 0)); }
  /** Coins as a share (percent) of the coins held; the shares add up. */
  coinShare(when: RunTrigger, f: RewardFilter = {}) { return RunRewards.sum(this.blocks(when, 'coins', f), (e) => e.pct ?? 0); }
  /** Power charges (rest: for the next level), with what heroes whose power goes off at once get instead. */
  charges(when: RunTrigger, f: RewardFilter = {}) { return this.blocks(when, 'charges', f).map(({ e }) => e); }
  /** The entries that give this on this trigger, by name. */
  from(when: RunTrigger, give: Gift, f: RewardFilter = {}) { return [...new Set(this.blocks(when, give, f).map((b) => b.name))]; }
}

/** "Acorn Cache II", "Acorn Cache II + Gold Vein": who a line after a level thanks. */
export const sourceName = (s: RewardSum, fallback: string) => (s.names.length ? s.names.join(' + ') : fallback);
