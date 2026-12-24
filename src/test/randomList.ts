import type { ReadLesson, Reading } from '../lib/reading';
import type { Random } from './random';

/** A lesson as somebody would have it in a list. */
export interface Known {
  body: string;
  /** Written with quotation marks around it. */
  quoted?: boolean;
  who?: string;
  from?: string;
  themes?: string[];
  date?: string;
  title?: string;
  star?: boolean;
  reflection?: string;
}

export interface Said {
  number?: string;
  title?: string;
  important?: boolean;
  body: string;
  who?: string[];
  from?: string[];
  themes?: string[];
  date?: string;
  reflection?: string;
}

const L = (body: string, who?: string, from?: string): Known => ({ body, ...(who ? { who } : {}), ...(from ? { from } : {}) });

/** Quotes and thoughts with what makes lists hard to read: colons, dashes, verses, no full stop, questions. */
const ENGLISH: Known[] = [
  L('While we are postponing, life speeds by.', 'Seneca', 'Moral Letters to Lucilius'),
  L('Nothing, Lucilius, is ours, except time.', 'Seneca'),
  L('Some things are in our control and others not.', 'Epictetus', 'Enchiridion'),
  L('Men are disturbed not by the things which happen, but by the opinions about the things.', 'Epictetus'),
  L('The best way of avenging thyself is not to become like the wrong-doer.', 'Marcus Aurelius', 'Meditations'),
  L('The universe is transformation: life is opinion.', 'Marcus Aurelius'),
  L('The journey of a thousand li commenced with a single step.', 'Lao Tzu', 'Tao Te Ching'),
  L('He who knows other men is discerning;\nhe who knows himself is intelligent.', 'Lao Tzu'),
  L('Our life is frittered away by detail.', 'Henry David Thoreau', 'Walden'),
  L('Things do not change; we change.', 'Henry David Thoreau'),
  L('Adopt the pace of nature: her secret is patience.', 'Ralph Waldo Emerson'),
  L('Nothing great was ever achieved without enthusiasm.', 'Ralph Waldo Emerson'),
  L('Work is love made visible.', 'Kahlil Gibran', 'The Prophet'),
  L('Let there be spaces in your togetherness,\nAnd let the winds of the heavens dance between you.', 'Kahlil Gibran', 'The Prophet'),
  L('Happiness depends upon ourselves', 'Aristotle'),
  L('Turn your wounds into wisdom', 'Oprah Winfrey'),
  L('The way out is through', 'Robert Frost'),
  L('Who are you when nobody is looking?', 'Karim Adel'),
  L('Beware of all enterprises that require new clothes!', 'Henry David Thoreau', 'Walden'),
  L('Tyger Tyger, burning bright,\nIn the forests of the night;', 'William Blake'),
  L('To see a World in a Grain of Sand\nAnd a Heaven in a Wild Flower', 'William Blake', 'Auguries of Innocence'),
  L('Life can only be understood backwards; but it must be lived forwards.', 'Søren Kierkegaard'),
  L('The heart has its reasons, which reason does not know.', 'Blaise Pascal', 'Pensées'),
  L('Every man I meet is my master in some point, and in that I learn of him.', 'Ralph Waldo Emerson'),
  L('Eat before you argue.', 'My mother'),
  L('Nobody is late who is on the way.', 'A friend at work'),
  L('A stitch in time saves nine.', 'English proverb'),
  L('Judge not, that ye be not judged.', 'Matthew 7:1'),
  // His own, without a name
  L('Leave ten minutes earlier & arrive a different person.'),
  L('Say the hard thing early.'),
  L('Reply before lunch.'),
  L('Bring an umbrella for someone else.'),
  L('I used to think discipline was a wall. It is closer to a handrail.'),
  L('Nobody remembers the meeting. Everybody remembers who brought the fruit.'),
  L('Before travelling: water the plants, empty the bin, call my mother.'),
  L('I kept the old bicycle — Cairo traffic is slower than it looks — and I arrive earlier than the cars.'),
  L('The sign said “Closed” & I knocked anyway.'),
  L('If you want to finish, begin with the smallest true step.'),
  L('Note to self: ring your mother before noon.'),
];

