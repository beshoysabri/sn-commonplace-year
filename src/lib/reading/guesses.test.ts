import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createNewReference, createNewSource, createNewTheme } from '../data';
import { knownIn, readLessons, type ReadOptions, type Split } from './index';

const read = (text: string, options: Partial<ReadOptions> = {}) => readLessons(text, { year: 2026, ...options });
const checks = (text: string, options: Partial<ReadOptions> = {}) => read(text, options).lessons.map((l) => l.checks);
const left = (text: string) => read(text).leftOut.map((l) => l.s);

const book = {
  ...createEmptyYear(2026),
  sources: ['Seneca', 'صديق قديم', 'Ursula'].map((n) => createNewSource(n)),
  themes: ['path'].map((n) => createNewTheme(n)),
  references: ['Walden'].map((t) => createNewReference(t)),
  lessons: [
    createNewLesson('26#06', { body: 'Our life is frittered away by detail.' }),
    createNewLesson('26#07', { body: 'Simplify.\n\nAnd simplify again.', reflection: 'Fewer lists.' }),
  ],
};
const known = knownIn(book);

describe('what is a guess says so', () => {
  it.each([
    ['a name without a dash', '“Festina lente.”\nAugustus', 'Taken as the name: Augustus'],
    ['a name with nothing to show it', 'Happiness depends upon ourselves – Aristotle', 'The name is a guess'],
    ['somebody in front of a quotation', 'My mother: “Eat before you argue.”', 'Taken as the name: My mother'],
    ['one word behind a comma', '“To be, or not to be.” — William Shakespeare, Hamlet', 'Taken as the book: Hamlet'],
    ['two words behind a comma that could be somebody', '“All animals are equal.” — George Orwell, Animal Farm', 'Taken as the book: Animal Farm'],
    ['an Arabic title behind a comma', '«الصبر مفتاح الفرج» — المتنبي، محمود درويش', 'Taken as the book: محمود درويش'],
    ['one word above a list', 'Patience\n- Say the hard thing early.\n- Reply before lunch.', 'Taken as a theme: Patience'],
    ['words behind the name in a numbered lesson', '26#40\n“Festina lente.”\n— Augustus\n\nI run for every bus.', 'The words below the name are taken as the reflection'],
    ['a name above a quotation', 'Marcus Aurelius\n“The best revenge is not to be like your enemy.”', 'May be the name: Marcus Aurelius'],
    ['a line that may be the title', '★ ما كل ما يتمنى المرء يدركه\nتجري الرياح بما لا تشتهي السفن', 'May be the title: ما كل ما يتمنى المرء يدركه'],
    ['lines without blank lines between them', 'Say the hard thing early.\nReply before lunch.', 'Divided line by line'],
    ['a printed page', 'I have discovered that all the unhappiness of men arises from\none single fact, that they cannot stay quietly in their own\nchamber.', 'Broken lines were joined'],
    ['a bold line of capitals above one text', '**Late Bloomers**\nI started at forty.', 'Taken as the name: Late Bloomers'],
    ['the same as a heading', '## Late Bloomers\nI started at forty.', 'Taken as the name: Late Bloomers'],
    ['a list inside a paragraph', 'What Father used to say\n(in the hospital)\n- Ask the second question.\n- Leave the lamp on.', 'Its list may be lessons of their own'],
    ['a note of a Kindle whose highlight is missing', 'Meditations (Marcus Aurelius)\n- Your Note on page 47 | Location 714 | Added on Thursday, March 14, 2024 10:42:10 PM\n\nLess news.\n==========', 'A note without its highlight'],
  ])('%s', (_, text, check) => {
    expect(checks(text)[0]).toContain(check);
  });

  it('where a stretch ends is in doubt', () => {
    expect(checks('#1\nOne.\n#2\nTwo.\n\nSay the hard thing early.')).toEqual([[], ['Its last lines may be a lesson of their own']]);
    expect(checks('- One.\n- Two.\n\nSay the hard thing early.')).toEqual([[], [], ['It stands outside the list']]);
    expect(checks('26#40\nOne.\n— Kabir\n\n“Two.” — Rumi\n\n26#41\nThree.')).toEqual([[], ['It stands below 26#40 without a number'], []]);
    expect(checks('12 Mar\n- One.\n- Two.\n\n- Three.')).toEqual([[], [], ['Its heading stands further up: 12 Mar']]);
    expect(checks('12 Mar\n\nOne.\n\n13 Mar\n\nTwo.\n\nThree.')).toEqual([[], [], ['Its day stands further up: 13 Mar']]);
  });

  it('words below some of the names may be lessons of their own', () => {
    expect(checks('Omnia vincit Amor.\n— Virgil\nSimplify, simplify.\n— Henry David Thoreau\nI read this on the bus.')).toEqual([[], ['The words below the name are taken as the reflection']]);
    expect(checks('“A.” — Kabir\nI like this.\n“B.” — Rumi')).toEqual([[], ['Divided line by line'], []]);
    // Below every name, they are what he thought of each.
    expect(read('“One.”\n— Virgil\nOn the bus.\n“Two.”\n— Henry David Thoreau\nIn the metro.').lessons).toMatchObject([{ reflection: 'On the bus.', checks: [] }, { reflection: 'In the metro.', checks: [] }]);
    expect(checks('Omnia vincit Amor.\n— Virgil\nOn the bus.\nSimplify, simplify.\n— Henry David Thoreau')).toEqual([[], ['Its first line may belong to the lesson above']]);
    expect(checks('Omnia vincit Amor.\n— Virgil\nHe who knows other men is discerning;\nhe who knows himself is intelligent.\n— Lao Tzu')).toEqual([[], []]);
  });

  it('a paragraph without a name among quotes that have theirs', () => {
    expect(checks('## 26#3\n\n> One. — *Marcus Aurelius*\n>\n> Two.\n>\n> Three. — *Friedrich Nietzsche*\n\nThemes: _path_')).toEqual([['Its paragraphs may be quotes of their own']]);
    expect(checks('## 26#3\n\n> One. — *Marcus Aurelius*\n>\n> Three. — *Friedrich Nietzsche*\n\nThemes: _path_')).toEqual([[]]);
  });

  it('labels between two texts may belong to either', () => {
    const text = 'One thought.\n\nThemes: time\n\nAnother thought.\n\nThemes: path\n\nA third.';
    expect(read(text).lessons.map((l) => [l.themes, l.checks])).toEqual([
      [undefined, []],
      [['time'], ['Its labels stand between two texts']],
      [['path'], ['Its labels stand between two texts']],
    ]);
  });

  it('a last line that only begins like a name is part of the text', () => {
    expect(checks('What do you count?\nOne, two, three')).toEqual([[]]);
    expect(checks('Write to him every week.\nMonday')).toEqual([[]]);
    expect(checks('Write to him every week.\nKarim Adel')).toEqual([['May be the name: Karim Adel']]);
  });

  it('a thought below the name of each lesson is no guess; one alone is', () => {
    const page = (n: number) => Array.from({ length: n }, (_, i) => `26#4${i}\n“Quote ${i}.”\n— Kabir\n\nI thought of it.`).join('\n\n');
    expect(checks(page(3))).toEqual([[], [], []]);
    expect(read(page(3)).lessons.map((l) => [l.reflection, l.guessed])).toEqual(Array.from({ length: 3 }, () => ['I thought of it.', []]));
    expect(checks(page(1))).toEqual([['The words below the name are taken as the reflection']]);
  });

  it('in a lesson of the book without a reflection nothing is lost by the guess, so it is only said', () => {
    const [a] = read('26#06\nOur life is frittered away by details.\n— Henry David Thoreau\n\nI counted my shirts.', known).lessons;
    expect(a).toMatchObject({ reflection: 'I counted my shirts.', guessed: [], checks: ['The words below the name are taken as the reflection'] });
    const [b] = read('26#07\nSimplify.\n\nAnd simplify once more.\n— Henry David Thoreau\n\nI counted my shirts.', known).lessons;
    expect(b).toMatchObject({ reflection: 'I counted my shirts.', guessed: ['reflection'] });
  });

  it('nothing to say where the marks are plain', () => {
    expect(checks('26#40 ★ On haste\n“Festina lente.”\n— Augustus\nThemes: time\nReflection: I run for every bus.')).toEqual([[]]);
    expect(checks('“Festina lente.” — Augustus\n\n“Know thyself.” — Pausanias\n\nReply before lunch.')).toEqual([[], [], []]);
  });
});

