/**
 * When a lesson on the page is a lesson of the book. An old lesson can be
 * written over because of what is decided here, so the rule is kept short
 * enough to be said, and is held against the pairs of sentences in
 * match.test.ts:
 *
 * 1. The same words are the same lesson. Capitals, commas, accents and the
 *    quotation marks around them don't count.
 * 2. With the same number it is the same lesson when the two are alike: at
 *    least half of the words that carry the meaning, and two of them or more,
 *    stand in both in the same order (small words such as the, is, who, في, من
 *    never count), or one text holds the other, as a quote that was finished
 *    or cut does. A lesson without a text takes the one that comes with its
 *    number.
 * 3. Without the number only a correction counts: a word misspelt or written
 *    apart, a small word exchanged, words added or cut at an end. A word of
 *    meaning in the place of another one ("your son" for "your wife"), or a
 *    "not" that comes or goes, makes another sentence. One quote out of a
 *    lesson that holds two is not that lesson. Neither is a near copy that has
 *    a number of its own which the book doesn't have yet.
 * 4. Numbers are believed as long as they fit. When more numbers of the page
 *    stand for other lessons of the book than for their own, it is another
 *    list that starts again at 1, and a number proves nothing.
 * 5. A lesson that was brought onto the page is expected there. For it the
 *    number is enough, however much of it was rewritten, unless its text is
 *    found under another number. Where the number is all that they have in
 *    common, that is said (`other`): it may be another lesson after all.
 * 6. In doubt it is a new lesson, "much like" the old one. One too many is
 *    seen and left out with a tap; one that was written over is not.
 */
import { splitSynthesis } from './fragments';
import { editDistance, words } from './similar';

// ---------------------------------------------------------------
// Words that carry the meaning, and words that don't
// ---------------------------------------------------------------

const list = (text: string) => new Set(words(text));

const SMALL = list(`
  a an the this that these those it its he him his she her hers we us our ours you your yours they them their theirs i me my mine
  myself yourself himself herself itself ourselves yourselves themselves thou thee thy thine ye one ones oneself
  who whom whose which what whatever whoever whichever someone somebody something anyone anybody anything everyone everybody everything
  and or but if then than as so because while when whenever where wherever why how whether though although until unless since that
  of in on at to for from with by about into onto over under upon between through during before after above below toward towards
  within along across behind beyond among against out off away back around
  is are was were be been being am im ive id ill youre youve youll youd hes shes weve theyre theyve theyll thats theres whats lets
  do does did doing done has have had having can could will would shall should may might must ought
  go goes going gone went get gets getting got gotten let want wants hath doth
  very too just only also even still ever always again like all any some every each both either more most much many few less least
  other others another such own quite rather almost there here now yet o oh
  في من إلى على عن مع حتى منذ خلال بين تحت فوق أمام خلف عند لدى قبل بعد حول ضد نحو و أو ثم أم بل لكن ولكن
  إن أن إنما لأن كأن لعل ليت كي لكي إذا إذ إذن لو لولا لما كلما بينما حيث كما مما ما ماذا كيف متى أين أي أية كم هل
  هو هي هم هن هما أنا أنت أنتم نحن إياه إياك هذا هذه ذلك تلك هؤلاء أولئك هنا هناك الذي التي الذين
  كان كانت كانوا يكون تكون يكونوا صار أصبح قد لقد سوف كل بعض جميع أيضا جدا فقط نفس ذات أكثر أقل سوى إلا
  له لها لهم لك لي لنا به بها بهم بك بي فيه فيها فيهم منه منها منهم منك عنه عنها عنهم عليه عليها عليهم عليك علي
  إليه إليها إليهم إليك معه معها معك يا أيها أيتها
  der das und ist ein eine einen dem des im zu von mit auf für auch wie wenn le la les et est un une du de que qui dans sur au aux ce se
  el los las y es en por para con lo su il che di et ut cum sed ad ab ex per quod
  之 的 是 於 于 也 者 而 以 其 則 则 乎 焉 矣 在 了`);

