import { describe, expect, it } from 'vitest';
import { readLessons } from './index';

const read = (text: string) => readLessons(text, { year: 2026 });
const LISTS = ['1. “Festina lente.” — Augustus\n2. “Know thyself.” — Pausanias', '- Reply before lunch.\n- Bring an umbrella.', '26#30\nReply before lunch.\n\n26#31\nBring an umbrella.'];

describe('the talk of a chat around its list', () => {
  it.each([
    'Here are 10 quotes about patience:', 'Sure!', 'Certainly! Below are the quotes with themes added:', 'Here’s a cleaned-up version of your list', "I've sorted the lessons by theme.",
    'Done! Here is the corrected list.', 'إليك عشرة اقتباسات عن الصبر:', 'بالتأكيد! إليك القائمة مع الأسماء:',
  ])('%s', (talk) => {
    for (const list of LISTS) expect(read(`${talk}\n\n${list}`), list).toMatchObject({ lessons: [{}, {}], leftOut: [{ s: talk }] });
  });

  it.each([
    'Would you like me to add themes as well?', 'Would you like these as a table?', 'Do you want me to group them by theme?', "Let me know if you'd like more quotes!", 'I hope this helps! Let me know if you need anything else.',
    "If you'd like, I can also translate them into Arabic.", 'Shall I continue with the rest?', 'The other lessons are unchanged.', "Is there anything else you'd like me to add?",
    'هل تريد أن أضيف المزيد؟', 'أخبرني إذا كنت تريد المزيد.', 'إذا أردت، يمكنني ترجمتها إلى الإنجليزية.', 'أتمنى أن تكون هذه القائمة مفيدة.',
  ])('%s', (talk) => {
    for (const list of LISTS) expect(read(`${list}\n\n${talk}`), list).toMatchObject({ lessons: [{}, {}], leftOut: [{ s: talk }] });
  });
});

describe('his own sentences that sound a little like it', () => {
  const OWN = [
    'Should I write to him first?', 'Do I want more, or do I want enough?', 'Can we turn the day around by sleeping?', 'I can write only when the house is asleep.', 'I can also make bread now.',
    'Let me know the end first, says my father of every film.', 'I hope that it rains tomorrow.', 'Feel free, and then feel responsible.', 'If you need a list for joy, just start with bread.',
    'The rest is silence, and the same as it was.', 'Great lists are never finished', 'Of course names matter', 'Below the surface, all lines meet',
    'هل تريد أن ترتاح أم أن تصل؟', 'إذا أردت أن تطاع فاطلب ما يستطاع', 'أتمنى أن يطول هذا المساء.', 'يمكنني أن أنتظر.',
  ];

  it.each(OWN)('%s', (line) => {
    expect(read(line).lessons.map((l) => l.body)).toEqual([line]);
    expect(read(`Reply before lunch.\n\n${line}\n\nBring an umbrella.`).lessons.map((l) => l.body)).toEqual(['Reply before lunch.', line, 'Bring an umbrella.']);
    expect(read(`26#30\n${line}`).lessons.map((l) => l.body)).toEqual([line]);
  });

  it('whatever stands alone on the page is what he wants to write down', () => {
    for (const line of ['Would you like me to add themes as well?', 'Here are the lessons of a bad week:', 'هل تريد المزيد؟']) expect(read(line).lessons.map((l) => l.body), line).toEqual([line]);
  });
});

describe('a page of quotation signs alone', () => {
  it('holds no lesson, whatever way to divide it was chosen for the page before', () => {
    for (const page of ['>', '> ', '>\n>', '\t']) {
      for (const split of [undefined, 'numbers', 'list', 'rules', 'bullets', 'paragraphs', 'lines', 'one'] as const) {
        expect(readLessons(page, { year: 2026, split }).lessons, `${JSON.stringify(page)} as ${split}`).toEqual([]);
      }
    }
  });
});

describe('pages and documents as they are copied', () => {
  const says = (text: string) => read(text).lessons.map((l) => [l.body, l.who?.join('; ') ?? '', l.from?.[0].title ?? '', l.themes?.join(', ') ?? '', l.reflection ?? '']);

  it('one list below the other without a blank line: each heading holds for its own', () => {
    const list = (a: string, b: string) => `Reading\n${a}A reader lives a thousand lives. — George Martin\n${b}Not all readers are leaders. — Harry Truman\nWork\n${a}Love what you do. — Steve Jobs`;
    for (const text of [list('• ', '• '), list('1. ', '2. ')]) {
      expect(says(text), text).toEqual([
        ['A reader lives a thousand lives.', 'George Martin', '', 'Reading', ''],
        ['Not all readers are leaders.', 'Harry Truman', '', 'Reading', ''],
        ['Love what you do.', 'Steve Jobs', '', 'Work', ''],
      ]);
    }
    expect(says('الصبر\n- الصبر مفتاح الفرج — مثل\n- من صبر ظفر — علي\nالعلم\n- العلم نور — مثل').map((l) => l[3])).toEqual(['الصبر', 'الصبر', 'العلم']);
    // The end of a line that was broken is no heading.
    expect(says('Reading\n• A reader lives a thousand lives\nbefore he dies\n• Not all readers are leaders')[0][0]).toBe('A reader lives a thousand lives\nbefore he dies');
  });

  it('a Mac puts a tab in front of the mark, and it is no table', () => {
    for (const mark of ['•', '1.']) {
      expect(says(`\t${mark}\tDiscipline equals freedom. — Jocko Willink\n\t${mark === '•' ? mark : '2.'}\tBegin anywhere. — John Cage`)).toEqual([
        ['Discipline equals freedom.', 'Jocko Willink', '', '', ''],
        ['Begin anywhere.', 'John Cage', '', '', ''],
      ]);
    }
  });

  it('the likes on a page of Goodreads are nobody’s name and nobody’s thought', () => {
    const want = [['“Be yourself.”', 'Oscar Wilde', '', 'be-yourself, honesty', ''], ['“So many books, so little time.”', 'Frank Zappa', '', '', '']];
    const tight = '“Be yourself.”\n― Oscar Wilde\ntags: be-yourself, honesty\n159866 likes\nLike\n“So many books, so little time.”\n― Frank Zappa\n94,331 likes\nLike';
    for (const text of [tight, `Popular Quotes\n\n${tight.replace(/\n(?!―)/g, '\n\n')}`]) {
      expect(says(text), text).toEqual(want);
      expect(read(text).leftOut.map((l) => l.s).filter((s) => /like/i.test(s))).toEqual(['159866 likes', 'Like', '94,331 likes', 'Like']);
    }
  });

  it('with the author above a quote, the title below it is the book', () => {
    const text = 'Marcus Aurelius\n“You have power over your mind.”\n— Meditations\n\nSeneca\n“We suffer more often in imagination.”\n— Letters from a Stoic';
    expect(says(text).map((l) => l.slice(1, 3))).toEqual([['Marcus Aurelius', 'Meditations'], ['Seneca', 'Letters from a Stoic']]);
    expect(read(text).lessons[0].checks).toContain('Taken as the book: Meditations');
    // A theme above and a name below stay what they are.
    expect(says('Patience\n“We suffer more often in imagination.”\n— Seneca\n\nCourage\n“Fortune favors the bold.”\n— Virgil').map((l) => l.slice(1, 4))).toEqual([['Seneca', '', 'Patience'], ['Virgil', '', 'Courage']]);
  });
});
