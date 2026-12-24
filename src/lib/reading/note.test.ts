import { describe, expect, it } from 'vitest';
import { createEmptyYear, createSampleYear } from '../data';
import { serializeMarkdown } from '../markdown';
import { makePlan } from '../plan';
import { readLessons } from './index';

describe('a piece of a saved note on the page', () => {
  const PIECE = 'A word before.\n\n@lesson: 26#1\n  @sources: Rumi\n  @body:\n    One.\n\nCall the printer.\n\n@lesson: 26#2\n  @mood: quiet\n  @body:\n    Two.\n';

  it('is read by its fields; what stands around it is read like any page, and a field that nobody knows is left out', () => {
    const r = readLessons(PIECE, { year: 2026 });
    expect(r.lessons.map((l) => [l.number, l.body, l.who])).toEqual([[undefined, 'A word before.', undefined], ['26#1', 'One.', ['Rumi']], [undefined, 'Call the printer.', undefined], ['26#2', 'Two.', undefined]]);
    expect(r.leftOut.map((l) => [l.n, l.s.trim()])).toEqual([[10, '@mood: quiet']]);
  });

  it('a whole year with a line below it: the line is one more lesson, to be seen before it goes in', () => {
    const plan = makePlan(`${serializeMarkdown(createSampleYear(2023))}\nCall the printer.\n`, createEmptyYear(2026));
    expect(plan.whole).toMatchObject({ taken: true, left: [] });
    expect(plan.whole?.year).not.toHaveProperty('homeless');
    expect(plan.items.map((i) => i.read.body).at(-1)).toBe('Call the printer.');
  });
});
