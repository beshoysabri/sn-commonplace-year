import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewReference, createNewSource } from '../data';
import { knownIn, readLessons, type ReadOptions } from './index';
import { isNameUnder, nameLine, readCredit } from './names';

const said = (credit: string, options: ReadOptions = { year: 2026 }) => {
  const [l] = readLessons(`“One.” — ${credit}`, options).lessons;
  return { who: l.who ?? [], from: l.from?.map((w) => w.title) ?? [], checks: l.checks };
};
const book = { ...createEmptyYear(2026), sources: ['Seneca', 'Mum'].map((n) => createNewSource(n)), references: ['1984', 'Thinking, Fast and Slow'].map((t) => createNewReference(t)) };

describe('what stands behind a name', () => {
  it.each([
    ['Seneca, Letters from a Stoic', 'Letters from a Stoic'],
    ['Rainer Maria Rilke, Letters to a Young Poet', 'Letters to a Young Poet'],
    ['Kazuo Ishiguro, An Artist of the Floating World', 'An Artist of the Floating World'],
    ['Seneca, Letters from a Stoic, p. 28', 'Letters from a Stoic'],
    ['Marcus Aurelius, Meditations (Kindle Location 712)', 'Meditations'],
    ['ابن خلدون، المقدمة، الفصل الثالث', 'المقدمة'],
    ['طه حسين، الأيام، الجزء الأول', 'الأيام'],
  ])('%s: the book', (credit, title) => {
    expect(said(credit).from).toEqual([title]);
  });

  it.each([
    ['Socrates, Greek philosopher', 'Greek philosopher'],
    ['Abraham Lincoln, 16th President of the United States', '16th President of the United States'],
    ['Mona Samir, March 2026', 'March 2026'],
    ['جلال الدين الرومي، شاعر', 'شاعر'],
  ])('%s: no book, and said', (credit, dropped) => {
    expect(said(credit)).toMatchObject({ from: [], checks: [`Not kept: ${dropped}`] });
  });

  it('a phrase in small letters is hardly a title: it is asked about', () => {
    expect(said('Mum, on the phone')).toEqual({ who: ['Mum'], from: ['on the phone'], checks: ['Taken as the book: on the phone'] });
  });

  it('a book the year has is one, even when it is called 1984', () => {
    expect(said('George Orwell, 1984', knownIn(book))).toEqual({ who: ['George Orwell'], from: ['1984'], checks: [] });
    expect(said('Daniel Kahneman, Thinking, Fast and Slow', knownIn(book)).from).toEqual(['Thinking, Fast and Slow']);
    expect(said('George Orwell, 1984')).toMatchObject({ from: [], checks: ['Not kept: 1984'] });
  });

  it('a title keeps the comma it was written with', () => {
    expect(readCredit('أحمد شوقي، الشوقيات، الأعمال الكاملة').from[0].title).toBe('الشوقيات، الأعمال الكاملة');
  });

  it('“from The Prophet” names a book and nobody', () => {
    expect(said('from The Prophet')).toMatchObject({ who: [], from: ['The Prophet'] });
    expect(said('من كتاب النبي')).toMatchObject({ who: [], from: ['النبي'] });
    expect(said('From the metro')).toMatchObject({ who: ['From the metro'], from: [] });
  });

  it('only a year behind a name is a year', () => {
    expect(said('Robert Frost 1914')).toMatchObject({ who: ['Robert Frost'], checks: ['Not kept: 1914'] });
    expect(said('Andre 3000').who).toEqual(['Andre 3000']);
    expect(nameLine('— My rule for 2026')).toBe('My rule for 2026');
    expect(readCredit('My rule for 2026').who).toEqual(['My rule for 2026']);
  });
});

