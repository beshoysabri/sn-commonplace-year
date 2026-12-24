import { describe, expect, it } from 'vitest';
import { createEmptyYear, createSampleYear } from '../data';
import { serializeMarkdown } from '../markdown';
import { makePlan } from '../plan';
import { readLessons } from './index';

describe('a piece of a saved note on the page', () => {
  const PIECE = 'A word before.\n\n@lesson: 26#1\n  @sources: Rumi\n  @body:\n    One.\n\nCall the printer.\n\n@lesson: 26#2\n  @mood: quiet\n  @body:\n    Two.\n';

  it('is read by its fields, and what belongs to none of them is left out, not dropped', () => {
    const r = readLessons(PIECE, { year: 2026 });
    expect(r.lessons.map((l) => [l.number, l.body, l.who])).toEqual([['26#1', 'One.', ['Rumi']], ['26#2', 'Two.', undefined]]);
    expect(r.leftOut.map((l) => [l.n, l.s.trim()])).toEqual([[0, 'A word before.'], [7, 'Call the printer.'], [10, '@mood: quiet']]);
  });

  it('the same for a whole one', () => {
    const note = `${serializeMarkdown(createSampleYear(2023))}\nCall the printer.\n`;
    expect(readLessons(note, { year: 2026 }).leftOut.map((l) => l.s)).toEqual(['Call the printer.']);
    const { whole } = makePlan(note, createEmptyYear(2026));
    expect(whole?.taken).toBe(true);
    expect(whole?.left).toEqual([]);
    expect(whole?.year).not.toHaveProperty('homeless');
  });
});