const DENIAL = list(`
  not no never nor neither none nobody nothing nowhere without cannot cant dont doesnt didnt isnt arent wasnt werent wont wouldnt
  shouldnt couldnt hasnt havent hadnt aint
  لا لم لن ليس ليست لسنا لست غير بدون دون nicht kein keine ne pas non 不 無 无`);

/** They look like "and they" and "for indeed", and are understanding, illusion and loss. */
const WHOLE = list('فهم وهم فقد');

type Weight = 'small' | 'denial' | 'heavy';

/** A word is held against others many thousand times, so what it needs for that is found out once. */
interface Word {
  text: string;
  weight: Weight;
  first: string;
  arabic: boolean;
  /** Words it was held against, and whether they are the same one in another spelling. */
  known: Map<Word, boolean>;
}
const dictionary = new Map<string, Word>();
/** Pairs of words that were compared, and how often everything was forgotten to make room. */
let compared = 0;
let age = 0;

function word(text: string): Word {
  let w = dictionary.get(text);
  if (!w) {
    w = { text, weight: weightOf(text), first: text[0], arabic: text >= '\u0600' && text < '\u0700', known: new Map() };
    dictionary.set(text, w);
  }
  return w;
}

function weightOf(text: string): Weight {
  // "And in", "and not": Arabic writes them as one word.
  const core = /^[وف]\p{Script=Arabic}{2,}$/u.test(text) && !WHOLE.has(text) ? text.slice(1) : text;
  return DENIAL.has(text) || DENIAL.has(core) ? 'denial' : SMALL.has(text) || SMALL.has(core) ? 'small' : 'heavy';
}

const ARTICLE = /^[وف]?(?:ال|بال|كال|لل)(?=\p{Script=Arabic}{3})/u;
const ENDING = /^(?:s|es|ed|ing|ly|ا|ه|ها|هم|هما|ك|كم|ي|نا|ين|ون|ان|ات|ت|وا)$/;
const single = (w: string) => w.replace(/(.)\1+/gu, '$1');
/** "disturbing" and "disturbed" without what was added to "disturb". */
const bare = (w: string) => {
  const s = w.replace(/(?:ing|ed|es|s|e)$/, '');
  return s.length >= 4 ? s : w;
};
const making = (ing: string, make: string) => ing.endsWith('ing') && `${ing.slice(0, -3)}e` === make;

/** One word in two spellings, or with another ending. Short words are left alone: "wife" and "life" are two words. */
function misspelt(a: Word, b: Word): boolean {
  if (a.first !== b.first && !a.arabic) return false;
  let same = a.known.get(b);
  if (same === undefined) {
    a.known.set(b, (same = isMisspelt(a.text, b.text)));
    compared += 1;
  }
  return same;
}

function isMisspelt(a: string, b: string): boolean {
  const x = a.replace(ARTICLE, '');
  const y = b.replace(ARTICLE, '');
  if (x === y || x === `و${y}` || y === `و${x}`) return true;
  if (/\p{N}/u.test(x + y)) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length < 3) return false;
  const rest = long.startsWith(short) ? long.slice(short.length) : null;
  if (rest !== null && (ENDING.test(rest) || (short.endsWith('e') && /^[dr]$/.test(rest)))) return true;
  if (making(x, y) || making(y, x)) return true;
  if (bare(x) === bare(y) || single(bare(x)) === bare(y) || bare(x) === single(bare(y))) return true;
  if (short.length < 4 || x[0] !== y[0]) return false;
  if (single(x) === single(y)) return true;
  if (x.length === y.length) {
    const at = [...x].findIndex((c, i) => c !== y[i]);
    if (x.slice(at + 2) === y.slice(at + 2) && x[at] === y[at + 1] && x[at + 1] === y[at]) return true;
  }
  const arabic = x >= '\u0600' && x < '\u0700';
  const allowed = long.length >= 9 ? 2 : long.length >= (arabic ? 5 : 6) ? 1 : 0;
  return allowed > 0 && editDistance(x, y, allowed) <= allowed;
}

