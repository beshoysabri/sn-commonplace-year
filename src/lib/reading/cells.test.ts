import { describe, expect, it } from 'vitest';
import { cellsToText, hasNumbers } from '../table';
import { numberWriter } from '../numbering';
import { createEmptyYear, createNewLesson, createNewReference, createNewSource, createNewTheme } from '../data';
import { findColumns, lessonsFromRows, looksLikeCells, rowsFromHtml, rowsFromText, type Row } from './cells';
import { knownIn, readLessons, type ReadOptions } from './index';

const rows = (cells: string[][]): Row[] => cells.map((c, i) => ({ cells: c, lines: [i, i] }));
const read = (cells: string[][], options: ReadOptions = { year: 2026 }) => lessonsFromRows(rows(cells), options);
const looks = (text: string) => looksLikeCells(rowsFromText(text));

/** A sheet as Excel writes it: the source is 80 characters wide, a line break is `<br>` and a new line further in. */
const excel = (body: string) => `<html xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta name=Generator content="Microsoft Excel 15">
<style>
<!--table {mso-displayed-decimal-separator:"\\.";}-->
</style>
</head>
<body link="#0563C1">
<table border=0 cellpadding=0 cellspacing=0 width=640 style='border-collapse:
 collapse;width:480pt'>
<!--StartFragment-->
 <col width=64 span=2 style='width:48pt'>
${body}
<!--EndFragment-->
</table>
</body>
</html>`;

describe('a table that was copied', () => {
  it('from Excel: the ends of its source lines are no line breaks', () => {
    const html = excel(` <tr height=20 style='height:15.0pt'>
  <td height=20 class=xl65 width=64 style='width:48pt'>Some men are born posthumously,
  and it is only the day after tomorrow
  that belongs to them.</td>
  <td class=xl65>Friedrich
  Nietzsche</td>
 </tr>
 <tr height=20>
  <td height=20>Caminante, no hay camino,<br>
    se hace camino al andar.</td>
  <td>Antonio Machado</td>
 </tr>`);
    expect(rowsFromHtml(html)).toEqual([
      ['Some men are born posthumously, and it is only the day after tomorrow that belongs to them.', 'Friedrich Nietzsche'],
      ['Caminante, no hay camino,\nse hace camino al andar.', 'Antonio Machado'],
    ]);
  });

  it('a merged cell takes up the rows and the columns it covers', () => {
    const html = excel(` <tr><td>One.</td><td rowspan=3>Lao Tzu</td><td>path</td></tr>
 <tr><td>Two.</td><td>work</td></tr>
 <tr><td>Three.</td><td>time</td></tr>
 <tr><td colspan=2>Four, over two columns.</td><td>love</td></tr>`);
    expect(rowsFromHtml(html)).toEqual([
      ['One.', 'Lao Tzu', 'path'],
      ['Two.', 'Lao Tzu', 'work'],
      ['Three.', 'Lao Tzu', 'time'],
      ['Four, over two columns.', '', 'love'],
    ]);
  });

  it('from Google Sheets, and with paragraphs in a cell as Word and Docs give them', () => {
    const sheets = `<meta charset='utf-8'><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}--></style><table data-sheets-root="1"><colgroup><col width="100"/></colgroup><tbody><tr><td>على قدر أهل العزم<br/>تأتي العزائم</td><td>المتنبي</td></tr></tbody></table>`;
    expect(rowsFromHtml(sheets)).toEqual([['على قدر أهل العزم\nتأتي العزائم', 'المتنبي']]);
    const docs = `<table><tr><td><p><span>Festina lente.</span></p><p>Make haste
      slowly.</p></td><td><div>Augustus</div></td><td><ul><li>time</li><li>path</li></ul></td></tr></table>`;
    expect(rowsFromHtml(docs)).toEqual([['Festina lente.\nMake haste slowly.', 'Augustus', 'time\npath']]);
  });

  it('is taken only when it is all there is', () => {
    const table = '<table><tr><th>Born</th><td>1803</td></tr><tr><th>Died</th><td>1882</td></tr></table>';
    expect(rowsFromHtml(table)).toEqual([['Born', '1803'], ['Died', '1882']]);
    expect(rowsFromHtml(`<p>“Hitch your wagon to a star.”<br>— Ralph Waldo Emerson</p>${table}`)).toBeNull();
    expect(rowsFromHtml(`${table}<p>— Emerson</p>`)).toBeNull();
    expect(rowsFromHtml(`${table}${table}`)).toBeNull();
    expect(rowsFromHtml('<p>No table at all</p>')).toBeNull();
  });

  it('what runs or only looks is no text', () => {
    const html = '<table><tr><td><script>window.x = 2</script>26#40</td><td>A <b>bold</b> thought<style>td{color:red}</style></td></tr></table>';
    expect(rowsFromHtml(html)).toEqual([['26#40', 'A bold thought']]);
  });

  it('our own keeps its white space as it is', () => {
    const html = '<table data-commonplace-columns="number,text"><tr><td>26#1</td><td>A verse<br>   further in</td></tr></table>';
    expect(rowsFromHtml(html)).toEqual([['26#1', 'A verse\n   further in']]);
  });
});

