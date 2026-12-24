import { describe, expect, it } from 'vitest';
import { mergePage, mergeText } from './merge-text';
import { seeded } from '../test/random';

const lines = (...l: string[]) => l.join('\n');

describe('mergeText', () => {
  it('keeps changes in different lines, and in different words of one line', () => {
    expect(mergeText(lines('One.', 'Two.', 'Three.'), lines('One, here.', 'Two.', 'Three.'), lines('One.', 'Two.', 'Three.', 'Four.'))).toBe(lines('One, here.', 'Two.', 'Three.', 'Four.'));
    expect(mergeText('The cat sat on the mat', 'The dog sat on the mat', 'The cat sat on the mat again')).toBe('The dog sat on the mat again');
    expect(mergeText('الصبر مفتاح الفرج', 'الصبر الجميل مفتاح الفرج', 'الصبر مفتاح الفرج دائما')).toBe('الصبر الجميل مفتاح الفرج دائما');
  });

  it('a change on one side only is that side', () => {
    expect(mergeText('a b c', 'a b c', 'a x c')).toBe('a x c');
    expect(mergeText('a b c', 'a c', 'a b c')).toBe('a c');
    expect(mergeText('a b c', 'a x c', 'a x c')).toBe('a x c');
  });

  it('gives up where both changed the same words', () => {
    expect(mergeText('The cat sat', 'The dog sat', 'The cow sat')).toBeNull();
    expect(mergeText('An old thought of his.', 'Something new.', 'An old thought of his, longer.')).toBeNull();
  });

  it('keeps both where both wrote something new: in the line, below it, and where nothing was', () => {
    const both = (was: string, a: string, b: string) => {
      const merged = mergeText(was, a, b);
      expect(mergeText(was, b, a)).toBe(merged);
      return merged;
    };
    expect(both('A thought', 'A thought from the train', 'A thought\nAnd a line below.')).toBe('A thought from the train\nAnd a line below.');
    expect(both('A thought.', 'A thought. Home by six.', 'A thought. Bread!')).toBe('A thought. Bread! Home by six.');
    expect(both('A thought.', 'A thought.\n\nHome by six.', 'A thought.\n\nBread!')).toBe('A thought.\n\nBread!\n\nHome by six.');
    expect(both('One.\nTwo.', 'One.\nMine is here.\nTwo.', 'One.\nTheirs.\nTwo.')).toBe('One.\nMine is here.\nTheirs.\nTwo.');
    expect(both('', 'Home by six.', 'Bread!')).toBe('Bread!\n\nHome by six.');
    expect(both('الصبر', 'الصبر جميل', 'الصبر\nمفتاح الفرج')).toBe('الصبر جميل\nمفتاح الفرج');
    expect(both('Bread', 'Bread, salt and water', 'Bread is enough')).toBe('Bread is enough, salt and water');
    expect(mergeText('It costs 3.5 pounds', 'It costs 3.6 pounds', 'It costs 4.5 pounds')).toBeNull();
  });

  it('the same thing written twice is not kept twice', () => {
    expect(mergeText('', 'Home by si', 'Home by six.')).toBe('Home by six.');
    expect(mergeText('', 'Home by six today.', 'Home by six tomorrow.')).toBeNull();
    expect(mergeText('So.', 'So. I bought bread and salt.', 'So. I bought bread and sugar.')).toBeNull();
  });

  it('comes to the same end from both sides, and leaves nothing out', () => {
    const r = seeded(11);
    const word = () => r.pick(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', '\n', '\n\n']);
    for (let n = 0; n < 3000; n++) {
      const was = Array.from({ length: 1 + r.int(14) }, word);
      let fresh = 0;
      const changed = (by: string) => {
        const out = [...was];
        for (let k = r.int(3); k > 0; k--) out.splice(r.int(out.length + 1), r.int(2), `${by}${(fresh += 1)}`);
        return out;
      };
      const [mine, theirs] = [changed('M'), changed('T')];
      const text = (w: string[]) => w.join(' ');
      const merged = mergeText(text(was), text(mine), text(theirs));
      expect(mergeText(text(was), text(theirs), text(mine))).toBe(merged);
      if (merged === null) continue;
      const has = merged.split(/\s+/);
      for (const w of [...mine, ...theirs].filter((x) => /\d/.test(x))) expect(has.filter((x) => x === w), JSON.stringify([was, mine, theirs, merged])).toHaveLength(1);
    }
  });
});

describe('mergePage', () => {
  it('keeps both where both wrote, one after the other', () => {
    expect(mergePage('', 'Typed here.', 'Typed there.')).toBe('Typed here.\n\nTyped there.');
    expect(mergePage(lines('26#1', 'One.'), lines('26#1', 'One.', '26#2', 'Two.'), lines('26#1', 'One.', '26#9', 'Nine.'))).toBe(lines('26#1', 'One.', '26#2', 'Two.', '', '26#9', 'Nine.'));
  });

  it('what was only written on is not doubled, and what one side took out stays out', () => {
    expect(mergePage('One', 'One two', 'One two three')).toBe('One two three');
    expect(mergePage(lines('A', '', 'B', '', 'C'), lines('A', '', 'C'), lines('A', '', 'B', '', 'C', '', 'D'))).toBe(lines('A', '', 'C', '', 'D'));
  });

  it('two pages that hold the same come to rest', () => {
    const here = mergePage('', 'a', 'b');
    const there = mergePage('', 'b', 'a');
    expect(mergePage('', here, there)).toBe(there);
    expect(mergePage('a', here, there)).toBe(there);
  });
});
