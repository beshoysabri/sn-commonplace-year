import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createSampleYear } from '../data';
import { splitSynthesis } from '../fragments';
import { markdownText } from '../export-md';
import { applyPlan, makePlan, NO_CHOICES, sayTally, tally } from '../plan';
import { demoYear } from '../../sample/demo';
import { seeded } from '../../test/random';
import { randomYear } from '../../test/randomYear';
import type { CommonplaceYear } from '../../types/commonplace';
import { lessonOf, readLessons, type ReadLesson } from './index';

const file = (y: CommonplaceYear) => markdownText(y, { scope: 'all', variant: 'readable' });
/** Everything the file says of a lesson; links and sharing it does not. */
const said = (l: ReadLesson) => {
  const lined = (s?: string) => s?.split('\n').map((x) => x.trimEnd()).join('\n').trim() || undefined;
  const names = l.whoByQuote?.some((s) => s.length > 0) ? { by: l.whoByQuote, also: l.also } : { who: [...(l.who ?? []), ...(l.also ?? [])] };
  return { number: l.number, title: l.title, star: !!l.important, body: splitSynthesis(l.body).map(lined), ...names, themes: l.themes, from: l.from?.map((w) => [w.title, w.author]), date: l.date, reflection: lined(l.reflection), original: lined(l.original), language: l.original ? l.language : undefined };
};

describe('our own Markdown file', () => {
  it('comes back as the same lessons, whatever is in them', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const y = randomYear(seeded(seed));
      const read = readLessons(file(y), { year: 2024 });
      expect(read.lessons.map(said), `seed ${seed}`).toEqual(y.lessons.map((l) => said(lessonOf(y, l.id))));
      expect(read.leftOut.map((l) => l.s.trim()).join('\n'), `seed ${seed}: the letter`).toBe((y.summary ?? '').split('\n').map((s) => s.trim()).filter(Boolean).map((s) => (/^\\*#{1,6}\s/.test(s) ? `\\${s}` : s)).join('\n'));
    }
  });

  it('pasted into its own note it changes nothing, into an empty one it brings everything', () => {
    for (const y of [demoYear(), createSampleYear(2023)]) {
      expect(sayTally(tally(makePlan(file(y), y), NO_CHOICES))).toBe('Nothing to add');
      const empty = createEmptyYear(y.year);
      const { data } = applyPlan(empty, makePlan(file(y), empty));
      expect(data.lessons.map((l) => said(lessonOf(data, l.id)))).toEqual(y.lessons.map((l) => said(lessonOf(y, l.id))));
    }
  });

  it('a word changed in it, a lesson written into it and one taken out are what changes', () => {
    const y = demoYear();
    const text = file(y).replace('Make haste slowly.', 'Make haste, slowly.').replace(/## 26#04[^]*?\n---\n/, '') + '## 26#29 · New\n\n> Something new.\n\n— *My mother*\n';
    const plan = makePlan(text, y);
    expect(sayTally(tally(plan, NO_CHOICES))).toBe('Add 1 and change 1');
    expect(plan.items.filter((i) => i.kind !== 'same').map((i) => [i.number, i.kind])).toEqual([['26#25', 'changed'], ['26#29', 'new']]);
  });

  it('a line that says nothing in it is left out, not lost', () => {
    const y = createEmptyYear(2026);
    y.lessons.push(createNewLesson('26#1', { body: 'One.' }));
    expect(readLessons(file(y).replace('> One.', '> One.\n\nCall the printer.'), { year: 2026 })).toMatchObject({ lessons: [{ body: 'One.' }], leftOut: [{ s: 'Call the printer.' }] });
  });
});
