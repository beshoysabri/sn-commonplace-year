import { describe, expect, it } from 'vitest';
import { createNewLesson, createSampleYear } from './data';
import { adoptIdentity, mergeYears, sameContent } from './identity';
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

describe('mergeYears', () => {
  const setup = () => {
    const base = createSampleYear();
    return { base, theirs: adoptIdentity(base, reload(base)) };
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

  it('nothing changed here: exactly theirs', () => {
    const { base, theirs } = setup();
    theirs.summary = 'Rewritten there.';
    const merged = mergeYears(base, base, theirs);
    expect(sameContent(merged, theirs)).toBe(true);
  });
});
