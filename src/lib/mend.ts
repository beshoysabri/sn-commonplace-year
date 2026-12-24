/**
 * A text comes back from a chat or an old list with one word changed. On its
 * way it lost its curly quotation marks, its stars, the > in front of a line
 * and the line breaks of a verse. Only what was changed goes into the lesson:
 * every word that is the same stays as it stands there, with all its marks.
 */

interface Token {
  /** What stands in front of it: space, line breaks, and what the reader doesn't see. */
  gap: string;
  text: string;
  /** How it is compared: every kind of quotation mark is the same one, and stars don't count. */
  key: string;
  /** Which quote of its text it belongs to. */
  part: number;
}

/** The marks around a quote as a whole. The lesson's own win. */
interface Around {
  open: string;
  close: string;
}

interface Text {
  tokens: Token[];
  around: Around[];
}

const QUOTE = '["“”„‟«»]';
const STAR = '[*_~`]';
const OPENS = new RegExp(`^${STAR}*${QUOTE}`);
const CLOSES = new RegExp(`${QUOTE}${STAR}*$`);
const MARKS = new RegExp(QUOTE, 'g');
const [BEFORE, BEHIND] = [new RegExp(`^${STAR}+`), new RegExp(`${STAR}+(?=[^\\p{L}\\p{N}]*$)`, 'u')];

const hasQuote = (s: string) => s.search(MARKS) >= 0;
const evenQuotes = (s: string) => s.replace(MARKS, '"').replace(/[’‘]/g, "'");
const withoutStars = (s: string) => s.replace(BEFORE, '').replace(BEHIND, '') || s;
const hasStars = (s: string) => withoutStars(s) !== s;
const lineBreaks = (gap: string) => Math.min(2, gap.split('\n').length - 1);
const stronger = (a: string, b: string) => (lineBreaks(b) > lineBreaks(a) ? b : a);

/** Words as they stand; a Chinese or Japanese sign is a word. */
const split = (text: string): Token[] =>
  [...text.matchAll(/(\s*)([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+)/gu)].map((m) => ({ gap: m[1], text: m[2], key: '', part: 0 }));

/** Finds the quotes of a text and takes the marks around each of them off. */
function read(tokens: Token[]): Text {
  const quotes: Token[][] = [[]];
  const all: Token[][] = [quotes[0]];
  for (const t of tokens) {
    if (t.text === '/') {
      quotes.push([]);
      all.push([t], quotes[quotes.length - 1]);
    } else quotes[quotes.length - 1].push(t);
    t.part = quotes.length - 1;
  }
  const around = quotes.map((list): Around => {
    const words = list.map((t) => t.text).join('');
    const none = { open: '', close: '' };
    if (list.length === 0 || (words.match(MARKS) ?? []).length !== 2 || !OPENS.test(words) || !CLOSES.test(words)) return none;
    const [first, last] = [list[0], list[list.length - 1]];
    if (!words.replace(OPENS, '').replace(CLOSES, '')) return none;
    let open = OPENS.exec(first.text)?.[0] ?? '';
    let close = CLOSES.exec(last.text)?.[0] ?? '';
    if (!open || !close) return none;
    first.text = first.text.slice(open.length);
    last.text = last.text.slice(0, last.text.length - close.length);
    // «  words  » with room inside
    if (!first.text) {
      list.shift();
      open += list[0].gap;
      list[0].gap = first.gap;
    }
    if (!last.text) {
      list.pop();
      close = last.gap + close;
    }
    return { open, close };
  });
  const flat = all.flat();
  for (const t of flat) t.key = evenQuotes(withoutStars(t.text));
  return { tokens: flat, around };
}

const LIMIT = 4_000_000;

/** Which words of two texts are the same, in their order: pairs of places. Null when they are too long to say. */
function sameWords(a: Token[], b: Token[], same: (x: Token, y: Token) => boolean): Array<[number, number]> | null {
  let start = 0;
  while (start < a.length && start < b.length && same(a[start], b[start])) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && same(a[a.length - 1 - end], b[b.length - 1 - end])) end += 1;
  const [n, m] = [a.length - start - end, b.length - start - end];
  if (n * m > LIMIT) return null;
  const width = m + 1;
  const best = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      best[i * width + j] = same(a[start + i], b[start + j]) ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
    }
  }
  const out: Array<[number, number]> = Array.from({ length: start }, (_, i) => [i, i]);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (same(a[start + i], b[start + j])) out.push([start + i++, start + j++]);
    else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i += 1;
    else j += 1;
  }
  for (let k = end; k > 0; k--) out.push([a.length - k, b.length - k]);
  return out;
}