describe('who can stand behind a dash', () => {
  it.each(['Will', 'May', 'Can', 'Yoda!', 'Rumi?', 'Mark Twain (attrib.)', 'My mother', 'The Buddha', 'Martin Luther King, Jr.'])('%s', (name) => {
    expect(nameLine(`— ${name}`)).toBe(name);
    expect(readLessons(`26#30\nFestina lente.\n— ${name}`, { year: 2026 }).lessons[0]).toMatchObject({ body: 'Festina lente.', who: [name] });
  });

  it.each(['Really?', 'Friday', 'Today', '--', 'I keep forgetting this.', 'to be continued'])('not %s', (line) => {
    expect(nameLine(`— ${line}`)).toBeNull();
  });

  it('a day behind a dash is the day', () => {
    expect(readLessons('Festina lente.\n— 12 March 2026', { year: 2026 }).lessons[0]).toMatchObject({ body: 'Festina lente.', date: '2026-03-12' });
  });

  it('behind a hyphen only what surely is somebody; the rest stays as it was typed', () => {
    const under = (line: string) => readLessons(`26#30\nLeave before the party is over.\n- ${line}`, { year: 2026 }).lessons[0];
    for (const name of ['my mother', 'A friend at work', 'The Dalai Lama', 'Karim Adel']) expect(under(name).who, name).toEqual([name]);
    for (const line of ['the best part', 'My favourite line', 'Not today', 'All of it', 'Today']) {
      expect([under(line).who, under(line).body], line).toEqual([undefined, `Leave before the party is over.\n- ${line}`]);
    }
  });

  it('a name, or an item below a heading', () => {
    const options = { year: 2026 };
    expect(isNameUnder('Aristotle', 'Happiness depends upon ourselves', options)).toBe(true);
    expect(isNameUnder('علي بن أبي طالب', 'الصبر مفتاح الفرج', options)).toBe(true);
    expect(isNameUnder('Henry David Thoreau', 'Know thyself', options)).toBe(true);
    for (const [item, above] of [['Focus', 'Work'], ['Deep Focus', 'Work'], ['Mum', 'What I miss most:'], ['Patience', '12 March'], ['Patience', 'January'], ['Rest', 'Next Friday:'], ['من جد وجد', 'الصبر']]) {
      expect(isNameUnder(item, above, options), `${above} / ${item}`).toBe(false);
    }
  });
});

describe('an Arabic name right behind a quotation', () => {
  const read = (text: string) => readLessons(text, { year: 2026 }).lessons;

  it.each(['«%q» %n', '«%q.» %n', '«%q» (%n)', '«%q»، %n', '"%q" %n'])('%s: a guess, as Arabic has no capitals to show it', (form) => {
    const [quote, name] = ['الحياة كد والموت راحة لمن فهم', 'جبران خليل جبران'];
    const text = form.replace('%q', quote).replace('%n', name);
    expect(read(text)).toMatchObject([{ body: text.slice(0, text.indexOf(quote) + quote.length + (form.includes('.') ? 2 : 1)), who: [name], checks: ['The name is a guess'] }]);
  });

  it('three of them below each other are three lessons', () => {
    const list = '«من جد وجد ومن زرع حصد» علي بن أبي طالب\n«الحياة كد والموت راحة لمن فهم» جبران خليل جبران\n«وما نيل المطالب بالتمني» أحمد شوقي';
    expect(read(list).map((l) => l.who)).toEqual([['علي بن أبي طالب'], ['جبران خليل جبران'], ['أحمد شوقي']]);
  });

  it.each(['«لا» جملة كاملة', '«الباب المفتوح رزق للناس» قالت جدتي', '«الصبر مفتاح الفرج دائما» كلام جميل', '«الصبر مفتاح الفرج» هو ما تعلمته من أبي', '«كل شيء بخير» كتبت على الجدار.'])('%s is his own sentence', (text) => {
    expect(read(text)).toMatchObject([{ body: text, checks: [] }]);
    expect(read(text)[0].who).toBeUndefined();
  });
});