// ---------------------------------------------------------------
// Two texts
// ---------------------------------------------------------------

interface Sentence {
  key: string;
  words: Word[];
  all: Set<Word>;
  /** How many quotes, divided by " / ". */
  quotes: number;
  /** The words that carry meaning, each once, and how many there are in all. */
  heavy: Set<Word>;
  weight: number;
  /** Those words and each "not", in their order. */
  counted: Word[];
  /** Sentences it was laid beside. */
  known: Map<Sentence, Likeness>;
}

const sentences = new Map<string, Sentence>();

function sentence(text: string): Sentence {
  let s = sentences.get(text);
  if (!s) {
    const all = words(text).map(word);
    const heavy = all.filter((w) => w.weight === 'heavy');
    s = {
      key: all.map((w) => w.text).join(' '),
      words: all,
      all: new Set(all),
      quotes: splitSynthesis(text).length,
      heavy: new Set(heavy),
      weight: heavy.length,
      counted: all.filter((w) => w.weight !== 'small'),
      known: new Map(),
    };
    // Every letter typed makes a new sentence; the oldest go.
    if (sentences.size > 6000) for (const old of [...sentences.keys()].slice(0, 3000)) sentences.delete(old);
    sentences.set(text, s);
  }
  return s;
}

export interface Likeness {
  /** The same words (rule 1). */
  same: boolean;
  /** One sentence with a correction in it: it needs no number (rule 3). */
  alone: boolean;
  /** One text holds the other, and that is more than a word. */
  holds: boolean;
  /** Enough when the number is the same as well (rule 2). */
  numbered: boolean;
  /** Worth a word: "Much like 26#12" (rule 6). */
  close: boolean;
  /** The share of the words of meaning that stand in both. */
  score: number;
}

const UNLIKE: Likeness = { same: false, alone: false, holds: false, numbered: false, close: false, score: 0 };
const SAME: Likeness = { same: true, alone: true, holds: true, numbered: true, close: true, score: 1 };

/** Words are compared by identity, so they are only ever forgotten together, and between two questions. */
function makeRoom() {
  if (dictionary.size < 50_000 && compared < 400_000) return;
  dictionary.clear();
  sentences.clear();
  compared = 0;
  age += 1;
}

/** How two texts stand to each other. */
export function compareTexts(a: string, b: string): Likeness {
  makeRoom();
  const x = sentence(a);
  const y = sentence(b);
  // A text without a word in it, a row of dashes, is only like itself.
  if (x.words.length === 0 || y.words.length === 0) return a.trim() && a.trim() === b.trim() ? SAME : UNLIKE;
  return x.key === y.key ? SAME : somethingShared(x, y) ? relation(x, y) : UNLIKE;
}

function relation(x: Sentence, y: Sentence): Likeness {
  let r = x.known.get(y);
  if (!r) x.known.set(y, (r = relate(x, y, isThin(x) || isThin(y))));
  return r;
}

/** "This too shall pass" has hardly a word of meaning: there every word counts, and more has to be the same. */
const isThin = (s: Sentence) => s.weight < 2;

/** Hardly a word of the one stands in the other: not a text that was changed, but another one. */
export const areUnlike = (a: string, b: string): boolean => compareTexts(a, b).score < 0.25;

/** Most pairs have nothing to do with each other, and that is seen without laying them side by side. */
function somethingShared(x: Sentence, y: Sentence): boolean {
  if (isThin(x) || isThin(y)) {
    return x.words.filter((w) => y.all.has(w)).length * 2 >= Math.min(x.words.length, y.words.length);
  }
  let n = 0;
  for (const w of x.heavy) if (y.heavy.has(w)) n += 1;
  return enough(n, x, y);
}

