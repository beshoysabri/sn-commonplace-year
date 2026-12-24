import type { ReadLesson, Reading } from '../lib/reading';
import type { Random } from './random';

/** What a page can hold line by line, in no order at all. Every word that is his carries a mark, so that none can go unseen. */
type Make = (mark: () => string, r: Random, i: number) => string;

const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const LINES: Record<string, Make> = {
  number: (m, r, i) => r.pick([`#${i}`, `26#${i + 40}`, `- 26#${i + 40}`, `26#${i + 40} ★ ${cap(m())} title`, `#${i} ${m()} words behind it.`, `٢٦#${i + 40}`, `26-${i + 40}`]),
  list: (m, _, i) => `${i}. ${cap(m())} walks along the river.`,
  listArabic: (m, _, i) => `${'٠١٢٣٤٥٦٧٨٩'[i % 10]}- نهر ${m()} طويل`,
  bullet: (m) => `- ${cap(m())} walks along the river.`,
  star: (m) => `* ${cap(m())} walks along`,
  text: (m) => `${cap(m())} walks along the river ${m()}.`,
  open: (m) => `${cap(m())} goes on without a stop`,
  arabic: (m) => `الصبر ${m()} مفتاح الفرج`,
  quote: (m) => `“${cap(m())} is quoted here ${m()}.”`,
  quoteName: (m) => `“${cap(m())} is quoted here.” ${cap(m())} Smith`,
  quoteDash: (m) => `${cap(m())} is said. -${cap(m())} Smith`,
  quoteOwn: (m) => `“${cap(m())} is said.” ${cap(m())} Smith So I ${m()} it down.`,
  name: (m) => `— ${cap(m())} Smith`,
  hyphen: (m) => `- ${cap(m())} Smith`,
  nameWork: (m) => `— ${cap(m())} Smith, ${cap(m())} (1876), p. 12`,
  nameRole: (m) => `— ${cap(m())} Smith, philosopher and ${m()}`,
  names: (m) => `— ${cap(m())} Smith / ${cap(m())} Jones`,
  aside: (m) => `— I keep ${m()} forgetting this.`,
  slash: (m) => `${cap(m())} is one half /`,
  themes: (m) => `Themes: ${m()}, ${m()}`,
  bulletThemes: (m) => `- **Themes:** ${m()}, ${m()}`,
  tags: (m) => `#${m()} #${m()}`,
  tagged: (m) => `${cap(m())} leaves early #${m()}`,
  reflection: (m) => `Reflection: ${m()} is what I think.`,
  reflectionOpen: () => 'Reflection:',
  note: (m) => `Note: ${m()}`,
  original: (m) => `Original (latin): ${m()} est`,
  noDate: (m) => `Date: ${m()}`,
  date: (_, r) => r.pick(['Date: 12 Mar', '12 March 2026', '2026-03-12', 'January']),
  title: (m) => `Title: ${m()}`,
  who: (m) => `Who: ${cap(m())} Smith`,
  source: (m) => `Source: ${cap(m())}`,
  also: (m) => `Also: ${cap(m())} Smith`,
  from: (m) => `From: ${cap(m())}`,
  textLabel: (m) => `Text: ${m()} is the text`,
  url: (m) => `URL: https://example.com/${m()}`,
  link: (m) => `https://example.com/${m()}`,
  rule: () => '---',
  hash: () => '#',
  heading: (m) => `## ${cap(m())}`,
  plainHeading: (m) => cap(m()),
  quoted: (m) => `> ${m()} quoted`,
  callout: (m) => `> [!quote] ${cap(m())}`,
  indented: (m) => `    ${m()} indented`,
  tabbed: (m) => `\t${m()} tabbed`,
  cells: (m) => `${m()} is a text in a cell\t${cap(m())} Smith\t${m()}`,
  bars: (m) => `| ${m()} is a text in a cell | ${cap(m())} Smith |`,
  fence: () => '```',
  year: () => '2026|CODE',
  starred: (m) => `★ ${m()}`,
  summary: (m) => `@summary: ${m()}`,
  message: (m) => `[14/03/2026, 22:14:05] Karim: ${cap(m())} is sent.`,
  picture: (m) => `🌱 ${cap(m())} grows`,
  clipping: () => '==========',
  escaped: (m) => `\\— ${m()} is text`,
  saved: (m, _, i) => `@lesson: 26#${i + 60}\n  @sources: ${cap(m())} Smith\n  @themes: ${m()}\n  @body:\n    ${m()} is saved.\n\n    ${m()} too.`,
  savedPerson: (m) => `@source: ${cap(m())} Smith [kind:person]\n  @notes: ${m()}`,
  excerpt: (m) => `Excerpt From\n${cap(m())}\n${cap(m())} Smith\nhttps://example.com/${m()}\nThis material may be protected by copyright.`,
  commas: (m) => `Quote,Author\n"${m()} said, and went",${cap(m())} Smith`,
  blank: () => '',
};

export function randomPage(r: Random): string {
  let k = 0;
  const mark = () => `zq${(k++).toString(36)}qz`;
  const kinds = [...r.some(Object.keys(LINES), 9), 'text', 'blank', ...(r.chance(0.5) ? ['number', 'number'] : [])];
  return Array.from({ length: 2 + r.int(14) }, (_, i) => LINES[r.pick(kinds)](mark, r, i + 1)).join('\n');
}

/** The marks that are in no lesson, on no line that is left out, and in no note. */
export function lostMarks(text: string, { lessons, leftOut }: Pick<Reading, 'lessons' | 'leftOut'>): string[] {
  const all = JSON.stringify([lessons.map((l): Partial<ReadLesson> => ({ ...l, lines: undefined, guessed: undefined })), leftOut.map((l) => l.s)]).toLowerCase();
  return [...new Set(text.toLowerCase().match(/zq[0-9a-z]+qz/g) ?? [])].filter((m) => !all.includes(m));
}