describe('nothing is dropped without a word', () => {
  it('what has no place in a lesson is named', () => {
    expect(checks('“One.” — Friedrich Nietzsche, philosopher\n\n“Two.” — Jean-Paul Sartre, 1946\n\n“Three.” — Socrates (c. 470 – 399 BC)')).toEqual([
      ['Not kept: philosopher'],
      ['Not kept: 1946'],
      ['Not kept: (c. 470 – 399 BC)'],
    ]);
    expect(checks('One thought.\nDate: 31 Apr')).toEqual([['“31 Apr” is not a date']]);
    expect(checks('One thought.\nDate: 3 Mar\nDate: 4 Apr')).toEqual([['Not kept: Date: 4 Apr']]);
    expect(checks('One thought.\nPage: 12\nCategory: work')).toEqual([['Not kept: Page: 12', 'Not kept: Category: work']]);
    expect(checks('> [!quote] One\n> [!quote] Two\n> The text.')).toEqual([['Not kept: Two']]);
  });

  it('what belongs to no lesson is listed', () => {
    expect(left('January\n- Adopt the pace of nature.\n- Rome was not built in a day.')).toEqual(['January']);
    expect(left('Here are three quotes:\n\n1. One.\n2. Two.\n\nWould you like me to add more?')).toEqual(['Here are three quotes:', 'Would you like me to add more?']);
    expect(left('إليك قائمة الاقتباسات:\n\n١. الصبر مفتاح الفرج\n٢. من جد وجد\n\nهل تريد المزيد؟')).toEqual(['إليك قائمة الاقتباسات:', 'هل تريد المزيد؟']);
  });

  it('lines of signs are no clippings', () => {
    expect(read('One thought.\n==========\nAnother.\n==========\nA third.').lessons.map((l) => l.body)).toEqual(['One thought.', 'Another.', 'A third.']);
  });

  it('a name alone is no lesson', () => {
    expect(read('One thought.\n---\nAnother.\n---\n— Kabir')).toMatchObject({ lessons: [{ body: 'One thought.' }, { body: 'Another.' }], leftOut: [{ s: '— Kabir' }] });
  });
});

