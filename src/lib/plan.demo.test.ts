/**
 * The plan against a year as he keeps one: what a pasted list, or a page of
 * lessons brought in to be edited, does to it. Every case here once lost or
 * changed something unseen.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyYear } from './data';
import { lessonToText } from './lesson-text';
import { serializeMarkdown } from './markdown';
import { numberKey } from './numbering';
import { applyPlan, isTicked, makePlan, NO_CHOICES, outcome, planReading, sayChecks, tickKey, toCheck } from './plan';
import { lessonOf, type ReadLesson, type Reading } from './reading';
import { demoYear } from '../sample/demo';
import { randomYear } from '../test/randomYear';
import { seeded, type Random } from '../test/random';
import { after, bring, button, choose, lesson, listed, says, textOf, update } from '../test/years';
import type { CommonplaceYear, Lesson } from '../types/commonplace';

let y: CommonplaceYear;
beforeEach(() => {
  y = demoYear();
});

const with1 = (text: string, year = y) => after(year, text);

describe('another sentence is another lesson', () => {
  it('a motto with the same small words and a number of its own', () => {
    const book = with1('The obstacle is the way.\n— Ryan Holiday\nThemes: courage\nReflection: My motto since the strike.');
    const p = makePlan('26#40\nThe way is the goal.\n— Zen proverb', book);
    expect(p.items[0]).toMatchObject({ kind: 'new', number: '26#40', like: null, notes: [] });
    const { data } = applyPlan(book, p);
    expect(says(data, '26#29')).toMatchObject({ body: 'The obstacle is the way.', who: ['Ryan Holiday'], reflection: 'My motto since the strike.' });
    expect(says(data, '26#40').themes).toBeUndefined();
  });

  it('a second list that starts again at 1 overwrites nothing', () => {
    const empty = createEmptyYear(2026);
    const book = with1('#1\nBe kind to the one who is rude to you.\n#2\nCall your mother on Sundays.\n#3\nIt is not the end of the world.', empty);
    const p = makePlan('#1\nBe the one who is on time.\n#2\nThe best way to learn is to teach.\n#3\nIt is not the critic who counts.', book);
    expect(p.items.map((i) => [i.kind, i.number])).toEqual([['new', '26#4'], ['new', '26#5'], ['new', '26#6']]);
    const { data } = applyPlan(book, p);
    expect(data.lessons.map((l) => l.body).slice(0, 3)).toEqual(book.lessons.map((l) => l.body));
    // Said once for the list, not on every card.
    expect(p).toMatchObject({ ownCount: true });
    expect(p.items.flatMap((i) => i.notes)).toEqual([]);
    expect(toCheck(p, NO_CHOICES)).toEqual([]);
    expect(makePlan('26#2\nThe best way to learn is to teach.', book)).toMatchObject({ ownCount: false, items: [{ notes: ['26#2 is another lesson in the book'] }] });
  });

  it('one word of meaning exchanged: new, with the old one offered instead', () => {
    const book = with1('Never go to bed angry with your wife.\nThemes: love');
    const text = 'Never go to bed angry with your son.';
    const p = makePlan(text, book);
    const [item] = p.items;
    expect(item).toMatchObject({ kind: 'new', number: '26#30', like: { number: '26#29' } });
    expect(sayChecks(toCheck(p, NO_CHOICES))).toBe('1 to check');
    // "Change that one instead", and back.
    const that = choose({ as: { [item.key]: 'that' } });
    const q = makePlan(text, book, [], that);
    expect(q.items[0]).toMatchObject({ kind: 'changed', number: '26#29', like: null, key: item.key });
    expect(toCheck(q, that)).toEqual([]);
    const { data } = applyPlan(book, q, that);
    expect(says(data, '26#29')).toMatchObject({ body: text, themes: ['love'] });
    expect(data.lessons).toHaveLength(29);
  });

  it('two lessons much like one: only one of them can take its place', () => {
    const text = '26#23\nAnswer the letter they have been hiding.\n\nAnswer the message you were avoiding, then open one.';
    const p = makePlan(text, y);
    const both = choose({ as: Object.fromEntries(p.items.map((i) => [i.key, 'that' as const])) });
    const q = makePlan(text, y, [], both);
    expect(q.items.filter((i) => i.lesson?.number === '26#23').length).toBeLessThan(2);
  });
});

describe('a correction finds its lesson', () => {
  it('without a number, and shows only the words that differ', () => {
    const p = makePlan('Our life is frittered away by details.\n— Henry David Thoreau', y);
    expect(listed(p)).toEqual([['body', 'Our life is frittered away by detail.', 'Our life is frittered away by details.', true]]);
  });

  it('the same words, with quotation marks around them or without, are the same text', () => {
    const p = makePlan('- "The unexamined life is not worth living." - Socrates\n- “Work is love made visible.” — Kahlil Gibran\n- "Man errs as long as he strives." - Johann Wolfgang von Goethe', y);
    expect(p.items.map((i) => i.kind)).toEqual(['same', 'same', 'same']);
    expect(button(p)).toBe('Nothing to add');
    const own = makePlan(textOf(y, '26#18').replace('Work is love made visible.', '“Work is love made visible.”'), y, bring(y, '26#18'));
    // In a lesson he brought in himself, the marks are what he changed.
    expect(listed(own)).toEqual([['body', 'Work is love made visible.', '“Work is love made visible.”', true]]);
  });

  it('a list that has only a part of a text takes nothing away by itself', () => {
    const p = makePlan('26#07\nSimplicity, simplicity, simplicity! I say, let your affairs be as two or three.', y);
    expect(p.items[0].changes).toMatchObject([{ field: 'body', on: false, why: 'Shorter than the lesson' }]);
    expect(button(p)).toBe('Nothing to add');
    const own = makePlan(textOf(y, '26#07').replace(', and not a hundred or a thousand', ''), y, bring(y, '26#07'));
    expect(own.items[0].changes).toMatchObject([{ field: 'body', on: true }]);
  });

  it('says which words it could not use, also where nothing else changes', () => {
    const p = makePlan('26#28\nLeave the last word on the table. Someone hungrier will take it.\nDate: 31 Apr', y);
    expect(p.items[0]).toMatchObject({ kind: 'same', notes: ['“31 Apr” is not a date'] });
    expect(toCheck(p, NO_CHOICES)).toHaveLength(1);
  });
});

describe('three things are compared: what was brought, the page, the book', () => {
  const kindly = 'Answer the message you have been avoiding before you open a new one, and answer it kindly.';

  it('a page he did not touch asks for nothing, whatever happened to the lesson', () => {
    const now = update(y, '26#23', { body: kindly, reflection: 'From the phone.' });
    const p = makePlan(textOf(y, '26#23'), now, bring(y, '26#23'));
    expect(p.items[0]).toMatchObject({ kind: 'same', changes: [], notes: [] });
  });

  it('changed on both sides: the book’s words are shown, and nothing is ticked', () => {
    const now = update(y, '26#23', { body: kindly });
    const page = textOf(y, '26#23').replace('the message', 'the letter');
    const p = makePlan(page, now, bring(y, '26#23'));
    expect(p.items[0].changes).toEqual([
      { field: 'body', before: kindly, after: 'Answer the letter you have been avoiding before you open a new one.', on: false, why: 'The book has changed since' },
    ]);
    expect(p.items[0].notes).toEqual(['Both the page and the book were changed']);
    expect(applyPlan(now, p).data).toBe(now);
    const ticked = choose({ ticks: { [tickKey(p.items[0], 'body')]: true } });
    expect(says(applyPlan(now, makePlan(page, now, bring(y, '26#23'), ticked), ticked).data, '26#23').body).toMatch(/^Answer the letter/);
  });

  it('changed in different places: his is offered, the other stays as it is', () => {
    const now = update(y, '26#23', { body: kindly });
    const p = makePlan(`${textOf(y, '26#23')}\nThemes: work`, now, bring(y, '26#23'));
    expect(listed(p)).toEqual([['themes', '', 'work', true]]);
    expect(says(applyPlan(now, p).data, '26#23')).toMatchObject({ body: kindly, themes: ['work'] });
  });

  it('a number changed in the Table is not given back', () => {
    const now = update(y, '26#28', { number: '26#40' });
    const p = makePlan(textOf(y, '26#28'), now, bring(y, '26#28'));
    expect(p.items[0]).toMatchObject({ kind: 'same', number: '26#40', changes: [] });
    expect(p.gone).toEqual([]);
    const both = makePlan(textOf(y, '26#28').replace('26#28', '26#50'), now, bring(y, '26#28'));
    expect(both.items[0].changes).toMatchObject([{ field: 'number', before: '26#40', after: '26#50', on: false }]);
  });

  it('what he wrote is there already: nothing to do', () => {
    const now = update(y, '26#23', { body: 'Answer the letter you have been avoiding before you open a new one.' });
    const p = makePlan(textOf(y, '26#23').replace('the message', 'the letter'), now, bring(y, '26#23'));
    expect(p.items[0]).toMatchObject({ kind: 'same', changes: [] });
  });
});

describe('a name that stands on the page stays with the lesson', () => {
  const edit = (f: (t: string) => string) => {
    const p = makePlan(f(textOf(y, '26#05')), y, bring(y, '26#05'));
    return { p, after: applyPlan(y, p).data };
  };
  const people = (year: CommonplaceYear) => year.sources.map((s) => s.name).filter((n) => /Aurel|Nietz/.test(n));

  it('when two quotes become one text', () => {
    const { p, after } = edit((t) => t.replace(' /\n', '\n'));
    expect(p.items[0].changes.map((c) => [c.field, c.on])).toEqual([['body', true], ['who', true]]);
    expect(says(after, '26#05').who).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche']);
    expect(people(after)).toHaveLength(2);
  });

  it('when a quote is taken out and its name is left', () => {
    const { after } = edit((t) => t.replace(' /\n“What does not kill me makes me stronger.”', ''));
    expect(says(after, '26#05').who).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche']);
  });

  it('when another text takes the place of both', () => {
    const { p } = edit((t) => t.replace(/“That[\s\S]*stronger\.”/, 'Both of them took the hard road and said so.'));
    const text = { [tickKey(p.items[0], 'body')]: true };
    expect(says(applyPlan(y, p, choose({ ticks: text })).data, '26#05')).toMatchObject({ body: 'Both of them took the hard road and said so.', who: ['Marcus Aurelius', 'Friedrich Nietzsche'] });
    // Unticked, the names stay just as well.
    const no = choose({ ticks: { ...text, [tickKey(p.items[0], 'who')]: false } });
    expect(says(applyPlan(y, p, no).data, '26#05').who).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche']);
  });

  it('when the quotes change places on the page, and the names don’t', () => {
    const { after } = edit((t) => t.replace(/(“That.*”) \/\n(“What.*”)/, '$2 /\n$1'));
    expect(says(after, '26#05')).toMatchObject({ body: expect.stringMatching(/^“What/), whoByQuote: [['Marcus Aurelius'], ['Friedrich Nietzsche']] });
  });

  it('one word more in a quote leaves the names as they are, in their order', () => {
    const l = lesson(y, '26#05');
    const book = update(y, '26#05', { sourceIds: [...l.sourceIds].reverse() });
    const text = textOf(book, '26#05').replace('makes me stronger', 'makes me much stronger');
    const p = makePlan(text, book, bring(book, '26#05'));
    expect(listed(p).map((c) => c[0])).toEqual(['body']);
    const next = lesson(applyPlan(book, p).data, '26#05');
    expect([next.sourceIds, next.bodyAttributions]).toEqual([[...l.sourceIds].reverse(), l.bodyAttributions]);
  });

  it('names given to their quotes are a change', () => {
    const book = with1('26#29\n“Festina lente.” /\n“Simplify, simplify.”\n— Augustus; Henry David Thoreau');
    const p = makePlan(textOf(book, '26#29').replace('Augustus; Henry', 'Augustus / Henry'), book, bring(book, '26#29'));
    expect(listed(p)).toEqual([['who', 'Augustus; Henry David Thoreau', 'Augustus / Henry David Thoreau', true]]);
    expect(says(applyPlan(book, p).data, '26#29').whoByQuote).toEqual([['Augustus'], ['Henry David Thoreau']]);
  });

  it('names taken back from their quotes, for the lesson as a whole, are one too', () => {
    const { p, after } = edit((t) => t.replace('Aurelius / Fr', 'Aurelius; Fr'));
    expect(listed(p)).toEqual([['who', 'Marcus Aurelius / Friedrich Nietzsche', 'Marcus Aurelius; Friedrich Nietzsche', true]]);
    expect(says(after, '26#05').whoByQuote).toBeUndefined();
  });

  it('a pasted list that names the same people without dividing them changes nothing', () => {
    const p = makePlan('26#05\n“That which is an obstacle on the road helps us on this road.” / “What does not kill me makes me stronger.”\n— Marcus Aurelius; Friedrich Nietzsche', y);
    expect(p.items[0].kind).toBe('same');
  });

  it('nobody is lost from a lesson that names somebody besides its quotes', () => {
    const book = with1('26#29\n“One.” /\n“Two.”\n— Seneca / Augustus\nAlso: Epictetus');
    const pasted = makePlan('26#29\n“One.” /\n“Two, now.”\n— Seneca / Augustus', book);
    expect(listed(pasted).map((c) => c[0])).toEqual(['body']);
    expect(says(applyPlan(book, pasted).data, '26#29')).toMatchObject({ whoByQuote: [['Seneca'], ['Augustus']], also: ['Epictetus'] });
    const own = makePlan(textOf(book, '26#29').replace('\nAlso: Epictetus', ''), book, bring(book, '26#29'));
    expect(own.items[0].changes).toMatchObject([{ field: 'also', before: 'Epictetus', after: '', on: false, why: 'No longer on the page' }]);
  });
});

/** A reading as the reader will give it for a number without a text. */
const reading = (...lessons: Array<Partial<ReadLesson>>): Reading => ({
  lessons: lessons.map((l, i) => ({ body: '', emptied: [], guessed: [], checks: [], lines: [i, i], ...l })),
  leftOut: [],
  split: 'numbers',
  splits: ['numbers'],
});

