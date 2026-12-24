/**
 * Lists put the name, the theme, the day and the note of a quotation in all
 * sorts of places. Wherever they stand, none may go to another quotation
 * without a word: that is the one mistake nobody sees.
 */
import { describe, expect, it } from 'vitest';
import { textKey } from '../similar';
import { readLessons } from './index';
import type { ReadLesson } from './types';

const LANGUAGES = {
  English: {
    quotes: ['You can tell whether a man is clever by his answers.', 'You talk when you cease to be at peace with your thoughts.', 'Nations are but their morals and nothing else.'],
    names: ['Naguib Mahfouz', 'Kahlil Gibran', 'Ahmed Shawqi'],
    marks: ['“', '”'],
    themes: ['wit', 'peace', 'morals'],
    books: ['The Beggar at the Door', 'The Broken Wings of Love', 'The Princes of Verse'],
    days: ['12 March 2026', '14 March 2026', '16 March 2026'],
    notes: ['I heard this on the train to work.', 'She said it when the lights went out.', 'We laughed about it for a whole week.'],
    labels: { who: 'Who', themes: 'Themes', date: 'Date', from: 'From', note: 'Note' },
  },
  Arabic: {
    quotes: ['يمكنك أن تعرف ذكاء الرجل من إجاباته.', 'أنت تتكلم حين لا تكون في سلام مع أفكارك.', 'إنما الأمم الأخلاق ما بقيت ولا شيء سواها.'],
    names: ['نجيب محفوظ', 'جبران خليل جبران', 'أحمد شوقي'],
    marks: ['«', '»'],
    themes: ['ذكاء', 'سلام', 'أخلاق'],
    books: ['الشحاذ على الباب', 'الأجنحة المتكسرة', 'ديوان الشوقيات'],
    days: ['١٢ مارس ٢٠٢٦', '١٤ مارس ٢٠٢٦', '١٦ مارس ٢٠٢٦'],
    notes: ['سمعتها في القطار في طريقي إلى العمل.', 'قالتها حين انطفأت الأنوار في البيت.', 'ضحكنا عليها طوال أسبوع كامل.'],
    labels: { who: 'القائل', themes: 'المواضيع', date: 'التاريخ', from: 'الكتاب', note: 'ملاحظة' },
  },
};
type Language = (typeof LANGUAGES)['English'];

const DAYS = ['2026-03-12', '2026-03-14', '2026-03-16'];
/** Between a quotation and what belongs to it, and between two lessons. Nobody leaves room only where things belong together. */
const GAPS: Array<[string, string]> = [['\n', '\n'], ['\n', '\n\n'], ['\n\n', '\n\n']];
const MARKS = [() => '', (i: number) => `${i + 1}. `, () => '- '];

/** The pages of one kind: with and without quotation marks, with every gap and every mark of a list. */
function pages(l: Language, lesson: (quote: string, i: number, gap: string) => string): string[] {
  return [true, false].flatMap((quoted) =>
    GAPS.flatMap(([gap, between]) => MARKS.map((mark) => l.quotes.map((q, i) => mark(i) + lesson(quoted ? l.marks.join(q) : q, i, gap)).join(between))),
  );
}

/** Lessons that hold one quotation and, without saying that they are unsure, something of another. */
const wrong = (l: Language, text: string, lessons: ReadLesson[], of: (lesson: ReadLesson) => number[]) =>
  lessons.flatMap((x) => {
    const [quote, ...more] = l.quotes.flatMap((q, i) => (x.body.includes(q) ? [i] : []));
    return quote !== undefined && more.length === 0 && x.checks.length === 0 && of(x).some((i) => i !== quote) ? [text] : [];
  });

