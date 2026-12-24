import { describe, expect, it } from 'vitest';
import { randomList } from '../../test/randomList';
import { randomYear } from '../../test/randomYear';
import { seeded } from '../../test/random';
import { createEmptyYear, createNewLesson, createNewSource, createNewTheme } from '../data';
import { markdownText } from '../export-md';
import { lessonsToText, lessonToText, readOwn, writeLesson, writeWho } from '../lesson-text';
import { numberWriter } from '../numbering';
import { applyPlan, makePlan, NO_CHOICES, sayTally, tally, type Plan } from '../plan';
import { knownIn, lessonOf, readLessons, type ReadLesson } from './index';
import { isPlainName, markLines } from './own';
import type { CommonplaceYear } from '../../types/commonplace';

const calm = (s?: string) => s?.split('\n').map((x) => x.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim() || undefined;

/** Every field, without how it was read and without spaces at the ends of lines. */
function said(l: ReadLesson) {
  const slots = l.whoByQuote?.some((s) => s.length > 0) ? l.whoByQuote : undefined;
  const some = <T,>(x: T[] | undefined) => (x?.length ? x : undefined);
  return JSON.parse(
    JSON.stringify({
      number: l.number, title: l.title, important: l.important || undefined, body: calm(l.body),
      who: slots ? undefined : some(l.who), whoByQuote: slots, also: some(l.also),
      from: some(l.from?.map((w) => w.title)), themes: some(l.themes), date: l.date,
      reflection: calm(l.reflection), original: calm(l.original), language: l.language,
      links: some(l.links), shareable: l.shareable || undefined,
    }),
  );
}

/** Lines that a careless reader takes for the start, the name or the end of something. */
const ANYTHING = [
  'The path is made by walking.', 'Three rules:', '- Patience', '- Call mum.', '* one', '1. One', '(1) One', '١- واحد', '### 1. Heading', '## Highlights', 'January', 'Seneca', 'Seneca:',
  'My mother: “Eat.”', 'المتنبي: «واحد»', '“One.” — Karim', '— I keep forgetting this.', 'Morning | tea', 'Quote,Author', 'Excerpt From', 'https://example.com/a', '[ ] call him', '26-06', '#2026lessons x',
  'Themes: a, b', 'Text: x', 'Date: never', '★ On beginning', '> quoted', '==========', '2026|CODE', 'Would you like me to add more?', '- المتنبي', 'tab\tinside',
];

describe('a lesson that was brought onto the page', () => {
  const year = (text: { body: string; reflection?: string }) => {
    const y = createEmptyYear(2026);
    const [who, theme] = [createNewSource('Seneca'), createNewTheme('path')];
    return {
      ...y,
      sources: [who],
      themes: [theme],
      lessons: [createNewLesson('26#1', { ...text, sourceIds: [who.id], themeIds: [theme.id] }), createNewLesson('26#2', { body: 'The second lesson stands here.' })],
    };
  };
  const plan = (y: CommonplaceYear, edit = (s: string) => s) => {
    const loaded = y.lessons.map((l) => ({ id: l.id, text: lessonToText(y, l) }));
    return makePlan(edit(loaded.map((l) => l.text).join('\n\n')), y, loaded);
  };
  const says = (p: Plan) => sayTally(tally(p, NO_CHOICES));

  it.each(['body', 'reflection'] as const)('and left alone changes nothing, whatever stands in its %s; corrected, only this text changes', (field) => {
    for (const [i, a] of ANYTHING.entries()) for (const [k, b] of ANYTHING.entries()) {
      const text = `It was by the river.\n${a}${(i + k) % 2 ? '\n' : '\n\n'}${b}`;
      const y = year(field === 'body' ? { body: text } : { body: 'A thought.', reflection: text });
      const same = plan(y);
      expect([says(same), same.reading.leftOut], text).toEqual(['Nothing to add', []]);
      if ((a.length + b.length) % 3 > 0) continue;
      const p = plan(y, (s) => s.replace('river', 'sea'));
      expect(says(p), text).toBe('Change 1 lesson');
      const [l] = applyPlan(y, p).data.lessons;
      expect(l[field], text).toBe(text.replace('river', 'sea'));
      expect([l.sourceIds, l.themeIds]).toEqual([y.lessons[0].sourceIds, y.lessons[0].themeIds]);
    }
  });

  it('gets a paragraph above its own name, or between two of its own', () => {
    const y = year({ body: 'One thing.\n\nAnother thing.' });
    for (const more of ['A third thing.', '“A third thing.”']) {
      for (const at of ['\n— Seneca', '\n\nAnother']) {
        const p = plan(y, (s) => s.replace(at, `\n\n${more}${at}`));
        expect(p.items.map((i) => [i.kind, i.read.who]), more + at).toEqual([['changed', ['Seneca']], ['same', undefined]]);
        expect(applyPlan(y, p).data.lessons[0].body.split('\n\n').sort()).toEqual(['Another thing.', 'One thing.', more].sort());
      }
    }
  });

  it('the same name below another quotation is another lesson', () => {
    const y = year({ body: 'One thing.' });
    const p = plan(y, (s) => s.replace('\n\n26#2', '\n\n“Two.”\n— Seneca\n\n26#2'));
    expect(p.items.map((i) => [i.kind, i.read.body])).toEqual([['same', 'One thing.'], ['new', '“Two.”'], ['same', 'The second lesson stands here.']]);
  });

  it('comes back in one piece from a page of another year as well', () => {
    for (const second of ['- Call mum.\n- Walk.', '1. One\n2. Two', 'https://example.com/a', 'My mother: “Eat.”', '### 1. Heading', 'January']) {
      const y = year({ body: 'A thought.', reflection: `Things to try.\n\n${second}` });
      const read = readLessons(lessonsToText(y), { year: 2030 });
      expect(read.lessons.map((l) => l.reflection), second).toEqual([`Things to try.\n\n${second}`, undefined]);
    }
  });
});

describe('our own text, read like any other list', () => {
  it.each(['nothing', 'the year'])('gives every field back when the reader knows %s', (what) => {
    for (let seed = 1; seed <= 300; seed++) {
      const y = randomYear(seeded(seed));
      const text = lessonsToText(y);
      const read = readLessons(text, what === 'nothing' ? { year: y.year } : knownIn(y));
      expect(read.lessons.map(said), `seed ${seed}\n${text}`).toEqual(y.lessons.map((l) => said(lessonOf(y, l.id))));
      expect(read.leftOut, `seed ${seed}`).toEqual([]);
    }
  });

  it.each(['YY#NNN', 'YYYY#N', 'YYYY.N', 'YY.N', 'YYYY-N', 'YY-N', 'YY/N', 'YYYY/NN', 'N', 'NN', '#N', 'N/YY', 'L-YY-N', 'Lesson N', 'درس N', 'YY N', 'YYYY·N', 'YY:N', 'YYN'])(
    'and its numbers, when the year writes them as %s',
    (numberFormat) => {
      for (let seed = 1; seed <= 30; seed++) {
        const random = randomYear(seeded(seed));
        const settings = { ...random.settings, numberFormat };
        const write = numberWriter({ ...random, settings, lessons: [] });
        const y = { ...random, settings, lessons: random.lessons.map((l, i) => ({ ...l, number: write(i + 1), linkedElsewhere: undefined, linkedLessonIds: [] })) };
        const known = knownIn(y);
        const there = y.lessons.map((l) => said(lessonOf(y, l.id)));
        const read = readLessons(lessonsToText(y), known);
        // "3" of "Lesson 3" is written as this year writes it.
        const number = (n?: string) => (n && /^\d{1,2}$/.test(n) ? write(Number(n)) : n);
        expect(read.lessons.map((l) => ({ ...said(l), number: number(l.number) }))).toEqual(there);
        expect(read.leftOut).toEqual([]);
        expect(y.lessons.map((l) => said(readOwn(lessonToText(y, l), y.year, known.ownNumber)!))).toEqual(there);
      }
    },
  );

  it('and lessons that have no number yet', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const y = randomYear(seeded(seed));
      const there = y.lessons.map((l) => ({ ...lessonOf(y, l.id), number: undefined })).filter((l) => l.body.trim());
      const read = readLessons(there.map((l) => writeLesson(l, y.year)).join('\n\n'), { year: y.year });
      expect(read.lessons.map(said), `seed ${seed}`).toEqual(there.map(said));
    }
  });

  it('and the readable file of a year, letter and all', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const empty = createEmptyYear(2024);
      const { data } = applyPlan(empty, makePlan(randomList(seeded(seed), ['ours'], 1).text, empty));
      const y = { ...data, theme: 'PATH', summary: 'A year of walking.\n\nسنة من المشي.' };
      const read = readLessons(markdownText(y, { scope: 'all', variant: 'readable' }), { year: 2024 });
      // A star is not written in it.
      expect(read.lessons.map(said), `seed ${seed}`).toEqual(y.lessons.map((l) => said({ ...lessonOf(y, l.id), important: false })));
      expect(read.leftOut.map((l) => l.s)).toEqual(['A year of walking.', 'سنة من المشي.']);
    }
  });

  it('a name that would not be taken for one stands in quotation marks', () => {
    for (const name of ['My mother', 'A friend at work', 'Kahlil Gibran', 'المتنبي (al-Mutanabbi)', 'Mathew 7:1-5', 'متى ٧: ١', 'As You Like It']) {
      expect(isPlainName(name), name).toBe(true);
    }
    for (const name of ['I keep forgetting this.', 'Martin Luther King, Jr.', 'Stray Birds by Tagore', 'Rumi (Balkhi)', '#self', 'Latin/English proverb', 'A / B']) {
      expect(isPlainName(name), name).toBe(false);
      expect(readLessons(`24#1\nEat before you argue.\n— ${writeWho({ who: [name] })}`, { year: 2024 }).lessons[0].who, name).toEqual([name]);
    }
  });

  it('a second paragraph with a quotation or a name of its own is marked, so that it stays in its lesson', () => {
    expect(markLines(['One.', '', '“Two.” — Rumi', '', 'Three.', 'Themes: x', '★ y'])).toEqual(['One.', '', '\\“Two.” — Rumi', '', 'Three.', '\\Themes: x', '\\★ y']);
  });

  it('the words of a list need no mark, a name that could belong to the text does', () => {
    expect(markLines(['Places I love:', '- Cairo', '- Aswan'])).toEqual(['Places I love:', '- Cairo', '- Aswan']);
    expect(markLines(['Three rules', '- Patience', '- Courage'])).toEqual(['Three rules', '- Patience', '- Courage']);
    expect(markLines(['I met three poets.', '- Rumi', '- Hafez'])[1]).toBe('\\- Rumi');
    expect(markLines(['Festina lente', '- Augustus'])).toEqual(['Festina lente', '\\- Augustus']);
  });

  it('a title that reads like a quotation or a sentence gets its label', () => {
    const l = { body: 'Text.', emptied: [], guessed: [], checks: [], lines: [0, 0] as [number, number] };
    expect(writeLesson({ ...l, number: '24#1', title: 'On beginning' }, 2024)).toBe('24#1 On beginning\nText.');
    expect(writeLesson({ ...l, number: '24#1', title: 'Why wait?' }, 2024)).toBe('24#1\nTitle: Why wait?\nText.');
  });
});
