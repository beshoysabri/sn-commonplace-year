import { describe, expect, it } from 'vitest';
import { createNewLesson, createSampleYear } from './data';
import {
  ensureNamed,
  insertByNumber,
  mergeEntities,
  nameTaken,
  putEntity,
  removeEntity,
  removeLessons,
  renumber,
  setField,
  setImportant,
  setLink,
  tidyNames,
  withBody,
  withSlots,
} from './ops';
import { seeded, type Random } from '../test/random';
import type { CommonplaceYear, Lesson, Source } from '../types/commonplace';

const lesson = (y: CommonplaceYear, number: string) => y.lessons.find((l) => l.number === number)!;
const names = (y: CommonplaceYear, ids: string[] = []) => ids.map((id) => y.sources.find((s) => s.id === id)?.name);
const id = (y: CommonplaceYear, name: string) => y.sources.find((s) => s.name === name)!.id;
const slots = (y: CommonplaceYear, l: Lesson) => l.bodyAttributions?.map((s) => names(y, s));

describe('changing several lessons', () => {
  it('touches only the lessons that change', () => {
    const y = createSampleYear();
    y.lessons.forEach((l) => (l.updatedAt = 'before'));
    const ids = y.lessons.slice(0, 3).map((l) => l.id);
    const next = setImportant(y, ids, true);
    expect(next.lessons.map((l) => l.important)).toEqual([true, true, true, true, false]);
    expect(next.lessons.map((l) => l.updatedAt === 'before')).toEqual([false, true, true, true, true]);
    expect(next.lessons[1]).toBe(y.lessons[1]);
  });

  it('returns the same year when there is nothing to do', () => {
    const y = createSampleYear();
    expect(setImportant(y, [y.lessons[1].id], true)).toBe(y);
    expect(setLink(y, [y.lessons[1].id], 'themes', y.themes[0].id, true)).toBe(y);
    expect(setField(y, [y.lessons[0].id], 'title', '  ')).toBe(y);
    expect(removeLessons(y, [])).toBe(y);
  });

  it('adds and removes a theme', () => {
    const y = createSampleYear();
    const all = y.lessons.map((l) => l.id);
    const ego = y.themes.find((t) => t.name === 'ego')!.id;
    const on = setLink(y, all, 'themes', ego, true);
    expect(on.lessons.every((l) => l.themeIds.includes(ego))).toBe(true);
    expect(setLink(on, all, 'themes', ego, false).lessons.some((l) => l.themeIds.includes(ego))).toBe(false);
  });

  it('removing a person also takes the name off its quotes', () => {
    const y = createSampleYear();
    const l2 = lesson(y, '23#2');
    const next = setLink(y, [l2.id], 'sources', id(y, 'Rumi'), false);
    expect(slots(next, lesson(next, '23#2'))).toEqual([['Hannibal'], [], ['Kabir'], ['Søren Kierkegaard'], ['Helena Petrovna Blavatsky']]);
    expect(names(next, lesson(next, '23#2').sourceIds)).not.toContain('Rumi');
  });

  it('removes lessons and the links to them', () => {
    const y = createSampleYear();
    lesson(y, '23#1').linkedLessonIds = [lesson(y, '23#4').id, lesson(y, '23#5').id];
    const next = removeLessons(y, [lesson(y, '23#4').id]);
    expect(next.lessons).toHaveLength(4);
    expect(lesson(next, '23#1').linkedLessonIds).toEqual([lesson(y, '23#5').id]);
  });

  it('renumbers in a new order; links still point at the same lessons', () => {
    const y = createSampleYear();
    const target = lesson(y, '23#5').id;
    lesson(y, '23#1').linkedLessonIds = [target];
    const next = renumber(y, [...y.lessons].reverse().map((l) => l.id));
    expect(next.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    expect(next.lessons[0].id).toBe(target);
    expect(next.lessons[4].linkedLessonIds).toEqual([target]);
    expect(renumber(next, next.lessons.map((l) => l.id))).toBe(next);
  });
});

describe('names', () => {
  it('finds existing ones whatever the case, accents or spacing, and makes the rest once', () => {
    const y = createSampleYear();
    const { data, ids } = ensureNamed(y, 'sources', ['carl  jung', 'Soren Kierkegaard', 'Epictetus', 'epictetus', ' ']);
    expect(names(data, ids)).toEqual(['Carl Jung', 'Søren Kierkegaard', 'Epictetus']);
    expect(data.sources).toHaveLength(y.sources.length + 1);
    expect(ensureNamed(y, 'themes', ['path']).data).toBe(y);
  });

  it('keeps apart names that are written only in signs', () => {
    const y = createSampleYear();
    const { ids } = ensureNamed(y, 'sources', ['?', '***']);
    expect(ids).toHaveLength(2);
  });

  it('merges two entries for one person, quotes included, and keeps the details', () => {
    const y = createSampleYear();
    const { data, ids } = ensureNamed(y, 'sources', ['Jung']);
    const l2 = lesson(data, '23#2');
    l2.sourceIds = [...l2.sourceIds, ids[0]];
    l2.bodyAttributions = [[ids[0]], ...l2.bodyAttributions!.slice(1)];
    Object.assign(data.sources.find((s) => s.id === ids[0])!, { reverence: 5, notes: 'The red book.' });
    const next = mergeEntities(data, 'sources', ids[0], id(data, 'Carl Jung'));
    expect(next.sources.some((s) => s.name === 'Jung')).toBe(false);
    expect(slots(next, lesson(next, '23#2'))![0]).toEqual(['Carl Jung']);
    const jung = next.sources.find((s) => s.name === 'Carl Jung')!;
    expect(jung).toMatchObject({ role: 'analytical psychologist', reverence: 5 });
    expect(jung.notes).toMatch(/^Swiss psychiatrist[^]+\n\nThe red book\.$/);
    expect(mergeEntities(y, 'sources', 'nobody', id(y, 'Rumi'))).toBe(y);
  });

  it('what was typed a moment ago counts more in a merge than what stood there', () => {
    const y = createSampleYear();
    const watts = y.sources.find((s) => s.name === 'Alan Watts')!;
    Object.assign(watts, { role: 'typed now', notes: 'Swiss psychiatrist.' });
    const next = mergeEntities(y, 'sources', watts.id, id(y, 'Carl Jung'), ['role', 'name']);
    const jung = next.sources.find((s) => s.name === 'Carl Jung')!;
    expect(jung).toMatchObject({ role: 'typed now', lifeYears: '1875–1961', color: '#7C3AED' });
    // The same words are not written twice.
    expect(jung.notes!.match(/Swiss psychiatrist/g)).toHaveLength(1);
    expect(next.sources.some((s) => s.name === 'Alan Watts')).toBe(false);
  });

  it('deletes a person everywhere', () => {
    const y = createSampleYear();
    const rumi = id(y, 'Rumi');
    const next = removeEntity(y, 'sources', rumi);
    expect(JSON.stringify(next)).not.toContain(rumi);
  });
});

describe('the window of a person, a theme or a book', () => {
  const y = createSampleYear();
  const rumi = y.sources.find((s) => s.name === 'Rumi')!;
  const put = (form: Partial<Source>, begun = false, year = y, was = rumi) => putEntity(year, 'sources', was, { ...was, ...form }, begun);
  const now = (year: CommonplaceYear) => year.sources.find((s) => s.id === rumi.id);

  it('writes the fields that were changed, over what is there now', () => {
    const elsewhere = { ...y, sources: y.sources.map((s) => (s === rumi ? { ...s, notes: 'From the phone.' } : s)) };
    expect(now(put({ role: 'poet' }, false, elsewhere))).toMatchObject({ role: 'poet', notes: 'From the phone.' });
    expect(now(put({ role: '  ' }))).not.toHaveProperty('role');
    expect(put({})).toBe(y);
    expect(put({ name: ' Rumi ' })).toBe(y);
  });

  it('keeps the name while the new one is empty or somebody else’s, and writes the rest', () => {
    expect(now(put({ name: '', role: 'poet' }))).toMatchObject({ name: 'Rumi', role: 'poet' });
    expect(now(put({ name: 'carl  jung', role: 'poet' }))).toMatchObject({ name: 'Rumi', role: 'poet' });
    expect(nameTaken(y, 'sources', rumi.id, 'CARL JUNG')?.id).toBe(id(y, 'Carl Jung'));
    expect(nameTaken(y, 'sources', rumi.id, 'Rûmî')).toBeNull();
  });

  it('two spellings that an old note has can be corrected, not made the same', () => {
    const double = { ...y, sources: [...y.sources, { ...rumi, id: 'other', name: 'Rūmī' }] };
    expect(now(put({ name: 'RUMI' }, false, double))!.name).toBe('RUMI');
    expect(now(put({ name: 'Rūmī' }, false, double))!.name).toBe('Rumi');
  });

  it('one that was begun there is in the year while it has a name of its own', () => {
    const blank = { ...rumi, id: 'new', name: '', role: undefined, lifeYears: undefined, color: '#4C6B8A' };
    const typed = (year: CommonplaceYear, form: Partial<Source>) => putEntity(year, 'sources', blank, { ...blank, ...form }, true);
    expect(typed(y, { role: 'poet' })).toBe(y);
    const begun = typed(y, { name: 'Kab' });
    expect(begun.sources.at(-1)).toMatchObject({ id: 'new', name: 'Kab' });
    expect(typed(begun, { name: 'Kabir' }).sources.map((s) => s.id)).toEqual(y.sources.map((s) => s.id));
    // With something written about it, it is not thrown away.
    expect(typed(begun, { name: 'Kabir', notes: 'Weaver.' }).sources.at(-1)).toMatchObject({ name: 'Kab', notes: 'Weaver.' });
  });

  it('one that was removed on another device comes back only when something was changed here', () => {
    const without = { ...y, sources: y.sources.filter((s) => s !== rumi) };
    expect(put({}, false, without)).toBe(without);
    expect(now(put({ role: 'poet' }, false, without))).toMatchObject({ name: 'Rumi', role: 'poet' });
  });
});

describe('tidyNames', () => {
  const rename = (y: CommonplaceYear, number: string, name: string) => {
    const { data, ids } = ensureNamed(y, 'sources', [name]);
    return tidyNames(y, { ...data, lessons: data.lessons.map((l) => (l.number === number ? { ...l, sourceIds: ids } : l)) });
  };

  it('a corrected spelling keeps the person’s page', () => {
    const y = createSampleYear();
    const watts = id(y, 'Alan Watts');
    const next = rename(y, '23#4', 'Allan Watts');
    expect(next.sources.find((s) => s.id === watts)).toMatchObject({ name: 'Allan Watts', lifeYears: '1915–1973' });
    expect(next.sources).toHaveLength(y.sources.length);
  });

  it('another person is another person', () => {
    const y = createSampleYear();
    const next = rename(y, '23#4', 'D. T. Suzuki');
    expect(next.sources.find((s) => s.name === 'D. T. Suzuki')!.lifeYears).toBeUndefined();
    expect(next.sources.some((s) => s.name === 'Alan Watts')).toBe(true);
  });

  it('a name that only looks like it, or holds it, is another one', () => {
    for (const [was, now] of [['Jung', 'Emma Jung'], ['John Smith', 'Joan Smith'], ['Epictitus', 'Epictetus'], ['Homer', 'Homer Simpson']]) {
      const y = createSampleYear();
      y.sources.find((s) => s.name === 'Alan Watts')!.name = was;
      const next = rename(y, '23#4', now);
      expect(next.sources.find((s) => s.name === was), was).toMatchObject({ lifeYears: '1915–1973' });
      expect(next.sources.find((s) => s.name === now)!.lifeYears, now).toBeUndefined();
    }
  });

  it('a theme changed by one letter is another theme; other capitals are the same', () => {
    const tag = (y: CommonplaceYear, name: string) => {
      const { data, ids } = ensureNamed(y, 'themes', [name]);
      return tidyNames(y, { ...data, lessons: data.lessons.map((l) => (l.number === '23#2' ? { ...l, themeIds: ids } : l)) });
    };
    const y = createSampleYear();
    y.themes[0].name = 'daily living';
    expect(tag(y, 'daily loving').themes.map((t) => [t.name, !!t.description])).toEqual([['daily living', true], ['ego', true], ['method', false], ['daily loving', false]]);
  });

  it('an entry that was only a name goes with its last lesson', () => {
    const y = createSampleYear();
    const merlin = y.sources.find((s) => s.name === 'Merlin')!;
    delete merlin.role;
    merlin.color = '#4C6B8A';
    expect(rename(y, '23#5', 'T. H. White').sources.some((s) => s.name === 'Merlin')).toBe(false);
  });
});

describe('insertByNumber', () => {
  it('puts new lessons where their number belongs and leaves the rest', () => {
    const y = createSampleYear();
    const next = insertByNumber(removeLessons(y, [lesson(y, '23#3').id]), [createNewLesson('23#6'), createNewLesson('23#3')]);
    expect(next.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']);
  });
});

const QUOTES = [
  'The path is made by walking.', 'What you seek is seeking you.', 'Simplicity, simplicity, simplicity!', 'He who has a why can bear any how.',
  'على قدر أهل العزم تأتي العزائم', 'The only way out is through.', 'Leave ten minutes earlier.', 'Our life is frittered away by detail.',
];

const shuffled = <T,>(xs: T[], r: Random): T[] => {
  const pool = [...xs];
  return xs.map(() => pool.splice(r.int(pool.length), 1)[0]);
};

/** What a hand does to a text of several quotes. */
function detour(body: string, quotes: string[], r: Random): string {
  const parts = body.split(' /\n');
  const at = r.int(parts.length);
  switch (r.int(6)) {
    case 0: return '';
    case 1: return parts.filter((_, i) => i !== at).join(' /\n');
    case 2: return body.replace(' /\n', ' \n');
    case 3: return parts.map((p, i) => (i === at ? `${p} And more` : p)).join(' /\n');
    case 4: return [...parts, r.pick(quotes)].join(' /\n');
    default: return parts.map((p, i) => (i === at ? p.slice(0, Math.floor(p.length / 2)) : p)).join(' /\n');
  }
}

describe('withBody', () => {
  const y = createSampleYear();
  const l = lesson(y, '23#2');
  const quotes = l.body.split(' /\n');
  const read = (x: Lesson) => ({ slots: slots(y, x), all: names(y, x.sourceIds) });

  it('a quote added in front leaves every name with its own quote', () => {
    const next = withBody(l, ['A new first quote.', ...quotes].join(' /\n'));
    expect(read(next).slots).toEqual([[], ['Hannibal'], ['Rumi'], ['Kabir'], ['Søren Kierkegaard'], ['Helena Petrovna Blavatsky']]);
  });

  it('a removed quote takes its name along', () => {
    const next = withBody(l, quotes.slice(1).join(' /\n'));
    expect(read(next).slots).toEqual([['Rumi'], ['Kabir'], ['Søren Kierkegaard'], ['Helena Petrovna Blavatsky']]);
    expect(read(next).all).not.toContain('Hannibal');
  });

  it('moved quotes keep their names', () => {
    const next = withBody(l, [...quotes].reverse().join(' /\n'));
    expect(read(next).slots).toEqual([['Helena Petrovna Blavatsky'], ['Søren Kierkegaard'], ['Kabir'], ['Rumi'], ['Hannibal']]);
  });

  it('a corrected or rewritten quote keeps its name', () => {
    const next = withBody(l, ['"I will find a way or make one."', 'Something else entirely.', ...quotes.slice(2)].join(' /\n'));
    expect(read(next).slots!.slice(0, 2)).toEqual([['Hannibal'], ['Rumi']]);
  });

  it('one quote left: its name is the lesson’s', () => {
    const next = withBody(l, quotes[2]);
    expect(read(next)).toEqual({ slots: undefined, all: ['Kabir'] });
  });

  it('whoever said the only quote keeps it when others come beside it', () => {
    const l4 = lesson(y, '23#4');
    const quote = l4.body;
    expect(read(withBody(l4, `${quote} /\nAnother.`))).toEqual({ slots: [['Alan Watts'], []], all: ['Alan Watts'] });
    expect(read(withBody(l4, `Before it. /\n${quote}`)).slots).toEqual([[], ['Alan Watts']]);
    // While the slash has nothing behind it, there is still one quote.
    expect(read(withBody(l4, `${quote} /`)).slots).toBeUndefined();
    expect(read(withBody(withBody(l4, `${quote} /\nAnother.`), quote))).toEqual({ slots: undefined, all: ['Alan Watts'] });
    // Rewritten as a whole: the first is as good as any, and the name is not lost.
    expect(read(withBody(l4, 'One. /\nTwo.')).slots).toEqual([['Alan Watts'], []]);
  });

  it('names for the whole lesson stay when the text changes', () => {
    const l3 = lesson(y, '23#3');
    expect(names(y, withBody(l3, 'Short. /\nTwo.').sourceIds)).toEqual(['Carl Jung']);
  });

  describe('while he is typing', () => {
    const two = { ...l, body: quotes.slice(0, 2).join(' /\n'), sourceIds: l.sourceIds.slice(0, 2), bodyAttributions: l.bodyAttributions!.slice(0, 2) };
    const [a, b] = quotes;
    /** One text after the other, as the window hands them on. */
    const type = (from: Lesson, ...texts: string[]) => texts.reduce((now, text) => withBody(now, text, from), from);

    it('a slash deleted and typed again: each name is with its quote', () => {
      expect(read(type(two, `${a} \n${b}`))).toEqual({ slots: undefined, all: ['Hannibal', 'Rumi'] });
      expect(type(two, `${a} \n${b}`, two.body)).toEqual(two);
      expect(read(type(two, `${a} \n${b}`, `${a} \n${b} More.`, `${a} /\n${b} More.`)).slots).toEqual([['Hannibal'], ['Rumi']]);
    });

    it('a quote cut and pasted elsewhere brings its name back', () => {
      expect(read(type(two, a))).toEqual({ slots: undefined, all: ['Hannibal'] });
      expect(read(type(two, a, `${b} /\n${a}`)).slots).toEqual([['Rumi'], ['Hannibal']]);
    });

    it('all of it deleted: the names wait for what comes', () => {
      expect(read(type(two, ''))).toEqual({ slots: undefined, all: ['Hannibal', 'Rumi'] });
      expect(read(type(two, '', `${b} /\n${a}`)).slots).toEqual([['Rumi'], ['Hannibal']]);
      expect(read(type(two, '', b))).toEqual({ slots: undefined, all: ['Rumi'] });
      expect(read(type(two, '', 'Quite another text.')).all).toEqual(['Hannibal', 'Rumi']);
    });

    it('a quote deleted letter by letter takes its name along, also when another begins like it', () => {
      const shorter = [...b].map((_, i) => `${a} /\n${b.slice(0, b.length - i)}`);
      const gone = type(two, ...shorter, `${a} /`);
      expect(read(gone)).toEqual({ slots: undefined, all: ['Hannibal'] });
      const another = `${b.split(' ')[0]} be kind to everyone.`;
      const typed = [...another].map((_, i) => `${a} /\n${another.slice(0, i + 1)}`);
      expect(read(typed.reduce((now, text) => withBody(now, text, two), gone)).slots).toEqual([['Hannibal'], []]);
    });

    it('a quote that is divided: both halves are by the same person', () => {
      const one = { ...two, body: 'Yesterday I was clever, so I wanted to change the world. Today I am wise.', sourceIds: two.sourceIds.slice(1), bodyAttributions: undefined };
      const halves = 'Yesterday I was clever, so I wanted to change the world. /\nToday I am wise.';
      expect(read(withBody(one, halves)).slots).toEqual([['Rumi'], ['Rumi']]);
      // Two names for a text that was two quotes: nobody knows who said which.
      expect(read(withBody({ ...one, sourceIds: two.sourceIds }, halves))).toEqual({ slots: undefined, all: ['Hannibal', 'Rumi'] });
    });

    it('names for the lesson as a whole stay that, whatever happens to its text', () => {
      const whole = { ...two, bodyAttributions: undefined };
      expect(read(type(whole, `${a} \n${b}`, `${a} /\n${b} More.`))).toEqual({ slots: undefined, all: ['Hannibal', 'Rumi'] });
      const both = { ...two, sourceIds: l.sourceIds.slice(0, 3) };
      expect(read(type(both, '', `${b} /\n${a}`))).toEqual({ slots: [['Rumi'], ['Hannibal']], all: ['Rumi', 'Hannibal', 'Kabir'] });
    });

    it('whatever detour the text takes, every quote ends with its own names', () => {
      for (let seed = 1; seed <= 400; seed++) {
        const r = seeded(seed);
        const count = 2 + r.int(4);
        const texts = shuffled(QUOTES, r).slice(0, count);
        const said = texts.map(() => r.some(y.sources, 2).map((s) => s.id));
        const from = withSlots({ ...l, body: texts.join(' /\n') }, said, r.some(y.sources, 1).map((s) => s.id));
        let now = from;
        for (let step = 0; step < 6; step++) now = withBody(now, detour(now.body, texts, r), from);
        const order = shuffled(texts, r);
        const end = withBody(now, order.join(' /\n'), from);
        const by = (x: Lesson, text: string, list: string[]) => x.bodyAttributions?.[list.indexOf(text)] ?? [];
        for (const text of texts) expect(by(end, text, order), `seed ${seed}: ${text}`).toEqual(by(from, text, texts));
        expect(new Set(end.sourceIds), `seed ${seed}`).toEqual(new Set(from.sourceIds));
      }
    });
  });
});

describe('ensureNamed', () => {
  it('knows a name with marks inside that nobody sees, and keeps a new one without them', () => {
    const y = createSampleYear();
    const hidden = (name: string) => `${name.slice(0, 3)}${String.fromCodePoint(0x200b, 0xad)}${name.slice(3)}`;
    const { data, ids } = ensureNamed(y, 'sources', [hidden('Alan Watts'), hidden('Seneca')]);
    expect(ids[0]).toBe(id(y, 'Alan Watts'));
    expect(data.sources.map((s) => s.name)).toEqual([...y.sources.map((s) => s.name), 'Seneca']);
  });
});