describe('a number without a text is that lesson, with these fields only', () => {
  const text = '26#04 a\n26#10 b\n26#17 c\n26#77 d';

  it('fills in what is given', () => {
    const p = planReading(
      reading({ number: '26#04', themes: ['morning'] }, { number: '26#10', themes: ['reason', 'love'] }, { number: '26#17', who: ['my father'], date: '2026-05-07' }),
      text,
      y,
    );
    expect(p.items.map((i) => [i.number, i.kind, ...i.changes.map((c) => `${c.field}: ${c.before} → ${c.after}${c.on ? '' : ' (off)'}`)])).toEqual([
      ['26#04', 'changed', 'themes:  → morning'],
      ['26#10', 'changed', 'themes:  → reason, love'],
      ['26#17', 'changed', 'who:  → my father', 'date: 6 May → 7 May'],
    ]);
    const { data, added } = applyPlan(y, p);
    expect(added).toEqual([]);
    expect(says(data, '26#04')).toMatchObject({ body: expect.stringMatching(/^Begin the morning/), who: ['Marcus Aurelius'], themes: ['morning'] });
  });

  it('an empty cell under a column empties the field', () => {
    const p = planReading(reading({ number: '26#13', emptied: ['themes', 'date'] }), text, y);
    expect(listed(p)).toEqual([['themes', 'reading', '', true], ['date', '23 Apr', '', true]]);
  });

  it('makes no empty lesson of a number the book doesn’t have', () => {
    const p = planReading(reading({ number: '26#77', themes: ['morning'] }), text, y);
    expect(p.items[0]).toMatchObject({ kind: 'none', number: '26#77', notes: ['The book has no 26#77, and here is no text for it'] });
    expect(button(p)).toBe('Nothing to add');
    expect(toCheck(p, NO_CHOICES)).toHaveLength(1);
    expect(applyPlan(y, p).data).toBe(y);
  });
});

