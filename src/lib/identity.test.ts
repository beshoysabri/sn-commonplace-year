import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createNewTheme, createSampleYear } from './data';
import { adoptIdentity, mergeYears, sameContent, settleNumbers, type Clash } from './identity';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { randomYear } from '../test/randomYear';
import { seeded } from '../test/random';
import type { CommonplaceYear } from '../types/commonplace';

const reload = (y: CommonplaceYear) => parseMarkdown(serializeMarkdown(y));
const lesson = (y: CommonplaceYear, number: string) => y.lessons.find((l) => l.number === number)!;

describe('adoptIdentity', () => {
  it('gives a reloaded year its old ids, links included', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const y = randomYear(seeded(seed));
      const again = adoptIdentity(y, reload(y));
      const ids = (x: CommonplaceYear) => ({
        lessons: x.lessons.map((l) => [l.id, l.sourceIds, l.themeIds, l.referenceIds, l.linkedLessonIds]),
        sources: x.sources.map((s) => s.id),
        themes: x.themes.map((t) => t.id),
        references: x.references.map((r) => r.id),
      });
      expect(ids(again), `seed ${seed}`).toEqual(ids(y));
    }
  });

  it('recognises a lesson that was renumbered, and one that was rewritten, elsewhere', () => {
    const y = createSampleYear();
    const other = reload(y);
    lesson(other, '23#4').number = '23#40';
    lesson(other, '23#5').body = '"When you are sad, learn something new."';
    const again = adoptIdentity(y, other);
    expect(lesson(again, '23#40').id).toBe(lesson(y, '23#4').id);
    expect(lesson(again, '23#5').id).toBe(lesson(y, '23#5').id);
  });
});

describe('adoptIdentity', () => {
  it('what did not change stays the very same object, the lists too', () => {
    const y = parseMarkdown(serializeMarkdown(createSampleYear()));
    const same = adoptIdentity(y, reload(y));
    expect(same.lessons).toBe(y.lessons);
    expect(same.sources).toBe(y.sources);
    const other = reload(y);
    lesson(other, '23#4').title = 'Ego';
    const again = adoptIdentity(y, other);
    expect(again.lessons.map((l, i) => l === y.lessons[i])).toEqual([true, true, true, false, true]);
  });

  it('knows a person who was renamed there, and one who was renamed here', () => {
    const base = parseMarkdown(serializeMarkdown(createSampleYear()));
    const rename = (y: CommonplaceYear, from: string, to: string) => ({ ...y, sources: y.sources.map((s) => (s.name === from ? { ...s, name: to } : s)) });
    const jung = base.sources.find((s) => s.name === 'Carl Jung')!.id;
    const there = adoptIdentity(base, reload(rename(base, 'Carl Jung', 'C. G. Jung')));
    expect(there.sources.find((s) => s.name === 'C. G. Jung')!.id).toBe(jung);
    expect(lesson(there, '23#3').sourceIds).toEqual([jung]);
    // Renamed here, and the other device has not heard of it.
    const now = rename(base, 'Carl Jung', 'Jung');
    const theirs = adoptIdentity(now, reload(base), base);
    expect(theirs.sources.find((s) => s.name === 'Carl Jung')!.id).toBe(jung);
    const merged = mergeYears(base, now, theirs);
    expect(merged.sources.map((s) => s.name)).toEqual(now.sources.map((s) => s.name));
    expect(lesson(merged, '23#3').sourceIds).toEqual([jung]);
  });

  it('one that went and another that came are two', () => {
    const base = parseMarkdown(serializeMarkdown(createSampleYear()));
    const other = reload(base);
    const last = other.sources[other.sources.length - 1];
    Object.assign(last, { name: 'Seneca', role: 'Stoic' });
    const again = adoptIdentity(base, other);
    expect(base.sources.some((s) => s.id === again.sources[again.sources.length - 1].id)).toBe(false);
  });
});

