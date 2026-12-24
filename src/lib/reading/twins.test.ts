/** Lists as people write them, each filled once with English and once with Arabic: both are read alike. */
import { describe, expect, it } from 'vitest';
import { readLessons } from './index';

const EN: Record<string, string> = {
  q1: 'We suffer more often in imagination than in reality', q2: 'The obstacle on the path becomes the way for us', q3: 'What you seek is seeking you all along',
  s1: 'Reply before lunch and forget it.', s2: 'Bring an umbrella for someone else.', s3: 'Leave ten minutes earlier than you need.',
  n1: 'Naguib Mahfouz', n2: 'Kahlil Gibran', n3: 'Ahmed Shawqi', b1: 'The Beggar at the Door', b2: 'The Broken Wings of Love', t1: 'patience', t2: 'travel',
  r1: 'I read this on the train and thought of my father.', h1: 'On waiting', mum: 'my mother', friend: 'A friend at work', proverb: 'Arab proverb', by: 'by',
  d1: '12 March 2026', d2: '14 March 2026', dm: '12 March', month: 'March', p: 'p. 28', here: 'Here are three quotes:', more: 'Would you like more?',
  '“': '“', '”': '”', ',': ',', ';': ';', '?': '?',
};
const AR: Record<string, string> = {
  q1: 'نعاني في الخيال أكثر مما نعاني في الواقع', q2: 'العقبة في الطريق تصبح هي الطريق', q3: 'ما تبحث عنه يبحث عنك منذ زمن',
  s1: 'رد على الرسالة قبل الغداء وانسها.', s2: 'احمل مظلة لشخص آخر.', s3: 'اخرج قبل موعدك بعشر دقائق.',
  n1: 'نجيب محفوظ', n2: 'جبران خليل جبران', n3: 'أحمد شوقي', b1: 'الشحاذ على الباب', b2: 'الأجنحة المتكسرة', t1: 'الصبر', t2: 'السفر',
  r1: 'قرأتها في القطار وتذكرت أبي.', h1: 'عن الانتظار', mum: 'أمي', friend: 'صديق في العمل', proverb: 'مثل عربي', by: 'بقلم',
  d1: '١٢ مارس ٢٠٢٦', d2: '١٤ مارس ٢٠٢٦', dm: '١٢ مارس', month: 'مارس', p: 'ص ٢٨', here: 'إليك ثلاثة اقتباسات:', more: 'هل تريد المزيد؟',
  '“': '«', '”': '»', ',': '،', ';': '؛', '?': '؟',
  Quote: 'الاقتباس', Text: 'النص', Who: 'القائل', Author: 'المؤلف', Book: 'الكتاب', From: 'المصدر', Themes: 'المواضيع', Date: 'التاريخ', Note: 'ملاحظة', Title: 'العنوان', Reflection: 'تأمل',
};

