import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createSampleYear } from './data';
import { diffItems, diffWords } from './diff';
import { lessonsToText, lessonToText } from './lesson-text';
import { anewKey, applyPlan, makePlan, NO_CHOICES, sayApplied, sayTally, tally, tickKey, type Change, type Choices, type Loaded, type Plan } from './plan';
import { lessonOf } from './reading';
import { randomYear } from '../test/randomYear';
import { seeded } from '../test/random';
import type { CommonplaceYear } from '../types/commonplace';

const lesson = (y: CommonplaceYear, number: string) => y.lessons.find((l) => l.number === number)!;
const bring = (y: CommonplaceYear, numbers?: string[]): Loaded[] =>
  y.lessons.filter((l) => !numbers || numbers.includes(l.number)).map((l) => ({ id: l.id, text: lessonToText(y, l) }));
const item = (p: Plan, number: string) => p.items.find((i) => i.number === number)!;
const change = (p: Plan, number: string, field: Change['field']) => item(p, number).changes.find((c) => c.field === field);
const choose = (c: Partial<Choices>): Choices => ({ ...NO_CHOICES, ...c });
/** What a lesson says, by names. */
const says = (y: CommonplaceYear, number: string) => {
  const { lines, emptied, guessed, checks, ...rest } = lessonOf(y, lesson(y, number).id);
  void [lines, emptied, guessed, checks];
  return rest;
};

describe('a page that says nothing new', () => {
  it('changes nothing, for 200 random years brought in whole', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const y = randomYear(seeded(seed));
      const p = makePlan(lessonsToText(y), y, bring(y));
      const news = p.items.filter((i) => i.kind !== 'same').map((i) => [i.number, i.kind, i.changes]);
      expect(news, `seed ${seed}`).toEqual([]);
      expect(p.gone, `seed ${seed}`).toEqual([]);
      expect(applyPlan(y, p).data, `seed ${seed}`).toBe(y);
    }
  });

  it('the same old list pasted twice adds nothing', () => {
    const list = '- 24#01\n\t- “The unexamined life is not worth living.” Socrates\n- 24#02\n\t- Feed them first.\n\t  — My grandmother\n\t- She was right.';
    const empty = createEmptyYear(2024);
    const { data } = applyPlan(empty, makePlan(list, empty));
    expect(data.lessons).toHaveLength(2);
    const again = makePlan(list, data);
    expect(again.items.map((i) => i.kind)).toEqual(['same', 'same']);
    expect(sayTally(tally(again, NO_CHOICES))).toBe('Nothing to add');
  });

  it('nor when the name still stands inside the lesson’s text', () => {
    const y = createEmptyYear(2024);
    y.lessons.push(createNewLesson('24#1', { body: '“The unexamined life is not worth living.” Socrates' }));
    expect(makePlan('24#1\n“The unexamined life is not worth living.” Socrates', y).items[0].kind).toBe('same');
    expect(makePlan(lessonsToText(y), y, bring(y)).items[0].kind).toBe('same');
  });
});

