/** One lesson against its text on the page: what is offered, what is ticked, and that exactly this is written. */
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyYear } from './data';
import { diffItems, diffWords } from './diff';
import { applyPlan, makePlan, NO_CHOICES, planReading, tickOf } from './plan';
import type { Reading } from './reading';
import { demoYear } from '../sample/demo';
import { after, bring, button, choose, lesson, listed, says, textOf, update } from '../test/years';
import type { CommonplaceYear } from '../types/commonplace';

let y: CommonplaceYear;
beforeEach(() => {
  y = demoYear();
});

describe('a lesson that has no text', () => {
  it('gets the text that is typed under its number', () => {
    const book = update(y, '26#04', { body: '' });
    const page = textOf(book, '26#04');
    const p = makePlan(page.replace('26#04\n', '26#04\nBegin each day by telling yourself.\n'), book, bring(book, '26#04'));
    expect(listed(p)).toEqual([['body', '', 'Begin each day by telling yourself.', true]]);
    expect(says(applyPlan(book, p).data, '26#04')).toMatchObject({ body: 'Begin each day by telling yourself.', who: ['Marcus Aurelius'] });
  });

  it('one letter at a time, whatever else it has', () => {
    const book = update(y, '26#04', { body: '', title: undefined, originalText: undefined, sourceIds: [], referenceIds: [], themeIds: [], reflection: 'Say less at dinner.' });
    const loaded = bring(book, '26#04');
    const page = textOf(book, '26#04');
    for (const typed of ['B', 'Be', 'Begin.', '\n', '— ', '— K', 'Themes:', 'Themes: x', '★', '"', '26#04']) {
      const text = page.replace('26#04\n', `26#04\n${typed}\n`);
      expect(() => applyPlan(book, makePlan(text, book, loaded))).not.toThrow();
    }
    const p = makePlan(page.replace('26#04\n', '26#04\nGuests remember the silence.\n'), book, loaded);
    expect(listed(p)).toEqual([['body', '', 'Guests remember the silence.', true]]);
    // The same out of a list, where it wasn't brought in.
    expect(listed(makePlan('26#04\nGuests remember the silence.', book))).toEqual([['body', '', 'Guests remember the silence.', true]]);
  });
});

