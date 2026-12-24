import { describe, expect, it } from 'vitest';
import { compareTexts, pairUp, type BookLesson, type PageLesson } from './match';

/** Both ways round: it must not matter which of the two is in the book. */
const both = (a: string, b: string) => [compareTexts(a, b), compareTexts(b, a)];

describe('the same words', () => {
  it.each([
    ['Work is love made visible.', '“Work is love made visible.”'],
    ['Men are disturbed, not by things', 'men are disturbed not by things!'],
    ['Life’s longing for itself', "Life's longing for itself"],
    ['الصبر مفتاح الفرج', 'الصَّبْرُ مِفْتَاحُ الفَرَجِ.'],
    ['على قدر أهل العزم تأتي العزائم', '«على قدر أهل العزم تأتى العزائم»'],
    ['————', '————'],
  ])('%s = %s', (a, b) => {
    for (const r of both(a, b)) expect(r).toMatchObject({ same: true, alone: true, numbered: true });
  });
});

describe('one sentence with a correction in it needs no number', () => {
  it.each([
    ['a word misspelt', 'Our life is frittered away by detail.', 'Our life is fritered away by detail.'],
    ['another ending', 'Our life is frittered away by detail.', 'Our life is frittered away by details.'],
    ['a word written apart', 'I shall meet with the busybody, the ungrateful, the envious.', 'I shall meet with the busy-body, the ungrateful, the envious.'],
    ['a small word more', 'The unexamined life is not worth living.', 'The unexamined life is not worth much living.'],
    ['words added at the end', 'The unexamined life is not worth living.', 'The unexamined life is not worth living for a human being.'],
    ['one word added at the end', 'Leave the last word on the table. Someone hungrier will take it.', 'Leave the last word on the table. Someone hungrier will take it tonight.'],
    ['a sentence added', 'Our life is frittered away by detail.', 'Our life is frittered away by detail. Simplify, simplify.'],
    ['words put into a long one', 'Answer the message you have been avoiding before you open a new one.', 'Answer the message you have been avoiding all week before you open a new one.'],
    ['a second line', 'Bring an umbrella for someone else.', 'Bring an umbrella for someone else.\nIt is always raining on somebody.'],
    ['Arabic, a letter lost', 'الصبر مفتاح الفرج', 'الصبر مفتح الفرج'],
    ['Arabic, words added at the end', 'لا تؤجل عمل اليوم', 'لا تؤجل عمل اليوم إلى الغد'],
    ['a verse finished', 'ما كل ما يتمنى المرء يدركه', 'ما كل ما يتمنى المرء يدركه\nتجري الرياح بما لا تشتهي السفن'],
    ['Chinese', '千里之行，始於足下', '千里之行始于足下'],
  ])('%s', (_, a, b) => {
    for (const r of both(a, b)) expect(r).toMatchObject({ same: false, alone: true, numbered: true });
  });
});