const ARABIC: Known[] = [
  L('على قدر أهل العزم تأتي العزائم', 'المتنبي'),
  L('ما كل ما يتمنى المرء يدركه\nتجري الرياح بما لا تشتهي السفن', 'المتنبي'),
  L('وما نيل المطالب بالتمني ولكن تؤخذ الدنيا غلابا', 'أحمد شوقي', 'الشوقيات'),
  L('الناس نيام فإذا ماتوا انتبهوا', 'علي بن أبي طالب'),
  L('حاسبوا أنفسكم قبل أن تحاسبوا', 'عمر بن الخطاب'),
  L('أيها الشاكي وما بك داء كن جميلا تر الوجود جميلا', 'إيليا أبو ماضي'),
  L('الصبر مفتاح الفرج', 'مثل شعبي'),
  L('كل ببطء، فالمائدة لن تهرب.', 'أمي'),
  L('لا تدينوا لكي لا تدانوا.', 'متى ٧: ١'),
  L('هل جربت الصبر يوما كاملا؟', 'صديق قديم'),
  L('لا تؤجل اتصالا بأمك.'),
  L('أغلق الهاتف قبل أن تفتح الكتاب.'),
  L('الخطوة الأولى هي الخريطة.'),
  L('اترك الكلمة الأخيرة على المائدة. سيأخذها من هو أجوع منك.'),
];
const REFLECTIONS = ['I read this in the queue & left the queue.', 'Even the washing up.', 'Twice this week.', 'My grandmother said it at every bus stop.'];
const REFLECTIONS_AR = ['قرأتها في المترو وتركت المترو.', 'قلتها مرتين هذا الأسبوع.'];
const THEMES = ['time', 'path', 'work', 'patience', 'love', 'letting go'];
const THEMES_AR = ['الصبر', 'العزم', 'الطريق'];
const TITLES = ['On beginning', 'What is mine to choose', 'Late is still in time'];
const DATES: Array<[string, string]> = [['2024-03-12', '12 Mar'], ['2024-04-03', '3 April'], ['2024-02-29', '29 Feb 2024'], ['2024-05-14', '14-May-2024']];

/** One stretch of a page: lessons written in one way, and how they should be read. */
interface Stretch {
  text: string;
  said: Said[];
  /** Lines that belong to no lesson. */
  left?: string[];
}

export interface RandomList {
  text: string;
  said: Said[];
  left: string[];
  /** The ways that were used, in their order. */
  ways: string[];
}

const isArabic = (s: string) => /^\p{Script=Arabic}/u.test(s);
const marks = (l: Known) => (l.quoted ? (isArabic(l.body) ? `«${l.body}»` : `“${l.body}”`) : l.body);

function sayAs(l: Known, fields: Array<keyof Known>, more: Partial<Said> = {}): Said {
  const has = (f: keyof Known) => fields.includes(f) && l[f] !== undefined;
  return {
    ...more,
    ...(has('title') ? { title: l.title } : {}),
    ...(has('star') ? { important: true } : {}),
    body: marks(l),
    ...(has('who') ? { who: [l.who!] } : {}),
    ...(has('from') ? { from: [l.from!] } : {}),
    ...(has('themes') ? { themes: l.themes } : {}),
    ...(has('date') ? { date: l.date } : {}),
    ...(has('reflection') ? { reflection: l.reflection } : {}),
  };
}

/** Arabic lessons have their days in Arabic. */
const DATES_AR: Record<string, string> = { '2024-03-12': '١٢ مارس', '2024-04-03': '٣ إبريل', '2024-02-29': '٢٩ فبراير ٢٠٢٤', '2024-05-14': '14 مايو 2024' };
const written = (l: Known) => (isArabic(l.body) ? DATES_AR[l.date!] : DATES.find(([iso]) => iso === l.date)![1]);

