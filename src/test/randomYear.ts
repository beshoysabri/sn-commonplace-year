import { createEmptyYear, createNewLesson, createNewReference, createNewSource, createNewTheme } from '../lib/data';
import { splitSynthesis } from '../lib/fragments';
import type { CommonplaceYear, ReferenceKind, SourceKind, UUID } from '../types/commonplace';
import type { Random } from './random';

/** Names and lines chosen to break a careless reader or writer. */
const NAMES = [
  'Lao Tzu', 'Martin Luther King, Jr.', 'Latin/English Proverb', 'Mathew 7:1-5', '"The Stoics"', 'Søren Kierkegaard', 'المتنبي',
  'Rumi [Balkhi]', 'C. G. Jung', '— Anonymous', '#self', 'A; B', 'AC / DC', '?', 'Note: me', '24#7', 'back\\slash\\', '老子', '"Ed" Smith',
];
const THEMES = ['path', 'letting go', 'fear, trembling', 'ego/self', '#one', '"quoted"', 'صبر', 'x; y', 'method'];
const TITLES = ['The Road Less Traveled', 'Faust; A Tragedy', 'Letters [vol:2]', 'Fear, and Trembling', '"Essays"', 'المقدمة', 'Work / Life'];
const LINES = [
  'The path is made by walking.', '"Quote one."', '“Curly quote.”', '— not a name', '- a bullet', '---', '————————', '24#3', '24#3 ★ something', '#1',
  '1. First', '#path #ego', 'Themes: path', 'Reflection: mine', 'Date: 12 Mar', 'From: a book', '@lesson: 24#1', '@body:', '  indented verse', '\\ a backslash',
  '\\— escaped already', 'على قدر أهل العزم تأتي العزائم', '千里之行，始於足下', 'A line with / a slash', 'http://example.com/a/b', '★ starred', '> quoted', '',
  'word -Name', '[kind:person]', 'Title: x', 'ends with a slash /', '/', 'tab\there', '?', '*', 'See also: 24#2', 'Original (latin): x', 'Also: Rumi',
];
/** Whoever reads somebody's list sees a name in these, or bold print. */
const MISLEADING = [
  '"WHAT WE KEEP IN MIND - APPEARS IN LIFE', '* Read * Walk * Rest', '"Жди утра" Wait, for Morning', 'One (top) - “Two” - - Three (left) - “Four',
  '*Festina* lente.', 'Work slowly every day - rest well', '“One.”/“Two.”',
];

export interface RandomYearOptions {
  /** Every lesson gets its own number (duplicates are allowed in the file, but links then point at one of them). */
  uniqueNumbers?: boolean;
  /** Its texts also have lines that mislead the reader of a list. */
  misleading?: boolean;
}

export function randomYear(r: Random, { uniqueNumbers = true, misleading = false }: RandomYearOptions = {}): CommonplaceYear {
  const y = createEmptyYear(2024);
  const from = misleading ? [...LINES, ...MISLEADING] : LINES;
  const text = (max: number) => {
    const lines = Array.from({ length: 1 + r.int(max) }, () => r.pick(from));
    return lines.join(r.chance(0.3) ? ' /\n' : '\n').replace(/^\n+/, '').replace(/\s+$/, '') || 'Something.';
  };
  if (r.chance(0.5)) y.summary = text(4);
  if (r.chance(0.5)) y.theme = r.pick(['CODE', 'PATH [x]', 'one two']);
  y.sources = r.some(NAMES, 8).map((n) =>
    createNewSource(n, {
      kind: r.pick<SourceKind>(['person', 'self', 'collective']),
      ...(r.chance(0.4) ? { role: r.pick(['poet', 'poet [Sufi]', 'a\\', 'x, y']) } : {}),
      ...(r.chance(0.3) ? { notes: text(3) } : {}),
    }),
  );
  y.themes = r.some(THEMES, 6).map((n) => createNewTheme(n, r.chance(0.3) ? { description: text(3) } : {}));
  y.references = r.some(TITLES, 4).map((n) =>
    createNewReference(n, { kind: r.pick<ReferenceKind>(['book', 'essay']), ...(r.chance(0.5) ? { author: r.pick(NAMES) } : {}), ...(r.chance(0.3) ? { notes: text(3) } : {}) }),
  );
  const ids = (xs: Array<{ id: UUID }>, max: number) => r.some(xs, max).map((x) => x.id);
  const count = 1 + r.int(8);
  for (let i = 1; i <= count; i++) {
    const body = text(5);
    const quotes = splitSynthesis(body).length;
    const lesson = createNewLesson(uniqueNumbers || r.chance(0.9) ? `24#${r.chance(0.5) ? String(i).padStart(2, '0') : i}` : '24#1', {
      body,
      important: r.chance(0.4),
      sourceIds: ids(y.sources, 3),
      themeIds: ids(y.themes, 3),
      referenceIds: ids(y.references, 2),
      visibility: r.chance(0.2) ? 'shareable' : 'private',
      ...(r.chance(0.4) ? { title: r.pick(['A title', '"A quoted title"', '★ odd', 'Note: x', '24#9', 'ends /', '— dash', 'A very ordinary distillation of a thought']) } : {}),
      ...(r.chance(0.4) ? { date: r.pick(['2024-02-14', '2024-12-31', '2023-05-01']) } : {}),
      ...(r.chance(0.4) ? { reflection: text(3) } : {}),
      ...(r.chance(0.3) ? { originalText: text(2).trim(), ...(r.chance(0.6) ? { originalLanguage: r.pick(['latin', 'classical arabic']) } : {}) } : {}),
    });
    if (quotes > 1 && r.chance(0.6)) {
      lesson.bodyAttributions = Array.from({ length: quotes }, () => ids(y.sources, 2));
      for (const slot of lesson.bodyAttributions) for (const id of slot) if (!lesson.sourceIds.includes(id)) lesson.sourceIds.push(id);
    }
    y.lessons.push(lesson);
  }
  for (const l of y.lessons) {
    if (r.chance(0.3)) l.linkedLessonIds = r.some(y.lessons.filter((x) => x !== l), 2).map((x) => x.id);
  }
  return y;
}
