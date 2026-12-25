import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createNewReference, createNewSource, createNewTheme } from './data';
import { csvText } from './export-csv';
import { markdownText } from './export-md';
import { toWordPress } from './export-wordpress';
import { lessonsToText, lessonToText, wholeLesson } from './lesson-text';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { applyPlan, makePlan, NO_CHOICES, sayTally, tally, toCheck } from './plan';
import { knownIn, lessonOf, readLessons } from './reading';
import { cellsToText, cellText, setCell } from './table';
import { yearFor } from './scope';
import { demoYear } from '../sample/demo';
import type { CommonplaceYear, Lesson } from '../types/commonplace';

// What leaves the book in one form or another, and is brought back.

const button = (text: string, y: CommonplaceYear) => sayTally(tally(makePlan(text, y), NO_CHOICES));
const note = (y: CommonplaceYear) => markdownText(y, { scope: 'all', variant: 'canonical' });
function book(year: number, ...lessons: Array<Partial<Lesson> & { who?: string[]; by?: string[][] }>): CommonplaceYear {
  const y = createEmptyYear(year);
  const id = (name: string) => (y.sources.find((s) => s.name === name) ?? (y.sources.push(createNewSource(name)), y.sources[y.sources.length - 1])).id;
  lessons.forEach(({ who = [], by, ...l }, i) => y.lessons.push(createNewLesson(`${year % 100}#0${i + 1}`, { sourceIds: [...new Set([...(by ?? []).flat(), ...who])].map(id), ...(by ? { bodyAttributions: by.map((s) => s.map(id)) } : {}), ...l })));
  return y;
}

describe('into the same book: nothing to add', () => {
  const y = book(
    2026,
    { body: '“Simplify, simplify.” — Walden, twice', who: ['Henry David Thoreau'], reflection: 'What I will do about it:\n\n- call my mother\n- write less' },
    { body: '«الصبر مفتاح الفرج» — مثل قديم', who: ['المتنبي'], reflection: 'أتمنى أن أبدأ غداً.' },
    { body: 'Festina lente. /\nMake haste slowly.', by: [['Augustus'], []], reflection: 'I was late for everything.\n\nI hope this year is kinder.' },
    { body: '“One.” /\n“Two.”', by: [['Rumi'], ['Kabir']], who: ['Ralph Waldo Emerson'] },
    { body: '', reflection: 'Only a thought.' },
  );

  it('the note itself, its file with cells, and its lessons as text or as cells', () => {
    expect(button(note(y), y)).toBe('Nothing to add');
    expect(button(csvText(y, { scope: 'all' }), y)).toBe('Nothing to add');
    expect(button(lessonsToText(y), y)).toBe('Nothing to add');
    const rows = y.lessons.map((l) => (['number', 'text', 'who', 'reflection'] as const).map((c) => cellText(y, l, c)));
    expect(button(cellsToText([['Number', 'Text', 'Who', 'Reflection'], ...rows], y)!, y)).toBe('Nothing to add');
  });

  it('a short lesson that is shareable is no heading of the file', () => {
    const demo = demoYear();
    const short = { ...demo, lessons: demo.lessons.map((l) => (l.number === '26#25' ? { ...l, important: false, visibility: 'shareable' as const } : l)) };
    expect(button(csvText(short, { scope: 'all' }), short)).toBe('Nothing to add');
  });

  it('a theme with a comma is one theme', () => {
    const one = book(2026, { body: 'One.' });
    one.themes.push(createNewTheme('fear, trembling'), createNewTheme('path'));
    one.lessons[0].themeIds = one.themes.map((t) => t.id);
    expect(csvText(one, { scope: 'all' })).toContain(',"""fear, trembling"", path",');
    expect(button(csvText(one, { scope: 'all' }), one)).toBe('Nothing to add');
  });
});

describe('into another book', () => {
  it('a day keeps its own year', () => {
    const from = book(2026, { body: 'Leave the last word on the table.', date: '2026-12-28' });
    for (const to of [createEmptyYear(2027), book(2027, { body: 'Already here.' })]) {
      const { data } = applyPlan(to, makePlan(lessonsToText(from), to, [], { ...NO_CHOICES, takeYear: false }));
      expect(data.year).toBe(2027);
      expect(data.lessons.at(-1)!.date).toBe('2026-12-28');
    }
  });

  it('a last quote without a name stays without one', () => {
    const from = book(2026, { body: 'The obstacle helps us. /\nI wrote this on my wall.', by: [['Marcus Aurelius'], []] });
    expect(lessonsToText(from)).toContain('— Marcus Aurelius / ?');
    for (const text of [lessonsToText(from), note(parseMarkdown(note(from)))]) {
      const { data } = applyPlan(createEmptyYear(2026), makePlan(text, createEmptyYear(2026)));
      expect(data.lessons[0].bodyAttributions).toEqual([[data.sources[0].id], []]);
    }
  });

  it('a lesson with only a reflection comes along', () => {
    const from = book(2026, { body: '', reflection: 'I was kinder than I thought.' });
    const { data } = applyPlan(createEmptyYear(2026), makePlan(note(from), createEmptyYear(2026)));
    expect(data.lessons).toMatchObject([{ body: '', reflection: 'I was kinder than I thought.' }]);
    expect(toWordPress(from)).toContain('I was kinder than I thought.');
    // A slip in a number is said.
    expect(makePlan('26#77\nReflection: Mine.', book(2026, { body: 'One.' })).items[0]).toMatchObject({ kind: 'new', notes: ['The book has no 26#77, and here is only a reflection for it'] });
  });
});