/**
 * The words the reader sees of the lesson's text, as they stand in it. What it
 * doesn't see (a > in front, a name on the last line) goes along in the gaps;
 * only a sign that the page has kept is one of the words.
 */
function visible(own: string, seen: string, page: string): { tokens: Token[]; end: string } | null {
  const words = split(own);
  if (own === seen) return { tokens: words, end: '' };
  const loosest = (t: Token) => evenQuotes(withoutStars(t.text)).replace(/"/g, '');
  const keys = new Map<Token, string>();
  const keyOf = (t: Token) => keys.get(t) ?? keys.set(t, loosest(t)).get(t)!;
  const inBoth = (list: Token[]) => sameWords(words, list, (x, y) => keyOf(x) === keyOf(y)) ?? [];
  const wanted = split(seen);
  const pairs = inBoth(wanted);
  if (pairs.length !== wanted.length) return null;
  const shown = new Set(pairs.map(([i]) => i));
  for (const [i] of inBoth(split(page))) if (!/[\p{L}\p{N}]/u.test(words[i].text)) shown.add(i);
  const tokens: Token[] = [];
  let gap = '';
  words.forEach((t, i) => {
    gap += t.gap;
    if (!shown.has(i)) gap += t.text;
    else {
      tokens.push({ ...t, gap });
      gap = '';
    }
  });
  return { tokens, end: gap };
}

interface Stars {
  on: string;
  off: string;
  /** The word where the other half stands. */
  offAt: number;
  onAt: number;
}

/** Stars come in pairs: before one word and behind another. A lone one is a letter like others. */
function starsOf(tokens: Token[]): Stars[] {
  const out = tokens.map((): Stars => ({ on: '', off: '', offAt: -1, onAt: -1 }));
  const open: Array<{ mark: string; at: number }> = [];
  tokens.forEach(({ text }, i) => {
    const on = BEFORE.exec(text)?.[0];
    const off = BEHIND.exec(text)?.[0];
    if (on) open.push({ mark: on, at: i });
    const at = off ? open.map((o) => o.mark).lastIndexOf(off) : -1;
    if (at < 0) return;
    const [first] = open.splice(at);
    Object.assign(out[first.at], { on: off, offAt: i });
    Object.assign(out[i], { off, onAt: first.at });
  });
  return out;
}

const done = new Map<string, string>();

/**
 * @param own the text as the lesson has it
 * @param seen the same as the reader sees it
 * @param page what stands on the page
 */
export function mend(own: string, seen: string, page: string): string {
  if (!own.trim() || !page.trim()) return page;
  const id = `${own}\n/\n${seen}\n/\n${page}`;
  let out = done.get(id);
  if (out === undefined) {
    if (done.size > 2000) done.clear();
    done.set(id, (out = put(own, seen, page) ?? put(seen, seen, page) ?? page));
  }
  return out;
}

function put(own: string, seen: string, page: string): string | null {
  return putIn(own, seen, page, false);
}

/** `edited`: he wrote on it himself, so a line break more or less is his doing too. */
function putIn(own: string, seen: string, page: string, edited: boolean): string | null {
  const held = visible(own, seen, page);
  if (!held) return null;
  const mine = read(held.tokens);
  const theirs = read(split(page));
  // Stars on the page were put there; stars that are missing there were lost on the way.
  const pairs = sameWords(mine.tokens, theirs.tokens, (x, y) => x.key === y.key && (hasStars(x.text) || !hasStars(y.text)));
  if (!pairs) return null;

  // Line breaks of the page are only believed where it has the lesson's own everywhere else.
  const believed = edited || pairs.every(([i, j], k) => {
    const next = k > 0 && pairs[k - 1][0] === i - 1 && pairs[k - 1][1] === j - 1;
    return !next || lineBreaks(mine.tokens[i].gap) === lineBreaks(theirs.tokens[j].gap);
  });
  const pageGap = (gap: string) => (believed || lineBreaks(gap) !== 1 ? gap : ' ');

  const stars = starsOf(mine.tokens);
  const out: Array<{ gap: string; text: string; around: Around | null; kept?: boolean }> = [];
  let [i, j] = [0, 0];
  let carried = '';
  for (const [toI, toJ] of [...pairs, [mine.tokens.length, theirs.tokens.length]]) {
    const gone = mine.tokens.slice(i, toI);
    const fresh = theirs.tokens.slice(j, toJ);
    const kept = mine.tokens[toI] as Token | undefined;
    const after = kept ? theirs.tokens[toJ].gap : '';
    // Word for word: each takes the place, and the stars, of the one that stood there.
    const paired = gone.length === fresh.length && gone.every((g, k) => (g.text === '/') === (fresh[k].text === '/'));
    const inside = stars.slice(i, toI);
    const onFor = (k: number) => (paired ? inside[k].on : k > 0 ? '' : inside.filter((s) => s.offAt >= toI).map((s) => s.on).join(''));
    const offFor = (k: number) => (paired ? inside[k].off : k < fresh.length - 1 ? '' : inside.filter((s) => s.off && s.onAt < i).map((s) => s.off).join(''));
    // New words at the start of a line begin that line; anywhere else they go on with the one before.
    const first = gone.length === 0 && !!kept && (out.length === 0 || (lineBreaks(fresh[0]?.gap ?? '') > 0 && lineBreaks(after) === 0));
    fresh.forEach((t, k) => {
      const place = paired ? gone[k] : k > 0 ? undefined : first ? kept : gone[0];
      const gap = place ? (believed ? stronger(place.gap, t.gap) : place.gap) : pageGap(t.gap);
      out.push({ gap, text: onFor(k) + t.text + offFor(k), around: gone.length > 0 ? mine.around[gone[0].part] : null });
    });
    if (fresh.length === 0 && gone.length > 0) {
      if (out.length > 0) out[out.length - 1].text += offFor(0);
      carried = onFor(0);
    }
    if (kept) {
      let { gap } = kept;
      if (edited) gap = lineBreaks(gap) === lineBreaks(after) ? gap : after;
      else if (fresh.length > 0 && gone.length === 0) gap = first ? pageGap(after) : stronger(gap, pageGap(after));
      // Two quotes that became one stand on one line, as on the page.
      else if (gone[gone.length - 1]?.text === '/') gap = pageGap(after);
      // Behind new words a new paragraph begins where the page has one.
      else if (fresh.length > 0) gap = lineBreaks(after) === 2 ? after : gap;
      // A line that lost its first word is a line still.
      else if (fresh.length === 0) for (const g of gone) if (lineBreaks(g.gap) > lineBreaks(gap)) gap = g.gap;
      out.push({ gap: out.length === 0 ? mine.tokens[0].gap : gap, text: carried + kept.text, around: mine.around[kept.part], kept: true });
      carried = '';
    }
    [i, j] = [toI + 1, toJ + 1];
  }

  // The marks around each quote: the lesson's own, or the page's where the quote is new.
  const quotes: Array<typeof out> = [[]];
  for (const piece of out) {
    if (piece.text === '/') quotes.push([piece], []);
    else quotes[quotes.length - 1].push(piece);
  }
  const marked = theirs.around.some((a) => a.open);
  const text = quotes
    .map((list, k) => {
      if (list.length === 0 || k % 2 === 1) return list.map((p) => p.gap + p.text).join('');
      const there = theirs.around[k / 2];
      // Where the page sets its marks inside, around its lines, they are taken as they stand.
      const placed = !there.open && theirs.tokens.some((t) => t.part === k / 2 && hasQuote(t.text));
      // A quote without a word of the old one has none, where the page gives them to the others.
      const mark = list.find((p) => p.kept) ?? (there.open || !marked ? list.find((p) => p.around) : undefined);
      const { open, close } = (placed ? null : mark?.around) ?? there;
      return `${list[0].gap}${open}${list.map((p, n) => (n === 0 ? '' : p.gap) + p.text).join('')}${close}`;
    })
    .join('');
  return isEven(text) || !isEven(own) ? text + held.end : null;
}

/** The same for a text he edited himself, with all he did there. */
export function mendEdited(own: string, seen: string, page: string): string {
  if (!own.trim() || !page.trim()) return page;
  return putIn(own, seen, page, true) ?? putIn(seen, seen, page, true) ?? page;
}

/** Every star that opens closes again. */
const isEven = (text: string) => ['**', '~~'].every((mark) => (text.split(mark).length - 1) % 2 === 0);
