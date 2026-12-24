import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createNewReference, createNewSource, createNewTheme } from './data';
import { formatList, isFromOldCopy, parseList, parseMarkdown, serializeMarkdown } from './markdown';
import type { CommonplaceYear, Draft } from '../types/commonplace';
import * as old from '../test/markdown-0.1.11';
import { seeded } from '../test/random';
import { randomYear } from '../test/randomYear';

// Version 0.1 may still be open on another device. It reads the note its own
// way and, at one tap on a star, writes all of it anew.

/** Everything the note promises to keep, with names instead of ids. */
function plain(y: CommonplaceYear) {
  const names = new Map([...y.sources.map((s) => [s.id, s.name] as const), ...y.themes.map((t) => [t.id, t.name] as const), ...y.references.map((r) => [r.id, r.title] as const), ...y.lessons.map((l) => [l.id, l.number] as const)]);
  const list = (ids: string[]) => ids.map((id) => names.get(id));
  const byQuote = (ids: string[][] = []) => {
    const out = ids.map(list);
    while (out.length > 0 && out[out.length - 1].length === 0) out.pop();
    return out;
  };
  const without = <T extends object>(x: T, ...keys: string[]) => Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== undefined && !keys.includes(k)));
  const times = ['id', 'createdAt', 'updatedAt'];
  return {
    ...without(y, 'version', 'lessons', 'sources', 'themes', 'references', 'updatedAt'),
    sources: y.sources.map((s) => without(s, ...times)),
    themes: y.themes.map((t) => without(t, ...times)),
    references: y.references.map((r) => without(r, ...times)),
    lessons: y.lessons.map((l) => ({
      ...without(l, 'id'),
      sourceIds: list(l.sourceIds), themeIds: list(l.themeIds), referenceIds: list(l.referenceIds), linkedLessonIds: list(l.linkedLessonIds), bodyAttributions: byQuote(l.bodyAttributions),
    })),
  };
}

/** Saved by us, opened and saved by the old copy, opened by us again. */
const through = (y: CommonplaceYear) => parseMarkdown(old.serializeMarkdown(old.parseMarkdown(serializeMarkdown(y))));

function year(patch: (y: CommonplaceYear) => void): CommonplaceYear {
  const y = createEmptyYear(2026);
  patch(y);
  return y;
}

describe('a note of ours that an old copy saves', () => {
  it('comes back with its unfinished page, a verse, dashed lines, brackets, commas and links', () => {
    const y = year((y) => {
      const king = createNewSource('Martin Luther King, Jr.', { role: 'minister [Baptist]', lifeYears: '1929–1968', reverence: 5, notes: '---\nHeard twice.' });
      const rumi = createNewSource('Rumi [Balkhi]', { notes: '  indented\nand not' });
      const theme = createNewTheme('fear, trembling', { description: 'a\n---\nb', color: '#123456' });
      const book = createNewReference('Letters [vol:2]', { author: 'Seneca [the Younger]', rating: 4, status: 'read', notes: 'c\n---\nd' });
      y.sources.push(king, rumi);
      y.themes.push(theme);
      y.references.push(book);
      y.summary = 'Before.\n---\nAfter.';
      y.settings.defaultView = 'desk';
      y.draft = { text: '26#9\n“A thought.” \\ a backslash\n— Kabir\n\n---\n[x]', loaded: ['26#1'], since: '2026-03-01T10:00:00.000Z' };
      y.lessons.push(
        createNewLesson('26#1', { body: 'One. /\n---\nTwo.', sourceIds: [king.id, rumi.id], bodyAttributions: [[], [king.id, rumi.id]], themeIds: [theme.id], referenceIds: [book.id], linkedElsewhere: ['25#11'] }),
        createNewLesson('26#2', { body: '@lesson: 26#7 is a mark of the note', originalText: 'Nel mezzo del cammin di nostra vita\nmi ritrovai per una selva oscura', originalLanguage: 'italian' }),
      );
    });
    expect(plain(through(y))).toEqual(plain(y));
    // And the old copy itself shows the names as they are.
    expect(old.parseMarkdown(serializeMarkdown(y)).sources.map((s) => s.name)).toEqual(['Martin Luther King‚ Jr.', 'Rumi [Balkhi]']);
  });

  it('comes back as it was, whatever is in it', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const y = randomYear(seeded(seed));
      expect(plain(through(y)), `seed ${seed}`).toEqual(plain(parseMarkdown(serializeMarkdown(y))));
    }
  });

  it('says that an old copy had it', () => {
    const saved = serializeMarkdown(createEmptyYear(2026));
    expect(saved).toContain('\n@version: 2\n');
    expect(isFromOldCopy(saved)).toBe(false);
    expect(isFromOldCopy(old.serializeMarkdown(old.parseMarkdown(saved)))).toBe(true);
  });

  it('brings back whatever else is kept about the page', () => {
    const draft = { text: '26#9 [a]\n]\\n', loaded: ['26#1'], choices: { as: { '26#9 “]”': 'skip' }, ticks: {}, remove: [], names: { 'who:Rumi': '' } } } as Draft;
    expect(through({ ...createEmptyYear(2026), draft }).draft).toEqual(draft);
  });

  it('gives up a page that was cleared by hand in the note’s own text', () => {
    const saved = serializeMarkdown({ ...createEmptyYear(2026), draft: { text: 'Half a thought' } });
    expect(parseMarkdown(saved.replace(/@draft:\n.*\n/, '')).draft).toBeUndefined();
  });
});

