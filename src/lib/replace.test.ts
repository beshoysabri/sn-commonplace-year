import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { findHits, replaceHits } from './replace';

describe('find and replace', () => {
  it('lists every place with the words around it, and changes the ticked ones', () => {
    const y = createSampleYear();
    const o = { find: 'ego', put: 'self' };
    const hits = findHits(y, y.lessons, { ...o, wholeWord: true });
    expect(hits.map((h) => [h.label, h.times])).toEqual([['the name on 2 lessons', 1], ['23#4', 3]]);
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
