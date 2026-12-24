/**
 * One text, changed in two places at once: both changes on top of what it was,
 * line by line, and within a line word by word.
 */

import { fingerprint, likeness } from './similar';

const LONGEST = 3000;

/** The place in `b` of every piece of `a` that both have, in the same order. */
function common(a: string[], b: string[]): Map<number, number> {
  const pairs = new Map<number, number>();
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) pairs.set(start, start++);
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const n = a.length - start - end;
  const m = b.length - start - end;
  if (n > 0 && m > 0 && n <= LONGEST && m <= LONGEST) {
    const width = m + 1;
    const best = new Uint16Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        best[i * width + j] = a[start + i] === b[start + j] ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (a[start + i] === b[start + j]) pairs.set(start + i++, start + j++);
      else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i += 1;
      else j += 1;
    }
  }
  for (let k = end; k > 0; k--) pairs.set(a.length - k, b.length - k);
  return pairs;
}

type Pieces = string[];
const alike = (a: Pieces, b: Pieces) => a.length === b.length && a.every((x, i) => x === b[i]);

/** `both` says what stands where the two changed the same place; null ends it. */
function mergePieces(was: Pieces, mine: Pieces, theirs: Pieces, both: (was: Pieces, mine: Pieces, theirs: Pieces) => Pieces | null): Pieces | null {
  const inMine = common(was, mine);
  const inTheirs = common(was, theirs);
  const out: Pieces = [];
  for (let i = 0, j = 0, k = 0; ; ) {
    let n = i;
    while (n < was.length && !(inMine.has(n) && inTheirs.has(n))) n += 1;
    const [o, a, b] = [was.slice(i, n), mine.slice(j, inMine.get(n)), theirs.slice(k, inTheirs.get(n))];
    const part = alike(o, a) || alike(a, b) ? b : alike(o, b) ? a : both(o, a, b);
    if (!part) return null;
    out.push(...part);
    if (n === was.length) return out;
    out.push(was[n]);
    i = n + 1;
    j = inMine.get(n)! + 1;
    k = inTheirs.get(n)! + 1;
  }
}

const isBlank = (pieces: Pieces) => pieces.every((x) => !x.trim());

/** Which of the two was written later; null when that is not known. */
export type Later = 'mine' | 'theirs' | null;

/**
 * Both wrote something new at the same place, and both of it stays: first what
 * goes on in the line, else what was written first, so that nobody's words come
 * into the middle of what is being typed. Without times it goes by the alphabet:
 * it must be the same whichever device puts it together. Null when it looks
 * like one thing, written twice.
 */
function bothNew(mine: string, theirs: string, later: Later): Pieces | null {
  if (mine.includes(theirs.trim())) return [mine];
  if (theirs.includes(mine.trim())) return [theirs];
  if (likeness(fingerprint(mine), fingerprint(theirs)) > 0.5) return null;
  const goesOn = (s: string) => !/^[ \t]*\n/.test(s);
  const mineFirst = goesOn(mine) !== goesOn(theirs) ? goesOn(mine) : later ? later === 'theirs' : mine < theirs;
  return mineFirst ? [mine, theirs] : [theirs, mine];
}

/** New words behind new words, with one space or line break between them, and none before a comma. */
const inLine = (words: Pieces) => words.reduce((a, b) => (/^[\s,.;:!?…،؛؟)»”]/.test(b) ? a.trimEnd() + b : /\s$/.test(a) ? a + b : `${a} ${b}`));

/** Spaces, words and the signs between them: a comma behind a word changes the comma, not the word. In "don't" and "3.5" it is part of it. */
const PIECE = /\s+|[\p{L}\p{M}\p{N}]+(?:[^\s\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}]+)*|[^\s\p{L}\p{M}\p{N}]+/gu;
const wordsOf = (lines: Pieces) => lines.join('\n').match(PIECE) ?? [];

