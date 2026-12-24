import { describe, expect, it } from 'vitest';
import { randomYear } from '../../test/randomYear';
import { seeded } from '../../test/random';
import { serializeMarkdown } from '../markdown';
import { lessonOf, readLessons } from './index';

const SAVED = '@lesson: 26#40\n  @important: yes\n  @sources: Kabir\n  @themes: path\n  @body:\n    A saved one.\n\n    With a second paragraph.\n\n@lesson: 26#41\n  @body:\n    Another.';
const read = (text: string) => readLessons(text, { year: 2026 });

describe('a piece of a saved note on the page', () => {
  it('is read as it was saved, and what stands above and below it is read too', () => {
    const r = read(`“Festina lente.” — Augustus\n\n${SAVED}\n\n“Know thyself.” — Pausanias\n\nReply before lunch.`);
    expect(r.lessons).toMatchObject([
      { body: '“Festina lente.”', who: ['Augustus'] },
      { number: '26#40', important: true, body: 'A saved one.\n\nWith a second paragraph.', who: ['Kabir'], themes: ['path'], lines: [2, 10] },
      { number: '26#41', body: 'Another.' },
      { body: '“Know thyself.”', who: ['Pausanias'] },
      { body: 'Reply before lunch.' },
    ]);
    expect(r).toMatchObject({ leftOut: [], split: 'numbers', splits: ['numbers', 'paragraphs'] });
  });

  it('a lesson typed right below it is another one', () => {
    expect(read(`${SAVED}\n26#42\nTyped below.`).lessons.map((l) => [l.number, l.body.split('\n')[0]])).toEqual([['26#40', 'A saved one.'], ['26#41', 'Another.'], ['26#42', 'Typed below.']]);
  });

  it('keeps its texts when copying took the spaces in front of its lines away', () => {
    const r = read(SAVED.split('\n').map((l) => l.trim()).join('\n'));
    expect(r.lessons).toMatchObject([{ number: '26#40', body: 'A saved one.\n\nWith a second paragraph.', who: ['Kabir'], themes: ['path'] }, { number: '26#41', body: 'Another.' }]);
  });

  it('people and themes above the lessons are listed', () => {
    const r = read(`@source: Kabir [kind:person]\n  @notes: A weaver.\n\n---\n\n${SAVED}`);
    expect(r.lessons).toHaveLength(2);
    expect(r.leftOut.map((l) => l.s.trim())).toEqual(['@source: Kabir [kind:person]', '@notes: A weaver.']);
  });

  it('and so are those between two lessons, with every line of theirs', () => {
    const r = read(`${SAVED}\n\n@source: Rumi [kind:person]\n  @notes: A poet,\n    from Balkh.\n\n@lesson: 26#42\n  @body:\n    A third.`);
    expect(r.lessons.map((l) => l.body)).toEqual(['A saved one.\n\nWith a second paragraph.', 'Another.', 'A third.']);
    expect(r.leftOut.map((l) => l.s.trim())).toEqual(['@source: Rumi [kind:person]', '@notes: A poet,', 'from Balkh.']);
  });

  it('a whole year brings its year and theme, and every lesson as it was', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const y = randomYear(seeded(seed));
      const r = readLessons(`${serializeMarkdown(y)}\n\nReply before lunch.`, { year: 2030 });
      expect([r.year, r.theme, r.leftOut]).toEqual([y.year, y.theme, []]);
      expect(r.lessons.slice(0, -1).map((l) => [l.number, l.title, l.body, l.reflection])).toEqual(y.lessons.map((l) => lessonOf(y, l.id)).map((l) => [l.number, l.title, l.body, l.reflection]));
      expect(r.lessons.at(-1)!.body).toBe('Reply before lunch.');
    }
  });
});