describe('adoptIdentity, when a text was changed or a number given again', () => {
  const year = () => {
    const y = createEmptyYear(2024);
    y.lessons = ['The way is made by walking.', 'The sea is made of drops.'].map((body, i) => createNewLesson(`24#${i + 1}`, { body, createdAt: `2024-01-0${i + 1}T00:00:00.000Z` }));
    return y;
  };

  it('a lesson with another text altogether is still that lesson', () => {
    const y = year();
    const other = reload(y);
    other.lessons[1].body = 'Nothing like it.';
    expect(adoptIdentity(y, other).lessons[1].id).toBe(y.lessons[1].id);
    other.lessons[1].number = '24#7';
    expect(adoptIdentity(y, other).lessons[1].id).toBe(y.lessons[1].id);
  });

  it('without any times in common, the number and most of the words will do', () => {
    const y = year();
    const other = reload(y);
    other.lessons.forEach((l) => (l.createdAt = '2025-05-05T00:00:00.000Z'));
    other.lessons[1].body = 'The sea is made of many drops.';
    expect(adoptIdentity(y, other).lessons.map((l) => l.id)).toEqual(y.lessons.map((l) => l.id));
  });

  it('a new one with the number of one that was deleted is another, however alike they are', () => {
    const y = year();
    const other = reload(y);
    other.lessons[1] = createNewLesson('24#2', { body: 'The sea is made of salt.' });
    expect(y.lessons.map((l) => l.id)).not.toContain(adoptIdentity(y, other).lessons[1].id);
  });
});

describe('adoptIdentity, when many lessons were added together', () => {
  it('follows the text, not the number, after a removal and a renumbering elsewhere', () => {
    const at = '2024-01-01T00:00:00.000Z';
    const y = createEmptyYear(2024);
    y.lessons = ['Alpha stone.', 'Bright river.', 'Calm harbour.', 'Dry season.', 'Early light.'].map((body, i) =>
      createNewLesson(`24#${i + 1}`, { body, createdAt: at, updatedAt: at }),
    );
    const other = reload(y);
    other.lessons = other.lessons.filter((l) => l.number !== '24#2').map((l, i) => ({ ...l, number: `24#${i + 1}` }));
    const again = adoptIdentity(y, other);
    const id = (from: CommonplaceYear, body: string) => from.lessons.find((l) => l.body === body)!.id;
    for (const body of ['Alpha stone.', 'Calm harbour.', 'Dry season.', 'Early light.']) expect(id(again, body)).toBe(id(y, body));
  });
});

describe('settleNumbers', () => {
  it('moves the lesson only this device has when both took the same number', () => {
    const base = createSampleYear();
    const theirs = structuredClone(adoptIdentity(base, reload(base)));
    theirs.lessons.push(createNewLesson('23#6', { body: 'From the phone.' }));
    const mine = { ...base, lessons: [...base.lessons, createNewLesson('23#06', { body: 'From here.' })] };
    const merged = settleNumbers(mergeYears(base, mine, theirs), theirs);
    expect(lesson(merged, '23#6').body).toBe('From the phone.');
    expect(merged.lessons.find((l) => l.body === 'From here.')!.number).toBe('23#07');
  });
});