describe('a lesson that was brought in ends where it ended then', () => {
  const LINK = 'A talk worth hearing again.\n\nhttps://example.com/two';
  let book: CommonplaceYear;
  beforeEach(() => {
    book = update(y, '26#17', { reflection: LINK });
  });
  /** As a reader would divide it that takes a paragraph of its own for a lesson. */
  const divided = (text: string): Reading => {
    const lines = text.split('\n');
    const cut = lines.indexOf('');
    const { reflection, ...said } = says(book, '26#17');
    void reflection;
    return reading({ ...said, body: lines[1], reflection: 'A talk worth hearing again.', lines: [0, cut - 1] }, { body: lines[cut + 1], lines: [cut + 1, cut + 1] });
  };

  it('left alone', () => {
    const text = textOf(book, '26#17');
    const p = planReading(divided(text), text, book, bring(book, '26#17'));
    expect(p.items).toMatchObject([{ kind: 'same', number: '26#17', source: { reflection: LINK } }]);
  });

  it('and with a word of it corrected', () => {
    const text = textOf(book, '26#17').replace('one sentence', 'one short sentence');
    const p = planReading(divided(text), text, book, bring(book, '26#17'));
    expect(p.items).toHaveLength(1);
    expect(listed(p).map((c) => c[0])).toEqual(['body']);
    expect(says(applyPlan(book, p).data, '26#17').reflection).toBe(LINK);
  });

  it('and with the line above it corrected', () => {
    const text = textOf(book, '26#17').replace('worth hearing', 'to hear');
    const lines = text.split('\n');
    const cut = lines.indexOf('');
    const { reflection, ...said } = says(book, '26#17');
    void reflection;
    const torn = reading({ ...said, body: lines[1], reflection: 'A talk to hear again.', lines: [0, cut - 1] }, { body: lines[cut + 1], lines: [cut + 1, cut + 1] });
    const p = planReading(torn, text, book, bring(book, '26#17'));
    expect(p.items).toHaveLength(1);
    expect(listed(p)).toEqual([['reflection', LINK, LINK.replace('worth hearing', 'to hear'), true]]);
  });

  it('but where he wrote something else below it, the reader has the word', () => {
    const text = textOf(book, '26#17').replace('https://example.com/two', 'Festina lente.');
    const p = planReading(divided(text), text, book, bring(book, '26#17'));
    expect(p.items.map((i) => i.kind)).toEqual(['changed', 'new']);
  });
});

