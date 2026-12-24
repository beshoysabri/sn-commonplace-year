import { describe, expect, it } from 'vitest';
import { seeded } from '../../test/random';
import { compare, lostIn, randomList, WAYS } from '../../test/randomList';
import { lostMarks, randomPage } from '../../test/randomPage';
import { readLessons, type Split } from './index';

/**
 * Lists made from known lessons, read and compared. One rule of the reader
 * must not eat another: whatever is changed in it, these have to pass.
 */
describe('random lists of known lessons', () => {
  it.each(Object.keys(WAYS))('%s: every lesson comes back as it was meant', (way) => {
    for (let seed = 1; seed <= 60; seed++) {
      const list = randomList(seeded(seed), [way], 1);
      expect(compare(list, readLessons(list.text, { year: 2024 })), `seed ${seed}\n${list.text}`).toEqual([]);
    }
  });

  it('several kinds on one page: no word is lost, and a reading that differs says that it is unsure', () => {
    let lessons = 0;
    let differ = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const list = randomList(seeded(seed));
      const read = readLessons(list.text, { year: 2024 });
      const found = compare(list, read);
      lessons += list.said.length;
      differ += found.reduce((sum, d) => sum + Math.max(1, d.want.length), 0);
      expect(found.filter((d) => d.silent), `seed ${seed} [${list.ways}]\n${list.text}`).toEqual([]);
      expect(lostIn(list, read), `seed ${seed} [${list.ways}]\n${list.text}`).toEqual([]);
    }
    expect(differ / lessons).toBeLessThan(0.02);
  });
});

describe('random pages, line by line in no order', () => {
  const WAYS_TO_DIVIDE: Array<Split | undefined> = [undefined, 'numbers', 'list', 'rules', 'bullets', 'paragraphs', 'lines', 'one', 'cells'];

  it('every word is in a lesson, on a line that is left out, or in a note', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const text = randomPage(seeded(seed));
      for (const split of WAYS_TO_DIVIDE) {
        const read = readLessons(text, { year: 2026, ...(split ? { split } : {}) });
        expect(lostMarks(text, read), `seed ${seed}, ${split ?? 'by itself'}\n${text}`).toEqual([]);
      }
    }
  });
});