describe('editing lessons as text', () => {
  it('takes what he wrote: a theme added, a word corrected, a name exchanged', () => {
    const y = createSampleYear();
    const text = lessonsToText(y)
      .replace('Themes: path', 'Themes: path, courage')
      .replace('learn something', 'learn something new')
      .replace('— Merlin', '— T. H. White')
      .replace('23#4 ★', '23#4 ★ The last trick');
    const p = makePlan(text, y, bring(y));
    expect(p.items.filter((i) => i.kind === 'changed').map((i) => [i.number, i.changes.map((c) => [c.field, c.on])])).toEqual([
      ['23#2', [['themes', true]]],
      ['23#4', [['title', true]]],
      ['23#5', [['body', true], ['who', true]]],
    ]);
    const { data, changed, added } = applyPlan(y, p);
    expect([changed.length, added.length]).toEqual([3, 0]);
    expect(says(data, '23#2').themes).toEqual(['path', 'courage']);
    expect(says(data, '23#4').title).toBe('The last trick');
    expect(says(data, '23#5')).toMatchObject({ body: '"When you\'re sad, learn something new."', who: ['T. H. White'] });
    expect(lesson(data, '23#1')).toBe(lesson(y, '23#1'));
    expect(sayApplied(applyPlan(y, p))).toBe('3 changed');
  });

  it('a line that is gone is offered, not taken; an emptied one is meant', () => {
    const y = createSampleYear();
    const text = lessonsToText(y, [lesson(y, '23#2').id])
      .replace(/^Reflection: .*$/m, '')
      .replace('Themes: path', 'Themes:');
    const p = makePlan(text, y, bring(y, ['23#2']));
    expect(change(p, '23#2', 'reflection')).toMatchObject({ after: '', on: false, why: 'No longer on the page' });
    expect(change(p, '23#2', 'themes')).toMatchObject({ after: '', on: true });
    const { data } = applyPlan(y, p);
    expect(says(data, '23#2').themes).toBeUndefined();
    expect(says(data, '23#2').reflection).toMatch(/^Five voices/);
    const ticked = choose({ ticks: { [tickKey(item(p, '23#2'), 'reflection')]: true } });
    expect(says(applyPlan(y, p, ticked).data, '23#2').reflection).toBeUndefined();
  });

  it('a chat that answers with two of five lessons, without their labels, takes nothing away', () => {
    const y = createSampleYear();
    const answer = '**23#1**\n"He who makes a beast of himself gets rid of the pain of being a man!"\n\n**23#4**\nThe biggest ego trip going is getting rid of your ego; and of course the joke of it all is that your ego does not exist.\n\nThe others are unchanged.';
    const p = makePlan(answer, y, bring(y));
    expect(p.gone.map((l) => l.number)).toEqual(['23#2', '23#3', '23#5']);
    const { data, removed } = applyPlan(y, p);
    expect(removed).toEqual([]);
    expect(data.lessons).toHaveLength(5);
    expect(says(data, '23#1')).toMatchObject({ who: ['Samuel Johnson'] });
    expect(says(data, '23#4')).toMatchObject({ who: ['Alan Watts'], themes: ['ego'], important: true });
    const two = applyPlan(y, p, choose({ remove: [lesson(y, '23#5').id] }));
    expect(two.data.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4']);
  });

  it('names stay with their quotes when a quote is taken out', () => {
    const y = createSampleYear();
    const text = lessonToText(y, lesson(y, '23#2')).replace(/^"I shall either.*\n/m, '');
    const p = makePlan(text, y, bring(y, ['23#2']));
    // Five names for four quotes: said, and not applied by position.
    expect(item(p, '23#2').notes).toContain('4 quotes, 5 names');
    const slots = says(applyPlan(y, p).data, '23#2').whoByQuote;
    expect(slots?.[0]).toEqual(['Rumi']);
    const both = makePlan(text.replace('Hannibal / ', ''), y, bring(y, ['23#2']));
    expect(says(applyPlan(y, both).data, '23#2').whoByQuote).toEqual([['Rumi'], ['Kabir'], ['Søren Kierkegaard'], ['Helena Petrovna Blavatsky']]);
  });

  it('two lessons that exchange their numbers are the same lessons', () => {
    const y = createSampleYear();
    lesson(y, '23#1').linkedLessonIds = [lesson(y, '23#5').id];
    const text = lessonsToText(y).replace('23#4 ★', 'X').replace(/^23#5/m, '23#4').replace('X', '23#5 ★');
    const p = makePlan(text, y, bring(y));
    expect(p.items.filter((i) => i.kind !== 'same').map((i) => i.changes.map((c) => [c.field, c.before, c.after, c.on]))).toEqual([
      [['number', '23#4', '23#5', true]],
      [['number', '23#5', '23#4', true]],
    ]);
    const { data } = applyPlan(y, p);
    expect(data.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    expect(says(data, '23#4').who).toEqual(['Merlin']);
    expect(says(data, '23#1').links).toEqual(['23#4']);
  });

  it('a lesson changed on another device since is not overwritten by the page', () => {
    const y = createSampleYear();
    const page = lessonToText(y, lesson(y, '23#5'));
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '23#5' ? { ...l, reflection: 'From the phone.' } : l)) };
    const p = makePlan(`${page} (Merlin, again)`, now, [{ id: lesson(y, '23#5').id, text: lessonToText(now, lesson(now, '23#5')), movedOn: true }]);
    expect(item(p, '23#5').changes.every((c) => !c.on)).toBe(true);
    expect(applyPlan(now, p).data).toBe(now);
  });

  it('another text under the number of a lesson is still that lesson, and waits for his tick, unless he wrote it there', () => {
    const y = createSampleYear();
    const text = '23#5\nCompletely different words.\n— Somebody';
    const p = makePlan(text, y, bring(y, ['23#5']));
    expect(item(p, '23#5')).toMatchObject({ kind: 'changed', other: true });
    expect(change(p, '23#5', 'body')).toMatchObject({ on: false, why: 'Another text. Tick it to replace the old one' });
    // Its name goes with the text: one tick is enough.
    expect(change(p, '23#5', 'who')).toMatchObject({ on: false, with: 'body' });
    expect(sayTally(tally(p, NO_CHOICES))).toBe('Nothing to add');
    expect(says(applyPlan(y, p, choose({ ticks: { [tickKey(item(p, '23#5'), 'body')]: true } })).data, '23#5')).toMatchObject({ body: 'Completely different words.', who: ['Somebody'] });
    const anew = makePlan(text, y, bring(y, ['23#5']), choose({ ticks: { [anewKey(item(p, '23#5'))]: true } }));
    expect(item(anew, '23#5')).toMatchObject({ kind: 'changed', other: false });
    expect(change(anew, '23#5', 'body')!.on).toBe(true);
  });

  it('one that is added as new takes no lesson away from another one on the page', () => {
    const y = createSampleYear();
    const text = '23#5\nCompletely different words.\n\n23#5\nAnd quite another text.';
    const [first, second] = makePlan(text, y, bring(y, ['23#5'])).items;
    expect([first.lesson?.number, second.lesson]).toEqual(['23#5', null]);
    const p = makePlan(text, y, bring(y, ['23#5']), choose({ as: { [first.key]: 'new' } }));
    expect(p.items.map((i) => [i.kind, i.number])).toEqual([['new', '23#6'], ['changed', '23#5']]);
  });
});

describe('pasting a list into a year that has lessons', () => {
  it('updates by number when the texts are alike, and mentions nothing the list doesn’t', () => {
    const y = createSampleYear();
    const p = makePlan('- 23#01\n\t- "He who makes a beast of himself gets rid of the pain of being a man."\n\t  — Dr. Johnson\n- 23#06\n\t- A new one.', y);
    expect(item(p, '23#1').changes.map((c) => c.field)).toEqual(['who']);
    expect(p.names).toMatchObject([{ kind: 'sources', name: 'Dr. Johnson', like: { name: 'Samuel Johnson' } }]);
    expect(item(p, '23#06').kind).toBe('new');
    // Whether Dr. Johnson is Samuel Johnson is asked first; until then the lesson keeps its name.
    expect(sayTally(tally(p, NO_CHOICES))).toBe('Add 1 lesson');
    const same = choose({ names: { 'sources|dr johnson': y.sources.find((s) => s.name === 'Samuel Johnson')!.id } });
    expect(says(applyPlan(y, p, same).data, '23#1').who).toEqual(['Samuel Johnson']);
    expect(applyPlan(y, p, same).data.sources).toHaveLength(y.sources.length);
  });

  it('a taken number with another text is a new lesson, never a replacement', () => {
    const y = createSampleYear();
    const p = makePlan('23#4\nLearn one poem a year by heart.', y);
    expect(p.items[0]).toMatchObject({ kind: 'new', number: '23#6' });
    expect(p.items[0].notes).toEqual(['23#4 is another lesson in the book']);
    const { data } = applyPlan(y, p);
    expect(says(data, '23#4').who).toEqual(['Alan Watts']);
    expect(says(data, '23#6').body).toBe('Learn one poem a year by heart.');
  });

  it('numbers of a plain list are only an order', () => {
    const y = createSampleYear();
    y.lessons = y.lessons.filter((l) => l.number !== '23#2');
    const p = makePlan('1. Answer before lunch.\n2. Bring an umbrella.\n3. Keep the receipt.', y);
    expect(p.items.map((i) => i.number)).toEqual(['23#6', '23#7', '23#8']);
  });

  it('finds a lesson again by its text, and leaves a cleaned-up lesson alone', () => {
    const y = createSampleYear();
    const p = makePlan('The biggest ego trip going is getting rid of your ego, and of course the joke of it all is that your ego does not exist.\n— Alan Watts', y);
    expect(p.items[0]).toMatchObject({ kind: 'same', number: '23#4' });
  });

  it('a guess never changes a lesson by itself', () => {
    const y = createEmptyYear(2024);
    y.lessons.push(createNewLesson('24#1', { body: 'I am commencing an undertaking, hitherto without precedent.' }));
    const p = makePlan('24#1\nI am commencing an undertaking, hitherto without precedent. Jean-Jacques Rousseau, Confessions', y);
    expect(p.items[0].changes.length).toBeGreaterThan(0);
    expect(p.items[0].changes.every((c) => !c.on && c.why === 'A guess')).toBe(true);
  });

  it('a few words typed as a reminder don’t replace the quote', () => {
    const y = createSampleYear();
    const p = makePlan('23#3\n"An ancient adept has said: \'If the wrong man uses the right means, the right means work in the wrong way.\'', y);
    expect(change(p, '23#3', 'body')).toMatchObject({ on: false, why: 'Much shorter than the lesson' });
  });

  it('a short quote that was finished is still the lesson of its number', () => {
    const y = createEmptyYear(2026);
    y.lessons.push(createNewLesson('26#1', { body: 'Simplicity, simplicity, simplicity!' }));
    const p = makePlan('26#1\nSimplicity, simplicity, simplicity! I say, let your affairs be as two or three, and not a hundred or a thousand.', y);
    expect(p.items[0]).toMatchObject({ kind: 'changed', number: '26#1' });
    expect(change(p, '26#1', 'body')!.on).toBe(true);
    // One word in common is not the same lesson.
    expect(makePlan('26#1\nSimplicity is the last thing one learns.', y).items[0].kind).toBe('new');
  });

  it('he can add a known lesson as a new one, or leave one out', () => {
    const y = createSampleYear();
    const p = makePlan('23#5\n"When you\'re sad, learn something new."\n\n23#6\nSkip me.', y);
    const [five, six] = p.items;
    const { data } = applyPlan(y, p, choose({ as: { [five.key]: 'new', [six.key]: 'skip' } }));
    expect(data.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']);
    expect(says(data, '23#6').body).toBe('"When you\'re sad, learn something new."');
  });
});

describe('the year of a list', () => {
  const list = 'Lessons 2017\n#1\nSay the hard thing early.\nDate: 12 Mar\n#2\nFeed them first.';

  it('an empty note takes it, dates and numbers included', () => {
    const empty = createEmptyYear(2026);
    const p = makePlan(list, empty);
    expect(p.yearFrom).toMatchObject({ year: 2017, taken: true });
    const { data } = applyPlan(empty, p);
    expect(data.year).toBe(2017);
    expect(data.lessons.map((l) => [l.number, l.date])).toEqual([['17#1', '2017-03-12'], ['17#2', undefined]]);
  });

  it('a year with lessons keeps its own, and says so', () => {
    const y = createSampleYear(2023);
    const p = makePlan(list, y);
    expect(p.yearFrom).toMatchObject({ year: 2017, taken: false });
    expect(p.items.map((i) => i.number)).toEqual(['23#6', '23#7']);
    expect(applyPlan(y, p).data.year).toBe(2023);
  });

  it('numbers of another year follow this book, or stay as written', () => {
    const y = createSampleYear(2023);
    const other = '- 24#01\n\t- Say the hard thing early.\n- 24#02\n\t- Feed them first.';
    expect(makePlan(other, y).items.map((i) => i.number)).toEqual(['23#6', '23#7']);
    expect(makePlan(other, y, [], choose({ keepNumbers: true })).items.map((i) => i.number)).toEqual(['24#01', '24#02']);
    expect(makePlan(other, createEmptyYear(2026)).yearFrom).toMatchObject({ year: 2024, taken: true });
  });
});

describe('books', () => {
  it('two with the same title stay two', () => {
    const empty = createEmptyYear(2024);
    const { data } = applyPlan(empty, makePlan('“One thing.” — Jean-Jacques Rousseau, Confessions\n\n“Another thing.” — Augustine, Confessions', empty));
    expect(data.references.map((r) => [r.title, r.author])).toEqual([
      ['Confessions', 'Jean-Jacques Rousseau'],
      ['Confessions (Augustine)', 'Augustine'],
    ]);
  });
});

describe('a name one letter off', () => {
  const year = () => {
    const y = createSampleYear();
    y.sources.find((s) => s.name === 'Carl Jung')!.notes = 'What I wrote about him.';
    return y;
  };
  const notes = (y: CommonplaceYear) => Object.fromEntries(y.sources.filter((s) => /Jung/.test(s.name)).map((s) => [s.name, s.notes]));

  it('keeps the page of the one it corrects, but not when it is someone else', () => {
    const y = year();
    const { number, body } = y.lessons.find((l) => l.sourceIds.includes(y.sources.find((s) => s.name === 'Carl Jung')!.id))!;
    const text = `${number}\n${body}\n— Carl Jungg`;
    const p = makePlan(text, y);
    const taken = choose({ ticks: { [tickKey(item(p, number), 'who')]: true } });
    expect(notes(applyPlan(y, makePlan(text, y, [], taken), taken).data)).toEqual({ 'Carl Jungg': 'What I wrote about him.' });
    const other = choose({ ...taken, names: Object.fromEntries(p.names.map((n) => [n.key, ''])) });
    expect(notes(applyPlan(y, makePlan(text, y, [], other), other).data)).toEqual({ 'Carl Jung': 'What I wrote about him.', 'Carl Jungg': undefined });
  });
});

describe('a whole year through text', () => {
  it('pasted into an empty note, every lesson arrives as it was', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const y = randomYear(seeded(seed));
      // Only lessons the reader sees as they are written: names inside a text would be taken out of it.
      const p = makePlan(lessonsToText(y), createEmptyYear(2024));
      const { data } = applyPlan(createEmptyYear(2024), p);
      expect(data.lessons.map((l) => l.number).sort(), `seed ${seed}`).toEqual(y.lessons.map((l) => l.number).sort());
    }
  });
});

