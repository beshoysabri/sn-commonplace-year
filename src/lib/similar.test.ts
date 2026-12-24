import { describe, expect, it } from 'vitest';
import { editDistance, fingerprint, fold, isRespelled, likeness, probablySameName, textKey } from './similar';

const like = (a: string, b: string) => likeness(fingerprint(a), fingerprint(b));

describe('textKey', () => {
  it('ignores quotes, case, punctuation, accents and vowel marks', () => {
    expect(textKey('“Don’t hurry.”')).toBe(textKey('"don\'t  hurry"'));
    expect(textKey('Søren Kierkegaard')).toBe(textKey('Soren Kierkegaard'));
    expect(textKey('الصَّبْرُ مِفْتَاحُ الفَرَج')).toBe(textKey('الصبر مفتاح الفرج'));
    expect(textKey('أحمد')).toBe(textKey('احمد'));
  });
});

describe('words', () => {
  it('C, C++ and C# are three names, and a number stays two words', () => {
    expect(new Set(['C', 'C++', 'c#', 'A+', 'A'].map(textKey)).size).toBe(5);
    expect(textKey('C++')).toBe(textKey('“c++”'));
    expect(textKey('26#1, a+b and #path')).toBe('26 1 a b and path');
  });
});

describe('fold', () => {
  it('finds a text however it was typed', () => {
    expect(fold('Don’t')).toBe(fold("don't"));
    expect(fold('الطَّرِيقُ')).toBe('الطريق');
    expect(fold('الطـــريق')).toBe('الطريق');
    expect(fold('مصطفى')).toBe(fold('مصطفي'));
    expect(fold('الحكمة')).toBe(fold('الحكمه'));
    expect(fold('“Path”')).toBe('"path"');
  });
});

describe('likeness', () => {
  it('is 1 for the same words, high for a small edit, low for another quote', () => {
    const a = 'The unexamined life is not worth living.';
    expect(like(a, '“The unexamined life is not worth living”')).toBe(1);
    expect(like(a, 'The unexamined life is hardly worth living.')).toBeGreaterThan(0.8);
    expect(like(a, 'The heart has its reasons, which reason does not know.')).toBeLessThan(0.35);
  });

  it('compares Chinese by character', () => {
    expect(like('千里之行，始於足下', '千里之行始于足下')).toBeGreaterThan(0.8);
    expect(like('千里之行，始於足下', '上善若水')).toBeLessThan(0.35);
  });

  it('treats two empty texts as the same and an empty one as unlike any other', () => {
    expect(like('', '')).toBe(1);
    expect(like('', 'Something')).toBe(0);
  });
});

describe('editDistance', () => {
  it('counts changes and stops at the limit', () => {
    expect(editDistance('epictitus', 'epictetus')).toBe(1);
    expect(editDistance('abc', 'abcdefghij', 2)).toBe(3);
  });
});

describe('probablySameName', () => {
  it.each([
    ['Jung', 'Carl Jung'],
    ['C. G. Jung', 'Carl Jung'],
    ['Epictitus', 'Epictetus'],
    ['Soren Kierkegaard', 'Søren Kierkegaard'],
    ['marcus aurelius', 'Marcus Aurelius'],
    ['Mathew 7:1-5', 'Matthew 7:1-5'],
    ['Dr. Johnson', 'Samuel Johnson'],
    ['St. Augustine', 'Augustine'],
    ['Marcus Aurelius', 'Marcus Aurelius Antoninus'],
    ['جلال الدين', 'جلال الدين الرومي'],
  ])('%s and %s', (a, b) => {
    expect(probablySameName(a, b)).toBe(true);
    expect(probablySameName(b, a)).toBe(true);
  });

  it.each([
    ['Carl Jung', 'Emma Jung'],
    ['Lao Tzu', 'Sun Tzu'],
    ['Rumi', 'Hafiz'],
    ['Kabir', 'Kafka'],
    ['Thomas Merton', 'Thomas Mann'],
    ['', 'Rumi'],
  ])('not %s and %s', (a, b) => {
    expect(probablySameName(a, b)).toBe(false);
  });
});

describe('isRespelled', () => {
  it('is sure of itself or says no', () => {
    for (const [a, b] of [['Alan Watts', 'Allan Watts'], ['Søren Kierkegaard', 'Soren Kierkegard'], ['simone weil', 'Simone Weil'], ['C G Jung', 'C. G. Jung'], ['The Road Less Traveled', 'The Road Less Travelled'], ['محمود درويش', 'محمود درويــش'], ['مارقوس اوريليوس', 'ماركوس اوريليوس']]) {
      expect(isRespelled(a, b), `${a} / ${b}`).toBe(true);
    }
    for (const [a, b] of [['Jung', 'Emma Jung'], ['Jung', 'Jungk'], ['living', 'loving'], ['John Smith', 'Joan Smith'], ['Volume 1', 'Volume 2'], ['Emma Jung', 'Carl Jung'], ['أحمد شوقي', 'أحمد رامي'], ['', ''], ['?', '!']]) {
      expect(isRespelled(a, b), `${a} / ${b}`).toBe(false);
    }
  });
});

describe('fold', () => {
  it('sees through marks that nobody sees', () => {
    const word = `Philo${String.fromCodePoint(0xad)}so${String.fromCodePoint(0x200b)}phy`;
    expect(fold(word)).toBe('philosophy');
    expect(textKey(`${String.fromCodePoint(0x200f)}الصبر`)).toBe(textKey('الصبر'));
  });
});