describe('numbers are worked out after the renumbering on the page', () => {
  const up = (text: string, from: number, by = 1) =>
    text.replace(/^26#(\d+)/gm, (m, n: string) => (Number(n) >= from ? `26#${String(Number(n) + by).padStart(2, '0')}` : m));

  it('a lesson put in between two others gets its place', () => {
    const text = up(textOf(y, ...y.lessons.map((l) => l.number)), 3).replace(/^26#04/m, '26#03\nA lesson that belongs between two old ones.\n— Seneca\n\n26#04');
    const p = makePlan(text, y, bring(y));
    expect(button(p)).toBe('Add 1 and change 26');
    expect(p.items[2]).toMatchObject({ kind: 'new', number: '26#03', notes: [] });
    const { data } = applyPlan(y, p);
    expect(data.lessons.map((l) => l.number)).toEqual(Array.from({ length: 29 }, (_, i) => `26#${String(i + 1).padStart(2, '0')}`));
    expect(data.lessons[2].body).toBe('A lesson that belongs between two old ones.');
    expect(data.lessons[3].id).toBe(y.lessons[2].id);
  });

  it('the same from a copy of the page, pasted back', () => {
    const text = up(textOf(y, ...y.lessons.map((l) => l.number)), 3).replace(/^26#04/m, '26#03\nA lesson that belongs between two old ones.\n\n26#04');
    const { data } = applyPlan(y, makePlan(text, y));
    expect(new Set(data.lessons.map((l) => l.number)).size).toBe(29);
    expect(data.lessons[2].body).toBe('A lesson that belongs between two old ones.');
  });

  it('a lesson taken out leaves its number only when it is deleted', () => {
    const rest = y.lessons.map((l) => l.number).filter((n) => n !== '26#03');
    const text = up(textOf(y, ...rest), 4, -1);
    const stays = makePlan(text, y, bring(y));
    expect(stays.gone.map((l) => l.number)).toEqual(['26#03']);
    expect(stays.items[2].changes).toMatchObject([{ field: 'number', after: '26#03', on: false, blocked: true, why: '26#03 is another lesson in the book' }]);
    expect(new Set(applyPlan(y, stays).data.lessons.map((l) => l.number)).size).toBe(28);
    const goes = choose({ remove: [lesson(y, '26#03').id] });
    const { data } = applyPlan(y, makePlan(text, y, bring(y), goes), goes);
    expect(data.lessons.map((l) => l.number)).toEqual(Array.from({ length: 27 }, (_, i) => `26#${String(i + 1).padStart(2, '0')}`));
  });

  it('one that was to be deleted and is back on the page keeps its number', () => {
    const c = choose({ remove: [lesson(y, '26#28').id] });
    const text = `#\nA lesson above the others.\n\n${textOf(y, '26#27', '26#28')}`;
    const p = makePlan(text, y, bring(y, '26#27', '26#28'), c);
    expect(p.items.map((i) => i.number)).toEqual(['26#29', '26#27', '26#28']);
    expect(applyPlan(y, p, c)).toMatchObject({ removed: [] });
    // Off the page it goes, and its number is free.
    const q = makePlan(text.replace(textOf(y, '26#28'), ''), y, bring(y, '26#27', '26#28'), c);
    expect(applyPlan(y, q, c).data.lessons.slice(-2).map((l) => `${l.number} ${l.body}`)).toEqual(['26#27 Man errs as long as he strives.', '26#28 A lesson above the others.']);
  });

  it('a tick that would give a number twice can’t be set', () => {
    const p = makePlan(textOf(y, '26#04').replace('26#04', '26#05'), y, bring(y, '26#04'));
    const forced = choose({ ticks: { [tickKey(p.items[0], 'number')]: true } });
    const q = makePlan(textOf(y, '26#04').replace('26#04', '26#05'), y, bring(y, '26#04'), forced);
    expect(applyPlan(y, q, forced).data).toBe(y);
  });

  it('one that stays behind keeps the others from its number', () => {
    const text = textOf(y, '26#26', '26#27', '26#28').replace('26#28', '26#29').replace('26#27', '26#28').replace('26#26', '26#27');
    const p = makePlan(text, y, bring(y, '26#26', '26#27', '26#28'));
    expect(p.items.every((i) => i.changes[0].on)).toBe(true);
    const no = choose({ ticks: { [tickKey(p.items[2], 'number')]: false } });
    const q = makePlan(text, y, bring(y, '26#26', '26#27', '26#28'), no);
    expect(q.items.map((i) => !!i.changes[0].blocked)).toEqual([true, true, false]);
    expect(applyPlan(y, q, no).data).toBe(y);
  });

  it('what is left out takes no number, and one added as new gets its own', () => {
    const text = 'Leave the last word on the table. Someone hungrier will take it tonight.\n\nA wholly different thought about bread.\n\nA third one, about salt.';
    const p = makePlan(text, y);
    expect(p.items.map((i) => [i.kind, i.number])).toEqual([['changed', '26#28'], ['new', '26#29'], ['new', '26#30']]);
    const c = choose({ as: { [p.items[0].key]: 'new', [p.items[1].key]: 'skip' } });
    const q = makePlan(text, y, [], c);
    expect(q.items.map((i) => [i.kind, i.number])).toEqual([['new', '26#29'], ['new', ''], ['new', '26#30']]);
    const { data, made } = applyPlan(y, q, c);
    expect(data.lessons.slice(-3).map((l) => `${l.number} ${l.body}`)).toEqual([
      '26#28 Leave the last word on the table. Someone hungrier will take it.',
      '26#29 Leave the last word on the table. Someone hungrier will take it tonight.',
      '26#30 A third one, about salt.',
    ]);
    expect(data.lessons.find((l) => l.id === made.get(q.items[2].key))?.number).toBe('26#30');
  });

  it('added as new without the fields he unticked', () => {
    const text = '26#13\nSome books are to be tasted, others to be swallowed, and some few to be chewed and digested.\n— Francis Bacon\nThemes: libraries';
    const p = makePlan(text, y);
    const c = choose({ as: { [p.items[0].key]: 'new' }, ticks: { [tickKey(p.items[0], 'themes')]: false } });
    const { data } = applyPlan(y, makePlan(text, y, [], c), c);
    expect(says(data, '26#29')).toMatchObject({ who: ['Francis Bacon'] });
    expect(says(data, '26#29').themes).toBeUndefined();
    expect(says(data, '26#13').themes).toEqual(['reading']);
  });
});

describe('names in doubt', () => {
  it('two spellings on one page are asked about, once each', () => {
    const p = makePlan(
      '“What does not kill me makes me stronger.” — Friedrich Nietzsche\n\n“He who has a why to live can bear almost any how.” — Nietzsche\n\n“Without music, life would be a mistake.” — F. Nietzsche\n\n“One must still have chaos in oneself.” — Friedrich Nietzche\n\n“God is dead.” — Nietzsche',
      createEmptyYear(2026),
    );
    expect(p.names.map((n) => `${n.name} = ${n.like.name}`).sort()).toEqual(['F. Nietzsche = Friedrich Nietzsche', 'Friedrich Nietzche = Friedrich Nietzsche', 'Nietzsche = Friedrich Nietzsche']);
    expect(sayChecks(toCheck(p, NO_CHOICES))).toBe('3 names to check');
    const yes = choose({ names: Object.fromEntries(p.names.map((n) => [n.key, n.like.name])) });
    const { data } = applyPlan(createEmptyYear(2026), p, yes);
    expect(data.sources.map((s) => s.name)).toEqual(['Friedrich Nietzsche']);
  });

  it.each([
    ['Carl Jung', 'C. G. Jung'],
    ['Fyodor Dostoyevsky', 'Fyodor Dostoevsky'],
    ['أبو حامد الغزالي', 'الغزالي'],
  ])('%s and %s, both new', (full, other) => {
    const p = makePlan(`“One thing.” — ${other}\n\n“Another thing.” — ${full}`, y);
    expect(p.names.map((n) => [n.name, n.like.name])).toEqual([[other, full]]);
  });

  it('a lesson of the book keeps its name until the question is answered', () => {
    const text = '26#18\nWork is love made visible.\n— Khalil Gibran\nThemes: work, love';
    const p = makePlan(text, y);
    expect(p.items[0].changes).toMatchObject([
      { field: 'who', on: false, why: 'Waits for your answer below' },
      { field: 'themes', on: true },
    ]);
    expect(says(applyPlan(y, p).data, '26#18').who).toEqual(['Kahlil Gibran']);
    const no = choose({ names: { [p.names[0].key]: '' } });
    const q = makePlan(text, y, [], no);
    expect(q.names[0].answer).toBe('other');
    expect(q.items[0].changes[0]).toMatchObject({ field: 'who', after: 'Khalil Gibran', on: true });
    expect(toCheck(q, no)).toEqual([]);
  });

  it('after "Yes, the same" the change is gone, and so is the count', () => {
    const text = '26#27\nMan errs as long as he strives.\n— Goethe';
    const p = makePlan(text, y);
    expect(button(p)).toBe('Nothing to add');
    expect(sayChecks(toCheck(p, NO_CHOICES))).toBe('1 name to check');
    const yes = choose({ names: { [p.names[0].key]: p.names[0].like.name } });
    const q = makePlan(text, y, [], yes);
    expect(q.items[0]).toMatchObject({ kind: 'same', changes: [], asks: [p.names[0].key] });
    expect(q.names[0].answer).toBe('same');
    expect(toCheck(q, yes)).toEqual([]);
    expect(button(q, yes)).toBe('Nothing to add');
  });

  it('nobody is asked about a lesson that is left out', () => {
    const p = makePlan('“One thing.” — Nietzsche', y);
    expect(toCheck(p, NO_CHOICES)).toHaveLength(1);
    const c = choose({ as: { [p.items[0].key]: 'skip' } });
    expect(toCheck(makePlan('“One thing.” — Nietzsche', y, [], c), c)).toEqual([]);
  });

  it('a book is the same with its article or a letter less, not because it ends with the same word', () => {
    const names = (from: string) => makePlan(`26#30\nOne thing.\nFrom: ${from}`, y).names.map((n) => n.like.name);
    expect(names('The Meditations')).toEqual(['Meditations']);
    expect(names('Midlemarch')).toEqual(['Middlemarch']);
    expect(names('Life')).toEqual([]);
    expect(names('Letters and Essays')).toEqual([]);
    expect(names('Self')).toEqual([]);
    expect(names('Walden, or Life in the Woods')).toEqual(['Walden']);
  });
});

describe('the same words twice on the page', () => {
  const list = '“Work is love made visible.” — Kahlil Gibran\n\nBring an umbrella for someone else.';

  it('are taken once, and once more only if he says so', () => {
    const p = makePlan(`${list}\n\n${list}`, y);
    expect(p.items.map((i) => [i.kind, i.number, i.twin])).toEqual([['same', '26#18', false], ['new', '26#29', false], ['same', '26#18', false], ['new', '', true]]);
    expect(toCheck(p, NO_CHOICES)).toEqual([]);
    expect(button(p)).toBe('Add 1 lesson');
    expect(applyPlan(y, p).added).toHaveLength(1);
    const c = choose({ as: { [p.items[3].key]: 'new' } });
    expect(applyPlan(y, makePlan(`${list}\n\n${list}`, y, [], c), c).data.lessons.slice(-2).map((l) => l.number)).toEqual(['26#29', '26#30']);
  });

  it('say so when the second says something else about them', () => {
    const p = makePlan('Bring an umbrella.\n\nBring an umbrella.\nThemes: rain', y);
    expect(p.items[1]).toMatchObject({ twin: true, notes: ['Up there it says something else about it'] });
    expect(toCheck(p, NO_CHOICES)).toHaveLength(1);
  });

  it('are two lessons when each has its own number', () => {
    const p = makePlan('26#30\nBring an umbrella.\n\n26#31\nBring an umbrella.', y);
    expect(p.items.map((i) => [i.number, i.twin, i.notes])).toEqual([['26#30', false, []], ['26#31', false, ['The same words as 26#30']]]);
  });
});

describe('joining and dividing lessons on the page', () => {
  it('two under the first number: the first holds both, the second is offered for deletion', () => {
    const text = textOf(y, '26#06', '26#07').replace(/\n— Henry David Thoreau\nThemes: simplicity\nFrom: Walden\nDate: 2 Feb\n\n26#07\n/, ' /\n');
    const p = makePlan(text, y, bring(y, '26#06', '26#07'));
    expect(p.items).toHaveLength(1);
    expect(p.items[0].number).toBe('26#06');
    expect(p.items[0].changes.map((c) => [c.field, c.on])).toEqual([['body', true]]);
    expect(p.gone.map((l) => l.number)).toEqual(['26#07']);
  });

  it('one divided in two: the first keeps the number and its name', () => {
    const text = textOf(y, '26#05').replace(' /\n', '\n— Marcus Aurelius\n\n26#29\n').replace('— Marcus Aurelius / Friedrich Nietzsche', '— Friedrich Nietzsche');
    const { data } = applyPlan(y, makePlan(text, y, bring(y, '26#05')));
    expect(says(data, '26#05')).toMatchObject({ body: expect.stringMatching(/this road\.”$/), who: ['Marcus Aurelius'] });
    expect(says(data, '26#29')).toMatchObject({ body: '“What does not kill me makes me stronger.”', who: ['Friedrich Nietzsche'] });
  });
});

describe('a whole saved year', () => {
  const saved = (): CommonplaceYear => ({
    ...y,
    sources: [...y.sources.map((s) => (s.name === 'Seneca' ? { ...s, lifeYears: '4 BC–65 AD', role: 'Stoic', notes: 'He wrote letters I should have received at twenty.', color: '#123456' } : s)), { ...y.sources[0], id: 'x', name: 'Rabia', role: 'saint' }],
    themes: y.themes.map((t) => (t.name === 'path' ? { ...t, description: 'The road shows itself to those who walk.' } : t)),
    references: y.references.map((r) => (r.title === 'Walden' ? { ...r, author: 'Henry David Thoreau', year: 1854 } : r)),
  });
  /** Everything but the ids and the times. */
  const plain = (year: CommonplaceYear) => serializeMarkdown(year).replace(/^@(?:createdAt|updatedAt): .*$/gm, '');

  it('is taken whole into an empty book: letter, theme, people, books and themes', () => {
    const empty = createEmptyYear(2026);
    const p = makePlan(serializeMarkdown(saved()), empty);
    expect(p.whole).toMatchObject({ taken: true, left: [] });
    expect(button(p)).toBe('Add 28 lessons');
    expect(plain(applyPlan(empty, p).data)).toBe(plain(saved()));
  });

  it('brings its own year into an empty book of another one', () => {
    const empty = createEmptyYear(2031);
    const p = makePlan(serializeMarkdown(saved()), empty);
    expect(p.yearFrom).toMatchObject({ year: 2026, taken: true });
    expect(plain(applyPlan(empty, p).data)).toBe(plain(saved()));
    const no = choose({ takeYear: false });
    const q = makePlan(serializeMarkdown(saved()), empty, [], no);
    expect(q.whole).toMatchObject({ taken: false });
    expect(applyPlan(empty, q, no).data).toMatchObject({ year: 2031 });
    expect(applyPlan(empty, q, no).data.summary).toBeUndefined();
  });

  it('into a book with lessons, says what is not taken', () => {
    const p = makePlan(serializeMarkdown({ ...saved(), summary: 'Another letter.' }), y);
    expect(button(p)).toBe('Nothing to add');
    expect(p.whole).toMatchObject({ taken: false, left: ['the letter of the year', 'what it says about 2 people', 'what it says about 1 book', 'what it says about 1 theme'] });
    expect(makePlan(serializeMarkdown(y), y).whole).toMatchObject({ left: [] });
  });

  it('does not write over what an empty book says already', () => {
    const empty = { ...createEmptyYear(2026), summary: 'My own letter.' };
    const p = makePlan(serializeMarkdown(saved()), empty);
    expect(p.whole!.left).toEqual(['the letter of the year']);
    expect(applyPlan(empty, p).data.summary).toBe('My own letter.');
  });
});

describe('notes to himself on the page', () => {
  it('belong to no lesson, or are said on the one they stand under', () => {
    const text = '// From the retreat, March\n\n26#30\nBring an umbrella.\n// Not kept: page 12.\n— Mum\n\n// Ask him about the third one';
    const p = makePlan(text, y);
    expect(p.items).toHaveLength(1);
    expect(p.items[0]).toMatchObject({ read: { body: 'Bring an umbrella.', who: ['Mum'], lines: [2, 5] }, notes: ['Not kept: page 12'] });
    expect(p.reading.leftOut).toEqual([{ s: 'From the retreat, March', n: 0 }, { s: 'Ask him about the third one', n: 7 }]);
  });

  it('a lesson that says "//" itself is written so that it stays its own', () => {
    const book = with1('26#30\nA line.');
    const odd = update(book, '26#30', { body: 'First line\n// and a comment in it' });
    const p = makePlan(textOf(odd, '26#30'), odd);
    expect(p.items[0].kind).toBe('same');
  });
});

/** Words and signs that a page is full of while he is in the middle of something. */
const WORDS = ['indeed', 'Seneca', '“', '”', '/', '—', '#path', 'and', 'Themes: work', 'Reflection: hm', '12 Mar', '26#07', '؟', ';', ',', '★', 'Also: Rumi', 'From: Walden', '— Kabir', '//'];

function scramble(r: Random, lines: string[]) {
  for (let k = 1 + r.int(2); k > 0; k--) {
    const at = r.int(lines.length);
    const kind = r.int(6);
    const parts = lines[at].split(' ');
    if (kind === 0 && lines.length > 2) lines.splice(at, 1);
    else if (kind === 1) lines.splice(at + 1, 0, `${r.pick(WORDS)} ${r.pick(WORDS)}`);
    else if (kind === 2) lines[at] = [...parts.slice(0, r.int(parts.length + 1)), r.pick(WORDS), ...parts.slice(1)].join(' ');
    else if (kind === 3 && parts.length > 1) lines[at] = parts.filter((_, i) => i !== k).join(' ');
    else if (kind === 4 && at + 1 < lines.length) [lines[at], lines[at + 1]] = [lines[at + 1], lines[at]];
    else if (kind === 5) lines[at] = lines[at].replace(/ \/$|\s\/\s/, r.pick(['', '; ', ' ']));
  }
}

describe('what the cards list is what happens', () => {
  const fields = (year: CommonplaceYear, id: string) => {
    const r = lessonOf(year, id);
    const names = r.whoByQuote ?? [r.who ?? []];
    return {
      number: r.number ?? '',
      title: r.title ?? '',
      important: String(!!r.important),
      body: r.body,
      who: names.map((s) => s.join(';')).filter(Boolean).join(' / '),
      also: (r.also ?? []).join('; '),
      from: (r.from ?? []).map((w) => w.title).join('; '),
      themes: (r.themes ?? []).join(', '),
      date: r.date ?? '',
      reflection: r.reflection ?? '',
      original: [r.original, r.language].filter(Boolean).join('|'),
      links: (r.links ?? []).join(', '),
      shareable: String(!!r.shareable),
    } as Record<string, string>;
  };

  it('for pages scrambled in 1,200 ways: nothing changes that isn’t listed, and no number is there twice', () => {
    for (let seed = 1; seed <= 1200; seed++) {
      const r = seeded(seed);
      const year = r.chance(0.7) ? y : randomYear(r);
      const chosen = r.some(year.lessons, 3);
      if (chosen.length === 0) continue;
      const loaded = year.lessons.filter((l) => chosen.includes(l)).map((l) => ({ id: l.id, text: lessonToText(year, l) }));
      const blocks = loaded.map((l) => l.text.split('\n'));
      scramble(r, r.pick(blocks));
      const text = blocks.map((b) => b.join('\n')).join('\n\n');
      const brought = r.chance(0.7) ? loaded : [];
      const p = makePlan(text, year, brought);
      const { data, made } = applyPlan(year, p);
      const where = `seed ${seed}\n${text}`;
      const numbers = data.lessons.map((l) => numberKey(l.number));
      expect(new Set(numbers).size, where).toBe(numbers.length);
      for (const item of p.items) {
        if (outcome(item, NO_CHOICES) === 'add') expect(data.lessons.find((l) => l.id === made.get(item.key))?.number, where).toBe(item.number);
        if (!item.lesson) continue;
        const [was, is] = [fields(year, item.lesson.id), fields(data, item.lesson.id)];
        const changes = item.changes.filter((c) => isTicked(item, c, NO_CHOICES));
        const ticked = new Set(changes.map((c) => c.field as string));
        for (const f of Object.keys(was)) {
          if (was[f] === is[f]) continue;
          // Names move with their quotes when the page leaves open which is whose, and the card says so.
          const moved = item.notes.some((n) => / quotes, /.test(n)) || ticked.has('who') || ticked.has('also');
          if (/^(?:who|also)$/.test(f)) expect(moved, `${f} of ${item.number}: ${was[f]} → ${is[f]}, ${where}`).toBe(true);
          else expect([...ticked], `${f} of ${item.number}: ${was[f]} → ${is[f]}, ${where}`).toContain(f);
        }
        const people = (l: Lesson | undefined, of: CommonplaceYear) => (l?.sourceIds ?? []).map((id) => of.sources.find((s) => s.id === id)!.name);
        const names = changes.filter((c) => c.field === 'who' || c.field === 'also');
        for (const n of people(item.lesson, year)) {
          if (people(data.lessons.find((l) => l.id === item.lesson!.id), data).includes(n)) continue;
          expect(names.some((c) => c.before.includes(n) || c.before.includes(n.replace(/"/g, '""'))), `${n} went from ${item.number} unsaid, ${where}`).toBe(true);
        }
      }
    }
  });
});