/** ¶ ends a line. A word in curly brackets stands for one of the above; a label without a translation is its own. */
const FORMS = `
  {q1}¶— {n1}
  {“}{q1}{”} — {n1}
  {“}{q1}{”} {n1}
  {“}{q1}{”} ({n1})
  {“}{q1}{”}{,} {n1}
  {“}{q1}{”} - {n1}{,} {b1}
  {“}{q1}{”} — {n1}{,} {b1}{,} {p}
  {“}{q1}{”} — {n1} ({b1})
  {q1}¶— {n1} ({b1})
  {q1}¶— {n1}{,} {b1}{,} {p}
  {n1}: {“}{q1}{”}
  {n1}:¶{“}{q1}{”}
  {n1}¶{“}{q1}{”}
  {“}{q1}{”}¶{n1}
  {“}{q1}{”}¶¶{n1}
  {“}{q1}{”}¶{n1}¶{“}{q2}{”}¶{n2}
  {“}{q1}{”}¶¶{n1}¶¶{“}{q2}{”}¶¶{n2}
  1. {q1} — {n1}¶2. {q2} — {n2}¶3. {q3} — {n3}
  1. {q1} - {n1}¶2. {q2} - {n2}¶3. {q3} - {n3}
  1. {q1}¶   — {n1}¶2. {q2}¶   — {n2}
  1. {q1}¶{n1}¶2. {q2}¶{n2}¶3. {q3}¶{n3}
  1. {“}{q1}{”} {n1}¶2. {“}{q2}{”} {n2}¶3. {“}{q3}{”} {n3}
  - {q1} - {n1}¶- {q2} - {n2}¶- {q3} - {n3}
  - {q1}¶  - {n1}¶- {q2}¶  - {n2}
  • {q1} ({n1})¶• {q2} ({n2})
  {q1} - {n1}¶{q2} - {n2}¶{q3} - {n3}
  {q1} — {n1}¶¶{q2} — {n2}¶¶{q3} — {n3}
  {q1} – {n1}¶{q2} – {n2}
  {q1}¶{n1}¶¶{q2}¶{n2}¶¶{q3}¶{n3}
  {q1}¶- {n1}¶¶{q2}¶- {n2}
  {q1}¶— {n1}¶{q2}¶— {n2}¶{q3}¶— {n3}
  {“}{q1}{”} — {n1}¶{r1}¶¶{“}{q2}{”} — {n2}¶{r1}
  {q1}¶— {n1}¶¶{r1}
  26#40¶{q1}¶— {n1}¶{r1}¶¶26#41¶{q2}¶— {n2}
  26#40 {h1}¶{q1}¶— {n1}
  26#40 ★¶{q1}¶— {n1}{;} {n2}¶{Themes}: {t1}{,} {t2}
  26#40¶{“}{q1}{”} / {“}{q2}{”}¶— {n1} / {n2}
  {Quote}: {q1}¶{Author}: {n1}¶{Book}: {b1}¶{Themes}: {t1}{,} {t2}¶{Date}: {d1}¶{Note}: {r1}
  {Text}: {q1}¶{Who}: {n1}¶{Reflection}: {r1}
  {Title}: {h1}¶{q1}¶— {n1}
  {Quote}: {q1}¶{Author}: {n1}¶¶{Quote}: {q2}¶{Author}: {n2}
  {q1}¶{Who}: {n1}¶{From}: {b1}
  {Who}: {n1}¶{Themes}: {t1}¶¶{q1}¶¶{q2}
  {Book}: {b1}¶¶- {q1}¶- {q2}
  {n1}¶- {q1}¶- {q2}
  {n1}:¶- {q1}¶- {q2}
  ## {n1}¶{q1}¶¶{q2}¶¶## {n2}¶{q3}
  ## {n1}¶- {q1}¶- {q2}¶¶## {n2}¶- {q3}
  ## {t1}¶- {s1}¶- {s2}
  {t1}¶- {s1}¶- {s2}
  {d1}¶{s1}¶¶{d2}¶{s2}
  {dm}¶- {s1}¶- {s2}
  {month}¶- {s1}¶- {s2}
  {q1} #{t1} #{t2}
  {q1}¶— {n1} #{t1}
  {q1}¶#{t1} #{t2}
  {q1}¶~ {n1}
  {q1}¶-- {n1}
  {q1}¶{n1}
  {q1} ({n1})
  {q1}{,} {n1}
  {n1} — {“}{q1}{”}
  **{n1}**: {“}{q1}{”}
  **{“}{q1}{”}** — {n1}
  {“}{q1}{”} — *{n1}*
  > {q1}¶> — {n1}
  > {q1}¶¶{r1}
  {here}¶¶1. {“}{q1}{”} — {n1}¶2. {“}{q2}{”} — {n2}¶3. {“}{q3}{”} — {n3}¶¶{more}
  {here}¶¶- **{n1}:** {“}{q1}{”}¶- **{n2}:** {“}{q2}{”}
  {q1}⇥{n1}⇥{t1}¶{q2}⇥{n2}⇥{t2}¶{q3}⇥{n3}⇥{t1}
  {Quote}⇥{Author}⇥{Themes}¶{q1}⇥{n1}⇥{t1}¶{q2}⇥{n2}⇥{t2}
  26#40⇥{q1}⇥{n1}⇥{t1}⇥{b1}⇥{d1}¶26#41⇥{q2}⇥{n2}⇥{t2}⇥{b2}⇥{d2}
  | {Quote} | {Author} |¶|---|---|¶| {q1} | {n1} |¶| {q2} | {n2} |
  {s1}¶— {mum}
  {s1}¶- {mum}
  {s1}¶— {friend}
  {s1}¶- {friend}
  {s1} — {mum}
  {q1}¶— {proverb}
  {“}{q1}{”} ({proverb})
  {s1}¶{s2}¶{s3}
  {s1}¶¶{s2}¶¶{s3}
  - {s1}¶- {s2}¶- {s3}
  [12/03/2026, 10:15] Me: {q1}¶— {n1}¶[14/03/2026, 11:15] Me: {s2}
  12/03/2026, 10:15 - Me: {s1}¶14/03/2026, 11:15 - Me: {s2}
  {q1}¶— {n1}¶{Date}: {d1}¶¶{q2}¶— {n2}¶{Date}: {d2}
  {“}{q1}{”}¶— {n1}¶{“}{q2}{”}¶— {n2}
  {“}{q1}{”} — {n1}¶{“}{q2}{”} — {n2}
  {“}{q1}{”} {n1}¶¶{“}{q2}{”} {n2}
  {n1}: {q1}¶{n2}: {q2}
  {q1} / {n1}¶{q2} / {n2}
  {q1} | {n1}¶{q2} | {n2}¶{q3} | {n3}
  {“}{q1}{”} {by} {n1}
  {q1}¶{by} {n1}
  ({n1}) {“}{q1}{”}
  {n1}¶¶{“}{q1}{”}¶¶{n2}¶¶{“}{q2}{”}
  {n1}¶¶{“}{q1}{”}¶¶{n2}¶¶{“}{q2}{”}¶¶{n3}¶¶{“}{q3}{”}
  {n1}¶{“}{q1}{”}¶¶{n2}¶{“}{q2}{”}
  {q1}¶¶{n1}¶¶{q2}¶¶{n2}¶¶{q3}¶¶{n3}
  {q1}¶¶— {n1}¶¶{q2}¶¶— {n2}
  {t1}¶¶{“}{q1}{”}¶¶{t2}¶¶{“}{q2}{”}
  {“}{q1}{”}¶{b1}¶— {n1}
  {“}{q1}{”}¶{b1}{,} {n1}
  {“}{q1}{”}¶— {b1}{,} {n1}
  {“}{q1}{”}¶— {n1}{;} {n2}
  {“}{q1}{”}¶— {n1} / {n2}
  {“}{q1}{”}¶{n1}{;} {n2}
  {“}{q1}{”}¶{n1}{,} {b1}
  {“}{q1}{”}¶¶{n1}{,} {b1}
  {“}{q1}{”}¶¶— {n1}{,} {b1}
  {“}{q1}{”} - {n1}¶¶{r1}
  {“}{q1}{”}¶¶{r1}¶¶— {n1}
  1. {n1}: {q1}¶2. {n2}: {q2}
  1. **{n1}** — {q1}¶2. **{n2}** — {q2}
  1. {n1}¶{“}{q1}{”}¶2. {n2}¶{“}{q2}{”}
  ### {n1}¶> {q1}¶¶### {n2}¶> {q2}
  - [ ] {q1} — {n1}¶- [x] {q2} — {n2}
  26#40 — {n1}¶{q1}
  26#40: {q1} — {n1}
  26#40¶{Quote}: {q1}¶{Who}: {n1}
  26#40¶{Themes}: {t1}
  26#40¶— {n1}
  {q1}¶— {n1}¶— {b1}
  {q1}¶({n1}{,} {b1})
  {“}{q1}{”}¶({n1})
  {“}{q1}{”}¶({n1}{,} {b1})
  {q1}...¶— {n1}
  {“}{q1}{?}{”} — {n1}
  ★ {q1}¶— {n1}
  {q1} ★¶— {n1}
`.trim().split('\n').map((f) => f.trim());