describe('taking away never starts ticked', () => {
  it('one of two quotes: neither its text nor its names', () => {
    for (const text of ['26#05\n“That which is an obstacle on the road helps us on this road.”\n— Marcus Aurelius', '- 26#05\n\t- “That which is an obstacle on the road helps us on this road.”\n\t  — Marcus Aurelius']) {
      const p = makePlan(text, y);
      expect(p.items[0].changes).toMatchObject([
        { field: 'body', on: false, why: 'Fewer quotes than the lesson' },
        { field: 'who', on: false, why: 'Fewer quotes than the lesson' },
      ]);
      expect(button(p)).toBe('Nothing to add');
    }
    expect(button(makePlan('26#05\n“That which is an obstacle on the road helps us on this road.”', y))).toBe('Nothing to add');
    // Nor with a word corrected in the one that is there.
    expect(button(makePlan('26#05\n“That which is an obstackle on the road helps us on this road.”\n— Marcus Aurelius', y))).toBe('Nothing to add');
  });

  it('a text without its last words, also when another word was corrected', () => {
    expect(lesson(y, '26#07').body).toContain('and not a hundred or a thousand');
    const short = 'Simplicity, simplicity, simplicity! I say, let your affairs be as two or three.';
    expect(makePlan(`26#07\n${short}`, y).items[0].changes).toMatchObject([{ field: 'body', on: false, why: 'Shorter than the lesson' }]);
    expect(makePlan(`26#07\n${short.replace('affairs', 'days')}`, y).items[0].changes).toMatchObject([{ field: 'body', on: false }]);
    // A word that is said twice in the lesson, and only once here.
    const twice = after(y, '26#30\nThe obstacle on the road helps us on this road.');
    expect(button(makePlan('26#30\nThe obstacle on the road helps us.', twice))).toBe('Nothing to add');
    // More words are a change like others.
    expect(makePlan(`26#07\n${lesson(y, '26#07').body} Simplify, simplify.`, y).items[0].changes).toMatchObject([{ field: 'body', on: true }]);
  });

  it('the same for his own words, and for the original', () => {
    const book = update(y, '26#04', { reflection: 'I read it on the ferry, and again when the letter from the bank came.', originalText: 'Nihil est ab omni parte beatum', originalLanguage: 'latin' });
    const p = makePlan('26#04\nThemes: morning\nReflection: I read it on the ferry.\nOriginal: Nihil est beatum', book);
    expect(p.items[0].changes).toMatchObject([
      { field: 'themes', on: true },
      { field: 'reflection', on: false, why: 'Much shorter than the lesson' },
      { field: 'original', on: false },
    ]);
  });

  it('some of its themes, names or books', () => {
    const book = after(y, '26#30\nOne thought, said twice.\n— Seneca; Epictetus\nThemes: path, method\nFrom: Letters; Discourses\nSee also: 26#01, 26#02');
    const p = makePlan('26#30\nOne thought, said twice.\n— Seneca\nThemes: method\nFrom: Letters\nSee also: 26#02', book);
    expect(p.items[0].changes.map((c) => [c.field, c.on, c.why])).toEqual(['who', 'from', 'themes', 'links'].map((f) => [f, false, 'Fewer than the lesson has']));
    // Another one in the place of one is a change, and so is one more.
    expect(listed(makePlan('26#30\nOne thought, said twice.\nThemes: method, patience', book))).toEqual([['themes', 'path, method', 'method, patience', true]]);
    expect(listed(makePlan('26#30\nOne thought, said twice.\nThemes: path, method, patience', book))).toEqual([['themes', 'path, method', 'path, method, patience', true]]);
  });

  it('a theme with a comma in it is one theme, and the card shows it so', () => {
    const book = after(y, '26#30\nOne thought.\nThemes: "fear, trembling", path');
    const [c] = makePlan('26#30\nOne thought.\nThemes: fear, trembling, path', book).items[0].changes;
    expect([c.before, c.after]).toEqual(['"fear, trembling", path', 'fear, trembling, path']);
    expect(diffItems(c.before, c.after, ', ')).toEqual([
      { kind: 'out', text: '"fear, trembling"' },
      { kind: 'same', text: ' ' },
      { kind: 'in', text: 'fear' },
      { kind: 'same', text: ', ' },
      { kind: 'in', text: 'trembling' },
      { kind: 'same', text: ', ' },
      { kind: 'same', text: 'path' },
    ]);
  });

  it('in a lesson he brought in, he took it away himself', () => {
    const page = textOf(y, '26#05').replace(' /\n“What does not kill me makes me stronger.”', '').replace(' / Friedrich Nietzsche', '');
    expect(button(makePlan(page, y, bring(y, '26#05')))).toBe('Change 1 lesson');
  });
});

