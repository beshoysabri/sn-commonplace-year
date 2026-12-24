import { describe, expect, it } from 'vitest';
import { isMonth, readDate, writesMonthFirst } from './dates';

describe('dates', () => {
  it.each([
    ['12 Mar', '2026-03-12'],
    ['12 March 2024', '2024-03-12'],
    ['March 12, 2024', '2024-03-12'],
    ['3rd of April', '2026-04-03'],
    ['14-Mar-2026', '2026-03-14'],
    ['14-Mar-26', '2026-03-14'],
    ['12-Mar', '2026-03-12'],
    ['3-Apr-26', '2026-04-03'],
    ['Thursday, March 14, 2024', '2024-03-14'],
    ['Thu 14 Mar 2024', '2024-03-14'],
    ['2024-02-29', '2024-02-29'],
    ['2026/03/14', '2026-03-14'],
    ['14/3/2026', '2026-03-14'],
    ['3/14/2026', '2026-03-14'],
    ['5/4/2026', '2026-04-05'],
    ['14.03.2026', '2026-03-14'],
    ['2026-03-14T22:14:05', '2026-03-14'],
    ['3 إبريل', '2026-04-03'],
    ['3 أبريل ٢٠٢٤', '2024-04-03'],
    ['١٢ مارس', '2026-03-12'],
    ['١٢/٣/٢٠٢٤', '2024-03-12'],
    ['الخميس ١٤ مارس ٢٠٢٤', '2024-03-14'],
  ])('%s', (text, date) => {
    expect(readDate(text, 2026)).toBe(date);
  });

  it.each(['31 Apr', '29 Feb 2025', '12 marbles', '3 sept things', 'March', 'Mar 2024', '1946', '24#07', '2024.1', '13/13/2024', 'today', 'may', 'مارس', '3 صفر'])('%s is none', (text) => {
    expect(readDate(text, 2026)).toBeNull();
  });

  it('two numbers alone are a day only where a day is asked for', () => {
    expect(readDate('12.03', 2026, true)).toBe('2026-03-12');
    expect(readDate('12 3', 2026, true)).toBe('2026-03-12');
    expect(readDate('12 3', 2026)).toBeNull();
  });

  it('a month names no day', () => {
    expect(['March', 'Mar 2026', 'مارس', 'سبتمبر ٢٠٢٤'].map(isMonth)).toEqual([true, true, true, true]);
    expect(['Marching', '12 Mar', 'Patience'].map(isMonth)).toEqual([false, false, false]);
  });

  it('a list that writes the month first shows it by one of its days', () => {
    expect(writesMonthFirst(['3/5/2026', '3/14/2026'])).toBe(true);
    expect(writesMonthFirst(['3/5/2026', '14/3/2026', '3/14/2026'])).toBe(false);
    expect(writesMonthFirst(['3/5/2026'])).toBe(false);
  });
});