describe('a note that only an old copy wrote', () => {
  it('reads as it did there', () => {
    let seen = 0;
    for (let seed = 1; seed <= 600; seed++) {
      const y = randomYear(seeded(seed));
      for (const l of y.lessons) if (l.originalText) l.originalText = l.originalText.replace(/\s*\n\s*/g, ' ').trim() || undefined;
      const text = old.serializeMarkdown(y);
      const there = plain(old.parseMarkdown(text));
      // Some things it could not read back itself.
      if (JSON.stringify(there) !== JSON.stringify(plain(y))) continue;
      seen += 1;
      expect(plain(parseMarkdown(text)), `seed ${seed}`).toEqual(there);
    }
    expect(seen).toBeGreaterThan(30);
  });

  it('keeps a name that stands in quotation marks, with its page', () => {
    const y = year((y) => {
      const theme = createNewTheme('"be here now"', { description: 'What the year kept coming back to.' });
      y.themes.push(theme);
      y.lessons.push(createNewLesson('26#1', { body: 'One.', themeIds: [theme.id] }));
    });
    const back = parseMarkdown(old.serializeMarkdown(y));
    expect(back.themes.map((t) => t.name)).toEqual(['"be here now"']);
    expect(back.lessons[0].themeIds).toEqual([back.themes[0].id]);
  });

  it('loses the indentation that its Import put before every line', () => {
    const text = old.serializeMarkdown(year((y) => y.lessons.push(createNewLesson('26#1', { body: '  One /\n    Two', reflection: '  Mine.' }))));
    expect(text).toContain('\n      One /\n        Two\n');
    const [there] = old.parseMarkdown(text).lessons;
    expect(parseMarkdown(text).lessons[0]).toMatchObject({ body: 'One /\n  Two', reflection: 'Mine.' });
    expect(there).toMatchObject({ body: 'One /\n  Two', reflection: 'Mine.' });
  });

  it('keeps a role that ends with a backslash, and what stands behind it', () => {
    const y = year((y) => y.sources.push(createNewSource('Attar', { role: 'a\\', color: '#CB7876' })));
    expect(parseMarkdown(old.serializeMarkdown(y)).sources[0]).toMatchObject({ name: 'Attar', role: 'a\\', color: '#CB7876' });
  });
});

describe('lists of names', () => {
  const declared = (...names: string[]) => new Set(names);

  it('come back whatever signs are in them', () => {
    const r = seeded(7);
    for (let n = 0; n < 4000; n++) {
      const names = Array.from({ length: 1 + r.int(3) }, () => Array.from({ length: 1 + r.int(7) }, () => r.pick(['a', 'ب', ' ', ',', ',', '‚', '[', ']', ':', '&', '#', '4', '&#44;', '"', '\\', ';'])).join('').trim()).filter(Boolean);
      expect(parseList(formatList(names), declared(...names)), JSON.stringify(names)).toEqual(names);
    }
  });

  it('written by hand: quotation marks hold a name together, a declared name stands as it is', () => {
    expect(parseList('Lao Tzu, "Martin Luther King, Jr.", Rumi')).toEqual(['Lao Tzu', 'Martin Luther King, Jr.', 'Rumi']);
    expect(parseList('"The Stoics", Rumi')).toEqual(['The Stoics', 'Rumi']);
    expect(parseList('"The Stoics", Rumi', declared('"The Stoics"', 'Rumi'))).toEqual(['"The Stoics"', 'Rumi']);
    expect(parseList('Martin Luther King, Jr., Rumi', declared('Martin Luther King, Jr.', 'Rumi'))).toEqual(['Martin Luther King, Jr.', 'Rumi']);
    // Three themes of a year, one of them made of the other two: he tagged it with both.
    expect(parseList('faith, hope', declared('faith', 'hope', 'faith, hope'))).toEqual(['faith', 'hope']);
    expect(parseList(' , a,, b ,')).toEqual(['a', 'b']);
    expect(parseList(undefined)).toEqual([]);
  });
});