describe('without the number it is another sentence, and a note when it is much like one', () => {
  it.each([
    ['one word of meaning for another', 'Never go to bed angry with your wife.', 'Never go to bed angry with your son.'],
    ['easy and hard', 'Answer the easy message first.', 'Answer the hard message first.'],
    ['a not', 'Life is a problem to be solved.', 'Life is not a problem to be solved.'],
    ['nothing for not', 'The heart has its reasons, which reason does not know.', 'The heart has its reasons, of which reason knows nothing.'],
    ['a word put into a short one', 'Answer the message first.', 'Answer the hard message first.'],
    ['a short one finished', 'Never go to bed angry.', 'Never go to bed angry with your wife.'],
    ['another translation', 'Too late loved I Thee, O Thou Beauty of ancient days, yet ever new!', 'Late have I loved you, O Beauty ever ancient, ever new, late have I loved you!'],
    ['small words only', 'Be kind to strangers.', 'Be kind to yourself.'],
    ['one quote out of two', 'Make haste slowly. /\nWhile we are postponing, life speeds by.', 'While we are postponing, life speeds by.'],
    ['Arabic, one word for another', 'لا تؤجل اتصالاً بأمك.', 'لا تؤجل اتصالاً بأبيك.'],
    ['Arabic, a proverb and its brother', 'الصبر مفتاح الفرج', 'الصبر مفتاح النجاح'],
    ['Arabic, a short one finished', 'من جد وجد', 'من جد وجد ومن زرع حصد'],
  ])('%s', (_, a, b) => {
    for (const r of both(a, b)) expect(r).toMatchObject({ alone: false, close: true });
  });

  it.each([
    ['The obstacle is the way.', 'The way is the goal.'],
    ['The obstacle is the way.', 'The journey is the destination.'],
    ['The obstacle is the way.', 'The only way out is through.'],
    ['Be kind to the one who is rude to you.', 'Be the one who is on time.'],
    ['It is not the end of the world.', 'It is not the critic who counts.'],
    ['We are what we repeatedly do.', 'We are what we think.'],
    ['If you want to go fast, go alone.', 'If you want to go far, go together.'],
    ['The best way to learn is to teach.', 'The best way to predict the future is to invent it.'],
    ['The best way to learn is to teach.', 'The best way out is always through.'],
    ['Close the laptop before the argument.', 'Open the window before the apology.'],
    ['Love is the absence of judgment.', 'Judgment is the absence of love.'],
    ['Simplicity, simplicity, simplicity!', 'Simplicity is the last thing one learns.'],
    ['He who has a why to live can bear almost any how.', 'He who is brave is free.'],
    ['من جد وجد', 'من زرع حصد'],
    ['في التأني السلامة', 'في العجلة الندامة'],
    ['الصبر مفتاح الفرج', 'العمل مفتاح النجاح'],
    ['الوقت من ذهب', 'السكوت من ذهب'],
    ['خير الكلام ما قل ودل', 'خير الأمور أوسطها'],
    ['اطلبوا العلم ولو في الصين', 'اطلبوا العلم من المهد إلى اللحد'],
    ['على قدر أهل العزم تأتي العزائم', 'وتأتي على قدر الكرام المكارم'],
    ['كن أنت من يعتذر أولا', 'كن أنت من يصل في الموعد'],
    ['千里之行，始於足下', '上善若水'],
  ])('%s – %s: the same small words, nothing else, not even with the same number', (a, b) => {
    for (const r of both(a, b)) expect(r).toMatchObject({ alone: false, numbered: false, close: false });
  });
});

describe('with the same number it is the same lesson when the two are alike', () => {
  it.each([
    ['one word of meaning for another', 'Answer the message you have been avoiding.', 'Answer the letter you have been avoiding.'],
    ['another translation', 'Men are disturbed, not by things, but by the principles and notions which they form concerning things.', 'Men are disturbed not by things, but by the views which they take of things.'],
    ['a quote finished', 'Simplicity, simplicity, simplicity!', 'Simplicity, simplicity, simplicity! I say, let your affairs be as two or three, and not a hundred or a thousand.'],
    ['a quote cut', 'Know thyself, says the wall, and nothing in excess.', 'Know thyself.'],
    ['a second quote under the first', 'Our life is frittered away by detail.', 'Our life is frittered away by detail. /\nSimplify, simplify.'],
    ['hardly a word of meaning', 'This too shall pass.', 'This shall pass.'],
    ['Arabic, a word exchanged', 'الصبر مفتاح الفرج', 'الصبر مفتاح النجاح'],
  ])('%s', (_, a, b) => {
    for (const r of both(a, b)) expect(r.numbered).toBe(true);
  });
});

/** "26#1 Text" as the two sides have it; brought-in lessons begin with ">". */
const page = (...lines: string[]): PageLesson[] =>
  lines.map((l) => {
    const m = /^(\d+ )?(.*)$/s.exec(l)!;
    return { number: m[1]?.trim() ?? null, text: m[2] };
  });
const book = (...lines: string[]): BookLesson[] =>
  lines.map((l) => {
    const m = /^(>)?(\d+) (.*)$/s.exec(l)!;
    return { number: m[2], text: m[3], ...(m[1] ? { brought: true } : {}) };
  });

describe('a list that starts again at 1', () => {
  const old = book(
    '1 Be kind to the one who is rude to you.',
    '2 Call your mother on Sundays.',
    '3 It is not the end of the world.',
    '4 Never go to bed angry with your wife.',
    '5 الصبر مفتاح الفرج',
  );

  it('writes over nothing', () => {
    const p = pairUp(page('1 Be the one who is on time.', '2 The best way to learn is to teach.', '3 It is not the critic who counts.', '4 Never argue with someone who is hungry.', '5 العمل مفتاح النجاح'), old);
    expect(p.lesson).toEqual([null, null, null, null, null]);
    expect(p.like).toEqual([null, null, null, null, null]);
    expect(p.believed).toBe(false);
  });

  it('makes a doubt of a sentence that is only much like the one with its number', () => {
    const p = pairUp(page('1 Be the one who is on time.', '2 The best way to learn is to teach.', '4 Never go to bed angry with your son.', '5 الصبر مفتاح النجاح'), old);
    expect(p.lesson).toEqual([null, null, null, null]);
    expect(p.like).toEqual([null, null, 3, 4]);
  });

  it('still finds what is there already, under whatever number', () => {
    const p = pairUp(page('1 It is not the critic who counts.', '2 Call your mother on Sundays.', '7 It is not the end of the world.'), old);
    expect(p.lesson).toEqual([null, 1, 2]);
  });
});