/** Within the same lines both may still have changed different words. */
function mergeWords(was: Pieces, mine: Pieces, theirs: Pieces, later: Later): Pieces | null {
  const [o, a, b] = [was, mine, theirs].map(wordsOf);
  // Hardly a word left of what it was: two new texts, not two changes.
  if (common(o, a).size * 2 < o.length || common(o, b).size * 2 < o.length) return null;
  const both = (gap: Pieces, x: Pieces, y: Pieces) => {
    const kept = isBlank(gap) ? bothNew(x.join(''), y.join(''), later) : null;
    return kept && [inLine(kept)];
  };
  return mergePieces(o, a, b, both)?.join('').split('\n') ?? null;
}

/** Null where both changed the same words, each in their own way. */
export function mergeText(was: string, mine: string, theirs: string, later: Later = null): string | null {
  if (!was.trim()) return bothNew(mine, theirs, later)?.join('\n\n') ?? null;
  const both = (o: Pieces, a: Pieces, b: Pieces) => (isBlank(o) ? bothNew(a.join('\n'), b.join('\n'), later) : mergeWords(o, a, b, later));
  return mergePieces(was.split('\n'), mine.split('\n'), theirs.split('\n'), both)?.join('\n') ?? null;
}

const filled = (lines: Pieces) => lines.map((l) => l.trim()).filter(Boolean);

/** The same for an unfinished page: where both wrote in the same place, both are kept. */
export function mergePage(was: string, mine: string, theirs: string): string {
  // Two devices that put the same together in another order must come to rest.
  if (mine !== was && alike(filled(mine.split('\n')).sort(), filled(theirs.split('\n')).sort())) return theirs;
  const both = (o: Pieces, a: Pieces, b: Pieces): Pieces => {
    const [x, y] = [filled(a), filled(b)];
    if (x.every((l) => y.some((z) => z.includes(l)))) return b;
    if (y.every((l) => x.some((z) => z.includes(l)))) return a;
    // Two paragraphs are two lessons: they never go into one line.
    return (isBlank(o) ? null : mergeWords(o, a, b, null)) ?? [...a.join('\n').trimEnd().split('\n'), '', ...b];
  };
  return mergePieces(was.split('\n'), mine.split('\n'), theirs.split('\n'), both)!.join('\n');
}

/** Which text of `list` each of `was` has become: the same one, or else the one most like it. */
function becameIn(was: string[], list: string[]): Array<number | undefined> {
  const taken = new Set<number>();
  const at = was.map((x) => {
    const i = list.findIndex((y, k) => y === x && !taken.has(k));
    return i < 0 || !taken.add(i) ? undefined : i;
  });
  const prints = list.map(fingerprint);
  const pairs = was.flatMap((x, k) => (at[k] !== undefined ? [] : prints.map((p, i) => ({ k, i, score: taken.has(i) ? 0 : likeness(fingerprint(x), p) }))));
  for (const { k, i, score } of pairs.sort((p, q) => q.score - p.score || p.k - q.k || p.i - q.i)) {
    if (score < 0.5 || at[k] !== undefined || taken.has(i)) continue;
    at[k] = i;
    taken.add(i);
  }
  return at;
}

/**
 * A list of texts, changed in two places: each text is kept whole. Where both
 * changed the same one it is merged by words, or else both are there. One that
 * was written on in one place, while another one was added in the other, is
 * still the same text.
 */
export function mergeList(was: string[], mine: string[], theirs: string[]): string[] {
  const one = (x: string, a: string, b: string) => (a === b || b === x ? a : a === x ? b : (mergeText(x, a, b) ?? [a, b]));
  const both = (o: Pieces, a: Pieces, b: Pieces): Pieces => {
    if (o.length === a.length && o.length === b.length) return o.flatMap((x, i) => one(x, a[i], b[i]));
    const [inA, inB] = [becameIn(o, a), becameIn(o, b)];
    const used = new Set<number>();
    const out = a.flatMap((x, i) => {
      const k = inA.indexOf(i);
      if (k < 0) return x;
      const j = inB[k];
      // Taken away there: it goes, unless it was changed here.
      if (j === undefined) return x === o[k] ? [] : x;
      used.add(j);
      return one(o[k], x, b[j]);
    });
    const isGone = (y: string, j: number) => inB.includes(j) && y === o[inB.indexOf(j)];
    return [...out, ...b.filter((y, j) => !used.has(j) && !isGone(y, j) && !a.includes(y))];
  };
  return mergePieces(was, mine, theirs, both)!;
}
