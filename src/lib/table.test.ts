import { describe, expect, it } from 'vitest';
import { createNewTheme, createSampleYear } from './data';
import { makePlan } from './plan';
import { rowsFromHtml } from './reading/cells';
import { bareCell, cellsToText, cellText, clearBlock, copyBlock, fillDown, hasNumbers, pasteBlock, readClipboard, readPaste, setCell, swapNumbers, type ColumnId } from './table';
import { sourcesOfTheWhole, splitSynthesis } from './fragments';
import { setLink } from './ops';
import { seeded } from '../test/random';
import { randomYear } from '../test/randomYear';
import type { CommonplaceYear, Lesson } from '../types/commonplace';

const lesson = (y: CommonplaceYear, number: string) => y.lessons.find((l) => l.number === number)!;
const cell = (y: CommonplaceYear, number: string, c: ColumnId) => cellText(y, lesson(y, number), c);
const COLUMNS: ColumnId[] = ['number', 'text', 'who', 'themes', 'from', 'date', 'title', 'reflection', 'original'];
const ids = (y: CommonplaceYear, ...numbers: string[]) => numbers.map((n) => lesson(y, n).id);
const shown = (y: CommonplaceYear, columns = COLUMNS) => ({ rows: y.lessons.map((l) => l.id), columns });

