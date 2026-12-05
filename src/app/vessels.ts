import type { Job, TankDefDraft, Vessel } from './store';

/** Letters and digits only, lower case: "M/T Star-10" and "mt star 10" read the same. */
const plain = (s: string) => s.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The saved vessel with exactly this name (case, spacing and punctuation aside). */
export function vesselNamed(vessels: Vessel[], name: string): Vessel | null {
  const q = plain(name);
  return q === '' ? null : (vessels.find((v) => plain(v.name) === q) ?? null);
}

/**
 * Saved vessels for what has been typed so far. Nothing typed: the ones gauged most recently first.
 * Otherwise the name (or the IMO number) has to contain the text; an exact name comes first, then the
 * names that start with it.
 */
export function findVessels(vessels: Vessel[], jobs: Job[], query: string): Vessel[] {
  const q = plain(query);
  const byName = (a: Vessel, b: Vessel) => a.name.localeCompare(b.name);
  if (q === '') {
    const last = new Map<string, number>();
    for (const j of jobs) last.set(j.vesselId, Math.max(last.get(j.vesselId) ?? 0, j.createdAt));
    return [...vessels].sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0) || byName(a, b));
  }
  const rank = (v: Vessel) => {
    const n = plain(v.name);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    return n.includes(q) || (v.imo !== '' && plain(v.imo).includes(q)) ? 2 : 3;
  };
  return vessels
    .map((v) => ({ v, r: rank(v) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || byName(a.v, b.v))
    .map((x) => x.v);
}

/**
 * The table reference height of one tank, typed while gauging: it belongs to the vessel, so the next
 * job on her finds it filled in. A tank taken out of the layout keeps its own figure too.
 */
export function withTankRh(v: Vessel, tankId: string, rh: string): Vessel {
  const put = (list: TankDefDraft[]) => list.map((d) => (d.id === tankId ? { ...d, rh } : d));
  return { ...v, tanks: put(v.tanks), ...(v.removed ? { removed: put(v.removed) } : {}) };
}
