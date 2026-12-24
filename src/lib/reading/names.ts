/**
 * Finding the name that goes with a quote. Marks in the text (a dash, a
 * closing quotation mark, a label) are trusted; everything else is a guess
 * and is reported as one.
 */
import { isMonth, readDate } from './dates';
import { DASH, isArabic, isOpenQuotation, isQuotation, opensQuote, quoteEnd, SENTENCE_END, splitMarked, unlink, unmark, words } from './text';
import type { ReadOptions, Work } from './types';

/** Whether the year already has somebody, or a book, of this name. */
export type Knows = (name: string) => boolean;

/** Words that begin sentences: they end a name ("-Kabir So to focus…"). */
const STARTERS = new Set(
  ('I A An The This That These Those It He She We You They So And But Or If When While Where What Why How Who To In On At ' +
    'For From With As My Your His Her Our Their No Not Yes Now Then There Here Do Be Is Are Was Were Let Never Always Every ' +
    'All Some Still Just Only Maybe Because Someone Nobody Everybody Therefore Thus').split(' '),
);
/** Behind a dash these begin a sentence of his own, not somebody ("— I keep forgetting this"). */
const CLAUSES = new Set(
  ("i i'm i've i'd i'll it it's he she we we're you they this that that's these those there there's here and but or so if when while where what why how " +
    "because then therefore thus now yes no never always maybe still let let's do don't does did be is isn't are aren't was wasn't were am can can't could will " +
    "won't would should may might must have has had " +
    'أنا نحن هو هي هم أنت لا لم لن ليس ليست هل إن أن إذا لو لكن ولكن لأن ثم كان كانت كنت قد لقد سوف هذا هذه ما').split(' '),
);
/** Three of them are first names as well. */
const ALSO_NAMES = /^(?:Will|May|Can)$/;
const NO_BODY =
  /^(?:(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|Today|Tomorrow|Yesterday|Tonight)[.!?…]*|(?:Really|Right|Sure|True|Ready|Enough|Stop|Wait|Listen|Look|Go|Come|Please|Thanks|Well|Exactly|Indeed|Wow|Oh|Ah|Hey|Hello)[.!?…]+)$/;
const NO_BODY_AR = /^(?:الآن|اليوم|غدا|غدًا|أمس|(?:يوم\s+)?(?:السبت|الأحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة))[.!؟…]*$/;
/** An Arabic name does not begin like this: "في القاهرة", "كل يوم", "يا سلام". */
const REMARK_AR =
  /^(?:و|ف)?(?:في|من|على|إلى|عن|مع|كل|يا|بلا|بدون|حتى|بعد|قبل|عند|عندما|حين|منذ|دائما|دائمًا|أبدا|أبدًا|أحيانا|أحيانًا|مرة|الحمد)(?=\s|$)/;
/** Somebody nobody needs to know: "My mother", "A friend at work", "someone on the train". */
const HOMELY = /^(?:my|our|his|her|their|your|a|an|the|some|someone|somebody|every|everyone|all|one|another|old|not|only|just)\b/i;
/** Small words inside names: "Ludwig van Beethoven", "Augustine of Hippo". */
const PARTICLES = new Set('de da di du del della der den van von of the la le el al bin ibn ben y and & zu'.split(' '));
const SUFFIX = /^\s*(?:Jr|Sr|II|III|IV|PhD|MD)\b\.?/;
/** A verb in the middle makes a sentence of what stands behind a dash. */
const VERB = /\s(?:is|are|was|were|has|have|had|will|can|does|did|be)\s/;

const isNameWord = (w: string) => /^\p{Lu}[\p{L}\p{N}'’.-]*$/u.test(w) || /^(?:al|el|ad|an|ar|as|ash|at|az|d|l)['’-]\p{Lu}/u.test(w);
/** "Psalm 23:1", "1 Corinthians 13:4-7", "متى ٧: ١" */
const VERSE = '(?:[1-3١-٣]\\s+)?(?:\\p{Lu}\\p{L}+|\\p{Script=Arabic}+)\\.?\\s+[\\d٠-٩]+:\\s?[\\d٠-٩]+(?:\\s?[-–]\\s?[\\d٠-٩]+)?';
const isVerse = (s: string) => new RegExp(`^${VERSE}$`, 'u').test(s);

/** The capitalised words a text starts with, and what comes after them. */
function nameRun(text: string): { name: string; count: number; rest: string } {
  const list = words(text);
  let count = 0;
  for (let i = 0; i < list.length; i++) {
    const word = list[i].replace(/,$/, '');
    if (STARTERS.has(word)) {
      if (i === 0) return { name: '', count: 0, rest: text };
      break;
    }
    if (isNameWord(word)) count = i + 1;
    else if (!(PARTICLES.has(word) && i > 0 && list[i + 1] && isNameWord(list[i + 1].replace(/,$/, '')))) break;
    if (list[i].endsWith(',')) break;
  }
  return { name: list.slice(0, count).join(' '), count, rest: list.slice(count).join(' ') };
}

/** Nothing but capitalised words, and the small ones between them. */
export const isOnlyName = (text: string): boolean => {
  const r = nameRun(text);
  return r.count > 0 && !r.rest;
};

/** A line that could be somebody and nothing else: capitals show it, in Arabic what it is not. */
export const looksLikeName = (name: string, isKnown?: Knows): boolean =>
  !!name && (!!isKnown?.(name) || (isOnlyName(name) && words(name).length <= 5 && !isOfTheCalendar(name)) || maySignArabic(name));

