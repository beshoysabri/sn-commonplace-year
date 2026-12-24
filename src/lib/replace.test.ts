import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { findHits, replaceHits } from './replace';
import { cellText, setCell } from './table';
import type { CommonplaceYear } from '../types/commonplace';

describe('find and replace', () => {
  it('lists every place with the words around it, and changes the ticked ones', () => {
    const y = createSampleYear();
    const o = { find: 'ego', put: 'self' };
    const hits = findHits(y, y.lessons, { ...o, wholeWord: true });
    expect(hits.map((h) => [h.label, h.times])).toEqual([['the theme on 2 lessons', 1], ['23#4', 3]]);
    const next = replaceHits(y, hits.slice(1), { ...o, wholeWord: true });
    expect(next.lessons[3].body).toBe('The biggest self trip going is getting rid of your self, and of course the joke of it all is that your self does not exist.');
    expect(next.themes.some((t) => t.name === 'ego')).toBe(true);
    expect(next.lessons[0]).toBe(y.lessons[0]);
  });

  it('corrects a name once, for all its lessons, and keeps its page', () => {
    const y = createSampleYear();
    const watts = y.sources.find((s) => s.name === 'Alan Watts')!;
    const o = { find: 'Alan Watts', put: 'Alan W. Watts' };
    const next = replaceHits(y, findHits(y, y.lessons, o), o);
    expect(next.sources.find((s) => s.id === watts.id)).toMatchObject({ name: 'Alan W. Watts', lifeYears: '1915–1973' });
  });

  it('treats what is typed as words, not as a pattern, and any quotation mark alike', () => {
    const y = createSampleYear();
    expect(findHits(y, y.lessons, { find: '.*', put: '' })).toEqual([]);
    expect(findHits(y, y.lessons, { find: 'you’re sad', put: '' })).toHaveLength(1);
    const o = { find: 'something', put: '$& $1' };
    expect(replaceHits(y, findHits(y, y.lessons, o), o).lessons[4].body).toBe('"When you\'re sad, learn $& $1."');
  });
});

describe('a name that becomes one that is there', () => {
  const people = (y: CommonplaceYear) => y.sources.map((s) => s.name).filter((n) => /Jung|Watts/.test(n));
  /** Carl Jung on 23#3, and "Jung" on 23#1 and 23#5. */
  const two = () => {
    let y = createSampleYear();
    for (const n of [0, 4]) y = setCell(y, y.lessons[n].id, 'who', 'Jung').data;
    return y;
  };

  it('is one with it: one entry, on all their lessons, and the details stay', () => {
    const y = two();
    const o = { find: 'Jung', put: 'Carl Jung' };
    const hits = findHits(y, y.lessons, o);
    // "Carl Jung" is not offered: it would read "Carl Carl Jung".
    expect(hits.map((h) => [h.label, h.note])).toEqual([['the name on 2 lessons', 'Becomes one with Carl Jung, who is here already.']]);
    const next = replaceHits(y, hits, o);
    expect(people(next)).toEqual(['Carl Jung', 'Alan Watts']);
    const jung = next.sources.find((s) => s.name === 'Carl Jung')!;
    expect(jung.lifeYears).toBe('1875–1961');
    expect(next.lessons.filter((l) => l.sourceIds.includes(jung.id)).map((l) => l.number)).toEqual(['23#1', '23#3', '23#5']);
  });

  it('as a theme does not stand twice on a lesson that had both', () => {
    const y = createSampleYear();
    const o = { find: 'method', put: 'ego', wholeWord: true };
    const next = replaceHits(y, findHits(y, y.lessons, o).filter((h) => 'kind' in h.where), o);
    expect(next.themes.map((t) => t.name)).toEqual(['path', 'ego']);
    expect(cellText(next, next.lessons[2], 'themes')).toBe('ego');
  });

  it('says on how many lessons of the year it stands when only some are shown', () => {
    const y = two();
    const hits = findHits(y, [y.lessons[0]], { find: 'Jung', put: 'C. G. Jung' });
    expect(hits.map((h) => h.label)).toEqual(['the name on 2 lessons of the year, 1 of them shown']);
  });

  it('can’t be emptied, and is not counted when it is not changed', () => {
    const y = createSampleYear();
    const [hit] = findHits(y, y.lessons, { find: 'Merlin', put: '' });
    expect(hit.blocked).toBe('A name can’t be empty.');
    expect(replaceHits(y, [hit], { find: 'Merlin', put: '' })).toBe(y);
  });
});

it('finds words in the original, and leaves what reads right already', () => {
  const y = createSampleYear();
  const o = { find: 'viam', put: 'VIAM' };
  expect(findHits(y, y.lessons, { find: 'viam', put: 'vitam' }).map((h) => h.label)).toEqual(['23#2, original']);
  expect(findHits(y, y.lessons, o)).toEqual([]);
  // Capitals alone can be changed.
  expect(findHits(y, y.lessons, { find: 'merlin', put: 'MERLIN' })).toHaveLength(1);
  const walk = { find: 'walking', put: 'walking on' };
  const once = replaceHits(y, findHits(y, y.lessons, walk), walk);
  expect(once.lessons[1].body).toContain('keeps on walking on, everything');
  expect(findHits(once, once.lessons, walk)).toEqual([]);
});