export function randomLessons(r: Random, count: number, arabic: number): Known[] {
  const used = new Set<Known>();
  return Array.from({ length: count }, () => {
    const pool = (r.chance(arabic) ? ARABIC : ENGLISH).filter((l) => !used.has(l));
    const base = r.pick(pool);
    used.add(base);
    const ar = isArabic(base.body);
    return {
      ...base,
      ...(base.who && r.chance(0.5) ? { quoted: true } : {}),
      ...(r.chance(0.5) ? { themes: r.some(ar ? THEMES_AR : THEMES, 2).slice(0, 2) } : {}),
      ...(r.chance(0.3) ? { date: r.pick(DATES)[0] } : {}),
      ...(r.chance(0.3) ? { title: r.pick(TITLES) } : {}),
      ...(r.chance(0.2) ? { star: true } : {}),
      ...(r.chance(0.3) ? { reflection: r.pick(ar ? REFLECTIONS_AR : REFLECTIONS) } : {}),
    };
  }).map((l) => (l.themes?.length === 0 ? { ...l, themes: undefined } : l));
}

const indent = (s: string, by: string) => s.split('\n').join(`\n${by}`);
const credit = (l: Known, italics = false) => `${l.who}${l.from ? (isArabic(l.who!) ? `، ${l.from}` : `, ${italics ? `*${l.from}*` : l.from}`) : ''}`;

type Way = (r: Random, lessons: Known[], from: number) => Stretch;

/** Labels as we write them, in our order. */
const labels = (l: Known, bullet = '', bold = false): string[] => {
  const say = (name: string, value: string | undefined) => (value ? [`${bullet}${bold ? `**${name}:**` : `${name}:`} ${value}`] : []);
  return [...say('Themes', l.themes?.join(', ')), ...say('From', l.from), ...say('Date', l.date && written(l)), ...say('Reflection', l.reflection)];
};

const ALL: Array<keyof Known> = ['title', 'star', 'who', 'from', 'themes', 'date', 'reflection'];