describe('what got lost on the way is no change', () => {
  const NOTE = 'If I cannot say it in *one* sentence, I have not **learned** it yet.\n> Said to me by R., on the 5_am_ train.';

  it('stars, > and line breaks stay when a word is changed elsewhere, and the card shows that word alone', () => {
    const book = update(y, '26#17', { body: NOTE });
    const p = makePlan(textOf(book, '26#17').replace('sentence', 'short sentence'), book);
    expect(listed(p)).toEqual([['body', NOTE, NOTE.replace('sentence', 'short sentence'), true]]);
    expect(diffWords(p.items[0].changes[0].before, p.items[0].changes[0].after).filter((x) => x.kind !== 'same')).toEqual([{ kind: 'in', text: 'short ' }]);
    expect(lesson(applyPlan(book, p).data, '26#17').body).toBe(NOTE.replace('sentence', 'short sentence'));
  });

  it('a page that kept the > has it once', () => {
    const book = update(y, '26#17', { body: NOTE });
    for (const mark of ['\\> ', '> ', '']) {
      const page = `26#17\nIf I cannot say it in one short sentence, I have not learned it yet.\n${mark}Said to me by R., on the 5_am_ train.`;
      expect(listed(makePlan(page, book))).toEqual([['body', NOTE, NOTE.replace('sentence', 'short sentence'), true]]);
    }
  });

  it('curly quotation marks that come back straight, a verse that comes back on one line', () => {
    const page =
      '26#01 ★ Begin before the map\n"Traveller, there is no road; the road is only made by walking."\n— Antonio Machado\n\n26#19\nYour children are not your own children. They are the sons and daughters of Life\'s longing for itself.\n— Kahlil Gibran';
    const p = makePlan(page, y);
    const { data } = applyPlan(y, p);
    expect(lesson(data, '26#01').body).toBe(lesson(y, '26#01').body.replace('is made', 'is only made'));
    expect(lesson(data, '26#19').body).toBe(lesson(y, '26#19').body.replace('your children.', 'your own children.'));
    for (const item of p.items) expect(item.changes.filter((c) => c.field === 'body').map((c) => c.after)).toEqual([lesson(data, item.number).body]);
  });

  it('a page without a single real change changes nothing', () => {
    const book = update(y, '26#17', { body: NOTE, reflection: 'It was *his* train, “not” mine.' });
    const chat = `26#17\n${NOTE.replace(/[*>]/g, '').replace(/\s+/g, ' ')}\nReflection: It was his train, "not" mine.`;
    expect(makePlan(chat, book).items[0]).toMatchObject({ kind: 'same', changes: [] });
  });

  it('nothing is written that the card doesn’t show', () => {
    const book = update(y, '26#17', { body: NOTE });
    const p = makePlan('26#17\nIf I cannot say it in _two_ short sentences I have not learned it yet, said to me by R. on the train.', book);
    const [c] = p.items[0].changes;
    expect(c.field).toBe('body');
    expect(applyPlan(book, p, choose({ ticks: { [tickOf(p.items[0], c)]: true } })).data.lessons.find((l) => l.number === '26#17')!.body).toBe(c.after);
  });
});