describe('a text that only looks as if a name stood in it', () => {
  /** The text, the line of it that the reader would take apart, and a word to correct. */
  const TEXTS = [
    ['You have to notice it.\n"WHAT WE KEEP IN MIND - APPEARS IN LIFE', '"WHAT WE KEEP', 'KEEP', 'HOLD'],
    ['Three things.\n* Read * Walk * Rest', '* Read', 'Walk', 'Run'],
    ['"Жди утра" Wait, for Morning', '"Жди', 'Morning', 'Evening'],
    ['One (top) - “Two” - - Three (left) - “Four', 'One (top)', 'Three', 'Five'],
  ] as const;
  const of = (body: string) => book(2026, { body: 'A lesson above it.' }, { body, who: ['Anna Miller'] }, { body: 'And one below.', who: ['Anna Miller'], reflection: 'Mine.' });
  const saying = (y: CommonplaceYear) => y.lessons.map((l) => lessonOf(y, l.id));
  /** Pasted into another note, an empty one. */
  const moved = (text: string) => {
    const plan = makePlan(text, createEmptyYear(2026));
    return { plan, data: applyPlan(createEmptyYear(2026), plan).data };
  };

  it('goes into another note as it is, and its name with it', () => {
    for (const [body, line] of TEXTS) {
      const y = of(body);
      const text = lessonsToText(y);
      expect(text.split('\n').filter((l) => l.startsWith('\\')), body).toEqual([expect.stringMatching(new RegExp(`^\\\\${line.replace(/[*()]/g, '\\$&')}`))]);
      const { plan, data } = moved(text);
      expect(saying(data), body).toEqual(saying(y));
      expect(toCheck(plan, NO_CHOICES), body).toEqual([]);
    }
  });

  it('gets there the first time behind a backslash of his own', () => {
    for (const [body, line] of TEXTS) {
      const { data } = moved(`26#01\n${body.replace(line, `\\${line}`)}\n— Anna Miller`);
      expect(data.lessons.map((l) => l.body)).toEqual([body]);
      expect(data.sources.map((s) => s.name)).toEqual(['Anna Miller']);
      expect(data.lessons[0].reflection).toBeUndefined();
    }
  });

  it('is the same lesson in its own note, and only the word he corrects there changes', () => {
    for (const [body, line, from, to] of TEXTS) {
      const y = of(body);
      const text = lessonsToText(y);
      const bare = text.replace(`\\${line}`, line);
      const brought = y.lessons.map((l) => ({ id: l.id, text: lessonToText(y, l) }));
      // On the page, on one from before these lines had a mark, and pasted from somewhere.
      for (const page of [text, bare]) for (const loaded of [brought, []]) {
        const what = `${body}\n${page === text ? 'as it is' : 'from before'}, ${loaded.length ? 'brought' : 'pasted'}`;
        const same = makePlan(page, y, loaded);
        expect(sayTally(tally(same, NO_CHOICES)), what).toBe('Nothing to add');
        expect(toCheck(same, NO_CHOICES), what).toEqual([]);
        // A copy from before is read like anybody's list, as it was then.
        if (loaded.length === 0 && page === bare) continue;
        const p = makePlan(page.replace(from, to), y, loaded);
        expect(p.items.flatMap((i) => i.changes.map((c) => [i.number, c.field, c.after, c.on])), what).toEqual([['26#02', 'body', body.replace(from, to), true]]);
      }
    }
  });

  it('stays in the text of its own note when a line above it looks like a name once a word is corrected', () => {
    const first = (t: string) => t.replace('Be yourself', 'Be truly yourself');
    const both = (t: string) => first(t).replace('Two', 'Two and three').replace('brave', 'very brave');
    const LINES = [['“One.”/“Two.”', ''], ['Be brave (Anna Miller)', ''], ['10 rules for life - Jordan P', '\nIt was by the river.']];
    for (const [line, rest] of LINES) for (const between of ['\n', '\n\n']) {
      const body = `Be yourself - Oscar Wilde${between}${line}${rest}`;
      const y = of(body);
      const text = lessonsToText(y);
      expect(text).toContain(`\n\\${line}\n`);
      const brought = y.lessons.map((l) => ({ id: l.id, text: lessonToText(y, l) }));
      for (const corrected of [first, both]) {
        const { items } = makePlan(corrected(text), y, brought);
        expect(items.flatMap((i) => i.changes.map((c) => [i.number, c.field, c.after, c.on])), corrected(body)).toEqual([['26#02', 'body', corrected(body), true]]);
      }
    }
  });

  it('keeps its asterisks when a copy from before these lines had a mark is corrected elsewhere and pasted', () => {
    const y = of('It was by the river.\n*Festina* lente.\n~ Rumi');
    const copy = lessonsToText(y).replace('\\*Festina*', '*Festina*').replace('by the river', 'by the wide river');
    const { items } = makePlan(copy, y);
    expect(items.flatMap((i) => i.changes.map((c) => [i.number, c.field, c.after, c.on]))).toEqual([['26#02', 'body', 'It was by the wide river.\n*Festina* lente.\n~ Rumi', true]]);
  });

  it('goes there whole also from a page full of such lines, where the reader expects a name in each', () => {
    for (const lines of [
      ['Work slowly every day - rest well', 'Nothing lasts for ever - not even this', 'Read it again tomorrow - Monday morning'],
      ['Take the long way home (Sunday Morning)', 'Always look twice (Just Once)', 'Keep the old door open (Every Night)'],
    ]) {
      const y = book(2026, ...lines.map((body) => ({ body })));
      const { plan, data } = moved(lessonsToText(y));
      expect(saying(data)).toEqual(saying(y));
      expect(toCheck(plan, NO_CHOICES)).toEqual([]);
    }
  });

  it('stays in one piece, and to the letter, whatever its other lines are', () => {
    const y = book(2026, { body: '"WHAT WE KEEP IN MIND - APPEARS IN LIFE\n\nhttps://example.com/a' }, { body: '“One.”/“Two.”', who: ['Anna Miller'] });
    expect(saying(moved(lessonsToText(y)).data)).toEqual(saying(y));
  });

  it('keeps its asterisks, and a tag that looks like that of a list, also at the start of a reflection', () => {
    const y = book(2026, { body: 'One.', reflection: '*Keep* walking.\n_Never_ mind the rain.' }, { body: '*Festina* lente.' }, { body: 'Three.', reflection: 'See #2024lessons again.' });
    expect(saying(moved(lessonsToText(y)).data)).toEqual(saying(y));
  });
});