describe('mergeYears', () => {
  const setup = () => {
    const base = createSampleYear();
    // What did not change is shared; a test that writes on it needs its own.
    return { base, theirs: structuredClone(adoptIdentity(base, reload(base))) };
  };

  it('keeps an unsaved change here and a change made there', () => {
    const { base, theirs } = setup();
    const mine = { ...base, lessons: base.lessons.map((l) => (l.number === '23#1' ? { ...l, important: true } : l)) };
    lesson(theirs, '23#1').title = 'Beasts';
    lesson(theirs, '23#4').important = false;
    const merged = mergeYears(base, mine, theirs);
    expect(lesson(merged, '23#1')).toMatchObject({ important: true, title: 'Beasts' });
    expect(lesson(merged, '23#4').important).toBe(false);
    expect(merged.lessons).toHaveLength(5);
  });

  it('keeps lessons added on both sides and removes what was removed here', () => {
    const { base, theirs } = setup();
    const mine = {
      ...base,
      lessons: [...base.lessons.filter((l) => l.number !== '23#5'), createNewLesson('23#6', { body: 'Mine.' })],
    };
    theirs.lessons.push(createNewLesson('23#7', { body: 'Theirs.' }));
    expect(mergeYears(base, mine, theirs).lessons.map((l) => l.number).sort()).toEqual([
      '23#1', '23#2', '23#3', '23#4', '23#6', '23#7',
    ]);
  });

  it('a change never loses to a removal', () => {
    const { base, theirs } = setup();
    const mine = { ...base, lessons: base.lessons.filter((l) => l.number !== '23#5') };
    lesson(theirs, '23#5').title = 'Learn';
    expect(lesson(mergeYears(base, mine, theirs), '23#5').title).toBe('Learn');

    const second = setup();
    const changed = { ...second.base, lessons: second.base.lessons.map((l) => (l.number === '23#5' ? { ...l, title: 'Here' } : l)) };
    second.theirs.lessons = second.theirs.lessons.filter((l) => l.number !== '23#5');
    expect(lesson(mergeYears(second.base, changed, second.theirs), '23#5').title).toBe('Here');
  });

  it('puts a lesson that comes back where it was, with the person it names', () => {
    const base = createSampleYear();
    const watts = base.sources.find((s) => s.name === 'Alan Watts')!;
    const without = {
      ...base,
      lessons: base.lessons.filter((l) => l.number !== '23#4'),
      sources: base.sources.filter((s) => s !== watts),
    };
    // Undo, after something else changed: from `without` back to `base`, over what is there now.
    const now = { ...without, lessons: without.lessons.map((l) => (l.number === '23#5' ? { ...l, title: 'Later' } : l)) };
    const undone = mergeYears(without, base, now);
    expect(undone.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    expect(lesson(undone, '23#5').title).toBe('Later');
    expect(undone.sources.some((s) => s.id === watts.id)).toBe(true);
  });

  it('names go one by one: each side adds and takes away its own', () => {
    const { base, theirs } = setup();
    const [path, ego, method] = base.themes.map((t) => t.id);
    const mine = { ...base, lessons: base.lessons.map((l) => (l.number === '23#3' ? { ...l, themeIds: [method, path] } : l)) };
    const faith = createNewTheme('faith');
    theirs.themes.push(faith);
    lesson(theirs, '23#3').themeIds = [method, ego, faith.id];
    expect(lesson(mergeYears(base, mine, theirs), '23#3').themeIds).toEqual([method, faith.id, path]);
  });

  it('settings go one by one', () => {
    const { base, theirs } = setup();
    theirs.settings = { ...theirs.settings, paperMode: true };
    const mine = { ...base, settings: { ...base.settings, autoNumber: false } };
    expect(mergeYears(base, mine, theirs).settings).toMatchObject({ paperMode: true, autoNumber: false });
  });

  it('the same words changed on both sides: those that hold the others, then the later ones; and it says so', () => {
    const { base, theirs } = setup();
    const at = (n: number) => `2026-01-01T00:00:0${n}.000Z`;
    const mine = { ...base, lessons: base.lessons.map((l) => (l.number === '23#1' ? { ...l, reflection: 'A beast.', title: 'Mine', updatedAt: at(2) } : l)) };
    Object.assign(lesson(theirs, '23#1'), { reflection: 'A beast. And a man.', title: 'Theirs', updatedAt: at(1) });
    const clashes: Clash[] = [];
    const merged = mergeYears(base, mine, theirs, 'later', (c) => clashes.push(c));
    expect(lesson(merged, '23#1')).toMatchObject({ reflection: 'A beast. And a man.', title: 'Mine' });
    expect(clashes).toEqual([{ kind: 'lessons', id: lesson(base, '23#1').id, field: 'title', kept: 'Mine', other: 'Theirs' }]);
    // The other device comes to the same end.
    expect(lesson(mergeYears(base, theirs, mine), '23#1')).toMatchObject({ reflection: 'A beast. And a man.', title: 'Mine' });
  });

  it('a new order here stays, with what came from there in its place', () => {
    const { base, theirs } = setup();
    const mine = { ...base, lessons: [...base.lessons].reverse() };
    theirs.lessons.splice(2, 0, createNewLesson('23#2b', { body: 'In between.' }));
    expect(mergeYears(base, mine, theirs).lessons.map((l) => l.number)).toEqual(['23#5', '23#4', '23#3', '23#2', '23#2b', '23#1']);
  });

  it('names of single quotes stay with the text they belong to, and in the lesson', () => {
    const { base, theirs } = setup();
    const { sourceIds: [hannibal, rumi, kabir, kierkegaard, blavatsky], body } = lesson(base, '23#2');
    // A quote is put in front here, and there the third one gets a second name.
    const mine = { ...base, lessons: base.lessons.map((l) => (l.number === '23#2' ? { ...l, body: `New. /\n${body}`, bodyAttributions: [[], [hannibal], [rumi], [kabir], [kierkegaard], [blavatsky]] } : l)) };
    const watts = base.sources.find((s) => s.name === 'Alan Watts')!.id;
    Object.assign(lesson(theirs, '23#2'), { bodyAttributions: [[hannibal], [rumi], [kabir, watts], [kierkegaard], [blavatsky]], sourceIds: [hannibal, rumi, kabir, watts, kierkegaard, blavatsky] });
    const merged = lesson(mergeYears(base, mine, theirs), '23#2');
    expect(merged.body).toBe(`New. /\n${body}`);
    expect(merged.bodyAttributions).toEqual([[], [hannibal], [rumi], [kabir], [kierkegaard], [blavatsky]]);
    expect(merged.sourceIds).toContain(watts);
  });

  it('nothing changed here: exactly theirs', () => {
    const { base, theirs } = setup();
    theirs.summary = 'Rewritten there.';
    const merged = mergeYears(base, base, theirs);
    expect(sameContent(merged, theirs)).toBe(true);
  });
});

describe('mergeYears for Undo', () => {
  const change = (y: CommonplaceYear, number: string, patch: object): CommonplaceYear => ({ ...y, lessons: y.lessons.map((l) => (l.number === number ? { ...l, ...patch } : l)) });
  const undo = (before: CommonplaceYear, after: CommonplaceYear, now: CommonplaceYear) => mergeYears(after, before, now, 'now');

  it('takes a name back and leaves those that came later', () => {
    const before = createSampleYear();
    const [path, ego, method] = before.themes.map((t) => t.id);
    const after = change(before, '23#1', { themeIds: [path] });
    const now = change(after, '23#1', { themeIds: [path, ego, method] });
    expect(lesson(undo(before, after, now), '23#1').themeIds).toEqual([ego, method]);
  });

  it('leaves words that were changed again', () => {
    const before = createSampleYear();
    const after = change(before, '23#1', { reflection: 'Mine.', important: true });
    const now = change(after, '23#1', { reflection: 'Mine. And from the phone.' });
    expect(lesson(undo(before, after, now), '23#1')).toMatchObject({ reflection: 'Mine. And from the phone.', important: false });
  });

  it('brings the old order back, with what came since', () => {
    const before = createSampleYear();
    const after = { ...before, lessons: [...before.lessons].reverse().map((l, i) => ({ ...l, number: `23#${i + 1}` })) };
    const now = change({ ...after, lessons: [...after.lessons, createNewLesson('23#6', { body: 'New.' })] }, '23#2', { important: false });
    expect(undo(before, after, now).lessons.map((l) => [l.number, l.body])).toEqual([...before.lessons.map((l) => [l.number, l.body]), ['23#6', 'New.']]);
  });

  it('lessons that were added go, unless words were written on them since', () => {
    const before = createSampleYear();
    const after = { ...before, lessons: [...before.lessons, createNewLesson('23#6', { body: 'Six.' }), createNewLesson('23#7', { body: 'Seven.' })] };
    const now = change(change(after, '23#6', { important: true }), '23#7', { body: 'Seven, corrected.' });
    expect(undo(before, after, now).lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#7']);
  });
});