/** Whatever two texts may be to each other, about half the words of the shorter one have to stand in the longer one. */
function enough(shared: number, x: Sentence, y: Sentence): boolean {
  const [a, b] = x.weight <= y.weight ? [x, y] : [y, x];
  if (shared < 2 && (shared === 0 || a.weight > 3)) return false;
  // One less than half: "busy body" may be the "busybody" over there.
  let missing = Math.ceil(a.weight / 2) - 1;
  let left = a.weight;
  for (const w of a.counted) {
    if (w.weight !== 'heavy') continue;
    if (missing <= 0 || missing > left) break;
    left -= 1;
    if (b.heavy.has(w) || (w.text.length > 2 && hasMisspelt(w, b.heavy))) missing -= 1;
  }
  return missing <= 0;
}

function hasMisspelt(w: Word, others: Set<Word>): boolean {
  for (const o of others) if (misspelt(w, o)) return true;
  return false;
}

function relate(x: Sentence, y: Sentence, thin: boolean): Likeness {
  const { total, matched, distinct, exchanged, denied, inside, ends } = align(x, y, thin);
  if (matched === 0) return UNLIKE;
  const score = matched / total;
  /** Nothing of meaning was exchanged, and at most one of the two goes on at an end. */
  const steady = exchanged === 0 && !denied && Math.min(...ends) === 0;
  const longer = Math.max(...ends);
  // Small words don't make two texts alike, but they do tell a sentence from
  // another one, or from another translation, that shares its few great words.
  const said = thin ? 1 : wording(x, y);
  const corrected =
    steady && inside <= distinct / 4 && (thin ? distinct >= 3 && longer === 0 : distinct >= 2 && (longer === 0 || distinct >= 3));
  const part = steady && inside === 0 && distinct >= 1 && said >= 0.75;
  const holds = part && (distinct >= 2 || matched >= 6);
  const alike =
    !thin && ((distinct >= 4 && score >= 0.5) || (said >= 0.6 && ((distinct >= 3 && score >= 0.5) || (distinct >= 2 && score >= 0.6))));
  const nearly = score >= 0.75 && said >= 0.6 && (steady || distinct >= 3);
  // One quote out of a lesson that holds two is not that lesson.
  const alone = corrected && said >= 0.75 && x.quotes === y.quotes;
  return {
    same: false,
    alone,
    holds,
    numbered: alone || part || alike || (nearly && steady),
    close: corrected || alike || holds || nearly,
    score,
  };
}

/** How much of the shorter text, small words and all, stands in the longer one in the same order. */
function wording(x: Sentence, y: Sentence): number {
  const [a, b] = x.words.length <= y.words.length ? [x.words, y.words] : [y.words, x.words];
  let row = new Uint16Array(b.length + 1);
  let next = new Uint16Array(b.length + 1);
  for (const w of a) {
    const heavy = w.weight === 'heavy';
    for (let j = 1; j <= b.length; j++) {
      next[j] = w === b[j - 1] || (heavy && misspelt(w, b[j - 1])) ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    }
    [row, next] = [next, row];
  }
  return row[b.length] / a.length;
}

/** Whether words of meaning are gone from a text with nothing in their place, or it has become much shorter. */
export function takesAway(before: string, after: string): boolean {
  makeRoom();
  const x = sentence(before);
  const y = sentence(after);
  if (x.weight - y.weight >= 4) return true;
  // A word that only moved to another place is still there.
  const count = (s: Sentence, w: Word) => s.counted.filter((o) => o === w).length;
  return align(x, y, false).cut.some((w) => count(x, w) > count(y, w));
}

interface Alignment {
  /** Words that count, on both sides together, and how many of them found their like. */
  total: number;
  matched: number;
  /** Different words that are letter for letter the same. */
  distinct: number;
  /** Words of meaning that stand in the place of others. */
  exchanged: number;
  /** A "not" on one side only. */
  denied: boolean;
  /** Words that only one side has: in the middle, and at the ends of each side. */
  inside: number;
  ends: [number, number];
  /** Those of the first text that have nothing in their place in the other. */
  cut: Word[];
}

