import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import * as old from '../test/markdown-0.1.11';
import { baseOf, joinSigns, knows, printOf, readSigns, sign, withVersion, writeSigns, type Sign, type Version } from './versions';

describe('signs', () => {
  it('ride in the note, also through a copy of version 0.1, and nowhere else', () => {
    const signs = sign('abcde', sign('fghij', [], 1000), 2000);
    const saved = serializeMarkdown({ ...createSampleYear(2023), seen: writeSigns(signs) });
    expect(readSigns(parseMarkdown(saved).seen)).toEqual(signs);
    expect(readSigns(parseMarkdown(old.serializeMarkdown(old.parseMarkdown(saved))).seen)).toEqual(signs);
    expect(serializeMarkdown(parseMarkdown(saved))).toBe(saved);
    expect(serializeMarkdown(createSampleYear(2023))).not.toContain('seen');
  });

  it('a save is later than all it has seen, whatever the clocks say', () => {
    const ahead = sign('phone', [], 9_000_000);
    const here = sign('deskt', ahead, 1000);
    expect(here[0]).toEqual({ by: 'deskt', at: 9_000_001 });
    expect(knows(here, ahead[0])).toBe(true);
    expect(knows(ahead, here[0])).toBe(false);
    expect(sign('deskt', here, 1000)).toHaveLength(2);
  });

  it('of very many only the latest are written down; what is older counts as seen', () => {
    let signs: Sign[] = [];
    for (let i = 0; i < 30; i++) signs = sign(`e${i}`, signs, 1000 * (i + 1));
    expect(signs).toHaveLength(12);
    expect(signs[0].by).toBe('e29');
    expect(knows(signs, { by: 'e3', at: 4000 })).toBe(true);
    // Later than what is written down, and not in it: never seen.
    expect(knows(signs, { by: 'other', at: 29_500 })).toBe(false);
    expect(knows(signs.slice(0, 5), { by: 'e3', at: 4000 })).toBe(false);
  });

  it('two texts put together hold the later sign of each editor', () => {
    expect(joinSigns([{ by: 'a', at: 5 }, { by: 'b', at: 1 }], [{ by: 'b', at: 7 }, { by: 'c', at: 2 }])).toEqual([{ by: 'b', at: 7 }, { by: 'a', at: 5 }, { by: 'c', at: 2 }]);
  });

  it('reads whatever a hand has made of them', () => {
    expect(readSigns('')).toEqual([]);
    expect(readSigns('nothing here, really')).toEqual([]);
    expect(readSigns(undefined)).toEqual([]);
  });
});

describe('the versions of a note', () => {
  const version = (signs: Sign[], n = 0): Version => ({ print: String(n), year: createSampleYear(2023), draft: null, signs });

  it('a text was built on the last one whose save it has seen', () => {
    const opened = version([{ by: 'phone', at: 1 }], 1);
    const mine = version([{ by: 'here', at: 2 }, { by: 'phone', at: 1 }], 2);
    const later = version([{ by: 'here', at: 5 }, { by: 'phone', at: 1 }], 3);
    const list = [opened, mine, later];
    expect(baseOf(list, [{ by: 'phone', at: 6 }, { by: 'here', at: 2 }])).toBe(mine);
    expect(baseOf(list, [{ by: 'phone', at: 6 }])).toBe(opened);
    expect(baseOf(list, [{ by: 'phone', at: 6 }, { by: 'here', at: 5 }])).toBe(later);
    expect(baseOf(list, [{ by: 'tablet', at: 6 }])).toBeNull();
    // A note that was never signed is older than all signs.
    expect(baseOf([version([], 0), later], [])!.print).toBe('0');
  });

  it('an unsigned version is only in a text that was made from the same one', () => {
    const opened = version([{ by: 'here', at: 1 }], 1);
    // Version 0.1 wrote this from what was opened, and it crossed a save from here.
    const saved = version([{ by: 'here', at: 2 }], 2);
    const star: Version = { ...version([{ by: 'here', at: 1 }], 3), unsigned: true };
    const list = [opened, saved, star];
    expect(baseOf(list, [{ by: 'here', at: 1 }])).toBe(star);
    // The old copy has got the save from here by now, and with it lost its star.
    expect(baseOf(list, [{ by: 'here', at: 2 }])).toBe(saved);
    expect(baseOf(list, [{ by: 'phone', at: 9 }, { by: 'here', at: 1 }])).toBe(opened);
  });

  it('of very many, the first and the latest stay', () => {
    let list: Version[] = [];
    for (let i = 0; i < 3000; i++) list = withVersion(list, { ...version([], i), year: list[0]?.year ?? createSampleYear(2023) });
    expect(list.length).toBeLessThanOrEqual(400);
    expect(list[0].print).toBe('0');
    expect(list.slice(-150).map((v) => v.print)).toEqual(Array.from({ length: 150 }, (_, i) => String(2850 + i)));
  });

  it('a print tells texts apart', () => {
    const prints = new Set(Array.from({ length: 5000 }, (_, i) => printOf(`The same text but for ${i % 2 ? i : `no. ${i}`}.`)));
    expect(prints.size).toBe(5000);
    expect(printOf('ab')).not.toBe(printOf('ba'));
  });
});