describe('a list whose numbers are the book’s', () => {
  it('corrects by number, and a taken number with other words is a new lesson', () => {
    const old = book('1 Answer the easy message first.', '2 Say the hard thing early.', '3 Men are disturbed, not by things, but by the principles and notions which they form concerning things.', '4 Know thyself.');
    const p = pairUp(page('1 Answer the hard message first.', '2 Say the hard thing early.', '3 Men are disturbed not by things, but by the views which they take of things.', '4 Bring an umbrella.', '5 A new one.'), old);
    expect(p).toEqual({ lesson: [0, 1, 2, null, null], like: [null, null, null, null, null], other: [false, false, false, false, false], believed: true, astray: 1 });
  });

  it('a number without a text is that lesson', () => {
    const p = pairUp(page('2 ', '9 '), book('1 One thing.', '2 Another thing.'));
    expect(p.lesson).toEqual([1, null]);
  });

  it('a free number of its own makes a new lesson of a near copy, not of the same words', () => {
    const old = book('6 Our life is frittered away by detail.', '7 The obstacle is the way.');
    const p = pairUp(page('40 Our life is fritered away by detail.', '41 The obstacle is the way.'), old);
    expect(p.lesson).toEqual([null, 1]);
    expect(p.like).toEqual([0, null]);
  });
});

describe('lessons that were brought onto the page', () => {
  it('exchange their numbers and stay themselves', () => {
    const p = pairUp(page('2 The first text.', '1 The second text.'), book('>1 The first text.', '>2 The second text.'));
    expect(p.lesson).toEqual([0, 1]);
  });

  it('move on by one for a new lesson between them, one of them corrected', () => {
    const p = pairUp(
      page('1 Alpha comes before.', '2 Something wholly new.', '3 Beta walks behind the tram.', '4 Gamma never answered the letter.'),
      book('>1 Alpha comes before.', '>2 Beta walks behind the bus.', '>3 Gamma never answered the letter.'),
    );
    expect(p.lesson).toEqual([0, null, 1, 2]);
  });

  it('are found by their number when everything was rewritten, and that is said', () => {
    expect(pairUp(page('5 Completely different words.'), book('>5 When you’re sad, learn something.'))).toMatchObject({ lesson: [0], other: [true] });
    expect(pairUp(page('5 When you’re sad, bake something.'), book('>5 When you’re sad, learn something.'))).toMatchObject({ lesson: [0], other: [false] });
    expect(pairUp(page('5 Completely different words.'), book('5 When you’re sad, learn something.')).lesson).toEqual([null]);
  });

  it('joined under the first, or divided in two, the first keeps its number', () => {
    const joined = pairUp(page('6 Our life is frittered away by detail. /\nSimplicity, simplicity, simplicity!'), book('>6 Our life is frittered away by detail.', '>7 Simplicity, simplicity, simplicity!'));
    expect(joined.lesson).toEqual([0]);
    const divided = pairUp(page('5 The road helps us on this road.', '29 What does not kill me makes me stronger.'), book('>5 The road helps us on this road. /\nWhat does not kill me makes me stronger.'));
    expect(divided.lesson).toEqual([0, null]);
    expect(divided.like).toEqual([null, null]);
  });
});

it('a text that is there twice is given to one lesson only', () => {
  expect(pairUp(page('Bring an umbrella.', 'Bring an umbrella.'), book('4 Bring an umbrella.')).lesson).toEqual([0, null]);
});

it('a name that still stands in the text of either side does not hide the lesson', () => {
  const old = book('1 “The unexamined life is not worth living.” Socrates');
  expect(pairUp([{ number: null, text: '“The unexamined life is not worth living.”', raw: '“The unexamined life is not worth living.” Socrates' }], old).lesson).toEqual([0]);
});