/** "Busy body" and "busybody". */
function isJoined(v: Word[], w: Word[]): boolean {
  if (v[0].first !== w[0].first && !v[0].arabic) return false;
  const [a, b] = [v, w].map((list) => list.map((x) => x.text).join(''));
  return Math.abs(a.length - b.length) <= 5 && isMisspelt(a, b);
}

/** Lays the words that count of two texts beside each other, in their order. */
function align(x: Sentence, y: Sentence, thin: boolean): Alignment {
  const a = (thin ? x.words : x.counted).slice(0, 400);
  const b = (thin ? y.words : y.counted).slice(0, 400);
  const denies = (w: Word) => !thin && w.weight === 'denial';
  const [no, not] = [a.map(denies), b.map(denies)];
  const fit = (i: number, j: number): number => {
    if (no[i] || not[j]) return no[i] && not[j] ? 1 : 0;
    return a[i] === b[j] ? 5 : misspelt(a[i], b[j]) ? 4 : 0;
  };
  const width = b.length + 1;
  const fits = new Uint8Array(a.length * width);
  const best = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const f = fit(i, j);
      fits[i * width + j] = f;
      best[i * width + j] = Math.max(best[(i + 1) * width + j], best[i * width + j + 1], f ? f + best[(i + 1) * width + j + 1] : 0);
    }
  }

  const out: Alignment = { total: 0, matched: 0, distinct: 0, exchanged: 0, denied: false, inside: 0, ends: [0, 0], cut: [] };
  out.total = [...a, ...b].filter((w) => !denies(w)).length;
  const exact = new Set<Word>();
  let left: Word[] = [];
  let right: Word[] = [];
  let anchors = 0;
  /** What stands between two words that are in both. */
  const close = (atEnd: boolean) => {
    const v = left.filter((w) => !denies(w));
    const w = right.filter((x) => !denies(x));
    const outside = atEnd || anchors === 0;
    if (w.length === 0) out.cut.push(...v);
    if (v.length > 0 && w.length > 0) {
      // "busy body" and "busybody"
      if (isJoined(v, w)) out.matched += v.length + w.length;
      else out.exchanged += Math.max(v.length, w.length);
    } else if (outside) {
      out.ends[0] += v.length;
      out.ends[1] += w.length;
    } else out.inside += v.length + w.length;
    // A "not" belongs to the words that were added with it at an end; anywhere else it turns the sentence round.
    const no = [left.length - v.length, right.length - w.length];
    if (no[0] !== no[1] && !(outside && (no[0] > no[1] ? v : w).length > 0)) out.denied = true;
    left = [];
    right = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const f = i < a.length && j < b.length ? fits[i * width + j] : 0;
    if (f && best[i * width + j] === f + best[(i + 1) * width + j + 1]) {
      if (f > 1) {
        close(false);
        anchors += 1;
        out.matched += 2;
        if (f === 5) exact.add(a[i]);
      }
      i += 1;
      j += 1;
    } else if (j >= b.length || (i < a.length && best[(i + 1) * width + j] >= best[i * width + j + 1])) {
      left.push(a[i]);
      i += 1;
    } else {
      right.push(b[j]);
      j += 1;
    }
  }
  close(true);
  out.distinct = exact.size;
  return out;
}

// ---------------------------------------------------------------
// A page and a book
// ---------------------------------------------------------------

export interface PageLesson {
  /** As a key: see `numberKey`. */
  number: string | null;
  text: string;
  /** All its lines as they stand, for a name that is still part of the text. */
  raw?: string;
}

export interface BookLesson {
  number: string;
  /** What it says: its text, or the title or original of one that has none. */
  text: string;
  /** Nothing would be written over in it. */
  open?: boolean;
  /** It was brought onto the page to be edited. */
  brought?: boolean;
}

