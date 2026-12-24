import { describe, expect, it } from 'vitest';
import { readChoices, writeChoices } from './choices';
import { createEmptyYear, createNewLesson } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import type { PageChoices } from '../types/commonplace';

const CHOICES: PageChoices = {
  as: { '26#30~this one is private leave it out': 'skip', '~الصبر مفتاح الفرج#1': 'new', '~x': 'that' },
  ticks: { '26#23~answer the message|who': false },
  remove: ['some-id'],
  names: { 'sources|goethe': 'Johann Wolfgang von Goethe', 'sources|ed smith': '"Ed" Smith, Jr. [the elder] \\ x', 'sources|gibran': '' },
  split: 'lines',
  keepNumbers: true,
};

describe('what was decided about an unfinished page', () => {
  it('is kept in the note as one line, and comes back', () => {
    const y = createEmptyYear(2026);
    y.lessons.push(createNewLesson('26#1', { body: 'One.' }));
    y.draft = { text: 'Half a thought\n\n---\n@year: 1999', loaded: ['26#1'], since: '2026-03-01T10:00:00.000Z', choices: CHOICES };
    const saved = serializeMarkdown(y);
    expect(saved.split('\n').filter((l) => l.startsWith('@choices:'))).toHaveLength(1);
    const back = parseMarkdown(saved);
    // Deletions are asked for again.
    expect(back.draft).toEqual({ ...y.draft, choices: { ...CHOICES, remove: [] } });
    expect(back).toMatchObject({ year: 2026, lessons: [{ number: '26#1' }] });
    expect(parseMarkdown(serializeMarkdown(back)).draft).toEqual(back.draft);
  });

  it('leaves no trace when there is nothing to keep, or no page', () => {
    expect(writeChoices(undefined)).toBeNull();
    expect(writeChoices({ as: {}, ticks: {}, remove: ['x'], names: {} })).toBeNull();
    expect(serializeMarkdown({ ...createEmptyYear(2026), draft: { text: ' ', choices: CHOICES } })).not.toContain('@choices');
    expect(serializeMarkdown({ ...createEmptyYear(2026), draft: { text: 'A page' } })).not.toContain('@choices');
  });

  it('takes a line that was changed by hand for what it is worth', () => {
    expect(readChoices(['@choices: {"as":'])).toEqual({});
    expect(readChoices(['@choices: null'])).toEqual({});
    expect(readChoices(['@choices: {"as":{"a":"burn","b":"skip"},"ticks":3,"names":{"x":4}}'])).toEqual({ choices: { as: { b: 'skip' }, ticks: {}, remove: [], names: {} } });
  });
});
