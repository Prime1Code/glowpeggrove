// Restore: every save that can still be found on this device, for a profile that was lost.
// Sources, best first: the backups the game keeps of its saves (see storage.ts), the save keys of versions before
// 99 (left untouched when they were migrated), and as a last resort a profile rebuilt from its replays (best
// scores, stars and stages cleared of the games it still has replays of).
import { listBackups, loadSlot, newSlot, readKey, SLOT_COUNT, type SaveSlot } from './storage';
import { listReplays } from './replay';
import { stageById } from './bosses';
import { starsFor } from './progress';
import { STAGES } from './stages';

export interface Restorable {
  slot: SaveSlot;
  /** where it was found, as the Restore screen names it */
  from: string;
  /** a profile rebuilt from replays holds only part of the progress */
  partial?: boolean;
}

const ownerOf = (s: SaveSlot) => `${s.name}|${s.created}`;
const clone = (s: SaveSlot) => JSON.parse(JSON.stringify(s)) as SaveSlot;
const cleared = (s: SaveSlot) => Object.values(s.herotrail.cleared).filter(Boolean).length;
const slotsOf = (raw: unknown): unknown[] => {
  const o = raw as { slots?: unknown[] } | unknown[] | null;
  return Array.isArray(o) ? o : Array.isArray(o?.slots) ? o.slots : [];
};
function read(raw: unknown): SaveSlot | null {
  try { return raw ? loadSlot(clone(raw as SaveSlot)) : null; } catch { return null; }
}

/** Saves found on this device, newest version of each profile first; `current` are the profiles in the slots now
 *  (a copy that is the same or older than one of them is left out). */
export function findRestorable(current: (SaveSlot | null)[]): Restorable[] {
  const found: Restorable[] = [];
  for (const b of listBackups()) {
    let o: unknown = null;
    try { o = JSON.parse(b.saves); } catch { continue; }
    const when = new Date(b.at).toLocaleString();
    for (const raw of slotsOf(o).slice(0, SLOT_COUNT)) { const s = read(raw); if (s) found.push({ slot: s, from: `Backup from ${when}` }); }
  }
  for (const key of ['glowpeg.slots.v2', 'glowpeg.slots.v1']) {
    for (const raw of slotsOf(readKey<unknown>(key, null))) { const s = read(raw); if (s) found.push({ slot: s, from: 'Save of an older version' }); }
  }
  found.push(...fromReplays());

  // one entry per profile and progress: the most progress first, then the most recent
  const now = new Map(current.filter((s): s is SaveSlot => !!s).map((s) => [ownerOf(s), s]));
  const score = (r: Restorable) => cleared(r.slot) * 1e13 + r.slot.updated;
  const best = new Map<string, Restorable>();
  for (const r of found.sort((a, b) => score(b) - score(a) || Number(!!a.partial) - Number(!!b.partial))) {
    const key = ownerOf(r.slot), mine = now.get(key);
    // nothing to win over the profile in its slot: same progress, not newer
    if (mine && cleared(mine) >= cleared(r.slot) && mine.updated >= r.slot.updated) continue;
    if (!best.has(key)) best.set(key, r);
  }
  return [...best.values()];
}

/** A profile rebuilt from the replays still kept for it (each replay knows the profile it was played in). */
function fromReplays(): Restorable[] {
  const by = new Map<string, SaveSlot>();
  for (const r of listReplays().sort((a, b) => a.h.at - b.h.at)) {
    if (!r.by) continue;
    const cut = r.by.lastIndexOf('|'), created = Number(r.by.slice(cut + 1));
    if (cut < 1 || !Number.isFinite(created)) continue;
    let s = by.get(r.by);
    if (!s) { s = newSlot(r.by.slice(0, cut)); s.created = created; s.updated = 0; by.set(r.by, s); }
    const h = r.h, res = h.res;
    s.updated = Math.max(s.updated, h.at);
    s.stats.runs++;
    if (res.won) s.stats.wins++;
    const L = stageById(h.stage);
    if ((h.mode === 'herotrail' || h.mode === 'quick') && L && h.stage < STAGES.length) {
      const rec = h.mode === 'herotrail' ? s.herotrail : s.quick;
      rec.best[h.stage] = Math.max(rec.best[h.stage] ?? 0, res.score);
      rec.stars[h.stage] = Math.max(rec.stars[h.stage] ?? 0, starsFor(L, res.score, res.won, res.shots));
      if (h.mode === 'herotrail' && res.won) {
        s.herotrail.cleared[h.stage] = true;
        s.herotrail.unlocked = Math.max(s.herotrail.unlocked, h.stage + 1);
      }
    } else if (h.mode === 'daily' && h.day) {
      const d = (s.daily[h.day] ??= { best: 0, tries: 0, won: false });
      d.best = Math.max(d.best, res.score);
      d.tries++;
      d.won ||= res.won;
    } else if (h.mode === 'endless') {
      s.endless.best = Math.max(s.endless.best, res.score);
    }
  }
  return [...by.values()].filter((s) => s.updated > 0).map((slot) => ({ slot, from: 'Rebuilt from replays', partial: true }));
}