export const WAYS: Record<string, Way> = {
  /** As the Desk writes them. */
  ours: (_, list, from) => ({
    text: list
      .map((l, i) => [`24#${String(from + i).padStart(2, '0')}${l.star ? ' ★' : ''}${l.title ? ` ${l.title}` : ''}`, marks(l), ...(l.who ? [`— ${l.who}`] : []), ...labels(l)].join('\n'))
      .join('\n\n'),
    said: list.map((l, i) => sayAs(l, ALL, { number: `24#${String(from + i).padStart(2, '0')}` })),
  }),
  /** The list of the first version, with tabs and bullets. */
  legacy: (_, list, from) => ({
    text: list
      .map((l, i) => `- 24#${from + i}\n\t- ${indent(marks(l), '\t  ')}${l.who ? `\n\t  — ${l.who}` : ''}${l.who && l.reflection ? `\n\t- ${l.reflection}` : ''}`)
      .join('\n'),
    said: list.map((l, i) => sayAs(l, l.who ? ['who', 'reflection'] : ['who'], { number: `24#${from + i}` })),
  }),
  hashes: (_, list, from) => ({
    text: list.map((l, i) => `#${from + i}\n${marks(l)}${l.who ? `\n— ${credit(l)}` : ''}${l.who && l.reflection ? `\n${l.reflection}` : ''}`).join('\n'),
    said: list.map((l, i) => sayAs(l, l.who ? ['who', 'from', 'reflection'] : [], { number: `${from + i}` })),
  }),
  /** What a chat makes of our format. */
  chat: (r, list, from) => {
    const bullet = r.pick(['', '- ', '* ']);
    return {
      text: list.map((l, i) => [`**24#${from + i}${l.star ? ' ⭐' : ''}${l.title ? ` ${l.title}` : ''}**`, marks(l), ...(l.who ? [`— ${l.who}`] : []), ...labels(l, bullet, true)].join('\n')).join('\n\n'),
      said: list.map((l, i) => sayAs(l, ALL, { number: `24#${from + i}` })),
    };
  },
  numbered: (r, list) => {
    const mark = r.pick([(n: number) => `${n}. `, (n: number) => `${n}) `, (n: number) => `(${n}) `, (n: number) => `${n}- `, (n: number) => `${n} - `, (n: number) => `${n}/ `, (n: number) => `${'٠١٢٣٤٥٦٧٨٩'[n]}- `, (n: number) => `${'٠١٢٣٤٥٦٧٨٩'[n]}/ `, (n: number) => `${'٠١٢٣٤٥٦٧٨٩'[n]}. `]);
    const below = r.chance(0.5);
    return {
      text: list.map((l, i) => `${mark(i + 1)}${indent(marks(l), '   ')}${l.who ? (below ? `\n   — ${credit(l)}` : ` — ${credit(l, r.chance(0.5))}`) : ''}`).join(r.chance(0.3) ? '\n\n' : '\n'),
      said: list.map((l) => sayAs(l, ['who', 'from'])),
    };
  },
  bullets: (r, list) => {
    const mark = r.pick(['-', '*', '•', '●', '▪']);
    const nested = r.chance(0.5);
    const inner = mark === '●' ? '○' : mark === '•' ? '◦' : mark;
    return {
      text: list
        .map((l) => `${mark} ${indent(marks(l), '  ')}${l.who ? (nested ? `\n    ${inner} — ${l.who}${l.reflection ? `\n    ${inner} ${l.reflection}` : ''}` : ` — ${l.who}`) : ''}`)
        .join(r.chance(0.3) ? '\n\n' : '\n'),
      said: list.map((l) => sayAs(l, nested && l.who ? ['who', 'reflection'] : ['who'])),
    };
  },
  paragraphs: (r, list) => {
    const how = r.pick(['dash', 'line', 'hyphen']);
    const name = (l: Known) => (!l.who ? '' : how === 'dash' ? ` — ${credit(l)}` : how === 'line' ? `\n— ${credit(l)}` : `\n- ${credit(l)}`);
    return { text: list.map((l) => marks(l) + name(l)).join('\n\n'), said: list.map((l) => sayAs(l, ['who', 'from'])) };
  },
  /** A name on every second line, and no blank line anywhere. */
  tight: (_, list) => {
    const named = list.filter((l) => l.who);
    return { text: named.map((l) => `${marks(l)}\n— ${l.who}`).join('\n'), said: named.map((l) => sayAs(l, ['who'])) };
  },
  tagged: (_, list) => ({
    text: list.map((l) => `${marks(l)}${l.who ? ` — ${l.who}` : ''}${l.themes ? ` ${l.themes.map((t) => `#${t.replace(/ /g, '_')}`).join(' ')}` : ''}`).join('\n\n'),
    said: list.map((l) => sayAs({ ...l, themes: l.themes?.map((t) => t.replace(/ /g, '_')) }, ['who', 'themes'])),
  }),
  labelsAbove: (r, list) => {
    const gap = r.chance(0.5) ? '\n\n' : '\n';
    const top = (l: Known) => [...(l.title ? [`Title: ${l.title}`] : []), ...(l.who ? [`Who: ${l.who}`] : []), ...labels({ ...l, reflection: undefined })];
    // Every lesson has something above it, else nobody can tell whose the next labels are.
    const each = list.map((l) => (top(l).length > 0 ? l : { ...l, themes: ['time'] }));
    return { text: each.map((l) => `${top(l).join('\n')}${gap}${marks(l)}`).join('\n\n'), said: each.map((l) => sayAs(l, ['title', 'who', 'from', 'themes', 'date'])) };
  },
  labelsBelow: (r, list) => {
    const word = r.pick(['', 'Text: ', 'Quote: ']);
    return {
      text: list.map((l) => [`${word}${marks(l)}`, ...(l.who ? [`Who: ${l.who}`] : []), ...labels(l)].join('\n')).join('\n\n'),
      said: list.map((l) => sayAs(l, ['who', 'from', 'themes', 'date', 'reflection'])),
    };
  },
  headings: (r, list) => {
    const date = r.pick(DATES);
    const heading = r.pick([[date[1], { date: date[0] }], ['Marcus Aurelius', { who: ['Marcus Aurelius'] }], ['January', {}]] as Array<[string, Partial<Said>]>);
    const own = list.map((l) => ({ ...l, who: undefined, quoted: false }));
    return {
      text: `${heading[0]}\n${own.map((l) => `- ${indent(marks(l), '  ')}`).join('\n')}`,
      said: own.map((l) => ({ ...sayAs(l, []), ...heading[1] })),
      ...(heading[0] === 'January' ? { left: ['January'] } : {}),
    };
  },
  days: (r, list) => {
    const gap = r.chance(0.5) ? '\n' : '\n\n';
    const each = list.map((l) => ({ ...l, date: l.date ?? '2024-03-12' }));
    return { text: each.map((l) => `${written(l)}${gap}${marks(l)}${l.who ? ` — ${l.who}` : ''}`).join('\n\n'), said: each.map((l) => sayAs(l, ['who', 'date'])) };
  },
  messages: (r, list) => {
    const head = r.pick([
      (d: number) => `[${d}/03/2024, 22:14:05] Karim: `,
      (d: number) => `[${d}/03, 22:14] Karim: `,
      (d: number) => `[10:14 PM, 3/${d}/2024] Karim: `,
      (d: number) => `${d}/03/2024, 10:14 PM - Karim: `,
      (d: number) => `[${`${d}/٣/٢٠٢٤`.replace(/\d/g, (x) => '٠١٢٣٤٥٦٧٨٩'[Number(x)])}، ١٠:١٤ م] كريم: `,
    ]);
    return {
      text: list.map((l, i) => `${head(14 + i)}${marks(l)}${l.who ? ` — ${l.who}` : ''}`).join('\n'),
      said: list.map((l, i) => ({ ...sayAs(l, ['who']), date: `2024-03-${14 + i}` })),
    };
  },
  callouts: (_, list) => ({
    text: list.map((l) => `> [!quote]${l.title ? ` ${l.title}` : ''}\n> ${indent(marks(l), '> ')}${l.who ? `\n> — ${l.who}` : ''}`).join('\n\n'),
    said: list.map((l) => sayAs(l, ['title', 'who'])),
  }),
  cells: (_, list) => {
    const cell = (s: string) => (/[\t\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    return {
      text: [['Quote', 'Author', 'Themes', 'Date'], ...list.map((l) => [marks(l), l.who ?? '', l.themes?.join(', ') ?? '', l.date ? written(l) : ''])].map((row) => row.map(cell).join('\t')).join('\n'),
      said: list.map((l) => sayAs(l, ['who', 'themes', 'date'])),
    };
  },
  bars: (_, list) => ({
    text: ['| Quote | Author | Book |', '| --- | --- | --- |', ...list.map((l) => `| ${marks(l).replace(/\n/g, '<br>')} | ${l.who ?? ''} | ${l.from ?? ''} |`)].join('\n'),
    said: list.map((l) => sayAs(l, ['who', 'from'])),
  }),
  /** Cells after the Desk has written them onto the page. */
  loneHashes: (_, list) => ({
    text: list.map((l) => ['#', marks(l), ...(l.who ? [`— ${l.who}`] : []), ...labels(l)].join('\n')).join('\n\n'),
    said: list.map((l) => sayAs(l, ['who', 'from', 'themes', 'date', 'reflection'])),
  }),
  rules: (_, list) => ({
    text: `---\n${list.map((l) => `${marks(l)}${l.who ? `\n— ${l.who}` : ''}`).join('\n---\n')}\n---`,
    said: list.map((l) => sayAs(l, ['who'])),
  }),
  /** Number, text and name on one line; a thought of his below. */
  oneLine: (_, list, from) => {
    const short = list.filter((l) => !l.body.includes('\n'));
    return {
      text: short.map((l, i) => `24#${from + i} ${marks(l)}${l.who ? ` — ${credit(l)}` : ''}${l.who && l.reflection ? `\n${l.reflection}` : ''}`).join('\n\n'),
      said: short.map((l, i) => sayAs(l, l.who ? ['who', 'from', 'reflection'] : [], { number: `24#${from + i}` })),
    };
  },
  dashedNumbers: (_, list, from) => ({
    text: list.map((l, i) => `24-${from + i}\n${marks(l)}${l.who ? `\n— ${l.who}` : ''}`).join('\n\n'),
    said: list.map((l, i) => sayAs(l, ['who'], { number: `24#${from + i}` })),
  }),
  nameFirst: (r, list) => {
    const sign = r.pick([': ', ' — ']);
    const named = list.filter((l) => l.who).map((l) => ({ ...l, quoted: true }));
    return { text: named.map((l) => `${l.who}${sign}${marks(l)}`).join('\n\n'), said: named.map((l) => sayAs(l, ['who'])) };
  },
  /** A star without a number, with a title or right in front of the text. */
  starred: (_, list) => ({
    text: list.map((l) => `★ ${l.title ? `${l.title}\n` : ''}${marks(l)}${l.who ? ` — ${l.who}` : ''}`).join('\n\n'),
    said: list.map((l) => sayAs(l, ['title', 'who'], { important: true })),
  }),
  /** Kindle's "My Clippings.txt", his note below its highlight. */
  kindle: (_, list) => {
    const named = list.filter((l) => l.who).map((l) => ({ ...l, from: l.from ?? 'Collected Sayings', date: '2024-03-14' }));
    const about = (what: string, i: number) => `- Your ${what} on page ${40 + i} | Location ${700 + i * 10}-${702 + i * 10} | Added on Thursday, March 14, 2024 10:41:10 PM`;
    const clip = (l: Known, what: string, i: number, text: string) => `${l.from} (${l.who})\n${about(what, i)}\n\n${text}\n==========`;
    return {
      text: named.flatMap((l, i) => [clip(l, 'Highlight', i, marks(l)), ...(l.reflection ? [clip(l, 'Note', i, l.reflection)] : [])]).join('\n'),
      said: named.map((l) => sayAs(l, ['who', 'from', 'date', 'reflection'])),
    };
  },
  /** Word's lists carry a tab behind their mark. */
  word: (r, list) => {
    const mark = r.pick([(i: number) => `${i + 1}.`, () => '•', () => '·', (i: number) => `${i + 1})`]);
    return { text: list.map((l, i) => `${mark(i)}\t${indent(marks(l), '\t')}${l.who ? ` — ${l.who}` : ''}`).join('\n'), said: list.map((l) => sayAs(l, ['who'])) };
  },
  arabicLabels: (_, list) => ({
    text: list.map((l) => [`النص: ${marks(l)}`, ...(l.who ? [`القائل: ${l.who}`] : []), ...(l.themes ? [`المواضيع: ${l.themes.join('، ')}`] : []), ...(l.reflection ? [`تأمل: ${l.reflection}`] : [])].join('\n')).join('\n\n'),
    said: list.map((l) => sayAs(l, ['who', 'themes', 'reflection'])),
  }),
  /** One word over the bullets: a theme, as far as anybody can tell. */
  themed: (r, list) => {
    const theme = r.pick(['Patience', 'الصبر', '## Courage', 'Beginnings:']);
    return {
      text: `${theme}\n${list.map((l) => `- ${indent(marks(l), '  ')}${l.who ? ` — ${l.who}` : ''}`).join('\n')}`,
      said: list.map((l) => ({ ...sayAs(l, ['who']), themes: [theme.replace(/^#+ |:$/g, '')] })),
    };
  },
  /** An answer of a chat, with its words around the list. */
  talk: (r, list) => {
    const [first, last] = r.pick([
      ['Here are some quotes you may like:', 'Would you like me to add more?'],
      ['Sure! Here is your list with the names filled in:', 'Let me know if you want themes as well.'],
      ['إليك قائمة الاقتباسات:', 'هل تريد المزيد؟'],
    ]);
    return {
      text: `${first}\n\n${list.map((l, i) => `${i + 1}. ${indent(marks(l), '   ')}${l.who ? ` — **${l.who}**` : ''}`).join('\n')}\n\n${last}`,
      said: list.map((l) => sayAs(l, ['who'])),
      left: [first, last],
    };
  },
  /** One name and theme on top, and texts with nothing of their own below. */
  topLabels: (r, list) => {
    const theme = r.pick(THEMES);
    const own = list.map((l) => ({ ...l, who: 'Kahlil Gibran', quoted: r.chance(0.5), themes: [theme] }));
    return { text: `Who: Kahlil Gibran\nThemes: ${theme}\n\n${own.map(marks).join('\n\n')}`, said: own.map((l) => sayAs(l, ['who', 'themes'])) };
  },
};

/** Labels on top hold for all that stands below, so nothing else can be told from them there. */
const ALONE = ['topLabels'];

/** A page with one to four stretches, each written in its own way. */
export function randomList(r: Random, ways: string[] = Object.keys(WAYS).filter((w) => !ALONE.includes(w)), stretches = 1 + r.int(4)): RandomList {
  const arabic = r.pick([0, 0, 0.3, 1]);
  const all = randomLessons(r, Math.min(14, stretches * (2 + r.int(3))), arabic);
  const out: RandomList = { text: '', said: [], left: [], ways: [] };
  const parts: string[] = [];
  let number = 1 + r.int(20);
  for (let i = 0; i < stretches && all.length > 0; i++) {
    const way = r.pick(ways);
    const lessons = all.splice(0, i === stretches - 1 ? all.length : 2 + r.int(3));
    const stretch = WAYS[way](r, lessons, number);
    number += lessons.length;
    if (stretch.said.length === 0) continue;
    parts.push(stretch.text);
    out.said.push(...stretch.said);
    out.left.push(...(stretch.left ?? []));
    out.ways.push(way);
  }
  out.text = parts.join('\n\n');
  return out;
}

// ---------------------------------------------------------------
// Was it read as it was meant?
// ---------------------------------------------------------------

export interface Difference {
  /** "two in one", "one in two", "not found", "left out", or the fields that are not the same. */
  kind: string;
  /** What the reader says about these lessons, so that he looks at them. */
  checks: string[];
  /** Nothing tells him. */
  silent: boolean;
  want: Said[];
  got: ReadLesson[];
}

const letters = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** A read lesson in the shape of a known one. */
export function saidBy(l: ReadLesson): Said {
  const who = l.whoByQuote ? l.whoByQuote.flat() : l.who;
  return {
    ...(l.number ? { number: l.number } : {}),
    ...(l.title ? { title: l.title } : {}),
    ...(l.important ? { important: true } : {}),
    body: l.body,
    ...(who?.length ? { who } : {}),
    ...(l.from?.length ? { from: l.from.map((w) => w.title) } : {}),
    ...(l.themes?.length ? { themes: l.themes } : {}),
    ...(l.date ? { date: l.date } : {}),
    ...(l.reflection ? { reflection: l.reflection } : {}),
  };
}

const FIELDS: Array<keyof Said> = ['number', 'title', 'important', 'body', 'who', 'from', 'themes', 'date', 'reflection'];
const unlike = (a: Said, b: Said) => FIELDS.filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]));

/** Every difference between what a list says and what was read. */
export function compare(list: RandomList, { lessons, leftOut }: Pick<Reading, 'lessons' | 'leftOut'>): Difference[] {
  const out: Difference[] = [];
  const found = new Map<ReadLesson, Said[]>(lessons.map((l) => [l, []]));
  const left = letters(leftOut.map((l) => l.s).join(''));
  for (const want of list.said) {
    const key = letters(want.body);
    const got = lessons.find((l) => letters(l.body).includes(key)) ?? lessons.find((l) => letters([l.title, l.reflection, l.original].join(' ')).includes(key));
    if (got) found.get(got)!.push(want);
    else out.push({ kind: left.includes(key) ? 'left out' : 'not found', checks: [], silent: !left.includes(key), want: [want], got: [] });
  }
  found.forEach((want, got) => {
    const kind = want.length === 0 ? 'one in two' : want.length > 1 ? 'two in one' : unlike(want[0], saidBy(got)).join(' + ');
    if (kind) out.push({ kind, checks: got.checks, silent: got.checks.length === 0, want, got: [got] });
  });
  const missing = list.left.filter((l) => !left.includes(letters(l)));
  if (missing.length > 0) out.push({ kind: `not left out: ${missing.join(', ')}`, checks: [], silent: false, want: [], got: [] });
  return out;
}

/** The names, themes and other words of a list that are nowhere in what was read, not even in a note. */
export function lostIn(list: RandomList, { lessons, leftOut }: Pick<Reading, 'lessons' | 'leftOut'>): string[] {
  const all = letters(
    [...lessons.flatMap((l) => [l.title, l.body, l.who, l.whoByQuote, l.from?.map((w) => w.title), l.themes, l.date, l.reflection, l.original, l.checks, l.number]), ...leftOut.map((l) => l.s)].flat(2).join(' '),
  );
  return list.said.flatMap((want) => FIELDS.flatMap((f) => [want[f]].flat())).filter((v): v is string => typeof v === 'string' && !all.includes(letters(v)));
}
