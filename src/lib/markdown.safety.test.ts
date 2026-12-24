import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson, createNewReference, createNewSource, createNewTheme } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import type { CommonplaceYear } from '../types/commonplace';
import { seeded } from '../test/random';
import { randomYear } from '../test/randomYear';

/** What a lesson says once ids are resolved to names: the part a reload must never change. */
function read(year: CommonplaceYear, number: string) {
  const l = year.lessons.find((x) => x.number === number)!;
  const name = (id: string) => year.sources.find((s) => s.id === id)?.name;
  return {
    title: l.title,
    body: l.body,
    original: l.originalText,
    reflection: l.reflection,
    sources: l.sourceIds.map(name),
    byQuote: l.bodyAttributions?.map((ids) => ids.map(name)),
    themes: l.themeIds.map((id) => year.themes.find((t) => t.id === id)?.name),
    references: l.referenceIds.map((id) => year.references.find((r) => r.id === id)?.title),
  };
}

const reload = (y: CommonplaceYear) => parseMarkdown(serializeMarkdown(y));

function yearWith(patch: (y: CommonplaceYear) => void): CommonplaceYear {
  const y = createEmptyYear(2024);
  patch(y);
  return y;
}

describe('a reload never changes the year', () => {
  it('keeps one person whose name has a comma', () => {
    const y = yearWith((y) => {
      const king = createNewSource('Martin Luther King, Jr.');
      const laoTzu = createNewSource('Lao Tzu');
      y.sources.push(king, laoTzu);
      y.lessons.push(
        createNewLesson('24#1', { body: 'One.', sourceIds: [king.id] }),
        createNewLesson('24#2', {
          body: 'One. /\nTwo.',
          sourceIds: [king.id, laoTzu.id],
          bodyAttributions: [[king.id], [laoTzu.id]],
        }),
      );
    });
    const back = reload(y);
    expect(read(back, '24#1').sources).toEqual(['Martin Luther King, Jr.']);
    expect(read(back, '24#2')).toEqual(read(y, '24#2'));
    expect(back.sources.map((s) => s.name)).toEqual(['Martin Luther King, Jr.', 'Lao Tzu']);
  });

  it('keeps one theme whose name has a comma', () => {
    const y = yearWith((y) => {
      const t = createNewTheme('fear, trembling');
      const u = createNewTheme('path');
      y.themes.push(t, u);
      y.lessons.push(createNewLesson('24#1', { body: 'One.', themeIds: [t.id, u.id] }));
    });
    expect(read(reload(y), '24#1').themes).toEqual(['fear, trembling', 'path']);
  });

  it('keeps quotes without a name in their place, first, middle and last', () => {
    const y = yearWith((y) => {
      const a = createNewSource('Kabir');
      y.sources.push(a);
      y.lessons.push(
        createNewLesson('24#1', { body: 'One. /\nTwo. /\nThree.', sourceIds: [a.id], bodyAttributions: [[], [a.id], []] }),
      );
    });
    expect(read(reload(y), '24#1').byQuote?.slice(0, 2)).toEqual([[], ['Kabir']]);
  });

  it('keeps a line of dashes inside a summary, a note, a description, a text and a reflection', () => {
    const y = yearWith((y) => {
      y.summary = 'Before.\n---\nAfter.';
      const t = createNewTheme('path', { description: 'a\n---\nb', color: '#123456' });
      const s = createNewSource('Rumi', { notes: 'c\n---\nd', role: 'poet' });
      const r = createNewReference('Masnavi', { notes: 'e\n---\nf', author: 'Rumi' });
      y.themes.push(t);
      y.sources.push(s);
      y.references.push(r);
      y.lessons.push(
        createNewLesson('24#1', {
          body: 'One.\n---\nTwo.',
          reflection: 'g\n---\nh',
          themeIds: [t.id],
          sourceIds: [s.id],
          referenceIds: [r.id],
        }),
        createNewLesson('24#2', { body: 'Next.' }),
      );
    });
    const back = reload(y);
    expect(back.summary).toBe('Before.\n---\nAfter.');
    expect(back.themes).toHaveLength(1);
    expect(back.themes[0]).toMatchObject({ name: 'path', description: 'a\n---\nb', color: '#123456' });
    expect(back.sources).toHaveLength(1);
    expect(back.sources[0]).toMatchObject({ name: 'Rumi', notes: 'c\n---\nd', role: 'poet' });
    expect(back.references[0]).toMatchObject({ title: 'Masnavi', notes: 'e\n---\nf', author: 'Rumi' });
    expect(read(back, '24#1')).toEqual(read(y, '24#1'));
    expect(back.lessons).toHaveLength(2);
  });

  it('keeps text that looks like the file’s own lines', () => {
    const y = yearWith((y) => {
      y.summary = '@year: 1999\n@lesson: 1';
      y.themes.push(createNewTheme('path', { description: '@theme: other' }));
      y.sources.push(createNewSource('Rumi', { notes: '@source: Someone else' }));
      y.references.push(createNewReference('Masnavi', { notes: '@reference: Another' }));
      y.lessons.push(
        createNewLesson('24#1', { body: '@lesson: 24#9\n  @important: yes\n@body:', reflection: '@reflection: no' }),
        createNewLesson('24#2', { body: 'Next.' }),
      );
    });
    const back = reload(y);
    expect(back.year).toBe(2024);
    expect(back.summary).toBe('@year: 1999\n@lesson: 1');
    expect(back.themes.map((t) => [t.name, t.description])).toEqual([['path', '@theme: other']]);
    expect(back.sources.map((s) => [s.name, s.notes])).toEqual([['Rumi', '@source: Someone else']]);
    expect(back.references.map((r) => [r.title, r.notes])).toEqual([['Masnavi', '@reference: Another']]);
    expect(back.lessons.map((l) => l.number)).toEqual(['24#1', '24#2']);
    expect(read(back, '24#1')).toEqual(read(y, '24#1'));
    expect(back.lessons[0].important).toBe(false);
  });

  it('keeps an original of several lines, such as a verse', () => {
    const y = yearWith((y) => {
      y.lessons.push(createNewLesson('24#1', { body: 'One.', originalText: 'Nel mezzo del cammin di nostra vita\nmi ritrovai per una selva oscura', originalLanguage: 'italian' }));
    });
    expect(read(reload(y), '24#1').original).toBe('Nel mezzo del cammin di nostra vita\nmi ritrovai per una selva oscura');
  });

  it('puts a title with a line break on one line instead of losing the rest', () => {
    const y = yearWith((y) => {
      y.lessons.push(createNewLesson('24#1', { title: 'First\nsecond', body: 'One.' }));
    });
    expect(read(reload(y), '24#1').title).toBe('First second');
  });

  it('keeps indentation and blank lines inside a text', () => {
    const body = '  To see a World in a Grain of Sand\n    And a Heaven in a Wild Flower\n\nHold Infinity in the palm of your hand';
    const y = yearWith((y) => {
      y.lessons.push(createNewLesson('24#1', { body }));
    });
    expect(read(reload(y), '24#1').body).toBe(body);
  });

  it('keeps brackets in a role, a life span and a title', () => {
    const y = yearWith((y) => {
      y.sources.push(createNewSource('Rumi', { role: 'poet [Sufi]', lifeYears: '1207–1273 [approx.]' }));
      y.references.push(createNewReference('Letters [vol:2]', { author: 'Seneca [the Younger]' }));
    });
    const back = reload(y);
    expect(back.sources[0]).toMatchObject({ name: 'Rumi', role: 'poet [Sufi]', lifeYears: '1207–1273 [approx.]' });
    expect(back.references[0]).toMatchObject({ title: 'Letters [vol:2]', author: 'Seneca [the Younger]' });
  });

  it('keeps a title or a name that looks like a line of the file, and a theme of the year with a colour in it', () => {
    const odd = ['---', '\\---', '\\\\---', '@lesson: 24#9', 'Walden'];
    const y = yearWith((y) => {
      y.theme = 'Red [color:#fff] &#91;or&#93; not';
      y.references.push(...odd.map((title) => createNewReference(title)));
      y.sources.push(...odd.map((name) => createNewSource(name)));
      const ids = y.sources.map((s) => s.id);
      y.lessons.push(createNewLesson('24#1', { body: 'One.', referenceIds: y.references.map((r) => r.id), sourceIds: ids, bodyAttributions: ids.map((id) => [id]) }));
    });
    const back = reload(y);
    expect(back.theme).toBe(y.theme);
    expect(read(back, '24#1')).toEqual(read(y, '24#1'));
    expect([back.references, back.sources, back.themes].map((all) => all.length)).toEqual([5, 5, 0]);
  });

  it('keeps lines divided by the marks web pages use', () => {
    const y = yearWith((y) => {
      y.lessons.push(createNewLesson('24#1', { title: `One${String.fromCodePoint(0x2028)}two`, body: `a${String.fromCodePoint(0x2029)}b` }));
    });
    expect(read(reload(y), '24#1')).toMatchObject({ title: 'One two', body: 'a\nb' });
  });

  it('keeps a link to a lesson in another note', () => {
    const y = yearWith((y) => {
      y.lessons.push(createNewLesson('24#1', { body: 'One.' }), createNewLesson('24#2', { body: 'Two.' }));
      y.lessons[0].linkedLessonIds = [y.lessons[1].id];
      y.lessons[0].linkedElsewhere = ['23#11'];
    });
    const back = reload(y);
    expect(back.lessons[0].linkedElsewhere).toEqual(['23#11']);
    expect(back.lessons[0].linkedLessonIds).toEqual([back.lessons[1].id]);
    expect(serializeMarkdown(y)).toContain('@linkedLessons: 24#2, 23#11');
  });

  it('finds the year below something jotted at the top of the note, and keeps the jotting', () => {
    const y = yearWith((y) => {
      y.lessons.push(createNewLesson('24#1', { body: 'One.' }));
    });
    const back = parseMarkdown(`“A thought on the train.”\n\n${serializeMarkdown(y)}`);
    expect(back.lessons).toHaveLength(1);
    expect(back.draft?.text).toBe('“A thought on the train.”');
  });

  it('keeps unfinished text of any kind, and what it was started from', () => {
    const text = '  — Kabir\n\n---\n@year: 1999\n@lesson: 24#9\n\nLast line.\n';
    const y = yearWith((y) => {
      y.draft = { text, loaded: ['24#1', '24#2'], since: '2024-03-01T10:00:00.000Z' };
      y.lessons.push(createNewLesson('24#1', { body: 'One.' }));
    });
    const saved = serializeMarkdown(y);
    expect(parseMarkdown(saved).draft).toEqual(y.draft);
    expect(parseMarkdown(saved)).toMatchObject({ year: 2024, lessons: [{ number: '24#1' }] });
    // Version 0.1 cut the file at every line that is only dashes, indented or not.
    expect(saved.split('\n').filter((l) => l.trim() === '---')).toHaveLength(4);
  });

  it('saves the same text again after a reload (so opening a note is never a change)', () => {
    const y = yearWith((y) => {
      const king = createNewSource('Martin Luther King, Jr.', { notes: 'a\n---\nb' });
      y.summary = 'One\n\nTwo';
      y.sources.push(king);
      y.lessons.push(createNewLesson('24#1', { title: 'T', body: 'x /\ny', sourceIds: [king.id], reflection: 'r\n\ns' }));
    });
    const once = serializeMarkdown(y);
    expect(serializeMarkdown(parseMarkdown(once))).toBe(once);
  });
});