describe('what the year knows', () => {
  it('its people are names wherever they stand', () => {
    expect(read('Ursula\n- Say the hard thing early.\n- Reply before lunch.', known).lessons.map((l) => [l.who, l.checks])).toEqual([[['Ursula'], []], [['Ursula'], []]]);
    expect(read('الصبر مفتاح الفرج\nصديق قديم', known).lessons).toMatchObject([{ body: 'الصبر مفتاح الفرج', who: ['صديق قديم'] }]);
  });

  it('its themes and books are taken without a doubt', () => {
    expect(read('Path\n- One.\n- Two.', known).lessons.map((l) => [l.themes, l.checks])).toEqual([[['Path'], []], [['Path'], []]]);
    expect(checks('“Simplify.” — Henry David Thoreau, Walden', known)).toEqual([[]]);
    expect(checks('“Let there be spaces.” — Kahlil Gibran, The Prophet')).toEqual([[]]);
    expect(read('Simplify.\nSource: Walden', known).lessons[0]).toMatchObject({ from: [{ title: 'Walden' }], checks: [] });
  });

  it('a lesson of the book ends where it ends there, or goes on as it does there', () => {
    expect(read('26#06\nOur life is frittered away by detail.\n\nReply before lunch.', known).lessons.map((l) => l.body)).toEqual(['Our life is frittered away by detail.', 'Reply before lunch.']);
    expect(read('26#07\nSimplify.\n\nAnd simplify again.', known).lessons).toMatchObject([{ body: 'Simplify.\n\nAnd simplify again.', checks: [] }]);
  });
});

describe('a number and something to change', () => {
  it('without a text: that lesson, and only these fields', () => {
    const [l] = read('26#04\nThemes: morning').lessons;
    expect(l).toMatchObject({ number: '26#04', body: '', themes: ['morning'] });
    expect(l.who ?? l.date ?? l.reflection ?? l.title).toBeUndefined();
    expect(read('26#04\n— my father\n\n26#05 ★\n\n26#06\nDate:').lessons).toMatchObject([{ body: '', who: ['my father'] }, { body: '', important: true }, { body: '', emptied: ['date'] }]);
  });

  it('a number alone says nothing', () => {
    expect(read('26#04')).toMatchObject({ lessons: [] });
    expect(left('26#04')).toEqual(['26#04']);
  });
});