describe('diffWords', () => {
  it('shows the words that changed', () => {
    expect(diffWords('learn something.', 'learn something new.')).toEqual([
      { kind: 'same', text: 'learn ' },
      { kind: 'out', text: 'something.' },
      { kind: 'in', text: 'something new.' },
    ]);
    expect(diffWords('a b c d', 'a x y d')).toEqual([
      { kind: 'same', text: 'a ' },
      { kind: 'out', text: 'b c' },
      { kind: 'in', text: 'x y' },
      { kind: 'same', text: ' d' },
    ]);
    expect(diffWords('', 'new')).toEqual([{ kind: 'in', text: 'new' }]);
    expect(diffWords('same', 'same')).toEqual([{ kind: 'same', text: 'same' }]);
  });

  it('a list of names is compared name by name', () => {
    const say = (a: string, b: string) => diffItems(a, b, ', ').map((p) => (p.kind === 'same' ? p.text : `${p.kind === 'in' ? '+' : '-'}${p.text}`)).join('');
    expect(say('work', 'work, love')).toBe('work, +love');
    expect(say('path, letting go', 'letting go')).toBe('-path letting go');
    expect(say('', 'morning')).toBe('+morning');
    expect(say('reading', '')).toBe('-reading');
    expect(say('path, ego', 'path, courage')).toBe('-ego path, +courage');
  });
});