describe('a text with tabs', () => {
  it.each([
    ['a list with bullets from Word', '•\tOne thing at a time.\n•\tMost important thing first.'],
    ['a list with numbers from Word', '1.\tBe kind to the unkind people.\n2.\tThey need it the most.'],
    ['an Arabic list from Word', '١.\tالصبر مفتاح الفرج\n٢.\tمن جد وجد'],
    ['a verse that is indented', 'Traveller, the path\n\tis made\n\tby walking.'],
    ['one line', 'Nothing here'],
  ])('%s is no table', (_, text) => {
    expect(looks(text)).toBe(false);
  });

  it('a poem has a tab between the halves of its lines; a column of names beside its sayings is a table', () => {
    expect(looks('على قدر أهل العزم تأتي العزائم\tوتأتي على قدر الكرام المكارم\nوتعظم في عين الصغير صغارها\tوتصغر في عين العظيم العظائم')).toBe(false);
    expect(looks('الناس نيام فإذا ماتوا\tعلي بن أبي طالب\nعلى قدر أهل العزم\tأبو الطيب المتنبي')).toBe(true);
    expect(looks('الصبر مفتاح الفرج\tمثل شعبي')).toBe(true);
  });

  it('a poem that a page draws as a table is a text; the same two columns out of a sheet are cells', () => {
    const halves = [['الدهر يومان ذا أمن وذا خطر', 'والعيش عيشان ذا صفو وذا كدر'], ['أما ترى البحر تعلو فوقه جيف', 'وتستقر بأقصى قاعه الدرر']];
    const table = (attributes = '') => `<table${attributes}>${halves.map((h) => `<tr>${h.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
    expect(rowsFromHtml(table())).toBeNull();
    expect(rowsFromHtml(table(' data-sheets-root="1"'))).toEqual(halves);
    expect(rowsFromHtml(table(' data-commonplace-columns="text,reflection"'))).toEqual(halves);
  });

  it('two filled cells beside each other are one', () => {
    expect(looks('Festina lente.\tAugustus\nKnow thyself.\tPausanias')).toBe(true);
    expect(looks('26#04\tmorning\n26#10\treason, love')).toBe(true);
  });
});

describe('which column is which', () => {
  const book = {
    ...createEmptyYear(2026),
    sources: ['Seneca', 'Lao Tzu'].map((n) => createNewSource(n)),
    themes: ['path', 'time'].map((n) => createNewTheme(n)),
    references: ['Walden', 'Tao Te Ching', 'Work / Life'].map((t) => createNewReference(t)),
  };

  it('what the year knows says it, whatever the order', () => {
    const cells = [
      ['The journey of a thousand li commenced with a single step.', 'Tao Te Ching', 'path', 'Lao Tzu'],
      ['While we are postponing, life speeds by.', 'Letters', 'time', 'Seneca'],
    ];
    expect(findColumns(cells, knownIn(book))).toMatchObject({ columns: ['body', 'from', 'themes', 'who'], header: false });
  });

  it('else the order of our own table: Who, Themes, From', () => {
    const cells = [
      ['26#01', 'There is no road; the road is made by walking.', 'Antonio Machado', 'beginnings', 'Campos de Castilla', '3 Jan'],
      ['26#02', 'Some things are in our control and others not.', 'Epictetus', 'judgment', 'Enchiridion', ''],
    ];
    expect(findColumns(cells, { year: 2026 }).columns).toEqual(['number', 'body', 'who', 'themes', 'from', 'date']);
  });

  it('a guess is said once, with what stands in the first row', () => {
    const [first, second] = read([
      ['Patience opens doors, in time.', 'Proverb', 'patience'],
      ['Know thyself, says the wall.', 'Pausanias', 'self'],
    ]);
    expect(first).toMatchObject({ who: ['Proverb'], themes: ['patience'], checks: ['The columns are a guess: “Proverb” as Who, “patience” as Themes'] });
    expect(second).toMatchObject({ who: ['Pausanias'], themes: ['self'], checks: [] });
  });

  it('12.03 is a day; 26.01, 26.02 are numbers in 2026', () => {
    const days = [['Kabir', '12.03'], ['Rumi', '14.04'], ['Hafez', '01.05']];
    expect(findColumns(days, { year: 2026 }).columns[1]).toBe('date');
    expect(hasNumbers(days, book)).toBe(false);
    expect(read(days).map((l) => [l.number, l.date])).toEqual([[undefined, '2026-03-12'], [undefined, '2026-04-14'], [undefined, '2026-05-01']]);
    expect(findColumns([['26.01', 'One.'], ['26.02', 'Two.']], { year: 2026 }).columns[0]).toBe('number');
  });

  it('numbers with nothing but a theme, a name or a date', () => {
    expect(read([['26#04', 'morning'], ['26#10', 'reason, love'], ['26#12', 'fate']]).map((l) => [l.number, l.body, l.themes])).toEqual([
      ['26#04', '', ['morning']],
      ['26#10', '', ['reason', 'love']],
      ['26#12', '', ['fate']],
    ]);
    expect(read([['Number', 'Who', 'Date'], ['26#17', 'my father', '6 May']])).toMatchObject([{ number: '26#17', body: '', who: ['my father'], date: '2026-05-06' }]);
  });

  it('names divided by a stroke are those of the quotes, also without the text', () => {
    expect(read([['Number', 'Who'], ['26#05', 'Seneca / Rumi'], ['26#06', 'Seneca; Rumi']])).toMatchObject([{ whoByQuote: [['Seneca'], ['Rumi']] }, { who: ['Seneca', 'Rumi'] }]);
  });

  it('numbers written the way this year writes them', () => {
    const y = { ...book, lessons: [createNewLesson('26-1', { body: 'One.' }), createNewLesson('26-2', { body: 'Two.' })], settings: { ...book.settings, numberFormat: 'YY-N' } };
    expect(findColumns([['26-1', 'morning'], ['26-2', 'fate']], knownIn(y)).columns[0]).toBe('number');
  });

  it('“Source” beside “Author” is the book', () => {
    expect(findColumns([['Quote', 'Author', 'Source'], ['x', 'y', 'z']], { year: 2026 }).columns).toEqual(['body', 'who', 'from']);
    expect(findColumns([['Quote', 'Source'], ['x', 'y']], { year: 2026 }).columns).toEqual(['body', 'who']);
  });

  it('a slash in the title of a book stays; beside two quotes it divides two books', () => {
    expect(read([['Text', 'From'], ['One thought.', 'Work / Life']], knownIn(book))[0].from).toEqual([{ title: 'Work / Life' }]);
    expect(read([['Text', 'From'], ['One thought.', 'Either / Or']])[0].from).toEqual([{ title: 'Either / Or' }]);
    expect(read([['Text', 'From'], ['“One.” / “Two.”', 'Walden / Faust']])[0].from).toEqual([{ title: 'Walden' }, { title: 'Faust' }]);
  });
});

describe('nothing in a sheet goes without a word', () => {
  it('a column that has no place is named', () => {
    const [l] = read([['Quote', 'Author', 'Page', 'Mood'], ['Patience opens doors.', 'Proverb', '12', 'calm']]);
    expect(l.checks).toEqual(['Not kept: Page 12', 'Not kept: Mood calm']);
  });

  it('a date nobody can read is said', () => {
    const [l] = read([['Quote', 'Date'], ['Call me when you land.', 'Mar 2024']]);
    expect(l).toMatchObject({ body: 'Call me when you land.', checks: ['“Mar 2024” is not a date'] });
  });

  it('a table of facts beside an article holds no lessons', () => {
    const r = readLessons('“Hitch your wagon to a star.”\n— Ralph Waldo Emerson\n\nBorn\t1803\nDied\t1882', { year: 2026 });
    expect(r.lessons).toHaveLength(1);
    expect(r.leftOut.map((l) => l.s)).toEqual(['Born\t1803', 'Died\t1882']);
  });
});

describe('cells that go onto the page as text', () => {
  const back = (cells: string[][], y = createEmptyYear(2026)) => {
    const text = cellsToText(cells, y)!;
    return [text.split('\n')[0], ...readLessons(text, knownIn(y)).lessons.map((l) => [l.number, l.body])];
  };

  it('1, 2, 3 in front are the places of a list, not a line of the text', () => {
    expect(back([['No', 'Quote'], ['1', 'Festina lente.'], ['2', 'Know thyself.']])).toEqual(['#1', ['1', 'Festina lente.'], ['2', 'Know thyself.']]);
  });

  it.each(['Lesson N', 'N/YY', 'N', 'YY-N'])('the numbers of a year that writes %s find their lessons', (numberFormat) => {
    const empty = createEmptyYear(2026);
    const settings = { ...empty.settings, numberFormat };
    const write = numberWriter({ ...empty, settings });
    const y = { ...empty, settings, lessons: [1, 2].map((i) => createNewLesson(write(i), { body: `Thought ${i}.` })) };
    const text = cellsToText([['Number', 'Text'], [write(1), 'Thought 1.'], [write(2), 'Thought 2, said better.']], y)!;
    const known = knownIn(y);
    const read = readLessons(text, known).lessons;
    expect(read.map((l) => l.body)).toEqual(['Thought 1.', 'Thought 2, said better.']);
    expect(read.map((l) => (/^\d+$/.test(l.number!) ? write(Number(l.number)) : l.number))).toEqual([write(1), write(2)]);
  });
});
