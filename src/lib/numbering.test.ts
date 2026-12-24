import { describe, expect, it } from 'vitest';
import { compareNumbers, insertByNumber, nextNumber, numberDispenser, numberKey, readNumber, typedNumber } from './numbering';
import { createEmptyYear, createNewLesson, createSampleYear } from './data';
import { DEFAULT_SETTINGS } from '../types/commonplace';

const year = (numbers: string[], numberFormat = 'YY#N') => ({
  year: 2024,
  settings: { ...DEFAULT_SETTINGS, numberFormat },
  lessons: numbers.map((number) => ({ number })),
});

describe('lesson numbers', () => {
  it('reads the styles in use', () => {
    expect(readNumber('24#07')).toMatchObject({ prefix: '24#', yy: 24, index: 7, width: 2, suffix: '' });
    expect(readNumber('2024.7')).toMatchObject({ prefix: '2024.', yy: 24, index: 7 });
    expect(readNumber('L-24-001')).toMatchObject({ prefix: 'L-24-', yy: 24, index: 1, width: 3 });
    expect(readNumber('24#07-2')).toMatchObject({ yy: 24, index: 7, suffix: '-2' });
    expect(readNumber('24#7a')).toMatchObject({ index: 7, suffix: 'a' });
    expect(readNumber('12')).toMatchObject({ prefix: '', yy: null, index: 12 });
    expect(readNumber('')).toBeNull();
    expect(readNumber('first')).toBeNull();
  });

  it('knows that 24#7, 24#07 and 2024.7 are one number, and 24#7-2 another', () => {
    expect(new Set(['24#7', '24#07', ' 2024.7 '].map(numberKey)).size).toBe(1);
    expect(numberKey('24#7-2')).not.toBe(numberKey('24#7'));
    expect(numberKey('23#7')).not.toBe(numberKey('24#7'));
  });

  it('sorts by year, index and suffix, anything else last', () => {
    expect(['24#10', 'odd', '24#9', '24#9-2', '23#40', ''].sort(compareNumbers)).toEqual(['23#40', '24#9', '24#9-2', '24#10', '', 'odd']);
  });

  it('continues in the style the year already has', () => {
    expect(nextNumber(year([]))).toBe('24#1');
    expect(nextNumber(year(['24#1', '24#2']))).toBe('24#3');
    expect(nextNumber(year(['24#01', '24#02']))).toBe('24#03');
    expect(nextNumber(year(['24#09', '24#10', '24#11']))).toBe('24#12');
    expect(nextNumber(year(['2024.1']))).toBe('2024.2');
    expect(nextNumber(year(['23#90']))).toBe('24#1');
  });

  it('follows the number format in an empty year', () => {
    expect(nextNumber(year([], 'YYYY.N'))).toBe('2024.1');
    expect(nextNumber(year([], 'L-YY-NNN'))).toBe('L-24-001');
    expect(nextNumber(year([], 'nonsense'))).toBe('24#1');
  });

  it('takes a number as it is typed', () => {
    const y = year(['24#01', '24#02']);
    expect(['7', '#7', '٧', '24#7', ' 24#07-2 ', '2024.12'].map((t) => typedNumber(y, t))).toEqual(['24#07', '24#07', '24#07', '24#7', '24#07-2', '2024.12']);
    expect(['', 'first', '#', '24#'].map((t) => typedNumber(y, t))).toEqual([null, null, null, null]);
  });

  it('hands out free numbers only', () => {
    const d = numberDispenser(year(['24#1', '24#4']));
    d.take('24#5');
    expect([d.next(), d.next()]).toEqual(['24#6', '24#7']);
    expect(d.isTaken('24#06')).toBe(true);
    expect(d.isTaken('24#2')).toBe(false);
  });
});

describe('a format with words in it', () => {
  it('counts where it says so, not in the first letter of a word', () => {
    const y = createEmptyYear(2026);
    const first = (numberFormat: string) => nextNumber({ ...y, settings: { ...y.settings, numberFormat } });
    expect(['No. N', 'Nr N', 'Lesson N', 'NNN', 'YYYY-NN', 'N/YY', 'YYN', 'NOTE'].map(first)).toEqual(['No. 1', 'Nr 1', 'Lesson 1', '001', '2026-01', '1/26', '261', '1OTE']);
  });
});

describe('insertByNumber', () => {
  it('puts new lessons where their number belongs and leaves the rest', () => {
    const y = createSampleYear();
    const next = insertByNumber({ ...y, lessons: y.lessons.filter((l) => l.number !== '23#3') }, [createNewLesson('23#6'), createNewLesson('23#3')]);
    expect(next.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']);
  });
});