describe('a lesson as the first Import wrote it: the name and his own words inside the text', () => {
  const TEXT = '"Make haste slowly."\n— Augustus\nI wrote this on the inside of the cupboard door the week I missed three trains.';
  const list = '- 26#05\n\t- "Make haste slowly."\n\t  — Augustus\n\t- I wrote this on the inside of the cupboard door the week I missed three trains.';
  let book: CommonplaceYear;
  beforeEach(() => {
    // Among others, one with the same quote and nothing else.
    book = after(createEmptyYear(2026), '26#05\nFor now.\n\n26#06\nMake haste slowly.\n— Augustus\n\n26#07\nBring an umbrella for someone else.');
    book = update(book, '26#05', { body: TEXT });
  });

  it('the same list again says nothing new', () => {
    const p = makePlan(list, book);
    expect(p.items[0]).toMatchObject({ kind: 'same', number: '26#05', changes: [] });
    expect(button(p)).toBe('Nothing to add');
    // Nor does only the quote.
    expect(button(makePlan('26#05\nMake haste slowly.', book))).toBe('Nothing to add');
    // What it says besides is taken.
    expect(listed(makePlan(`${list}\n\t- Themes: haste`, book))).toEqual([['themes', '', 'haste', true]]);
  });

  it('one of two names still stands in the text: nothing is said twice', () => {
    const two = update(book, '26#05', { body: 'Those who seek knowledge collect something every day.\n— Lao Tzu\nWe suffer more in imagination than in reality.', sourceIds: [book.sources[0].id] });
    expect(says(two, '26#05').who).toEqual(['Augustus']);
    expect(button(makePlan('26#05\nThose who seek knowledge collect something every day. /\nWe suffer more in imagination than in reality.\n— Lao Tzu / Augustus', two))).toBe('Nothing to add');
  });

  it('another text above it is another lesson, whatever stands below', () => {
    // The readable export once wrote the original like a quote, and the text under it.
    const p = makePlan('26#10\n“Le cœur a ses raisons que la raison ne connaît point.”\n— french\n\nThe heart has its reasons, which reason does not know.\n\n— Blaise Pascal', y);
    const applied = applyPlan(y, p).data;
    expect(says(applied, '26#10')).toEqual(says(y, '26#10'));
  });

  it('a corrected word is corrected where it stands', () => {
    for (const [from, to] of [['haste slowly', 'haste very slowly'], ['Make', 'Always make']]) {
      const p = makePlan(list.replace(from, to), book);
      expect(listed(p)).toEqual([['body', TEXT, TEXT.replace(from, to), true]]);
      expect(says(applyPlan(book, p).data, '26#05')).toEqual({ ...says(book, '26#05'), body: TEXT.replace(from, to) });
    }
  });

  it('a corrected name, or other words of his own, move out of the text, with one tick', () => {
    const p = makePlan(list.replace('Augustus', 'Suetonius'), book);
    expect(listed(p)).toEqual([
      ['body', TEXT, '"Make haste slowly."', true],
      ['who', '', 'Suetonius', true],
      ['reflection', '', 'I wrote this on the inside of the cupboard door the week I missed three trains.', true],
    ]);
    expect(says(applyPlan(book, p).data, '26#05')).toMatchObject({ body: '"Make haste slowly."', who: ['Suetonius'], reflection: 'I wrote this on the inside of the cupboard door the week I missed three trains.' });
    // Nothing of it, or all of it: never his words twice.
    const [item] = p.items;
    expect(new Set(item.changes.map((c) => tickOf(item, c))).size).toBe(1);
    expect(applyPlan(book, p, choose({ ticks: { [tickOf(item, item.changes[1])]: false } })).data).toBe(book);
  });

  it('what the page doesn’t repeat is not lost when it moves', () => {
    book = { ...book, lessons: book.lessons.filter((l) => l.number !== '26#06') };
    const p = makePlan('26#05\n"Make haste slowly."\n— Suetonius', book);
    expect(says(applyPlan(book, p).data, '26#05')).toMatchObject({ body: '"Make haste slowly."', who: ['Suetonius'], reflection: 'I wrote this on the inside of the cupboard door the week I missed three trains.' });
  });

  it('a name in doubt keeps all of it waiting', () => {
    const p = makePlan(list.replace('Augustus', 'Augustos'), after(book, 'Festina lente, he used to say.\n— Augustus'));
    expect(p.names).toMatchObject([{ name: 'Augustos', like: { name: 'Augustus' } }]);
    expect(p.items[0].changes.map((c) => c.on)).toEqual([false, false, false]);
  });

  it('a number with a name and no text fills in the name', () => {
    const reading = { lessons: [{ number: '26#05', body: '', who: ['Augustus'], emptied: [], guessed: [], checks: [], lines: [0, 1] as [number, number] }], leftOut: [], split: 'numbers', splits: ['numbers'] } as Reading;
    expect(listed(planReading(reading, '26#05\nWho: Augustus', book))).toEqual([['who', '', 'Augustus', true]]);
  });

  it('the name in the text, on the page or in the book, is the same lesson either way', () => {
    const named = after(createEmptyYear(2026), '26#05\n“Make haste slowly, my friend.”\n— Augustus');
    const inside = update(named, '26#05', { body: '“Make haste slowly, my friend.” Augustus', sourceIds: [] });
    expect(button(makePlan('26#05\n“Make haste slowly, my friend.” Augustus', named))).toBe('Nothing to add');
    expect(button(makePlan('26#05\n“Make haste slowly, my friend.”\n— Augustus', inside))).toBe('Nothing to add');
    // The same words in another order are another text.
    expect(button(makePlan('26#05\n“My friend, make haste slowly.”\n— Augustus', named))).toBe('Change 1 lesson');
  });
});