describe('what came from above', () => {
  it('is named, so that it can be left off again', () => {
    const r = read('Who: Henry David Thoreau\nThemes: simplicity\n26#23\nTo everything there is a season.\nThemes: time\n\n26#24\n“Two.” — Rumi');
    expect(r.lessons).toMatchObject([
      { number: '26#23', who: ['Henry David Thoreau'], themes: ['time', 'simplicity'], inherited: { who: ['Henry David Thoreau'], themes: ['simplicity'] } },
      { number: '26#24', who: ['Rumi'], themes: ['simplicity'], inherited: { themes: ['simplicity'] } },
    ]);
    expect(r.lessons[1].inherited).not.toHaveProperty('who');
  });

  it('the day of a message and the book of a clipping are the lesson’s own', () => {
    expect(read('[14/03, 22:14] Karim: Reply before lunch.').lessons[0]).toMatchObject({ date: '2026-03-14' });
    expect(read('[14/03, 22:14] Karim: Reply before lunch.').lessons[0]).not.toHaveProperty('inherited');
  });

  it('labels on top hold for all only when nothing below has its own', () => {
    expect(read('Who: Kahlil Gibran\n\n“One.”\n\n“Two.”').lessons.map((l) => l.who)).toEqual([['Kahlil Gibran'], ['Kahlil Gibran']]);
    expect(read('Who: Kahlil Gibran\n\n“One.”\n\nWho: Rumi\n\n“Two.”').lessons.map((l) => l.who)).toEqual([['Kahlil Gibran'], ['Rumi']]);
  });
});

describe('divided the way he chose', () => {
  const PAGE = '26#06\nOur life is frittered away by detail. Simplify!\n- Henry David Thoreau\n\nCourage is a small word for a long morning.\n- Mum\n\n“Fortune favours the prepared mind.” Louis Pasteur.';
  const as = (split: Split, text = PAGE) => read(text, { split }).lessons.map((l) => [l.number ?? null, l.body, l.who ?? null]);

  it.each(['paragraphs', 'numbers'] as Split[])('%s: a line that is only a number stays the number', (split) => {
    expect(as(split)).toEqual([
      ['26#06', 'Our life is frittered away by detail. Simplify!', ['Henry David Thoreau']],
      [null, 'Courage is a small word for a long morning.', ['Mum']],
      [null, '“Fortune favours the prepared mind.”', ['Louis Pasteur']],
    ]);
  });

  it('lines', () => {
    expect(as('lines')).toEqual([
      ['26#06', 'Our life is frittered away by detail. Simplify!', ['Henry David Thoreau']],
      [null, 'Courage is a small word for a long morning.', ['Mum']],
      [null, '“Fortune favours the prepared mind.”', ['Louis Pasteur']],
    ]);
  });

  it('one: the number is not in its text, and a second one is listed', () => {
    const r = read('26#06\nOne.\n26#07\nTwo.', { split: 'one' });
    expect(r.lessons).toMatchObject([{ number: '26#06', body: 'One.\nTwo.' }]);
    expect(r.leftOut.map((l) => l.s)).toEqual(['26#07']);
  });

  it('bullets and numbered lists wherever they stand; without any, as if nothing had been chosen', () => {
    expect(as('bullets', 'Some talk.\n* One\n* Two\n    * and more').map(([, body]) => body)).toEqual(['One', 'Two\nand more']);
    expect(as('list', '(1) One\n(2) Two').map(([, body]) => body)).toEqual(['One', 'Two']);
    expect(as('list', 'One.\n\nTwo.').map(([, body]) => body)).toEqual(['One.', 'Two.']);
  });

  it('labels on top hold for each lesson, whatever he chose', () => {
    const page = 'Who: Kabir\nThemes: love\n\nOne.\nTwo.\n\nThree.';
    for (const [split, count] of [['paragraphs', 2], ['lines', 3], ['rules', 1]] as Array<[Split, number]>) {
      const r = read(page, { split });
      expect(r.lessons.map((l) => [l.who, l.themes]), split).toEqual(Array.from({ length: count }, () => [['Kabir'], ['love']]));
      expect(r.leftOut).toEqual([]);
    }
    expect(read('Themes: time\n\nOne.\n\nThemes: path\n\nTwo.', { split: 'paragraphs' }).lessons.map((l) => [l.body, l.themes])).toEqual([['One.', ['time']], ['Two.', ['path']]]);
  });

  it('a heading above bullets is still their heading', () => {
    const r = read('Marcus Aurelius\n- One.\n- Two.\n\n12 March\n- Three.', { split: 'bullets' });
    expect(r.lessons.map((l) => [l.body, l.who ?? null, l.date ?? null])).toEqual([['One.', ['Marcus Aurelius'], null], ['Two.', ['Marcus Aurelius'], null], ['Three.', null, '2026-03-12']]);
  });

  it('a line of dashes ends a paragraph, stands in one lesson as text, and is nobody', () => {
    const page = 'One.\n---\nTwo.';
    expect(as('paragraphs', page)).toEqual([[null, 'One.', null], [null, 'Two.', null]]);
    expect(as('one', page)).toEqual([[null, 'One.\n---\nTwo.', null]]);
  });

  it('one for each line: the bullets go, and single words are no names', () => {
    expect(as('lines', '- Patience\n- Courage\n- “One.”\n- Rumi').map(([, body, who]) => [body, who])).toEqual([['Patience', null], ['Courage', null], ['“One.”', ['Rumi']]]);
  });

  it('says how a mixed page was divided', () => {
    const r = read('- One.\n- Two.\n\n“Three.” — Rumi\n\nQuote\tAuthor\nFour.\tKabir');
    expect(r).toMatchObject({ split: 'bullets', splits: ['bullets', 'paragraphs', 'cells'] });
    expect(read('26#1\nOne.\n\n#\nTwo.').split).toBe('numbers');
  });
});

