import { describe, expect, it } from 'vitest';
import { read, utils, write } from 'xlsx';
import { createSampleYear } from './data';
import { makeWorkbook } from './export-xlsx';

const rows = (data: ReturnType<typeof createSampleYear>) => {
  const file = write(makeWorkbook(data, { scope: 'all' }), { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return utils.sheet_to_json<Record<string, string>>(read(file).Sheets.Lessons);
};

describe('export — Excel', () => {
  it('has a row for each lesson, with names instead of ids', () => {
    expect(rows(createSampleYear(2023))[1]).toMatchObject({ Number: '23#2', Important: 'yes', Themes: 'path', Language: 'latin' });
  });

  it('cuts a text that no cell can hold, and says so in the cell', () => {
    const y = createSampleYear(2023);
    y.lessons[0].body = `${'“ثقة” word 😀 '.repeat(4000)}END`;
    y.lessons[1].body = 'x'.repeat(32767);
    y.summary = 'y'.repeat(40000);
    const [first, second] = rows(y);
    expect(first.Body.length).toBeLessThanOrEqual(32767);
    expect(first.Body).toMatch(/\[cut here: a cell in Excel holds no more\]$/);
    expect(second.Body).toBe(y.lessons[1].body);
  });
});