it('NO_CHOICES is never written to', () => {
  expect(NO_CHOICES).toEqual({ as: {}, ticks: {}, remove: [], names: {} });
});

describe('names go with the quotes they belong to', () => {
  it('a quote taken out with its name: one tick for both, whether it starts ticked or not', () => {
    const page = textOf(y, '26#05').replace(/“That.*” \/\n/, '').replace('Marcus Aurelius / ', '');
    const p = makePlan(page, y, bring(y, '26#05'));
    expect(p.items[0].changes).toMatchObject([
      { field: 'body', on: false, why: 'Much shorter than the lesson' },
      { field: 'who', before: 'Marcus Aurelius / Friedrich Nietzsche', after: 'Friedrich Nietzsche', on: false, why: 'Much shorter than the lesson', with: 'body' },
    ]);
    // It used to take Marcus Aurelius out of the lesson, and leave his words in it.
    expect(applyPlan(y, p).data).toBe(y);
    expect(tickOf(p.items[0], p.items[0].changes[1])).toBe(tickOf(p.items[0], p.items[0].changes[0]));
    const yes = choose({ ticks: { [tickOf(p.items[0], p.items[0].changes[0])]: true } });
    const { data } = applyPlan(y, makePlan(page, y, bring(y, '26#05'), yes), yes);
    expect(says(data, '26#05')).toMatchObject({ body: '“What does not kill me makes me stronger.”', who: ['Friedrich Nietzsche'] });
  });

  it('a quote more that is not taken brings no name into the lesson', () => {
    // The list has a word less in the old quote, so the text isn't ticked.
    const text = '26#20\nNo man is an island; every man is a piece of the continent, a part of the main. /\nKnow thyself.\n— John Donne / Pausanias';
    const p = makePlan(text, y);
    expect(p.items[0].changes).toMatchObject([{ field: 'body', on: false }, { field: 'who', on: false, with: 'body' }]);
    expect(applyPlan(y, p).data).toBe(y);
  });

  it('a quote more goes in without waiting for the answer about its name', () => {
    const p = makePlan('26#25\nMake haste slowly. /\nHe who has a why can bear any how.\n— Augustus / Nietzsche', y);
    expect(p.items[0].changes).toMatchObject([{ field: 'body', on: true }, { field: 'who', on: false, why: 'Waits for your answer below' }]);
    expect(p.items[0].changes[1].with).toBeUndefined();
    expect(button(p)).toBe('Change 1 lesson');
  });

  it('one quote exchanged for another, with its name: nobody of before is left in the lesson', () => {
    const page = textOf(y, '26#05')
      .replace(/“That.*” \/\n/, '')
      .replace('stronger.”', 'stronger.” /\nThe wound is the place where the light enters you.')
      .replace('Marcus Aurelius / Friedrich Nietzsche', 'Friedrich Nietzsche / Rumi');
    const p = makePlan(page, y, bring(y, '26#05'));
    expect(listed(p)[1]).toEqual(['who', 'Marcus Aurelius / Friedrich Nietzsche', 'Friedrich Nietzsche / Rumi', true]);
    const { data } = applyPlan(y, p);
    expect(says(data, '26#05')).toMatchObject({ whoByQuote: [['Friedrich Nietzsche'], ['Rumi']] });
    expect(says(data, '26#05').also).toBeUndefined();
  });

  it('a name that stands for the lesson as a whole still does with a second quote', () => {
    const page = textOf(y, '26#06').replace('by detail.', 'by detail. /\nSimplify, simplify.');
    const { data } = applyPlan(y, makePlan(page, y, bring(y, '26#06')));
    expect(says(data, '26#06')).toMatchObject({ body: 'Our life is frittered away by detail. /\nSimplify, simplify.', who: ['Henry David Thoreau'] });
    expect(says(data, '26#06').whoByQuote).toBeUndefined();
  });

  it('a last quote without a name is one after the note was opened again, too', () => {
    // The note leaves an empty place at the end out.
    const [aurelius] = lesson(y, '26#05').sourceIds;
    const book = update(y, '26#05', { sourceIds: [aurelius], bodyAttributions: [[aurelius]] });
    const page = textOf(book, '26#05');
    expect(page).toContain('\n— Marcus Aurelius / ?\n');
    const loaded = bring(book, '26#05');
    expect(button(makePlan(page, book, loaded))).toBe('Nothing to add');
    const p = makePlan(page.replace('on this road', 'along this road').replace('Aurelius / ?', 'Aurelius / Friedrich Nietzsche'), book, loaded);
    expect(listed(p).map((c) => [c[0], c[1], c[3]])).toEqual([['body', lesson(y, '26#05').body, true], ['who', 'Marcus Aurelius / ?', true]]);
    expect(says(applyPlan(book, p).data, '26#05').whoByQuote).toEqual([['Marcus Aurelius'], ['Friedrich Nietzsche']]);
  });
});