describe('a day below bullets', () => {
  const lessons = (text: string) => read(text).lessons.map((l) => [l.body, l.date]);

  it('that comes again and again is of the one above it', () => {
    expect(lessons('- Reply before lunch.\n\n12 March 2026\n\n- Bring an umbrella.\n\n14 March 2026')).toEqual([['Reply before lunch.', '2026-03-12'], ['Bring an umbrella.', '2026-03-14']]);
  });

  it('that stands at the end alone may be for all of them, and is asked about', () => {
    expect(lessons('- Reply before lunch.\n- Bring an umbrella.\n\n12 March 2026').slice(0, 2)).toEqual([['Reply before lunch.', undefined], ['Bring an umbrella.', undefined]]);
    expect(checks('- Reply before lunch.\n- Bring an umbrella.\n\n12 March 2026')[2]).toEqual(['It stands outside the list']);
  });
});

describe('one label or one day on top', () => {
  const [one, two] = ['“You can tell whether a man is clever by his answers.”', '“Nations are but their morals.”'];
  const pages = [`${one} — Naguib Mahfouz\n${two} — Ahmed Shawqi`, `${one}\n— Naguib Mahfouz\n${two}\n— Ahmed Shawqi`, `- ${one} — Naguib Mahfouz\n- ${two} — Ahmed Shawqi`];

  it.each([
    ['Themes: wit', { themes: ['wit'] }],
    ['#wit', { themes: ['wit'] }],
    ['12 March 2026', { date: '2026-03-12' }],
    ['Date: 12 March 2026', { date: '2026-03-12' }],
    ['From: The Beggar', { from: [{ title: 'The Beggar' }] }],
    ['التاريخ: ١٢ مارس ٢٠٢٦', { date: '2026-03-12' }],
  ])('%s holds for all below it, when none of them has its own', (top, gives) => {
    for (const page of pages) for (const gap of ['\n', '\n\n']) {
      expect(read(top + gap + page).lessons, top + gap + page).toMatchObject([{ body: one, who: ['Naguib Mahfouz'], ...gives }, { body: two, who: ['Ahmed Shawqi'], ...gives }]);
    }
  });

  it('and only for the first one when another has its own', () => {
    expect(read(`Themes: wit\n${one} — Naguib Mahfouz\nThemes: morals\n${two} — Ahmed Shawqi`).lessons.map((l) => l.themes)).toEqual([['wit'], ['morals']]);
  });
});

describe('labels behind bullets', () => {
  const lessons = (text: string) => read(text).lessons.map((l) => [l.body, l.who, l.themes]);
  const want = [['One thing.', ['Seneca'], ['wit']], ['Another thing.', ['Kabir'], ['morals']]];

  it.each([
    ['each label in its own bullet', '- Quote: One thing.\n- Author: Seneca\n- Themes: wit\n- Quote: Another thing.\n- Author: Kabir\n- Themes: morals'],
    ['the text below them', '- Who: Seneca\n- Themes: wit\nOne thing.\n- Who: Kabir\n- Themes: morals\nAnother thing.'],
    ['the text between them, and a blank line', '- Who: Seneca\nOne thing.\n- Themes: wit\n\n- Who: Kabir\nAnother thing.\n- Themes: morals'],
    ['the text in a bullet without a label', '- One thing.\n- Who: Seneca\n- Themes: wit\n- Another thing.\n- Who: Kabir\n- Themes: morals'],
  ])('%s: two lessons', (_, text) => {
    expect(lessons(text)).toEqual(want);
  });
});