/** "To Kill a Mockingbird": its long words are capitalised, so the first one says nothing. */
const isTitleCase = (text: string) => {
  const list = words(text);
  return list.length > 1 && list.every((w, i) => /^[^\p{L}]*\p{Lu}/u.test(w) || (i > 0 && w.length < 4)) && list.filter((w) => /^\p{Lu}/u.test(w)).length > 1;
};

// ---------------------------------------------------------------
// One name with its work
// ---------------------------------------------------------------

export interface Credit {
  who: string[];
  from: Work[];
  /** A role, a page, life years: read, but with no place in a lesson. */
  dropped: string[];
  /** Titles that nothing shows to be one. */
  unsure: string[];
}

const ROLE =
  'philosopher|poet|writer|author|novelist|essayist|playwright|dramatist|journalist|activist|politician|statesman|president|king|queen|emperor|' +
  'general|saint|bishop|archbishop|pope|priest|monk|nun|abbot|rabbi|imam|sheikh|preacher|theologian|mystic|sage|stoic|scientist|physicist|' +
  'mathematician|astronomer|chemist|biologist|psychologist|psychiatrist|economist|historian|teacher|professor|doctor|physician|lawyer|judge|' +
  'engineer|architect|designer|artist|painter|sculptor|composer|musician|singer|actor|actress|director|comedian|entrepreneur|businessman|' +
  'investor|coach|athlete|soldier|sailor|farmer|inventor|explorer|thinker|founder|ceo';
/** "Letters from a Stoic" and "Portrait of the Artist" are books: in front of a role stand no such words. */
const NO_SMALL_WORDS = '(?!(?:of|from|to|for|on|in|at|by|with|and|as|a|an|the)\\s)';
const ROLES = [
  new RegExp(`^(?:(?:an?|the)\\s+)?(?:${NO_SMALL_WORDS}[\\p{L}\\d-]+\\s+){0,3}(?:${ROLE})(?:\\s+(?:and|&|of|at|in|from)\\s.*)?$`, 'iu'),
  /^(?:ال)?(?:شاعر|فيلسوف|كاتب|روائي|عالم|إمام|طبيب|صوفي|مفكر|أديب|مؤرخ|قديس|أسقف|راهب|معلم)(?:\s+\S+){0,2}$/u,
  /^(?:tr|trans|transl|translated|ed|edited)\.?\s+(?:by\s+)?\p{Lu}/iu,
];
const isRole = (s: string) => !/^(?:The|An?) \p{Lu}/u.test(s) && ROLES.some((r) => r.test(s));
/** "c. 399 BC", "1813–1855", "5th century" */
const isEpoch = (s: string) =>
  /^(?:(?:c|ca|circa|fl|b|d|born|died)\.?\s*)?\d{1,4}\s*(?:BCE?|CE|AD)?(?:\s*[–-]\s*(?:c\.\s*)?\d{1,4})?\s*(?:BCE?|CE|AD|ق\.?\s?م\.?|م|هـ)?\.?$/i.test(s) ||
  /^(?:(?:early|late|mid)\s+)?\d{1,2}(?:st|nd|rd|th)[- ]century\b.*$/i.test(s);
/** A chapter or a page: "Act 1", "V.16", "p. 12" */
const isPlace = (s: string) =>
  /^(?:book|act|scene|chapter|ch\.?|letter|part|canto|no\.?|vol(?:ume|\.)?|section|§|verse|line|page|pp?\.?|ص\.?|صفحة|فصل|الفصل)\s*[\divxlc٠-٩]+(?:\b.*)?$/i.test(s) ||
  /^[\dIVXLC٠-٩]+(?:[.:]\s?[\d٠-٩]+)*(?:\s*[-–]\s*[\d٠-٩]+)?$/.test(s) ||
  /^(?:ال)?(?:فصل|باب|جزء|مجلد|قسم)\s+(?:ال)?(?:[أا]ول|ثاني|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر|[أا]خير)(?:\s+عشر)?$/u.test(s) ||
  /^(?:kindle\s+)?loc(?:ation|\.)?s?\s*\d/i.test(s);
/** "16 April 1963", "March 2026" */
const isDate = (s: string) => readDate(s, 2000) !== null || (isMonth(s) && /[\d٠-٩]/.test(s));
const isYear = (s: string) => /^\d{4}$/.test(s);