export interface Pairing {
  /** For each lesson of the page, the lesson of the book it is; else null. */
  lesson: Array<number | null>;
  /** For one that is none, the lesson it is much like. */
  like: Array<number | null>;
  /** It has the number of a lesson that was brought in, and other words. */
  other: boolean[];
  /** The numbers of the page are the book's (rule 4)… */
  believed: boolean;
  /** …and how many of them stand for another lesson there. */
  astray: number;
}

interface Shelf {
  age: number;
  texts: Sentence[];
  byNumber: Map<string, number>;
  /** Those that were brought in, by the number they had then. */
  brought: Map<string, number[]>;
  byWords: Map<string, number[]>;
  /** The lessons a word of meaning stands in, and those with hardly one. */
  heavy: Map<Word, number[]>;
  thin: number[];
  /** What was found for the sentences of the page: while he writes, only one of them is new. */
  near: Map<Sentence, Map<number, Likeness>>;
}
const shelves = new WeakMap<BookLesson[], Shelf>();

function shelfOf(book: BookLesson[]): Shelf {
  let shelf = shelves.get(book);
  if (shelf?.age === age) return shelf;
  shelf = { age, texts: book.map((l) => sentence(l.text)), byNumber: new Map(), brought: new Map(), byWords: new Map(), heavy: new Map(), thin: [], near: new Map() };
  const { texts, byNumber, brought, byWords, heavy, thin } = shelf;
  const add = <K,>(map: Map<K, number[]>, key: K, i: number) => void (map.get(key)?.push(i) ?? map.set(key, [i]));
  book.forEach((l, i) => {
    // The number a lesson was brought with is its own, whoever has it now.
    if (l.number && (!byNumber.has(l.number) || l.brought)) byNumber.set(l.number, i);
    if (l.number && l.brought) add(brought, l.number, i);
    if (keyOf(l.text)) add(byWords, keyOf(l.text), i);
    if (isThin(texts[i])) thin.push(i);
    else for (const w of texts[i].heavy) add(heavy, w, i);
  });
  shelves.set(book, shelf);
  return shelf;
}

const keyOf = (text: string) => sentence(text).key || text.trim();