describe('behind a hyphen in Arabic, as in English', () => {
  const under = (line: string) => readLessons(`26#40\nالصبر مفتاح الفرج\n- ${line}`, { year: 2026 }).lessons[0];

  it.each(['أحمد شوقي', 'علي بن أبي طالب', 'صديق في العمل', 'رجل من القاهرة', 'مثل شعبي'])('%s is somebody', (name) => {
    expect(under(name)).toMatchObject({ body: 'الصبر مفتاح الفرج', who: [name] });
  });

  it.each(['في القاهرة', 'كل يوم', 'من أجمل ما سمعت', 'يا سلام', 'اليوم', 'مرة أخرى', 'الحمد لله'])('%s is a word of his', (line) => {
    expect(under(line).body).toBe(`الصبر مفتاح الفرج\n- ${line}`);
    expect(under(line).who).toBeUndefined();
  });

  it('and the line above such a word is no heading, without a number either', () => {
    expect(readLessons('الصبر مفتاح الفرج\n- في القاهرة', { year: 2026 }).lessons).toMatchObject([{ body: 'الصبر مفتاح الفرج\n- في القاهرة', checks: [] }]);
    expect(readLessons('أحمد شوقي\n- وما نيل المطالب بالتمني', { year: 2026 }).lessons).toMatchObject([{ body: 'وما نيل المطالب بالتمني', who: ['أحمد شوقي'] }]);
  });

  it.each([
    ['- من كتاب النبي', undefined, 'النبي'],
    ['— من رواية آنا كارنينا', undefined, 'آنا كارنينا'],
    ['- من كتاب «النبي» لجبران خليل جبران', ['جبران خليل جبران'], 'النبي'],
    ['- من ديوان «السيف والقلم» للمتنبي', ['المتنبي'], 'السيف والقلم'],
    ['- from The Prophet', undefined, 'The Prophet'],
    ['- from “The Prophet” by Kahlil Gibran', ['Kahlil Gibran'], 'The Prophet'],
  ])('%s names the book', (line, who, title) => {
    const [l] = readLessons(`“A quotation from a book.”\n${line}`, { year: 2026 }).lessons;
    expect([l.body, l.who?.length ? l.who : undefined, l.from?.map((w) => w.title), l.checks]).toEqual(['“A quotation from a book.”', who, [title], []]);
  });
});