describe('small things that were changed without a word, or not at all', () => {
  it('the language of an original can be corrected', () => {
    const p = makePlan('26#10\nThe heart has its reasons, which reason does not know.\nOriginal (old french): Le cœur a ses raisons que la raison ne connaît point.', y);
    expect(listed(p)).toEqual([['original', 'Le cœur a ses raisons que la raison ne connaît point. · french', 'Le cœur a ses raisons que la raison ne connaît point. · old french', true]]);
    expect(says(applyPlan(y, p).data, '26#10').language).toBe('old french');
    // Without one, the page says nothing about it.
    expect(makePlan('26#10\nThe heart has its reasons, which reason does not know.\nOriginal: Le cœur a ses raisons que la raison ne connaît point.', y).items[0].kind).toBe('same');
  });

  it('a new paragraph in a text he edits is a change, also where the text has stars in it', () => {
    const book = update(y, '26#17', { body: 'If I cannot say it in *one* sentence, I have not learned it yet. So I try again.' });
    const page = textOf(book, '26#17').replace('yet. So', 'yet.\n\nSo');
    const p = makePlan(page, book, bring(book, '26#17'));
    expect(button(p)).toBe('Change 1 lesson');
    expect(says(applyPlan(book, p).data, '26#17').body).toBe('If I cannot say it in *one* sentence, I have not learned it yet.\n\nSo I try again.');
  });

  it('a second book with the title of another one is known when the list comes again', () => {
    const list = '“One.” — Augustine, Confessions\n\n“Two.” — Jean-Jacques Rousseau, Confessions';
    const empty = createEmptyYear(2026);
    const book = after(empty, list);
    expect(book.references.map((r) => r.title)).toEqual(['Confessions', 'Confessions (Jean-Jacques Rousseau)']);
    expect(button(makePlan(list, book))).toBe('Nothing to add');
  });

  it('a book by somebody else doesn’t give its author to the one that has the same title', () => {
    // 26#21 is Augustine's, and nothing says who wrote its Confessions.
    const book = after(y, '“Man is born free.” — Jean-Jacques Rousseau, Confessions\n\n“I went to the woods.” — Henry David Thoreau, Walden');
    const titles = (r: ReturnType<typeof says>) => r.from?.map((w) => [w.title, w.author]);
    expect(titles(says(book, '26#21'))).toEqual([['Confessions', undefined]]);
    expect(titles(says(book, '26#29'))).toEqual([['Confessions (Jean-Jacques Rousseau)', 'Jean-Jacques Rousseau']]);
    // Where it is the same author, the book learns who wrote it.
    expect(titles(says(book, '26#06'))).toEqual([['Walden', 'Henry David Thoreau']]);
    expect(book.references).toHaveLength(y.references.length + 1);
  });

  it('a link at the end of his own words is there once when the lesson is pasted back', () => {
    const book = update(y, '26#17', { reflection: 'A talk about it:\n\nhttps://example.com/talk?id=12' });
    const p = makePlan(`${textOf(book, '26#17')}\nShareable: yes`, book);
    expect(listed(p)).toEqual([['shareable', '', 'yes', true]]);
  });
});
