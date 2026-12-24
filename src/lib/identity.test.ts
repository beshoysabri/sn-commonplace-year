import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createSampleYear } from './data';
import { adoptIdentity, mergeYears, sameContent, settleNumbers } from './identity';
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
    const theirs = adoptIdentity(base, reload(base));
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

  it('nothing changed here: exactly theirs', () => {
    const { base, theirs } = setup();
    theirs.summary = 'Rewritten there.';
    const merged = mergeYears(base, base, theirs);
    expect(sameContent(merged, theirs)).toBe(true);
  });
});