describe('where a list puts its names', () => {
  const year = { ...createEmptyYear(2026), sources: [createNewSource('Kahlil Gibran')] };
  const [one, two, three] = ['“You can tell whether a man is clever by his answers.”', '“You talk when you cease to be at peace with your thoughts.”', '“Nations are but their morals.”'];
  const read = (text: string) => readLessons(text, knownIn(year)).lessons.map((l) => [l.body, l.who?.join('; ')]);
  const all = [[one, 'Naguib Mahfouz'], [two, 'Kahlil Gibran'], [three, 'Ahmed Shawqi']];

  it.each([
    ['above, in paragraphs of their own', `Naguib Mahfouz\n\n${one}\n\nKahlil Gibran\n\n${two}\n\nAhmed Shawqi\n\n${three}`],
    ['right above', `Naguib Mahfouz\n${one}\nKahlil Gibran\n${two}\nAhmed Shawqi\n${three}`],
    ['right above, with a colon', `Naguib Mahfouz:\n${one}\nKahlil Gibran:\n${two}\nAhmed Shawqi:\n${three}`],
    ['above, pair by pair', `Naguib Mahfouz\n${one}\n\nKahlil Gibran\n${two}\n\nAhmed Shawqi\n${three}`],
    ['above, in a numbered list', `1. Naguib Mahfouz\n${one}\n2. Kahlil Gibran\n${two}\n3. Ahmed Shawqi\n${three}`],
    ['below, in paragraphs of their own', `${one}\n\nNaguib Mahfouz\n\n${two}\n\nKahlil Gibran\n\n${three}\n\nAhmed Shawqi`],
    ['right below', `${one}\nNaguib Mahfouz\n${two}\nKahlil Gibran\n${three}\nAhmed Shawqi`],
    ['below, in a numbered list', `1. ${one}\nNaguib Mahfouz\n2. ${two}\nKahlil Gibran\n3. ${three}\nAhmed Shawqi`],
  ])('%s: each goes with its own quotation', (_, text) => {
    expect(read(text)).toEqual(all);
  });

  it('without quotation marks too, when a name is known or the list does it to its end', () => {
    const [a, b, c] = [one, two, three].map((s) => s.slice(1, -1));
    const want = [[a, 'Naguib Mahfouz'], [b, 'Kahlil Gibran'], [c, 'Ahmed Shawqi']];
    expect(read(`Naguib Mahfouz\n\n${a}\n\nKahlil Gibran\n\n${b}\n\nAhmed Shawqi\n\n${c}`)).toEqual(want);
    expect(read(`${a}\n\nNaguib Mahfouz\n\n${b}\n\nKahlil Gibran\n\n${c}\n\nAhmed Shawqi`)).toEqual(want);
    expect(read(`1. ${a}\nNaguib Mahfouz\n2. ${b}\nKahlil Gibran\n3. ${c}\nAhmed Shawqi`)).toEqual(want);
    expect(read(`• ${a} (Naguib Mahfouz)\n• ${b} (Kahlil Gibran)\n• ${c} (Ahmed Shawqi)`)).toEqual(want);
  });

  it('who was guessed is said, and who is known is not', () => {
    const { lessons } = readLessons(`Naguib Mahfouz\n\n${one}\n\nKahlil Gibran\n\n${two}`, knownIn(year));
    expect(lessons.map((l) => l.checks)).toEqual([['Taken as the name: Naguib Mahfouz'], []]);
  });

  it('a colon points down, whatever stands above', () => {
    expect(read(`${one}\n\nKahlil Gibran:\n\n${two}`)).toEqual([[one, undefined], [two, 'Kahlil Gibran']]);
    expect(read(`${one}\nKahlil Gibran:\n${two}`)).toEqual([[one, undefined], [two, 'Kahlil Gibran']]);
  });

  it('a name that could be of the one above or below says so; behind a dash it is of the one above', () => {
    const checks = (text: string) => readLessons(text, knownIn(year)).lessons.map((l) => [l.who?.join('; '), ...l.checks]);
    expect(checks(`${one}\n\nKahlil Gibran\n\n${two}`)).toEqual([['Kahlil Gibran', 'Its name stands between two texts'], [undefined]]);
    expect(checks(`${one}\nKahlil Gibran\n${two}`)).toEqual([['Kahlil Gibran', 'Its name stands between two texts'], [undefined]]);
    expect(checks(`${one}\n\n— Kahlil Gibran\n\n${two}`)).toEqual([['Kahlil Gibran'], [undefined]]);
  });

  it('an item without a name keeps none; a paragraph without one asks', () => {
    expect(read(`1. Naguib Mahfouz\n${one}\n2. ${two}\n3. Ahmed Shawqi\n${three}`)).toEqual([[one, 'Naguib Mahfouz'], [two, undefined], [three, 'Ahmed Shawqi']]);
    expect(readLessons(`Kahlil Gibran\n${one}\n\n${two}\n\nAhmed Shawqi\n${three}`, knownIn(year)).lessons.map((l) => [l.who?.join('; '), l.checks[0]])).toEqual([
      ['Kahlil Gibran', undefined],
      ['Kahlil Gibran', 'Its heading stands further up: Kahlil Gibran'],
      ['Ahmed Shawqi', 'Taken as the name: Ahmed Shawqi'],
    ]);
  });

  it('a heading of Markdown ends the text above it without a blank line', () => {
    expect(read(`${one}\n## Kahlil Gibran\n${two}`)).toEqual([[one, undefined], [two, 'Kahlil Gibran']]);
  });

  it('labels, days and hashtags stay with their lesson', () => {
    expect(readLessons(`Naguib Mahfouz\n${one}\nThemes: wit\n\nKahlil Gibran\n${two}\n#peace`, knownIn(year)).lessons).toMatchObject([
      { body: one, who: ['Naguib Mahfouz'], themes: ['wit'] },
      { body: two, who: ['Kahlil Gibran'], themes: ['peace'] },
    ]);
  });

  it('single words above are themes, and short thoughts of his stay lessons', () => {
    expect(readLessons(`Patience\n\n${one}\n\nCourage\n\n${two}`, { year: 2026 }).lessons).toMatchObject([
      { body: one, themes: ['Patience'], checks: ['Taken as a theme: Patience'] },
      { body: two, themes: ['Courage'], checks: ['Taken as a theme: Courage'] },
    ]);
    const his = ['Coffee first', 'Reply before lunch and forget it.', 'Slow down', 'Bring an umbrella for someone else.'];
    expect(readLessons(his.join('\n\n'), { year: 2026 }).lessons.map((l) => l.body)).toEqual(his);
    expect(readLessons('- Reply before lunch (and forget it)\n- Bring an umbrella for someone else (always)', { year: 2026 }).lessons.map((l) => l.who)).toEqual([undefined, undefined]);
  });
});

