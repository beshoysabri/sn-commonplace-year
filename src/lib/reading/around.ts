/** What stands around the lessons of a list: its head, headings, labels on top, and talk. */
import { isMonth, readDate } from './dates';
import { readWorks, type Above } from './lesson';
import { isOnlyName, nameLine, readCredit } from './names';
import { isArabic, isBookSource, isEscaped, opensQuote, readLabel, SENTENCE_END, splitItems, splitThemes, unmark, words, type Label } from './text';
import type { Line, ReadOptions } from './types';

const isListYear = (y: number) => y >= 2000 && y <= new Date().getFullYear() + 1;

/** "#2024lessons" says which year a list is of. */
export const YEAR_TAG = /(?:^|\s)#(20\d\d)\s?_?lessons?\b/i;

const OUR_HEAD = /^#+\s*the commonplace book of (\d{4})(?:\s+—\s+(.+))?$/i;
/** The first line of the plugin's readable file. */
export const isOurHead = (line: string) => OUR_HEAD.test(unmark(line).trim());

/** "2024|CODE", "Lessons 2017", "2018 Lessons:". "2026-03-12" is a day, not a year with a theme. */
export function readHead(line: string, year: number): { year: number; theme?: string } | null {
  const t = unmark(line).trim();
  if (!/\d{4}/.test(t) || readDate(t.replace(/^#+\s*/, ''), year)) return null;
  let m = OUR_HEAD.exec(t);
  m ??= /^(?:#+\s*)?(\d{4})(?:\s*[|·:–—-]\s*(\S.*))?$/.exec(t);
  // "2024-1" is the number of a lesson.
  if (m && words(m[2] ?? '').length <= 4 && !/^[\d٠-٩]+$/.test(m[2] ?? '') && isListYear(Number(m[1]))) {
    return { year: Number(m[1]), ...(m[2] ? { theme: m[2].trim() } : {}) };
  }
  m = /^(?:#+\s*)?(?:my\s+)?(?:(\d{4})\s*_?lessons?|lessons?(?:\s+(?:of|from|in))?\s*[:–-]?\s*(\d{4}))\s*:?$/i.exec(t);
  const said = m ? Number(m[1] ?? m[2]) : 0;
  return said && isListYear(said) ? { year: said } : null;
}

/** The words of a heading, without the signs that make it one. */
export const headingText = (s: string) => unmark(s.trim()).replace(/^#{1,6}\s+/, '').replace(/[:：]$/, '').trim();

export interface Heading {
  above: Above[];
  /** A month alone, a year: read, and of no use for a lesson. */
  left?: boolean;
}

/** Words for the list itself: "Highlights", "My quotes", "اقتباسات". What stands behind the Arabic ones may be whose they are. */
const LIST_ITSELF = /^(?:my\s+)?(?:favou?rites?|highlights|quotes|quotations|lessons|notes|sayings|thoughts|others?|misc(?:ellaneous)?)$/i;
const LIST_ITSELF_AR = /^(?:من\s+)?(?:أشياء|اقتباسات|أقوال|حكم|دروس|ملاحظات|خواطر|أمثال|أفكار|كلمات)(?:\s+(.+))?$/;

/**
 * A line above several lessons that says something for each of them: a day, a
 * name, a theme. One unknown word is a theme, unless the other headings of
 * the list are `names`.
 */
export function readHeading(line: Line, options: ReadOptions, names = false): Heading | null {
  const t = headingText(line.s);
  if (!t || isEscaped(line.s) || opensQuote(t) || isOpening(t)) return null;
  const give = (gives: Above['gives'], check?: string): Heading => ({ above: [{ line, gives, ...(check ? { check } : {}) }] });
  const date = readDate(t, options.year);
  if (date) return give({ date });
  if (isMonth(t) || readHead(t, options.year)) return { above: [], left: true };
  if (options.isTheme?.(t)) return give({ themes: [t] });
  if (options.isWork?.(t)) return give({ from: [{ title: t }] });
  const itself = LIST_ITSELF_AR.exec(t);
  if (LIST_ITSELF.test(t) || itself) return itself?.[1] && options.isKnown?.(itself[1]) ? give({ who: [itself[1]] }) : { above: [], left: true };
  const { who, from } = readCredit(t, options.isKnown, options.isWork);
  const name = who[0] ?? '';
  const gives = { who, ...(from.length > 0 ? { from } : {}) };
  if (options.isKnown?.(name)) return give(gives);
  if (SENTENCE_END.test(t)) return null;
  if (isOnlyName(name) && words(name).length > 1) return give(gives);
  if (/^[\p{L}'’-]+$/u.test(t)) return names ? give({ who: [t] }, `Taken as the name: ${t}`) : give({ themes: [t] }, `Taken as a theme: ${t}`);
  // Arabic has no capitals to show a name.
  const somebody = isArabic(t) && words(t).length <= 3 && !/^(?:عن|في|من|على|إلى|مع)\s/u.test(t) && nameLine(`— ${t}`);
  return somebody ? give({ who: [t] }, `Taken as the name: ${t}`) : null;
}

/** Labels that can hold for more than one lesson; a title or a reflection belongs to one. */
const COMMON = new Set<Label['key']>(['who', 'from', 'themes', 'date']);

export const isCommonLabel = (line: Line) => {
  const label = readLabel(line.s);
  return !!label && !!label.value && COMMON.has(label.key);
};

/** "Who: Kahlil Gibran" on top of several lessons; `beside` are the lines it stands with. */
export function readTopLabel(line: Line, options: ReadOptions, beside: Line[] = []): Above | null {
  const label = isCommonLabel(line) ? readLabel(line.s)! : null;
  if (!label) return null;
  const named = beside.some((l) => l !== line && readLabel(l.s)?.key === 'who' && !readLabel(l.s)!.source);
  if (isBookSource(label, named, options.isKnown, options.isWork)) label.key = 'from';
  if (label.key === 'themes') return { line, gives: { themes: splitThemes(label.value) } };
  if (label.key === 'from') return { line, gives: { from: readWorks(label.value) } };
  if (label.key === 'date') {
    const date = readDate(label.value, options.year, true);
    return date ? { line, gives: { date } } : null;
  }
  const read = splitItems(label.value, ';؛').map((x) => readCredit(x, options.isKnown, options.isWork));
  const from = read.flatMap((r) => r.from);
  return { line, gives: { who: read.flatMap((r) => r.who), ...(from.length > 0 ? { from } : {}) } };
}

// ---------------------------------------------------------------
// Talk
// ---------------------------------------------------------------

/** How a chat begins its answer: "Sure! Here is your list", "إليك القائمة". "Of course names matter" and "Great lists are never finished" are his own. */
const OPENING =
  /^(?:(?:sure|certainly|of course|absolutely|great|perfect|okay|ok|yes|done|got it)\b[\s!,.:–—-]*)?(?:here(?:['’]s| is| are)|below (?:is|are)|these are|i(?:['’]ve| have) (?:added|kept|put|made|marked|corrected|filled|written|translated|sorted|grouped|collected|gathered))\b/i;
const OPENING_AR = /^(?:(?:بالتأكيد|بالطبع|طبعا|طبعًا|أكيد|حسنا|حسنًا|تمام)[\s!،,.:]*)?(?:إليك|اليك|فيما يلي|تفضل)(?=[\s!،,.:]|$)/;
const LIST_WORDS = /\b(?:quotes?|quotations?|lessons?|lists?|themes?|names?|lines?|table|version|summary|ones|suggestions?|text)\b|اقتباس|دروس|قائمة|مواضيع|جدول/i;
const isOpening = (s: string) => (OPENING.test(s) || OPENING_AR.test(s)) && LIST_WORDS.test(s);
/** "Sure!" and nothing else, above a list. */
const ONLY_POLITE = /^(?:sure|certainly|of course|absolutely|(?:great|good) question|no problem|happy to help|بالتأكيد|بالطبع|أكيد)\s*[!.,:،]*$/i;

/** What a chat can do with a list, said of itself: "me to add", "I can sort". */
const DOES = '(?:add|make|write|translate|turn|put|give|find|sort|group|format|export|fill|correct|continue|expand|include|create|suggest|provide|share)';
const THINGS = '(?:quotes?|quotations?|lessons?|lists?|themes?|names?|tables?|files?|csv|markdown|them|these|those|others|the rest|more)';
/**
 * How it ends one, with an offer. "Should I write to him first?" and "إذا أردت
 * أن تطاع فاطلب ما يستطاع" are no offers.
 */
const CLOSING = [
  /^(?:would|do|could|can) you (?:like|want|need|prefer)\b.*\bme to\b.*\?$/i,
  new RegExp(`^(?:would you like|do you want|want) (?:more|another|(?:.*\\s)?${THINGS})(?: (?:like (?:this|these)|in the same .*|from .*|as .*|on .*|about .*))?\\?$`, 'i'),
  /^want me to\b.*\?$/i,
  /^is there anything else\b.*\?$/i,
  /^just (?:say|tell me|let me know)\b.*\bi['’]ll\b/i,
  new RegExp(`^(?:shall|should|can|could|may) i (?:also |now )?${DOES}\\b.*\\b${THINGS}\\b.*\\?$`, 'i'),
  /^let me know (?:if|whether|when|which|what|how)\b/i,
  /^feel free to\b/i,
  /^(?:i )?hope (?:this|these|that|it|they) (?:helps?|works?|is (?:helpful|useful|what)|are (?:helpful|useful|what))\b/i,
  /^if you(?:['’]d)? (?:like|want|need|prefer|wish)\b.*(?:,|\bthen\b)\s*(?:i can|i could|i['’]ll|let me know|tell me|just (?:say|tell|ask|let)|say so)\b/i,
  new RegExp(`^i can (?:also )?${DOES}\\b.*\\b(?:if you|for you|as well|too|instead|${THINGS})\\b`, 'i'),
  /^(?:(?:the|all) )?(?:others?|other (?:lessons|quotes|ones|entries)|rest(?: of the (?:lessons|quotes|list))?) (?:is|are|stay|stays|remain|remains|were|was)(?: all)? (?:left )?(?:unchanged|the same|as they were|as it was|untouched)\b/i,
  /^هل (?:تريد|تود|ترغب|تحب)(?:ين)?(?: مني| في)?(?: أن أ| المزيد| إضافة| اقتباسات| مواضيع| قائمة| ترجمة)/,
  /^(?:أخبرني|قل لي) (?:إذا|إن|لو|بما)(?=\s)/,
  /^إذا (?:أردت|رغبت|أحببت|كنت تريد)(?=[\s،,]).*(?:يمكنني|أستطيع|سأ|أخبرني|قل لي)/,
  /^(?:يمكنني|أستطيع) (?:أيضا |أيضًا )?(?:إضافة|كتابة|ترجمة|ترتيب|تحويل|اقتراح|أن أ(?:ضيف|ترجم|رتب|حول|قترح))/,
  /^(?:أتمنى|آمل|أرجو) أن (?:يفيدك|تفيدك|يساعدك|تساعدك|يعجبك|تعجبك|[يت]كون (?:هذا|هذه|مفيد|القائمة))/,
];

/** Talk that shows itself wherever it stands. */
export function isChatter(group: Line[]): boolean {
  const s = unmark(group.map((l) => l.s.trim()).join(' ')).trim();
  return !isEscaped(s) && !opensQuote(s) && ((group.length === 1 && isOpening(s) && !SENTENCE_END.test(s)) || CLOSING.some((c) => c.test(s)));
}

/** The words of a chat around its list: "Here are three quotes:", "Would you like more?" */
export function isTalk(group: Line[], where: 'before' | 'after' | 'around'): boolean {
  const s = unmark(group.map((l) => l.s.trim()).join(' ')).trim();
  if (isEscaped(s) || opensQuote(s)) return false;
  const opening = where !== 'after' && group.length === 1 && (/[:：]$/.test(s) || isOpening(s) || ONLY_POLITE.test(s));
  return opening || (where !== 'before' && CLOSING.some((c) => c.test(s)));
}