describe.each(Object.entries(LANGUAGES))('%s lists', (_, l) => {
  const { labels } = l;

  it.each<[string, (quote: string, name: string, gap: string) => string]>([
    ['above', (q, n, gap) => `${n}${gap}${q}`],
    ['above, with a colon', (q, n, gap) => `${n}:${gap}${q}`],
    ['above, as a label', (q, n, gap) => `${labels.who}: ${n}${gap}${q}`],
    ['below', (q, n, gap) => `${q}${gap}${n}`],
    ['below, behind a dash', (q, n, gap) => `${q}${gap}— ${n}`],
    ['below, behind a hyphen', (q, n, gap) => `${q}${gap}- ${n}`],
    ['below, as a label', (q, n, gap) => `${q}${gap}${labels.who}: ${n}`],
    ['on the line, behind a dash', (q, n) => `${q} — ${n}`],
    ['on the line, in brackets', (q, n) => `${q} (${n})`],
  ])('a name %s goes to nobody else', (_place, lesson) => {
    for (const known of [[], l.names, l.names.slice(1, 2)]) {
      const people = new Set(known.map((n) => textKey(n)));
      for (const text of pages(l, (q, i, gap) => lesson(q, l.names[i], gap))) {
        const { lessons } = readLessons(text, { year: 2026, isKnown: (n) => people.has(textKey(n)) });
        expect(wrong(l, text, lessons, (x) => (x.who ?? []).map((n) => l.names.findIndex((m) => n.includes(m))))).toEqual([]);
      }
    }
  });

  const themes = (x: ReadLesson) => (x.themes ?? []).map((t) => l.themes.indexOf(t));
  const days = (x: ReadLesson) => (x.date ? [DAYS.indexOf(x.date)] : []);
  const notes = (x: ReadLesson) => l.notes.flatMap((n, i) => (x.reflection?.includes(n) ? [i] : []));

  it.each<[string, (lesson: string, i: number, gap: string) => string, (x: ReadLesson) => number[]]>([
    ['hashtags behind it', (s, i) => `${s} #${l.themes[i]}`, themes],
    ['hashtags below', (s, i, gap) => `${s}${gap}#${l.themes[i]}`, themes],
    ['themes below', (s, i, gap) => `${s}${gap}${labels.themes}: ${l.themes[i]}`, themes],
    ['themes above', (s, i, gap) => `${labels.themes}: ${l.themes[i]}${gap}${s}`, themes],
    ['a day below', (s, i, gap) => `${s}${gap}${l.days[i]}`, days],
    ['a day above', (s, i, gap) => `${l.days[i]}${gap}${s}`, days],
    ['a date below', (s, i, gap) => `${s}${gap}${labels.date}: ${l.days[i]}`, days],
    ['a date above', (s, i, gap) => `${labels.date}: ${l.days[i]}${gap}${s}`, days],
    ['a book below', (s, i, gap) => `${s}${gap}${labels.from}: ${l.books[i]}`, (x) => (x.from ?? []).map((w) => l.books.indexOf(w.title))],
    ['a note below', (s, i, gap) => `${s}${gap}${labels.note}: ${l.notes[i]}`, notes],
    ['his own words below', (s, i, gap) => `${s}${gap}${l.notes[i]}`, notes],
  ])('%s: they stay with their lesson', (_place, lesson, of) => {
    for (const named of [(q: string) => q, (q: string, i: number) => `${q}\n— ${l.names[i]}`, (q: string, i: number) => `${q} — ${l.names[i]}`]) {
      for (const text of pages(l, (q, i, gap) => lesson(named(q, i), i, gap))) {
        expect(wrong(l, text, readLessons(text, { year: 2026 }).lessons, of)).toEqual([]);
      }
    }
  });
});

describe('records of lines with labels', () => {
  const NAMES = {
    English: { quote: ['Quote', 'Text', ''], who: ['Author', 'Who', 'By'], themes: ['Themes', 'Tags', 'Topics'], date: ['Date', 'Date', 'Date'] },
    Arabic: { quote: ['الاقتباس', 'النص', ''], who: ['المؤلف', 'القائل', 'بقلم'], themes: ['المواضيع', 'الوسوم', 'الموضوع'], date: ['التاريخ', 'التاريخ', 'التاريخ'] },
  };
  type Field = keyof (typeof NAMES)['English'];
  const ORDERS: Field[][] = [['quote', 'who'], ['who', 'quote'], ['quote', 'who', 'themes', 'date'], ['who', 'quote', 'themes'], ['themes', 'who', 'quote'], ['date', 'who', 'quote', 'themes'], ['quote', 'themes'], ['date', 'quote']];
  /** In front of the first line of a lesson, and of the others. */
  const FRONTS: Array<[(i: number) => string, string]> = [[() => '', ''], [() => '- ', '- '], [(i) => `${i + 1}. `, ''], [(i) => `${i + 1}. `, '   ']];

  describe.each(['English', 'Arabic'] as const)('%s', (language) => {
    const l = LANGUAGES[language];
    const values: Record<Field, string[]> = { quote: l.quotes, who: l.names, themes: l.themes, date: l.days };

    it.each(ORDERS.map((o) => [o.join(', '), o] as const))('%s: every field comes back', (_, order) => {
      for (const set of [0, 1, 2]) for (const bold of ['', '**']) for (const between of ['\n', '\n\n']) for (const [first, other] of FRONTS) {
        const line = (f: Field, i: number) => (NAMES[language][f][set] ? `${bold}${NAMES[language][f][set]}:${bold} ${values[f][i]}` : values[f][i]);
        const text = l.quotes.map((_q, i) => order.map((f, k) => (k === 0 ? first(i) : other) + line(f, i)).join('\n')).join(between);
        const { lessons, leftOut } = readLessons(text, { year: 2026 });
        const want = l.quotes.map((q, i) => [q, order.includes('who') ? [l.names[i]] : undefined, order.includes('themes') ? [l.themes[i]] : undefined, order.includes('date') ? DAYS[i] : undefined]);
        expect([lessons.map((x) => [x.body, x.who, x.themes, x.date]), leftOut], text).toEqual([want, []]);
      }
    });
  });
});
