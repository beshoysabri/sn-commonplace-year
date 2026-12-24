import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { startPage } from './whole-page';
import { foldPage, unfoldPage, untouched, yearPage } from './year-page';
import { demoYear } from '../sample/demo';
import { randomYear } from '../test/randomYear';
import { seeded } from '../test/random';
import type { CommonplaceYear, Draft } from '../types/commonplace';

const page = (y: CommonplaceYear, text: string): Draft => ({ ...startPage(y), text });
const folded = (y: CommonplaceYear, text: string) => foldPage(page(y, text), y).text;

describe('the page as the note keeps it', () => {
  it('says of lessons he left alone only that they stand there', () => {
    const y = createSampleYear(2023);
    const { text } = yearPage(y);
    expect(folded(y, text)).toBe('// = 23#1 … 23#5');
    expect(folded(y, `${text}\n\n23#6\nA new one.`)).toBe('// = 23#1 … 23#5\n\n23#6\nA new one.');
    const changed = text.replace('23#3 ★', '23#3 No star');
    expect(folded(y, changed)).toMatch(/^\/\/ = 23#1 … 23#2\n\n23#3 No star\n[\s\S]+\n\n\/\/ = 23#4 … 23#5$/);
    // One lesson by itself, and two that do not stand in the order of the book.
    const [first, second] = [...yearPage(y).texts.values()];
    expect(folded(y, `${second}\n\n${first}`)).toBe('// = 23#2\n\n// = 23#1');
  });

  it('comes back from the note as it was, with lines of his that look like ours', () => {
    const y = demoYear();
    const { text } = yearPage(y);
    for (const mine of ['// = 26#1 … 26#3', '//  = nothing', '//= close', '// a note', '\\// = 26#1', '26#1', '']) {
      const whole = page(y, `${text}\n\n${mine}\n\nSomething.\n`);
      expect(unfoldPage(foldPage(whole, y), y)).toEqual(whole);
    }
    expect(folded(y, `${text}\n\n// = 26#1 … 26#3`)).toBe('// = 26#01 … 26#28\n\n//  = 26#1 … 26#3');
  });

  it('comes back whatever the year holds and whatever he did to the page', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = seeded(seed);
      const y = randomYear(r);
      const lines = yearPage(y).text.split('\n');
      for (let k = r.int(6); k > 0; k--) {
        const at = r.int(lines.length + 1);
        const what = r.int(5);
        if (what === 0) lines.splice(at, 1 + r.int(4));
        else if (what === 1) lines.splice(at, 0, 'A line of his own.');
        else if (what === 2) lines.splice(at, 0, '', '// = 26#1 … 26#4', '');
        else if (what === 3) lines.splice(at, 0, '');
        else lines[at] = `${lines[at] ?? ''} `;
      }
      const whole = page(y, lines.join('\n'));
      const kept = foldPage(whole, y);
      expect(unfoldPage(kept, y)).toEqual(whole);
      // The note says the same with it, and has room for hardly more.
      if (!whole.text.trim()) continue;
      const note = parseMarkdown(serializeMarkdown({ ...y, draft: kept }));
      expect(unfoldPage(note.draft!, note)).toEqual(whole);
    }
  });

  it('shows the lessons as the book has them when it is opened again', () => {
    const y = createSampleYear(2023);
    const kept = foldPage(page(y, `${yearPage(y).text}\n\n23#6\nA new one.`), y);
    const later = { ...y, lessons: y.lessons.filter((l) => l.number !== '23#4').map((l) => (l.number === '23#2' ? { ...l, title: 'Changed elsewhere' } : l)) };
    const back = unfoldPage(kept, later).text;
    expect(back).toBe(`${yearPage(later).text}\n\n23#6\nA new one.`);
    expect(back).toContain('Changed elsewhere');
  });

  it('a line that names lessons the page does not know stays what it is', () => {
    const y = createSampleYear(2023);
    expect(unfoldPage({ text: '// = 99#1 … 99#3\n\nMine.', loaded: ['23#1'], whole: true }, y).text).toBe('// = 99#1 … 99#3\n\nMine.');
    expect(unfoldPage({ text: '// = 23#5 … 23#1', loaded: ['23#1', '23#5'], whole: true }, y).text).toBe('// = 23#5 … 23#1');
  });

  it('two lessons with one number are written down', () => {
    const y = createSampleYear(2023);
    const twice = { ...y, lessons: y.lessons.map((l) => (l.number === '23#4' ? { ...l, number: '23#3' } : l)) };
    const whole = page(twice, yearPage(twice).text);
    expect(unfoldPage(foldPage(whole, twice), twice)).toEqual(whole);
  });
});

describe('what stands on a page as the book has it', () => {
  it('is not taken for another lesson, nor when something goes on below it', () => {
    const y = createSampleYear(2023);
    const { texts, text } = yearPage(y);
    expect(untouched(text.split('\n'), texts)).toHaveLength(5);
    const more = text.replace('\n\n23#2', ' And more.\n\n23#2');
    expect(untouched(more.split('\n'), texts).map((s) => y.lessons.findIndex((l) => l.id === s.id))).toEqual([1, 2, 3, 4]);
  });

  it('is written anew only where something changed', () => {
    const y = demoYear();
    const before = yearPage(y);
    expect(yearPage({ ...y, updatedAt: 'later' })).toBe(before);
    const after = yearPage({ ...y, sources: y.sources.map((s, i) => (i === 0 ? { ...s, name: 'Somebody Else' } : s)) });
    expect(after.text).toContain('Somebody Else');
    expect(after.text).toBe(yearPage(parseMarkdown(serializeMarkdown({ ...y, sources: y.sources.map((s, i) => (i === 0 ? { ...s, name: 'Somebody Else' } : s)) }))).text);
  });
});