/** The lessons of the book that have anything to do with a text. */
function nearTo(text: string, { texts, heavy, thin, near }: Shelf): Map<number, Likeness> {
  const x = sentence(text);
  let found = near.get(x);
  if (found) return found;
  found = new Map();
  near.set(x, found);
  if (x.words.length === 0) return found;
  const look = (i: number) => {
    const r = texts[i].key === x.key ? SAME : relation(x, texts[i]);
    if (r.numbered || r.close || r.alone || r.holds) found.set(i, r);
  };
  if (isThin(x)) texts.forEach((y, i) => somethingShared(x, y) && look(i));
  else {
    for (const i of thin) if (somethingShared(x, texts[i])) look(i);
    const shared = new Map<number, number>();
    for (const w of x.heavy) for (const i of heavy.get(w) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    for (const [i, n] of shared) if (enough(n, x, texts[i])) look(i);
  }
  return found;
}

/** Give the same `book` again as long as it is the same: what was found out about it is kept with it. */
export function pairUp(page: PageLesson[], book: BookLesson[]): Pairing {
  makeRoom();
  const shelf = shelfOf(book);
  const { byNumber, byWords, brought } = shelf;
  const lesson: Array<number | null> = page.map(() => null);
  const holder: Array<number | null> = book.map(() => null);
  const take = (p: number, i: number | undefined) => {
    if (i === undefined || lesson[p] !== null || holder[i] !== null) return;
    lesson[p] = i;
    holder[i] = p;
  };
  const owns = (p: PageLesson, i: number) => !!p.number && book[i].number === p.number;

  // The same words, first where the number is the same as well; and a number
  // without a text, which is that lesson: only its other fields are spoken of.
  const sameWords = (p: PageLesson) => [...(byWords.get(keyOf(p.text)) ?? []), ...(p.raw ? (byWords.get(keyOf(p.raw)) ?? []) : [])];
  page.forEach((x, p) => take(p, x.text ? sameWords(x).find((i) => owns(x, i)) : x.number ? byNumber.get(x.number) : undefined));
  // The first Import left the name and his own words in the text. A list that
  // brings them back means that lesson, not another one with the quote alone.
  page.forEach((x, p) => {
    const i = x.number && x.raw && x.text && lesson[p] === null ? byNumber.get(x.number) : undefined;
    if (i === undefined) return;
    const [quote, all] = [compareTexts(x.text, book[i].text), compareTexts(x.raw!, book[i].text)];
    if (quote.numbered && all.numbered && all.score > quote.score) take(p, i);
  });
  for (const first of [true, false]) {
    page.forEach((x, p) => take(p, x.text ? sameWords(x).find((i) => holder[i] === null && !!book[i].brought === first) : undefined));
  }

  const near = page.map((x, p) => (x.text && lesson[p] === null ? nearTo(x.text, shelf) : NOTHING));
  const alike = (x: PageLesson, i: number) => (x.text ? (nearTo(x.text, shelf).get(i) ?? UNLIKE) : UNLIKE);

  /** Gives the strongest pairs of what is left away first. */
  const settle = (rank: (x: PageLesson, i: number, r: Likeness) => number) => {
    const found: Array<{ p: number; i: number; rank: number }> = [];
    page.forEach((x, p) => {
      if (lesson[p] !== null) return;
      for (const [i, r] of near[p]) {
        const n = holder[i] === null ? rank(x, i, r) : 0;
        if (n > 0) found.push({ p, i, rank: n + (book[i].brought ? 2 : 0) });
      }
    });
    found.sort((a, b) => b.rank - a.rank || a.p - b.p || a.i - b.i);
    for (const f of found) take(f.p, f.i);
  };

  settle((x, i, r) => {
    if (owns(x, i)) return r.alone || r.holds ? 80 + r.score : 0;
    const fresh = x.number !== null && !byNumber.has(x.number);
    return r.alone && !fresh ? 70 + r.score : 0;
  });

  // Rule 4: whose numbers are these?
  let fit = 0;
  let astray = 0;
  page.forEach((x, p) => {
    const i = x.number ? byNumber.get(x.number) : undefined;
    if (i === undefined) return;
    if (lesson[p] === i) fit += 1;
    else if (holder[i] === null && !book[i].open && !alike(x, i).numbered) astray += 1;
  });
  const believed = astray <= fit;

  settle((x, i, r) => {
    if (owns(x, i) && r.numbered && (believed || book[i].brought)) return 60 + r.score;
    return book[i].brought && r.close ? 50 + r.score : 0;
  });
  const other = page.map(() => false);
  page.forEach((x, p) => {
    if (!x.text || !x.number) return;
    for (const i of brought.get(x.number) ?? []) {
      if (lesson[p] !== null || holder[i] !== null) continue;
      take(p, i);
      other[p] = !book[i].open && areUnlike(x.text, book[i].text);
    }
    const i = byNumber.get(x.number);
    if (believed && i !== undefined && book[i].open) take(p, i);
  });

  const like = page.map((x, p) => {
    if (lesson[p] !== null) return null;
    let best = -1;
    let most = 0;
    for (const [i, r] of near[p]) {
      if (holder[i] !== null) continue;
      const own = owns(x, i);
      const rank = r.close || (own && r.numbered && r.score >= 0.4) ? r.score + (own ? 1 : 0) : 0;
      if (rank > most || (rank === most && rank > 0 && i < best)) [best, most] = [i, rank];
    }
    return best < 0 ? null : best;
  });
  return { lesson, like, other, believed, astray };
}

const NOTHING: ReadonlyMap<number, Likeness> = new Map();
