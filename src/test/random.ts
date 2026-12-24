/** A small seeded generator, so a failing case can be run again. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T,>(xs: readonly T[]): T => xs[int(xs.length)];
  const chance = (p: number) => next() < p;
  const some = <T,>(xs: readonly T[], max: number): T[] => {
    const pool = [...xs];
    const out: T[] = [];
    for (let i = int(max + 1); i > 0 && pool.length > 0; i--) out.push(pool.splice(int(pool.length), 1)[0]);
    return out;
  };
  return { next, int, pick, chance, some };
}
export type Random = ReturnType<typeof seeded>;