describe('a title before its author, and a name behind the number', () => {
  const year = { ...createEmptyYear(2026), sources: ['Seneca', 'Marcus Aurelius'].map((n) => createNewSource(n)) };

  it.each([
    ['Letters from a Stoic, Seneca', 'Seneca', 'Letters from a Stoic'],
    ['The Stranger, Albert Camus', 'Albert Camus', 'The Stranger'],
    ['War and Peace, Leo Tolstoy', 'Leo Tolstoy', 'War and Peace'],
    ['الشحاذ على الباب، نجيب محفوظ', 'نجيب محفوظ', 'الشحاذ على الباب'],
  ])('%s: turned round, and said', (credit, who, title) => {
    expect(said(credit, knownIn(year))).toEqual({ who: [who], from: [title], checks: [`Taken as the book: ${title}`] });
  });

  it.each([
    ['The Dalai Lama, Freedom in Exile', 'The Dalai Lama', 'Freedom in Exile'],
    ['Marcus Aurelius, The Inner Citadel', 'Marcus Aurelius', 'The Inner Citadel'],
    ['Augustine of Hippo, City of God', 'Augustine of Hippo', 'City of God'],
    ['علي بن أبي طالب، نهج البلاغة', 'علي بن أبي طالب', 'نهج البلاغة'],
  ])('%s: the usual order', (credit, who, title) => {
    expect(said(credit, knownIn(year))).toMatchObject({ who: [who], from: [title] });
  });

  it('“26#40 — Marcus Aurelius” above a text says who; any other words there are the title', () => {
    const first = (head: string, below = '') => readLessons(`26#40 ${head}\nOur life is what our thoughts make it.${below}`, knownIn(year)).lessons[0];
    expect(first('— Marcus Aurelius')).toMatchObject({ who: ['Marcus Aurelius'], body: 'Our life is what our thoughts make it.' });
    expect(first('— Marcus Aurelius').title).toBeUndefined();
    expect(first('— On waiting')).toMatchObject({ title: 'On waiting', checks: [] });
    expect(first('— Naguib Mahfouz')).toMatchObject({ title: 'Naguib Mahfouz', checks: ['May be the name: Naguib Mahfouz'] });
    expect(first('— On waiting', '\n— Seneca')).toMatchObject({ title: 'On waiting', who: ['Seneca'] });
    expect(readLessons('26#40 — Our life is what our thoughts make it.\n— Seneca', knownIn(year)).lessons).toMatchObject([{ body: 'Our life is what our thoughts make it.', who: ['Seneca'] }]);
    expect(readLessons('26#40 — Marcus Aurelius', knownIn(year)).lessons).toMatchObject([{ body: '', who: ['Marcus Aurelius'] }]);
  });

  it('“by” on a line of its own is as good as a dash', () => {
    expect(readLessons('Our life is what our thoughts make it.\nby Naguib Mahfouz, The Beggar', { year: 2026 }).lessons).toMatchObject([{ body: 'Our life is what our thoughts make it.', who: ['Naguib Mahfouz'], from: [{ title: 'The Beggar' }] }]);
    expect(readLessons('حياتنا هي ما تصنعه أفكارنا.\nبقلم نجيب محفوظ', { year: 2026 }).lessons).toMatchObject([{ body: 'حياتنا هي ما تصنعه أفكارنا.', who: ['نجيب محفوظ'] }]);
    expect(readLessons('I found the best café\nby accident', { year: 2026 }).lessons).toMatchObject([{ body: 'I found the best café\nby accident' }]);
  });
});