describe('one cell', () => {
  it('writing back what stands there changes nothing', () => {
    const y = createSampleYear();
    for (const l of y.lessons) for (const c of COLUMNS) expect(setCell(y, l.id, c, cellText(y, l, c)).data, `${l.number} ${c}`).toBe(y);
  });

  it('names by quote, for the lesson, and one name for all of it', () => {
    const y = createSampleYear();
    const id = lesson(y, '23#2').id;
    expect(cell(y, '23#2', 'who')).toBe('Hannibal / Rumi / Kabir / Søren Kierkegaard / Helena Petrovna Blavatsky');
    const one = setCell(y, id, 'who', 'Carl Jung').data;
    expect(cell(one, '23#2', 'who')).toBe('Carl Jung');
    expect(lesson(one, '23#2').bodyAttributions).toBeUndefined();
    const two = setCell(y, id, 'who', 'Rumi / Kabir');
    expect(two.problem).toBe('5 quotes, 2 names');
    expect(cell(two.data, '23#2', 'who')).toBe('Rumi; Kabir');
    expect(cell(setCell(y, id, 'who', 'a / b / ? / c; d / e').data, '23#2', 'who')).toBe('a / b / ? / c; d / e');
  });

  it('dates as they are typed, and nothing that is none', () => {
    const y = createSampleYear();
    const id = lesson(y, '23#1').id;
    for (const typed of ['12 mar', '12 3', '12/3', 'March 12', '2023-03-12', '١٢ مارس']) {
      expect(cell(setCell(y, id, 'date', typed).data, '23#1', 'date'), typed).toBe('12 Mar');
    }
    expect(setCell(y, id, 'date', '31 Feb')).toEqual({ data: y, problem: '“31 Feb” is not a date' });
  });

  it('a name with a comma in who and from, a comma between themes', () => {
    const y = createSampleYear();
    const id = lesson(y, '23#1').id;
    expect(cell(setCell(y, id, 'who', 'Martin Luther King, Jr.').data, '23#1', 'who')).toBe('"Martin Luther King, Jr."');
    expect(cell(setCell(y, id, 'themes', 'الصبر، path').data, '23#1', 'themes')).toBe('الصبر, path');
    expect(cell(setCell(y, id, 'from', 'Memories, Dreams, Reflections').data, '23#1', 'from')).toBe('Memories, Dreams, Reflections');
  });

  it('a number moves the lesson to its place; a taken one is refused, or swapped', () => {
    const y = createSampleYear();
    const moved = setCell(y, lesson(y, '23#1').id, 'number', '23#9').data;
    expect(moved.lessons.map((l) => l.number)).toEqual(['23#2', '23#3', '23#4', '23#5', '23#9']);
    expect(setCell(y, lesson(y, '23#1').id, 'number', '23#04')).toEqual({ data: y, problem: '23#04 is another lesson' });
    const swapped = swapNumbers(y, ...(ids(y, '23#1', '23#4') as [string, string]));
    expect(swapped.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    expect(cell(swapped, '23#1', 'who')).toBe('Alan Watts');
  });
});

describe('blocks', () => {
  it('fills down and clears', () => {
    const y = createSampleYear();
    const rows = ids(y, '23#2', '23#4', '23#5');
    const filled = fillDown(y, { rows, columns: ['themes', 'date'] });
    expect(['23#4', '23#5'].map((n) => [cell(filled, n, 'themes'), cell(filled, n, 'date')])).toEqual([['path', '14 Feb'], ['path', '14 Feb']]);
    const cleared = clearBlock(filled, { rows, columns: ['number', 'themes'] });
    expect(rows.map((id) => cleared.lessons.find((l) => l.id === id)!.themeIds.length)).toEqual([0, 0, 0]);
    expect(cleared.lessons.map((l) => l.number)).toEqual(y.lessons.map((l) => l.number));
  });

  it('one value fills every selected cell, one row every selected row', () => {
    const y = createSampleYear();
    const rows = ids(y, '23#1', '23#4', '23#5');
    const one = pasteBlock(y, [['silence']], { rows, columns: ['themes'] }, shown(y));
    expect(one.cells).toBe(3);
    expect(['23#1', '23#4', '23#5'].map((n) => cell(one.data, n, 'themes'))).toEqual(['silence', 'silence', 'silence']);
    const row = pasteBlock(y, [['Kabir', 'path']], { rows, columns: ['who'] }, shown(y));
    expect(['23#1', '23#5'].map((n) => [cell(row.data, n, 'who'), cell(row.data, n, 'themes')])).toEqual([['Kabir', 'path'], ['Kabir', 'path']]);
  });

  it('a larger block is written once, over the rows as they are shown', () => {
    const y = createSampleYear();
    const order = { rows: ids(y, '23#5', '23#4', '23#1'), columns: COLUMNS };
    const p = pasteBlock(y, [['a'], ['b'], ['c']], { rows: ids(y, '23#5'), columns: ['title'] }, order);
    expect(['23#5', '23#4', '23#1', '23#2'].map((n) => cell(p.data, n, 'title'))).toEqual(['a', 'b', 'c', '']);
  });

  it('rows past the end become lessons only when they bring a text', () => {
    const y = createSampleYear();
    const p = pasteBlock(y, [['One more.', 'Kabir'], ['Another.', ''], ['', 'Rumi']], { rows: ids(y, '23#5'), columns: ['text'] }, shown(y));
    expect(p.added).toHaveLength(1);
    expect(p.homeless).toBe(1);
    expect([cell(p.data, '23#5', 'text'), cell(p.data, '23#6', 'text')]).toEqual(['One more.', 'Another.']);
  });

  it('pasted names find the people who are there, and make each new one once', () => {
    const y = createSampleYear();
    const p = pasteBlock(y, [['carl jung'], ['Simone Weil'], ['simone weil']], { rows: ids(y, '23#1'), columns: ['who'] }, shown(y));
    expect(p.data.sources.map((s) => s.name).filter((n) => /jung|weil/i.test(n))).toEqual(['Carl Jung', 'Simone Weil']);
  });
});

describe('to a spreadsheet and back', () => {
  const y = createSampleYear();
  const all = shown(y);

  it.each(['text', 'html'] as const)('as %s: every lesson is recognised and nothing has changed', (how) => {
    const copied = copyBlock(y, all, true);
    const rows = readClipboard(copied.text, how === 'html' ? rowsFromHtml(copied.html) : null, 'number');
    expect(hasNumbers(rows, y)).toBe(true);
    const plan = makePlan(cellsToText(rows, y)!, y);
    expect(plan.items.map((i) => [i.kind, i.changes])).toEqual(y.lessons.map(() => ['same', []]));
  });

  it('sorted, corrected and with a cell emptied: the right lessons change', () => {
    const rows = readClipboard(copyBlock(y, all, true).text, null, 'number');
    const [head, ...body] = rows;
    body.reverse();
    const who = head.indexOf('Who');
    const themes = head.indexOf('Themes');
    body.find((r) => r[0] === '23#4')![who] = 'Alan W. Watts';
    body.find((r) => r[0] === '23#3')![themes] = '';
    const plan = makePlan(cellsToText([head, ...body], y)!, y);
    expect(plan.items.filter((i) => i.kind === 'changed').map((i) => [i.number, i.changes.map((c) => [c.field, c.after, c.on])])).toEqual([
      // Probably Alan Watts, whom the year knows: asked about, not taken for somebody new.
      ['23#4', [['who', 'Alan W. Watts', false]]],
      ['23#3', [['themes', '', true]]],
    ]);
  });

  it('a quotation mark at the start of a cell stays', () => {
    const rows = readClipboard('23#1\t"Simplify, simplify." I wrote it on the fridge.\n23#2\t"Two\nlines"', null, 'number');
    expect(rows).toEqual([['23#1', '"Simplify, simplify." I wrote it on the fridge.'], ['23#2', 'Two\nlines']]);
  });

  it('a verse copied from a page goes into one cell of text, names one to a row', () => {
    expect(readClipboard('One\nTwo\n', null, 'text')).toEqual([['One\nTwo']]);
    expect(readClipboard('One\nTwo\n', null, 'who')).toEqual([['One'], ['Two']]);
  });

  it('the empty lines between paragraphs are no cells, and empty none', () => {
    expect(readPaste('Kabir\n\nRumi\n\n\nHafez\n', '', 'who', y).cells).toEqual([['Kabir'], ['Rumi'], ['Hafez']]);
    expect(readPaste('Kabir\n\nRumi\nHafez', '<p>Kabir</p><p>Rumi<br>Hafez</p>', 'who', y).cells).toEqual([['Kabir'], ['Rumi'], ['Hafez']]);
    // A column with a gap in it keeps its gap.
    expect(readPaste('Kabir\nRumi\n\nHafez', '', 'who', y).cells).toEqual([['Kabir'], ['Rumi'], [''], ['Hafez']]);
  });

  it('a verse in a cell stays one cell in Excel', () => {
    const { html } = copyBlock(setCell(y, y.lessons[0].id, 'text', 'One\nTwo').data, { rows: ids(y, '23#1', '23#2'), columns: ['text', 'who'] }, false);
    expect(html).toMatch(/^<style>br \{ mso-data-placement: same-cell; \}<\/style><table /);
    expect(rowsFromHtml(html)![0][0]).toBe('One\nTwo');
    expect(readPaste('', html, 'text', y).cells![0][0]).toBe('One\nTwo');
  });
});

describe('a number as he types it', () => {
  const typed = (y: CommonplaceYear, number: string, text: string) => {
    const { data, problem } = setCell(y, lesson(y, number).id, 'number', text);
    return problem ?? data.lessons.map((l) => l.number).join(' ');
  };

  it('is this year’s, in this year’s style, in any digits', () => {
    const y = createSampleYear();
    for (const text of ['30', '#30', '٣٠', '23#30', '٢٣#٣٠']) expect(typed(y, '23#5', text), text).toBe('23#1 23#2 23#3 23#4 23#30');
    const padded = { ...y, lessons: y.lessons.map((l) => ({ ...l, number: l.number.replace('#', '#0') })) };
    expect(typed(padded, '23#05', '7')).toBe('23#01 23#02 23#03 23#04 23#07');
    expect(typed(padded, '23#02', '1a')).toBe('23#01 23#01a 23#03 23#04 23#05');
  });

  it('is refused when it is none, or another lesson has it', () => {
    const y = createSampleYear();
    expect(typed(y, '23#5', 'n')).toBe('“n” is not a number');
    expect(typed(y, '23#5', '')).toBe('A lesson needs a number');
    expect(typed(y, '23#5', '٤')).toBe('23#4 is another lesson');
    expect(typed(y, '23#5', '23#5')).toBe('23#1 23#2 23#3 23#4 23#5');
  });

  it('a whole column of them can move down by one', () => {
    const y = createSampleYear();
    const down = pasteBlock(y, [['23#3'], ['23#4'], ['23#5'], ['23#6']], { rows: ids(y, '23#2'), columns: ['number'] }, shown(y));
    expect([down.cells, down.refused, down.data.lessons.map((l) => l.number)]).toEqual([4, 0, ['23#1', '23#3', '23#4', '23#5', '23#6']]);
    expect(down.data.lessons[1].body).toBe(lesson(y, '23#2').body);
    // Three would have to stay for the last one to be free: only what fits is written, and the rest is counted.
    const clash = pasteBlock(y, [['23#3'], ['n'], ['23#9']], { rows: ids(y, '23#2'), columns: ['number'] }, shown(y));
    expect([clash.cells, clash.refused, clash.problems]).toEqual([1, 2, ['“n” is not a number', '23#3 is another lesson']]);
    expect(clash.data.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#5', '23#9']);
  });
});

describe('names in a cell', () => {
  it('a name that is here stays whole, also under several quotes', () => {
    const y = setCell(createSampleYear(), lesson(createSampleYear(), '23#1').id, 'who', '').data;
    const first = lesson(y, '23#1').id;
    const two = setCell(setCell(y, lesson(y, '23#5').id, 'text', 'One. /\nTwo.').data, first, 'who', 'Latin/English proverb').data;
    const filled = fillDown(two, { rows: [first, lesson(two, '23#5').id], columns: ['who'] });
    expect(cell(filled, '23#5', 'who').replace(/"/g, '')).toBe('Latin/English proverb');
    expect(filled.sources.map((s) => s.name).filter((n) => /Latin|English/.test(n))).toEqual(['Latin/English proverb']);
  });

  it('with a sign in it that divides names is one name, however it is written into a cell', () => {
    const sample = createSampleYear();
    const [a, b] = ids(sample, '23#1', '23#3');
    const names = { themes: ['المزمور ٢٣', 'خوف، رعدة', 'خوف، رعدة، رجاء', 'calm, quiet', '#one'], from: ['Faust; A Tragedy', 'كليلة؛ ودمنة', 'Work / Life'], who: ['Martin Luther King, Jr.', 'AC / DC', 'Latin/English proverb', 'أبو؛ حيان'] };
    const quoted = (list: string[]) => list.map((n) => `"${n}"`);
    for (const [column, sign] of [['themes', ', '], ['from', '; '], ['who', '; ']] as const) {
      const y = setCell(sample, a, column, quoted(names[column]).join(sign)).data;
      const list = y[column === 'who' ? 'sources' : column === 'from' ? 'references' : 'themes'];
      const has = (year: CommonplaceYear, id: string) => {
        const l = year.lessons.find((x) => x.id === id)!;
        return (column === 'who' ? l.sourceIds : column === 'from' ? l.referenceIds : l.themeIds).map((x) => list.findIndex((e) => e.id === x));
      };
      const all = has(y, a);
      expect([new Set(all).size, all.includes(-1)], column).toEqual([names[column].length, false]);
      expect(has(fillDown(y, { rows: [a, b], columns: [column] }), b), `${column} filled down`).toEqual(all);
      // Copied and pasted, and typed without the marks: one after the other, and all in one field.
      expect(has(setCell(y, b, column, cellText(y, y.lessons.find((l) => l.id === a)!, column)).data, b), `${column} pasted`).toEqual(all);
      names[column].forEach((n, i) => expect(has(setCell(y, b, column, n).data, b), n).toEqual([all[i]]));
      if (column !== 'who') expect(has(setCell(y, b, column, names[column].join(sign)).data, b), `${column} typed`).toEqual(all);
    }
  });

  it('filled down is the same person or theme, not another one that is written alike', () => {
    const sample = createSampleYear();
    const [a, b] = ids(sample, '23#1', '23#3');
    const [plain, plus] = [createNewTheme('C'), createNewTheme('C++')];
    const y = setLink({ ...sample, themes: [...sample.themes, plain, plus] }, [a], 'themes', plus.id, true);
    expect(lesson(fillDown(y, { rows: [a, b], columns: ['themes'] }), '23#3').themeIds).toEqual(lesson(y, '23#1').themeIds);
    // Names stand by their quotes where there are as many, and else belong to the lesson.
    const both = ids(sample, '23#2', '23#4');
    const five = setCell(sample, both[1], 'text', lesson(sample, '23#2').body).data;
    expect(cell(fillDown(five, { rows: both, columns: ['who'] }), '23#4', 'who')).toBe(cell(five, '23#2', 'who'));
    const one = lesson(fillDown(sample, { rows: both, columns: ['who'] }), '23#4');
    expect([one.sourceIds, one.bodyAttributions]).toEqual([lesson(sample, '23#2').sourceIds, undefined]);
  });

  it('correcting one leaves the others where they were', () => {
    const y = createSampleYear();
    const id = lesson(y, '23#2').id;
    const jung = y.sources.find((s) => s.name === 'Carl Jung')!;
    const both = setLink(y, [id], 'sources', jung.id, true);
    expect(cell(both, '23#2', 'who')).toMatch(/Helena Petrovna Blavatsky; Carl Jung$/);
    for (const [from, to] of [['Helena Petrovna Blavatsky', 'H. P. Blavatsky'], ['Carl Jung', 'C. G. Jung']]) {
      const next = setCell(both, id, 'who', cell(both, '23#2', 'who').replace(from, to)).data;
      const said = (ids_: string[]) => ids_.map((x) => next.sources.find((s) => s.id === x)!.name);
      expect(said(lesson(next, '23#2').bodyAttributions![4])).toEqual([from.startsWith('Helena') ? to : 'Helena Petrovna Blavatsky']);
      expect(said(lesson(next, '23#2').sourceIds).at(-1)).toBe(from.startsWith('Carl') ? to : 'Carl Jung');
    }
  });

  it('read back from the cell as they are, in any year', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const y = randomYear(seeded(seed));
      for (const a of y.lessons) {
        for (const c of COLUMNS) expect(setCell(y, a.id, c, cellText(y, a, c)).data, `${seed} ${a.number} ${c}`).toBe(y);
        // The same words in another lesson with as many quotes, and nobody of its own as a whole, say the same there.
        const alike = (l: Lesson) => splitSynthesis(l.body).length === splitSynthesis(a.body).length && (!l.bodyAttributions || sourcesOfTheWhole(l).length === 0);
        for (const b of y.lessons.filter((l) => l !== a && alike(l))) {
          for (const c of ['who', 'themes', 'from'] as const) {
            const { data } = setCell(y, b.id, c, cellText(y, a, c));
            expect(cellText(data, data.lessons.find((l) => l.id === b.id)!, c), `${seed} ${a.number} ${b.number} ${c}`).toBe(cellText(y, a, c));
          }
        }
      }
    }
  });
});

describe('what a paste is', () => {
  const y = createSampleYear();
  const table = (rows: string[][], more = '') => `<table${more}>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;

  it('one text goes whole into one cell: a list from Word, a verse, a page with a table in it', () => {
    for (const text of ['•\tOne thing at a time.\n•\tMost important thing first.', '1.\tBe kind.\n2.\tThey need it.', 'The path\n\tis made\n\tby walking.']) {
      expect(readPaste(text, '', 'text', y), text).toEqual({ text });
    }
    const page = 'Self-Reliance\nTo be yourself.\nAuthor\tYear\nEmerson\t1841\nAnd that is all.';
    expect(readPaste(page, `<h2>Self-Reliance</h2><p>To be yourself.</p>${table([['Author', 'Year'], ['Emerson', '1841']])}<p>And that is all.</p>`, 'text', y)).toEqual({ text: page });
    expect(readPaste('•\tKabir\n•\tRumi', '', 'who', y)).toEqual({ cells: [['Kabir'], ['Rumi']] });
  });

  it('a verse with a tab between its halves is a text where the copy says so', () => {
    const verse = 'على قدر أهل العزم تأتي العزائم\tوتأتي على قدر الكرام المكارم\nوتعظم في عين الصغير صغارها\tوتصغر في عين العظيم العظائم';
    const html = `<html><body>${verse.split('\n').map((l) => `<p class="MsoNormal" dir="RTL">${l.replace('\t', '<span style="mso-tab-count:1"> </span>')}</p>`).join('')}</body></html>`;
    expect(readPaste(verse, html, 'text', y)).toEqual({ text: verse });
    // Rows from an answer in a chat stand in a block of code: those are cells.
    const rows = 'The river flows.\tKabir\nWhat you seek is seeking you.\tRumi';
    expect(readPaste(rows, `<pre><code>${rows}</code></pre>`, 'text', y).cells).toEqual([['The river flows.', 'Kabir'], ['What you seek is seeking you.', 'Rumi']]);
  });

  it('cells are cells, with the names of their columns when these stand above them', () => {
    const rows = [['Kabir', 'path'], ['Rumi', 'love']];
    const tabs = (r: string[][]) => r.map((x) => x.join('\t')).join('\n');
    expect(readPaste(tabs(rows), `<style>td {}</style>${table(rows)}`, 'who', y)).toEqual({ cells: rows });
    const headed = [['Author', 'Quote', 'Notes', 'Stars'], ['Kabir', 'The river flows.', 'mine', '5']];
    expect(readPaste(tabs(headed), table(headed), 'text', y)).toEqual({ cells: headed.slice(1), heading: headed[0], columns: ['who', 'text', 'reflection', null] });
    // Three themes, the first of them called "lesson": no heading.
    expect(readPaste('lesson\npath\nwork', table([['lesson'], ['path'], ['work']]), 'themes', y)).toEqual({ cells: [['lesson'], ['path'], ['work']] });
  });

  it('what was copied here knows its columns, wherever it is dropped', () => {
    const three = copyBlock(y, { rows: ids(y, '23#2', '23#3'), columns: ['who', 'themes', 'from'] }, false);
    expect(three.html).toContain('data-commonplace-columns="who,themes,from"');
    expect(readPaste(three.text, three.html, 'text', y).columns).toEqual(['who', 'themes', 'from']);
    const numbered = copyBlock(y, { rows: ids(y, '23#2'), columns: ['number', 'text'] }, true);
    expect(readPaste(numbered.text, numbered.html, 'number', y)).toEqual({ cells: [['23#2', lesson(y, '23#2').body]], heading: ['Number', 'Text'], columns: ['number', 'text'] });
    const themes = copyBlock(y, { rows: ids(y, '23#2', '23#3'), columns: ['themes'] }, false);
    expect(readPaste(themes.text, themes.html, 'title', y)).toEqual({ cells: [['path'], ['method, ego']] });
  });

  it('one cell is its bare words, on the way out and on the way in', () => {
    const two = setCell(y, lesson(y, '23#5').id, 'text', 'He said "two"\nlines.').data;
    const one = copyBlock(two, { rows: ids(two, '23#5'), columns: ['text'] }, false);
    expect(one.text).toBe('He said "two"\nlines.');
    expect(readPaste(one.text, one.html, 'text', two)).toEqual({ text: 'He said "two"\nlines.' });
    const sheet = '<google-sheets-html-origin><span data-sheets-root="1">x</span>';
    expect(bareCell('"One\nTwo"', sheet)).toBe('One\nTwo');
    expect(bareCell('"He said ""two""\nlines."', '')).toBe('He said "two"\nlines.');
    // Marks around a verse that comes from no sheet are his own.
    expect(bareCell('"One\nTwo"', '<p>"One<br>Two"</p>')).toBe('"One\nTwo"');
    expect(bareCell('"One"', sheet)).toBe('"One"');
  });
});

describe('a paste says what it could not do', () => {
  it('cells beyond the last column shown, and cells that were refused', () => {
    const y = createSampleYear();
    const usual: ColumnId[] = ['number', 'text', 'who', 'themes', 'from', 'date'];
    const wide = pasteBlock(y, [['One.', 'Kabir', 'path', 'Songs', '3 Mar', 'Begin', '']], { rows: [], columns: ['text'] }, shown(y, usual));
    expect([wide.cells, wide.added.length, wide.noPlace]).toEqual([5, 1, 1]);
    const dates = pasteBlock(y, [['3 Mar'], ['soon'], ['later']], { rows: ids(y, '23#1'), columns: ['date'] }, shown(y, usual));
    expect([dates.cells, dates.refused, dates.problems]).toEqual([1, 2, ['“soon” is not a date', '“later” is not a date']]);
  });

  it('with the names of its columns nothing is lost, and what is not shown is said', () => {
    const y = createSampleYear();
    const p = pasteBlock(y, [['Seneca / Kabir', 'One. /\nTwo.', 'Mine.', '5']], { rows: [], columns: ['date'] }, shown(y, ['number', 'text', 'who']), ['who', 'text', 'reflection', null]);
    const l = p.data.lessons.at(-1)!;
    expect([l.body, l.reflection, p.unseen, p.noPlace]).toEqual(['One. /\nTwo.', 'Mine.', ['reflection'], 1]);
    // The names came before the text and still belong to its quotes.
    expect(cell(p.data, l.number, 'who')).toBe('Seneca / Kabir');
  });
});