describe('the note itself', () => {
  it('holds the unfinished page', () => {
    const y = { ...book(2026, { body: 'One.' }), draft: { text: 'Half a thought' } };
    expect(parseMarkdown(note(y)).draft).toEqual({ text: 'Half a thought' });
    expect(markdownText(y, { scope: 'important', variant: 'canonical' })).not.toContain('Half a thought');
  });

  it('of the starred lessons keeps a link to one that stays out', () => {
    const y = book(2026, { body: 'One.', important: true }, { body: 'Two.' });
    y.lessons[0].linkedLessonIds = [y.lessons[1].id];
    expect(yearFor(y, 'important').lessons[0]).toMatchObject({ linkedLessonIds: [], linkedElsewhere: ['26#02'] });
    expect(yearFor({ ...y, lessons: y.lessons.map((l, i) => ({ ...l, visibility: i ? 'private' : 'shareable' })) }, 'shareable').lessons[0]).not.toHaveProperty('linkedElsewhere');
  });

  it('with a date typed by hand has that day; with one that is none, the line goes onto the page', () => {
    const saved = serializeMarkdown(book(2026, { body: 'One.', date: '2026-02-01' }));
    expect(parseMarkdown(saved.replace('2026-02-01', '3 January')).lessons[0].date).toBe('2026-01-03');
    expect(parseMarkdown(saved.replace('2026-02-01', '٣ يناير')).lessons[0].date).toBe('2026-01-03');
    const vague = parseMarkdown(saved.replace('2026-02-01', 'some day in spring'));
    expect(vague.lessons[0].date).toBeUndefined();
    expect(vague.draft?.text).toBe('@date: some day in spring');
  });
});

describe('one lesson pasted into a window or an empty row', () => {
  const y = createEmptyYear(2026);
  y.references.push(createNewReference('Walden'));
  const whole = (text: string) => wholeLesson(readLessons(text, knownIn(y)));

  it('is taken apart when all of it has a place', () => {
    expect(whole('“Festina lente.”\n— Augustus')).toMatchObject({ body: '“Festina lente.”', who: ['Augustus'] });
  });

  it('goes in as it stands when anything would be left over, or it is just a text', () => {
    for (const text of ['“Festina lente.”\n— Augustus\n\nhttps://example.com/article', '“Festina lente.”\n— Augustus\nDate: 31 Apr', 'Here is a quote for you:\n\n“Festina lente.” — Augustus', 'Just a sentence of mine.']) {
      expect(whole(text), text).toBeNull();
    }
  });
});

describe('the Who cell of a lesson whose last quote has no name', () => {
  it('shows it, and a name written there takes its place', () => {
    const y = book(2026, { body: 'One. /\nTwo.', by: [['Marcus Aurelius'], []] });
    const [l] = y.lessons;
    expect(cellText(y, l, 'who')).toBe('Marcus Aurelius / ?');
    const { data } = setCell(y, l.id, 'who', 'Marcus Aurelius / ? Seneca');
    expect(data.lessons[0].bodyAttributions!.map((s) => s.map((id) => data.sources.find((x) => x.id === id)!.name))).toEqual([['Marcus Aurelius'], ['Seneca']]);
  });
});