describe('random years', () => {
  /** Everything the file promises to keep, with names instead of ids. */
  function plain(y: CommonplaceYear) {
    const names = new Map([...y.sources.map((s) => [s.id, s.name] as const), ...y.themes.map((t) => [t.id, t.name] as const), ...y.references.map((r) => [r.id, r.title] as const), ...y.lessons.map((l) => [l.id, l.number] as const)]);
    const list = (ids: string[]) => ids.map((id) => names.get(id));
    const blocks = (ids?: string[][]) => {
      const out = ids?.map(list) ?? [];
      while (out.length > 0 && out[out.length - 1].length === 0) out.pop();
      return out;
    };
    return {
      year: y.year, theme: y.theme, summary: y.summary, settings: y.settings,
      sources: y.sources.map((s) => ({ name: s.name, kind: s.kind, role: s.role, notes: s.notes, color: s.color })),
      themes: y.themes.map((t) => ({ name: t.name, description: t.description, color: t.color })),
      references: y.references.map((r) => ({ title: r.title, author: r.author, kind: r.kind, notes: r.notes })),
      lessons: y.lessons.map((l) => ({
        number: l.number, title: l.title, body: l.body, original: l.originalText, language: l.originalLanguage, date: l.date, important: l.important,
        reflection: l.reflection, visibility: l.visibility, sources: list(l.sourceIds), byQuote: blocks(l.bodyAttributions), themes: list(l.themeIds),
        references: list(l.referenceIds), links: list(l.linkedLessonIds), createdAt: l.createdAt, updatedAt: l.updatedAt,
      })),
    };
  }

  it('come back exactly as they were saved', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const y = randomYear(seeded(seed));
      const saved = serializeMarkdown(y);
      const back = parseMarkdown(saved);
      expect(plain(back), `seed ${seed}`).toEqual(plain(y));
      expect(serializeMarkdown(back), `seed ${seed}`).toBe(saved);
    }
  });
});
