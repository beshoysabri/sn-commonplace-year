import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { makePlan } from './plan';
import { rowsFromHtml } from './reading/cells';
import { cellsToText, cellText, clearBlock, copyBlock, fillDown, hasNumbers, pasteBlock, readClipboard, setCell, swapNumbers, type ColumnId } from './table';
import type { CommonplaceYear } from '../types/commonplace';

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
});