/** "Meditations, V.16", "*The Prophet* (Knopf, 1923), p. 28", "philosopher": the title, and what is no title. */
function readWork(raw: string, isWork?: Knows): { title: string; year?: number; dropped: string[]; sure: boolean } {
  const text = raw.replace(/^(?:from|in)\s+(?=["“*_\p{Lu}])/u, '').trim();
  const marked = /^(?:[*_]{1,2}([^*_]+)[*_]{1,2}|["“«]([^"”»]+)["”»])\s*(.*)$/.exec(text);
  let title = marked ? (marked[1] ?? marked[2]).trim() : unmark(text).trim();
  let rest = marked ? unmark(marked[3]).replace(/^[\s,،]+/, '') : '';
  // "1984" and "Thinking, Fast and Slow", when the year has them.
  if (!rest && isWork?.(title)) return { title, dropped: [], sure: true };
  let year: number | undefined;
  const dropped: string[] = [];
  const bracket = /^(|.*?\S)\s*\(([^()]*?)[\s,]*(\d{4})\)\s*[,،]?\s*(.*)$/.exec(marked ? rest : title);
  if (bracket) {
    year = Number(bracket[3]);
    if (!marked) title = bracket[1];
    rest = [marked ? bracket[1] : '', bracket[2], bracket[4]].filter(Boolean).join(', ');
  }
  const place = marked ? null : /^(.*\S)\s*\(([^()]+)\)$/.exec(title);
  if (place && isPlace(place[2])) {
    title = place[1];
    dropped.push(place[2]);
  }
  /** Between commas; the title goes from its start to the end of the last one that is left. */
  const parts = [...title.matchAll(/[^,،]*[^,،\s]/g)];
  while (!marked && parts.length > 0) {
    const last = parts[parts.length - 1][0].trim();
    if (isYear(last) && year === undefined) year = Number(last);
    else if (isEpoch(last) || isDate(last) || isPlace(last) || isRole(last) || (parts.length > 1 && isQuotation(last))) dropped.unshift(last);
    else break;
    parts.pop();
  }
  if (!marked) title = title.slice(0, parts.length > 0 ? parts[parts.length - 1].index + parts[parts.length - 1][0].length : 0).trim();
  for (const part of rest.split(/[,،]/).map((s) => s.trim()).filter(Boolean)) {
    if (isYear(part) && year === undefined) year = Number(part);
    else dropped.push(part);
  }
  // One word in small letters is no title: "philosopher", "adapted".
  if (!marked && /^\p{Ll}[\p{L}-]*$/u.test(title) && !isWork?.(title)) {
    dropped.unshift(title);
    title = '';
  }
  if (!title && year !== undefined) {
    dropped.push(String(year));
    year = undefined;
  }
  // "Animal Farm" could be somebody too, "on the phone" is hardly a book, and Arabic has no capitals to tell a title from a name.
  const reads = words(title).length > 1 && parts.length === 1 && !isOnlyName(title) && !isArabic(title) && !/^\p{Ll}/u.test(title);
  const sure = !!marked || !!isWork?.(title) || year !== undefined || dropped.some(isPlace) || reads;
  return { title, ...(year !== undefined ? { year } : {}), dropped, sure };
}

/** The comma between a name and its work, not the one in "Martin Luther King, Jr." or inside brackets. */
function commaIn(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (/[([]/.test(s[i])) depth += 1;
    else if (/[)\]]/.test(s[i])) depth -= 1;
    else if (depth === 0 && /[,،]/.test(s[i]) && !SUFFIX.test(s.slice(i + 1))) return i;
  }
  return -1;
}

/** "(1813–1855)", "(c. 4 BC – AD 65)", "(born 1947)"; "(1854)" is the year of a book. */
const LIFE_YEARS =
  /\s?\(\s*(?:(?:b|c|ca|born)\.?\s*)?(?:AD\s*)?\d{1,4}\s*(?:BCE?|CE|AD)?\s*[–-]\s*(?:(?:c|d)\.\s*)?(?:AD\s*)?\d{1,4}\s*(?:BCE?|CE|AD)?\s*\)|\s?\(\s*(?:b|c|d|ca|born|died)\.?\s*\d{1,4}\s*(?:BCE?|CE|AD)?\s*\)/gi;

/** "«النبي» لجبران خليل جبران", "«الشوقيات» للشاعر أحمد شوقي": the book, and whose it is. */
function bookOf(text: string): Required<Pick<Work, 'title' | 'author'>> | null {
  const m = /^["“«]([^"”»]+)["”»]\s*(لـ\s*|ل(?=\p{L})|(?:بقلم|تأليف)\s+)(\S.*)$/u.exec(text);
  return m && { title: m[1].trim(), author: m[2] === 'ل' && m[3].startsWith('ل') ? `ا${m[3]}` : m[3] };
}

/** One name with its work: "Marcus Aurelius, Meditations, V.16", "Walden by Henry David Thoreau". */
export function readCredit(raw: string, isKnown?: Knows, isWork?: Knows): Credit {
  const whole = (name: string): Credit => ({ who: name ? [name] : [], from: [], dropped: [], unsure: [] });
  const quoted = /^"((?:[^"]|"")+)"$/.exec(unmark(raw).trim());
  if (quoted) return whole(quoted[1].replace(/""/g, '"').trim());
  // "(Kahlil Gibran, The Prophet)" on a line of its own
  let s = unlink(raw).trim().replace(/^[([]\s*([^()[\]]+?)\s*[)\]]$/, '$1');
  if (isKnown?.(unmark(s))) return whole(unmark(s));
  s = s.replace(/^(?:said\s+)?by\s+(?=[*_]*\p{Lu})|^(?:بقلم|تأليف)\s*[:：]?\s+(?=[*_]*\p{L})/iu, '');

  const plain = unmark(s).trim();
  const titled = /^\(?from ["“]?(.+?)["”]? by (.+?)\)?$/i.exec(plain) ?? /^(\p{Lu}[^,]*?) by (\p{Lu}.*)$/u.exec(plain);
  if (titled) {
    const author = titled[2].trim();
    return { ...whole(author), from: [{ title: titled[1].trim(), author }] };
  }
  const named = /^من\s+(?:كتاب|رواية|ديوان|مسرحية|قصيدة)\s+(.+)$/u.exec(s)?.[1];
  const written = named && bookOf(named);
  if (written) return { ...whole(written.author), from: [written] };
  // "from The Prophet", "من كتاب النبي": the book, and nobody. "from Mum" may be anybody.
  const book = named ?? /^from\s+(?=["“«*_]?\p{L})(.+)$/iu.exec(s)?.[1] ?? '';
  const first = unmark(book).replace(/[,،].*$/, '');
  if (book && (isArabic(plain) || isWork?.(first) || /^["“«*_]/.test(book) || (/^\p{Lu}/u.test(book) && !isOnlyName(first)))) {
    const work = readWork(book, isWork);
    if (work.title) return { ...whole(''), from: [{ title: work.title, ...(work.year !== undefined ? { year: work.year } : {}) }], dropped: work.dropped, unsure: work.sure || named ? [] : [work.title] };
  }
  const dropped: string[] = [];
  // "Augustus (@augustus) March 14, 2024": the name of a post
  const handle = /^(.*?\S)\s*\((@[\w.]+)\)\s*(.*)$/.exec(s);
  if (handle) {
    dropped.push([handle[2], handle[3]].filter(Boolean).join(', '));
    s = handle[1];
  }
  s = s.replace(LIFE_YEARS, (x) => {
    dropped.push(x.trim());
    return '';
  });

  const comma = commaIn(s);
  const name = cleanName(unmark(comma < 0 ? s : s.slice(0, comma)), dropped);
  if (comma < 0) {
    const inside = readBracket(name, isKnown, isWork);
    return { ...inside, dropped: [...dropped, ...inside.dropped] };
  }
  const work = readWork(s.slice(comma + 1), isWork);
  dropped.push(...work.dropped);
  const { title } = work;
  if (!title) return { ...whole(name), dropped };
  const known = !!isKnown?.(title) && !isWork?.(title);
  // "Walden, Thoreau", "Letters from a Stoic, Seneca" and "The Stranger, Albert Camus" are the wrong way round.
  if (!isKnown?.(name) && ((known && isWork?.(name)) || (isTitleLike(name) && (known || isAuthorLike(title))))) {
    return { ...whole(title), from: [{ title: name, author: title }], dropped, unsure: isWork?.(name) ? [] : [name] };
  }
  // "Kabir, Rumi" are two people.
  if (known) return { ...whole(name), who: [name, title].filter(Boolean), dropped };
  return {
    who: name ? [name] : [],
    from: [{ title, ...(name ? { author: name } : {}), ...(work.year !== undefined ? { year: work.year } : {}) }],
    dropped,
    unsure: work.sure ? [] : [title],
  };
}

/** Small words of a title. The "of" and "the" of "Alexander the Great" are in names as well. */
const IN_TITLES = new Set('from to in on at for with and a an is are or by as into upon over'.split(' '));
/** "The Stranger", "Letters from a Stoic", "الشحاذ على الباب": words that names don't have, among capitals. */
const isTitleLike = (s: string): boolean => {
  const list = words(s);
  if (isArabic(s)) return list.length > 1 && !isArabicName(s) && !OF_NAMES_AR.test(s);
  const capitals = list.every((w, i) => /^[^\p{L}]*\p{Lu}/u.test(w) || (i > 0 && (IN_TITLES.has(w) || PARTICLES.has(w))));
  return capitals && list.length > 1 && !/^The (?:Dalai|Buddha)\b/.test(s) && (/^(?:The|An?|On|In|To|How|Why|What|When|Where)$/.test(list[0]) || list.some((w) => IN_TITLES.has(w)));
};
const isAuthorLike = (s: string): boolean => words(s).length > 1 && words(s).length < 5 && !isTitleLike(s) && (isArabic(s) ? maySignArabic(s) : isOnlyName(s));

/** A name without the full stop of its line and without a year; "My rule for 2026" and "Andre 3000" stay whole. */
function cleanName(raw: string, dropped: string[]): string {
  let name = raw.trim();
  const year = /^(\D*\p{L})\s+([12]\d{3})$/u.exec(name);
  if (year && Number(year[2]) <= new Date().getFullYear() + 1 && (isOnlyName(year[1]) || isArabic(year[1]))) {
    dropped.push(year[2]);
    name = year[1];
  }
  return /\p{Ll}{3}\.$/u.test(name) && !/\bAnon\.$/.test(name) ? name.slice(0, -1) : name;
}

/** "Viktor Frankl (Man's Search for Meaning)": a book in brackets. "المتنبي (al-Mutanabbi)" is one name. */
function readBracket(name: string, isKnown?: Knows, isWork?: Knows): Credit {
  const alone = { who: name ? [name] : [], from: [], dropped: [], unsure: [] };
  const m = /^(.*?\S)\s*[([]([^()[\]]+)[)\]]$/.exec(name);
  if (!m) return alone;
  const [, person, inside] = m;
  if (isRole(inside) || isDate(inside) || isEpoch(inside) || /^@/.test(inside)) return { ...alone, who: [person], dropped: [`(${inside})`] };
  if (isKnown?.(inside) || isArabic(person) !== isArabic(inside) || (/^\p{Ll}/u.test(inside) && !isWork?.(inside)) || !/^["“*_]?\p{L}/u.test(inside)) return alone;
  const work = readWork(inside, isWork);
  if (!work.title) return { ...alone, who: [person], dropped: work.dropped };
  return {
    who: [person],
    from: [{ title: work.title, author: person, ...(work.year !== undefined ? { year: work.year } : {}) }],
    dropped: work.dropped,
    // "(No Exit)" is a book and "(Mark Twain)" is not; only one of them has small words.
    unsure: work.sure && !isOnlyName(work.title) ? [] : [work.title],
  };
}

// ---------------------------------------------------------------
// Behind a dash
// ---------------------------------------------------------------

/** The names of a line one by one: "A / B; C". */
const partsOf = (text: string) => text.split(/\s[/\\]\s|[;؛]/).map((s) => s.trim()).filter((s) => s && s !== '?');

/** Could stand behind a dash as a name: a few words, no sentence. */
function couldBeCredit(text: string, isKnown?: Knows, own = false): boolean {
  const parts = partsOf(unmark(unlink(text)));
  return parts.length > 0 ? parts.every((p) => couldBeSomebody(p, isKnown, own)) : /\?/.test(text);
}

function couldBeSomebody(t: string, isKnown?: Knows, own = false): boolean {
  if (isKnown?.(t)) return true;
  const quoted = /^"(.*)"$/.exec(t);
  if (quoted && own) return true;
  const said = quoted?.[1] ?? t;
  const list = words(said);
  if (list.length === 0 || list.length > 20 || /[:：]$/.test(said) || !/[\p{L}\p{N}]/u.test(said)) return false;
  if (list.length > 14 && !/^[\p{Lu}\p{Script=Arabic}]/u.test(said)) return false;
  if (ALSO_NAMES.test(said)) return true;
  if (NO_BODY.test(said) || NO_BODY_AR.test(said) || readDate(said, 2000)) return false;
  const first = list[0].replace(/[^\p{L}'’]/gu, '').replace('’', "'").toLowerCase();
  // The full stop of "(attrib.)" does not end a sentence.
  const end = said.replace(/(\S)\s*[([][^()[\]]*[)\]]$/, '$1');
  if (SENTENCE_END.test(end) && !/(?:\b(?:\p{Lu}|Jr|Sr|St|Anon)\.)["”)]*$/u.test(end)) {
    const core = end.replace(/[.!?…؟]+["”“»’')]*$/, '');
    // "Viktor Frankl." is a name; "Nothing, Lucilius, is ours, except time." is not one with its book.
    return !CLAUSES.has(first) && isOnlyName(core.replace(/[,،].*$/, '')) && !/[,،]\s*\p{Ll}/u.test(core);
  }
  // "May Sarton, Journal of a Solitude (1973)" begins with a name, "May the road rise" doesn't.
  if (isTitleCase(said.replace(/\s*\((?:1\d|20)\d\d\)$/, ''))) return true;
  if (CLAUSES.has(first)) return list.length === 1 && /^(?:i|he|she|we|you|they)$/.test(first);
  return HOMELY.test(said) || !VERB.test(said);
}

const DASH_LINE = new RegExp(`^${DASH}\\s*(\\S.*)$`);

/** "English proverb", "Zen saying" */
const SAYING = /^(?:\p{L}[\p{L}-]*\s+){0,2}(?:proverb|saying|motto|hymn|prayer)s?$/iu;

/** Somebody without a name: "my mother", "A friend at work", "English proverb". */
export const isHomely = (name: string) => SAYING.test(name) || (HOMELY.test(name) && words(name).length <= 8 && !SENTENCE_END.test(name) && !VERB.test(name));

const SOMEBODY =
  /\b(?:(?:grand)?(?:mothers?|fathers?|parents?|sons?|daughters?|child|children|kids?|ma|pa|mum|dad)|mom|mama|papa|granny|sisters?|brothers?|uncle|aunt|auntie|cousin|wife|husband|partner|family|friends?|neighbou?rs?|teachers?|professor|boss|manager|colleagues?|coach|doctor|nurse|drivers?|barber|priest|monk|nun|strangers?|m[ae]n|wom[ae]n|boys?|girls?|lady|guy|someone|somebody|poet|poem|song|book|film)\b/i;
/** The same behind a hyphen. That is also the mark of a list, so "- the best part" and "- my favourite line" are none; "- the Buddha" is one. */
export const isSomebody = (name: string) => SAYING.test(name) || (isHomely(name) && SOMEBODY.test(name)) || (/^the\s/i.test(name) && isOnlyName(name.slice(4)));

/**
 * A line that is only a name behind a dash; returns what stands behind it.
 * In a text we wrote ourselves (`own`) a name in quotation marks is one,
 * whatever it says.
 */
export function nameLine(line: string, isKnown?: Knows, own = false): string | null {
  const m = DASH_LINE.exec(line);
  // Between two dashes stands an aside, not a name.
  if (!m || /\s[—–―-]+$/.test(m[1]) || !couldBeCredit(m[1], isKnown, own)) return null;
  if (/^[—―–~ـ]|^--/.test(line)) return m[1];
  // A hyphen is also a bullet: only a clear name counts, or "from The Prophet", and none ends with a comma.
  const clear = !/[,،]$/.test(m[1]) && partsOf(m[1]).every((part) => {
    const { who, from } = readCredit(part, isKnown);
    const [name = ''] = who;
    return isKnown?.(name) || isOnlyName(name.replace(/,\s*(?:Jr|Sr)\.?$/, '')) || isVerse(name) || isClearArabic(name) || (!name && from.length > 0);
  });
  return clear ? m[1] : null;
}

/** What may be an Arabic name behind a hyphen. */
export const isClearArabic = (name: string) => isArabic(name) && words(name).length <= 6 && !SENTENCE_END.test(name) && !/[:：]/.test(name) && !REMARK_AR.test(name);

/**
 * "- Aristotle" under a text: behind the hyphen stands a name and nothing
 * else. Under a colon, a day, or a heading of a word or two it is an item of a
 * list. `said` is what stands behind the hyphen.
 */
export function isNameUnder(said: string, above: string, { isKnown, isTheme, year }: Pick<ReadOptions, 'isKnown' | 'isTheme' | 'year'>): boolean {
  const text = unmark(above.trim()).replace(/^#{1,6}\s+/, '');
  if (/[:：]$/.test(text) || readDate(text, year) || isMonth(text) || (words(text).length < 3 && isOfTheCalendar(text)) || isTheme?.(text)) return false;
  const finished = SENTENCE_END.test(text) || isQuotation(text);
  if (isSomebody(said)) return finished;
  if (!nameLine(`- ${said}`, isKnown)) return false;
  const [name, line] = [words(said).length, words(text).length];
  if (finished || isKnown?.(said) || name < line) return true;
  // "الصبر مفتاح الفرج / - علي بن أبي طالب": Arabic shows no names, but a line of three words is more than a heading.
  return isArabic(said) ? line > 2 && isArabicName(said) : name > 1 && !isOnlyName(text);
}

export interface Inline {
  text: string;
  credit: string;
  /** His own words, when they run on behind the name. */
  rest?: string;
  guess?: boolean;
}

export interface InlineOptions {
  isKnown?: Knows;
  /** Several lines of the list end with a dash and a few words: those are the names. */
  dashed?: boolean;
  /** Several of them end with a name in brackets. */
  bracketed?: boolean;
}

/** Words of the calendar have a capital letter too. */
const NO_NAMES = new Set(
  ('Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October ' +
    'November December Today Tomorrow Yesterday Tonight').split(' '),
);

export const isOfTheCalendar = (name: string): boolean => NO_NAMES.has(words(name)[0]) || NO_BODY_AR.test(name);

/** A name at the end of the line it belongs to: `“Quote.” Name`, `Quote. -Name`, `Quote – Name`. */
export function inlineName(line: string, options: InlineOptions = {}): Inline | null {
  const fromBook = /^(.*["”»])\s*(\(from ["“].+["”] by .+\))$/i.exec(line);
  if (fromBook) return { text: fromBook[1], credit: fromBook[2] };

  // The mark of a footnote stays with the quotation.
  const end = quoteEnd(line);
  const close = end > 0 ? end + (/^(?:\[\d+\]|[¹²³⁰⁴-⁹]+)/.exec(line.slice(end))?.[0].length ?? 0) : 0;
  if (close > 0) {
    const found = afterQuotation(line.slice(close).trim(), line.slice(0, close), options);
    if (found) return { text: line.slice(0, close), ...found };
  }
  const sentence = new RegExp(`^(.*[.!?…؟]["”“»’']?)\\s*${DASH}\\s*(\\S.*)$`).exec(line);
  if (sentence) {
    const found = behind(sentence[2], true, options.isKnown);
    if (found) return { text: sentence[1], ...found };
  }
  // A dash and a name, with no other mark where the text ends.
  const open = /^(.*[^\s—–―-])(?:\s+(?:[—–―]+|--|-)\s+|[—―])(\S.*)$/.exec(line);
  if (open && isTail(open[1], open[2], options)) return { text: open[1], credit: open[2], guess: true };
  const inBrackets = options.bracketed ? IN_BRACKETS.exec(line) : null;
  if (inBrackets && looksLikeName(readCredit(inBrackets[2], options.isKnown).who[0] ?? '', options.isKnown)) return { text: inBrackets[1], credit: inBrackets[2], guess: true };
  // No mark at all: only "First Last" or "First Last, Work" behind a full stop.
  const plain = /^(.*[.!?…])\s+(\S.*)$/.exec(line);
  if (plain && !SENTENCE_END.test(plain[2])) {
    const r = nameRun(readCredit(plain[2]).who[0] ?? '');
    if (r.count >= 2 && !r.rest) return { text: plain[1], credit: plain[2], guess: true };
  }
  return null;
}

/** "Festina lente (Augustus)" */
export const IN_BRACKETS = /^(.*\S)\s*[([]([^()[\]]+)[)\]]$/;

/** What stands between the closing mark and the end of the line. */
function afterQuotation(tail: string, quotation: string, { isKnown }: InlineOptions): Omit<Inline, 'text'> | null {
  if (!tail) return null;
  const dashed = DASH_LINE.exec(tail);
  if (dashed) return behind(dashed[1], true, isKnown, true);
  const bracket = /^[([]([^()[\]]+)[)\]]$/.exec(tail);
  const bare = bracket?.[1] ?? tail.replace(/^[،,|]\s*/, '');
  if (opensQuote(quotation) && /^\p{L}/u.test(bare) && couldBeCredit(bare, isKnown)) {
    const name = readCredit(bare, isKnown).who[0] ?? '';
    if (!isKnown?.(name) && isArabicNameBeside(name, quotation)) return { credit: bare, guess: true };
  }
  if (bracket) {
    const name = readCredit(bracket[1], isKnown).who[0] ?? '';
    if (!couldBeCredit(bracket[1], isKnown)) return null;
    return isOnlyName(name) || isKnown?.(name) ? { credit: bracket[1] } : isSomebody(name) ? { credit: bracket[1], guess: true } : null;
  }
  const by = /^(?:by\s+|[,،|]\s*)(\S.*)$/i.exec(tail);
  if (by) {
    const name = readCredit(by[1], isKnown).who[0] ?? '';
    return isOnlyName(name) || isKnown?.(name) ? { credit: by[1], ...(/^by/i.test(tail) ? {} : { guess: true }) } : null;
  }
  return behind(tail, false, isKnown);
}

/** The words behind the last dash of a line without a full stop: somebody, or the end of the sentence? */
function isTail(text: string, tail: string, { isKnown, dashed }: InlineOptions): boolean {
  const name = readCredit(tail, isKnown).who[0] ?? '';
  if (!name || SENTENCE_END.test(tail) || opensQuote(tail)) return false;
  if (isKnown?.(name)) return true;
  if (isArabic(name)) return couldBeCredit(tail) && (dashed ? words(tail).length <= 5 : words(text).length >= 3 && isArabicName(name));
  if (isOfTheCalendar(name)) return false;
  return words(text).length >= 3 && (isOnlyName(name) || isVerse(name) || (!!dashed && (isHomely(name) || couldBeCredit(tail) && words(tail).length <= 4)));
}

/** Words that only names and titles have. */
const OF_NAMES_AR = /(?:^|\s)(?:بن|ابن|بنت|أبو|أبي|أبا|عبد|آل|قداسة|البابا|الأنبا|أبونا|القديسة?|الإمام|الشيخ|(?:ال)?دكتور|الأستاذ|الملك|الأمير|السيد)(?=\s)/;

/** Without capitals to show it: up to three words, or more with a word that only names and titles have, and none that makes a sentence. */
export const isArabicName = (s: string) =>
  words(s).length <= (OF_NAMES_AR.test(s) ? 7 : 3) && !/(?:^|\s)(?:و?هو|و?هي|في|من|على|إلى|عن|مع|لا|لم|لن|ما|كل|يا|كان|كانت|أن|إن|ثم|قد|بلا|حتى|والحمد)(?=\s|$)/.test(s);

/** "قالت جدتي", "كلام جميل", "فعلا صحيح": the beginnings of a word on the quotation. */
const SAYS_AR =
  /^(?:و|ف)?(?:قال|قالت|يقول|تقول|كتب|كتبت|هكذا|هذا|هذه|ذلك|تلك|كما|كلام|كلمة|كلمات|جملة|عبارة|فعلا|فعلًا|حقا|حقًا|صحيح|رائع|أجمل|أفضل|أهم|أكثر|درس|نصيحة|حكمة|فكرة|تذكير|عنوان|ترجمة)(?=\s|$)/;

export const isRemarkInArabic = (s: string) => SAYS_AR.test(s) || NO_BODY_AR.test(s) || REMARK_AR.test(s);

/** One word or three that may be somebody, seen from what they are not. */
export const maySignArabic = (name: string): boolean => isClearArabic(name) && isArabicName(name) && !isRemarkInArabic(name);

/**
 * "علي بن أبي طالب" right behind a quotation, or on the line below it. Without
 * a dash or a capital it is a guess, and in "«لا» جملة كاملة" there is no name.
 */
export const isArabicNameBeside = (name: string, quotation: string): boolean => {
  const [own, said] = [words(name).length, words(quotation).length];
  return own > 1 && said > 2 && (own < said || OF_NAMES_AR.test(name)) && maySignArabic(name);
};

function behind(text: string, dashed: boolean, isKnown?: Knows, quotation = false): Omit<Inline, 'text'> | null {
  if (isArabic(text)) return behindArabic(text, dashed, isKnown);
  const r = nameRun(unmark(unlink(text)));
  if (dashed && couldBeCredit(text, isKnown)) {
    const name = readCredit(text, isKnown).who[0] ?? '';
    const short = words(name).length <= (quotation ? 8 : 4) && !SENTENCE_END.test(text);
    if (short || isKnown?.(name) || isOnlyName(name) || isTitleCase(name) || isHomely(name) || /[/;(]/.test(text) || /\d/.test(name)) return { credit: text };
  }
  if (r.count === 0) return null;
  if (!r.rest) return { credit: text };
  if (words(text)[r.count - 1].endsWith(',') && !SENTENCE_END.test(text) && isOnlyName(readCredit(text).who[0] ?? '')) {
    return { credit: text };
  }
  if (STARTERS.has(words(r.rest)[0].replace(/,$/, ''))) return { credit: r.name, rest: r.rest, guess: true };
  return null;
}

/** Arabic has no capitals: a few words behind a dash, or somebody the year knows. */
function behindArabic(text: string, dashed: boolean, isKnown?: Knows): Omit<Inline, 'text'> | null {
  const name = readCredit(text, isKnown).who[0] ?? '';
  if (!SENTENCE_END.test(text) && (isKnown?.(name) || (dashed && words(name).length <= 6 && words(text).length <= 12 && couldBeCredit(text)))) return { credit: text };
  const list = words(text);
  for (let n = Math.min(5, list.length - 1); n > 0; n--) {
    const start = list.slice(0, n).join(' ');
    if (isKnown?.(start)) return { credit: start, rest: list.slice(n).join(' '), guess: true };
  }
  return null;
}

const VERSE_FRONT = new RegExp(`^(${VERSE})\\s*[:：—–-]\\s*(["“«].*)$`, 'u');
/** "The sign said: “Closed”" tells a story. */
const TELLS = /\b(?:said|says|asked|asks|told|tells|wrote|writes|reads?|answered|replied|called|calls|is|was)\b/i;

/** `Name: "Quote"` and `Name — "Quote"`, as chats write it. */
export function nameInFront(line: string, isKnown?: Knows): { name: string; text: string; guess?: boolean } | null {
  const m =
    VERSE_FRONT.exec(line) ??
    /^\*\*([^*]+?):?\*\*\s*[:：—–-]?\s*(["“«].*)$/.exec(line) ??
    /^([^:："“«]{2,60}?)\s*(?:[:：]|\s[—–―-]+)\s*(["“«].*)$/.exec(line) ??
    (isKnown ? /^([^:：]{2,40}):\s+(\S.*)$/.exec(line) : null);
  if (!m) return null;
  const name = unmark(unlink(m[1])).trim();
  const who = readCredit(name, isKnown).who[0] ?? '';
  if (isKnown?.(who)) return { name, text: m[2] };
  if (!opensQuote(m[2])) return null;
  if (isOnlyName(who) || isVerse(who)) return { name, text: m[2] };
  // "My mother: “…”", when nothing follows the quotation.
  if (isHomely(who) && !TELLS.test(who) && (isQuotation(m[2]) || isOpenQuotation(m[2]))) return { name, text: m[2], guess: true };
  // "قال لي: …" tells who said it, but not as a name.
  const said = /^(?:و|ف)?(?:قال|قالت|يقول|تقول|كتب|كتبت|سأل|سألت)/u.test(who);
  return isArabic(who) && words(who).length <= 4 && !said && couldBeCredit(who) ? { name, text: m[2], guess: true } : null;
}

// ---------------------------------------------------------------
// The line of names
// ---------------------------------------------------------------

export interface WhoReading extends Omit<Credit, 'who'> {
  /** One list for the whole lesson, or one for each quote. */
  who?: string[];
  whoByQuote?: string[][];
  /** Several quotes and several names, but not the same number. */
  mismatch?: string;
}

/**
 * The line of names: `A / B` gives each quote its own, `A; B` are two people
 * for the same one, `?` is unknown. A single quote, or a number of names that
 * doesn't match, makes them names of the whole lesson.
 */
export function readWho(
  raw: string,
  quotes: number,
  isKnown?: Knows,
  /** Only our own ` / ` divides: "Latin/English proverb" stays whole. */
  strict = false,
  isWork?: Knows,
): WhoReading {
  const text = raw.trim();
  const people = (slot: string) => readPeople(slot, strict ? ';' : ';؛', isKnown, isWork);
  const spaced = splitSlots(text, strict ? /\s\/\s/ : /\s[/\\]\s/);
  const bare = strict ? spaced : splitSlots(text, /[/\\]/);
  const slots =
    quotes > 1 && spaced.length !== quotes && (bare.length === quotes || spaced.length === 1) ? bare : spaced;
  const parts = (slots.length === 1 && !slots[0] ? [] : slots).map(people);
  const all = join(parts);
  const rest = { from: all.from, dropped: all.dropped, unsure: all.unsure };
  if (quotes > 1 && parts.length === quotes) return { whoByQuote: parts.map((p) => p.who), ...rest };
  // "Latin/English proverb" is one name when it has no quotes to be shared among.
  const whole = !strict && quotes > 1 && spaced.length === 1 ? people(text) : all;
  return {
    who: whole.who,
    from: whole.from,
    dropped: whole.dropped,
    unsure: whole.unsure,
    ...(quotes > 1 && whole.who.length > 1 ? { mismatch: `${quotes} quotes, ${whole.who.length} names` } : {}),
  };
}

/** Divides a name line; names in quotation marks are kept whole. */
function splitSlots(text: string, at: RegExp): string[] {
  const held: string[] = [];
  const safe = text.replace(/(^|[;؛]\s*|\s[/\\]\s+)("(?:[^"]|"")*")(?=\s*(?:[;؛]|$|\s[/\\]\s))/g, (_, before: string, name: string) => {
    held.push(name);
    return `${before}\u{e000}${held.length - 1}\u{e001}`;
  });
  return safe.split(at).map((s) => s.replace(/\u{e000}(\d+)\u{e001}/gu, (_, i: string) => held[Number(i)]).trim());
}

/** `Kabir; "Martin Luther King; the elder"; ?` */
function readPeople(text: string, signs: string, isKnown?: Knows, isWork?: Knows): Credit {
  return join(
    splitMarked(text, signs)
      .filter((x) => x.quoted || x.text !== '?')
      .map((x) => (x.quoted ? { who: [x.text], from: [], dropped: [], unsure: [] } : readCredit(x.text, isKnown, isWork))),
  );
}

const join = (list: Credit[]): Credit => ({
  who: unique(list.flatMap((c) => c.who)),
  from: list.flatMap((c) => c.from),
  dropped: list.flatMap((c) => c.dropped),
  unsure: unique(list.flatMap((c) => c.unsure)),
});

function unique(list: string[]): string[] {
  return [...new Set(list)];
}
