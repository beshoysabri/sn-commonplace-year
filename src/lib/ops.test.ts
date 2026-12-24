import { describe, expect, it } from 'vitest';
import { createNewLesson, createSampleYear } from './data';
import {
  ensureNamed,
  insertByNumber,
  mergeEntities,
  removeEntity,
  removeLessons,
  renumber,
  setField,
  setImportant,
  setLink,
  tidyNames,
  withBody,
} from './ops';
import type { CommonplaceYear, Lesson } from '../types/commonplace';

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

  it('deletes a person everywhere', () => {
    const y = createSampleYear();
    const rumi = id(y, 'Rumi');
    const next = removeEntity(y, 'sources', rumi);
    expect(JSON.stringify(next)).not.toContain(rumi);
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

  it('names for the whole lesson stay when the text changes', () => {
    const l3 = lesson(y, '23#3');
    expect(names(y, withBody(l3, 'Short. /\nTwo.').sourceIds)).toEqual(['Carl Jung']);
  });
});