const fill = (form: string, words: Record<string, string>) => form.replace(/\{([^}]+)\}/g, (_, k: string) => words[k] ?? k).replace(/¶/g, '\n').replace(/⇥/g, '\t');

/** What was read, with the names of the words above in place of the words. */
function shape(form: string, language: Record<string, string>): string {
  const { lessons, leftOut } = readLessons(fill(form, language), { year: 2026 });
  const read = lessons.map(({ number, title, important, body, who, whoByQuote, from, themes, date, reflection }) => ({ number, title, important, body, who: who?.length ? who : undefined, whoByQuote, from: from?.map((w) => w.title), themes, date, reflection }));
  const known = Object.entries(language).filter(([k]) => /^[a-z]/.test(k)).sort((a, b) => b[1].length - a[1].length);
  const said = known.reduce((s, [k, v]) => s.split(v).join(`<${k}>`), JSON.stringify({ read, left: leftOut.map((l) => l.s) }, null, 1).replace(/\\"/g, '"'));
  return said.replace(/[«»“”]/g, "'").replace(/،/g, ',').replace(/؛/g, ';').replace(/؟/g, '?');
}

describe('in Arabic as in English', () => {
  it.each(FORMS)('%s', (form) => {
    expect(shape(form, AR)).toBe(shape(form, EN));
  });
});
