import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseMarkdown, serializeMarkdown } from '../lib/markdown';
import type { CommonplaceYear } from '../types/commonplace';
import { openApp, yearOf } from '../test/openApp';

const YEAR = `26#1
The obstacle on the road helps us on this road.
— Marcus Aurelius
Themes: path
From: Meditations

26#2
Simplicity, simplicity, simplicity!
— Henry David Thoreau
Themes: simplicity

26#3
Leave ten minutes earlier.`;

type App = ReturnType<typeof openApp>;
const view = (user: App['user'], name: string) => user.click(screen.getByRole('button', { name }));
const status = () => screen.getAllByRole('status').at(-1)!;
const person = (y: CommonplaceYear | null, name: string) => y!.sources.find((s) => s.name === name);
const lesson = (y: CommonplaceYear | null, number: string) => y!.lessons.find((l) => l.number === number)!;
/** What the note says by now: on a slow machine, what was typed a moment ago may be saved already. */
const latest = (sn: App['sn'], opened: CommonplaceYear) => (sn.saves().length > 0 ? parseMarkdown(sn.saves().at(-1)!.text) : opened);
const who = (y: CommonplaceYear | null, ids: string[] = []) => ids.map((id) => y!.sources.find((s) => s.id === id)?.name);

/** A finger at a place on the screen. */
const tap = (el: HTMLElement, clientX: number, clientY: number) => {
  for (const type of ['pointerdown', 'pointerup', 'click']) fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }));
};

/** Two taps at once, however long this machine takes to find what has come up under the finger. */
const doubleTap = (el: HTMLElement, under: () => HTMLElement, clientX: number, clientY: number) => {
  const at = Date.now();
  tap(el, clientX, clientY);
  const second = under();
  vi.setSystemTime(at + 250);
  tap(second, clientX + 5, clientY - 5);
};

beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('the windows for the year, a person, a theme and a book', () => {
  const windows: Array<[string, string, string, (y: CommonplaceYear) => string | undefined, (user: App['user']) => Promise<void>]> = [
    ['the year', 'Edit year', 'Letter to your future self', (y) => y.summary, (user) => view(user, 'Edit year')],
    ['a person', 'Marcus Aurelius', 'Notes', (y) => y.sources[0].notes, async (user) => {
      await view(user, 'People');
      await user.click(screen.getByRole('button', { name: /Marcus Aurelius/ }));
      await user.click(screen.getByRole('button', { name: 'Edit' }));
    }],
    ['a theme', 'path', 'Description', (y) => y.themes[0].description, async (user) => {
      await view(user, 'Themes');
      await user.click(screen.getByRole('button', { name: 'Edit theme path' }));
    }],
    ['a book', 'Meditations', 'Notes', (y) => y.references[0].notes, async (user) => {
      await view(user, 'References');
      await user.click(screen.getByRole('button', { name: 'Edit Meditations' }));
    }],
  ];

  for (const [what, title, field, read, open] of windows) {
    it(`${what}: saves by itself, however it closes, as one step to undo`, async () => {
      const { user, saved, store, sn } = openApp(yearOf(YEAR));
      await open(user);
      const box = screen.getByRole('dialog', { name: title });
      await user.type(within(box).getByRole('textbox', { name: field }), 'Typed for ten minutes.');
      act(() => void vi.advanceTimersByTime(400));
      expect(sn.saves().at(-1)!.text).toContain('Typed for ten minutes.');
      await user.type(within(box).getByRole('textbox', { name: field }), ' And more.');
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(read(saved()!)).toBe('Typed for ten minutes. And more.');
      act(() => store.undo());
      expect(read(saved()!)).toBeUndefined();
      expect(store.getSnapshot().undo).toBeNull();
    });
  }

  it('takes over what arrives from another device, and writes only what was changed here', async () => {
    const year = { ...yearOf(YEAR), summary: 'Written in January.' };
    const { user, saved, sn } = openApp(year);
    await view(user, 'Edit year');
    sn.openNote(serializeMarkdown({ ...year, summary: 'Rewritten on the phone.', settings: { ...year.settings, showNumbersInBookView: false } }));
    const box = screen.getByRole('dialog', { name: 'Edit year' });
    expect(within(box).getByRole('textbox', { name: 'Letter to your future self' })).toHaveValue('Rewritten on the phone.');
    await user.type(within(box).getByRole('textbox', { name: 'Theme of the year' }), 'PATHS');
    await user.click(within(box).getByRole('checkbox', { name: 'Get the next number automatically' }));
    await user.click(within(box).getByRole('button', { name: 'Done' }));
    expect(saved()).toMatchObject({ theme: 'PATHS', summary: 'Rewritten on the phone.', settings: { showNumbersInBookView: false, autoNumber: false } });
  });

  it('a change that arrives between two letters is not written over with the old text', async () => {
    const year = { ...yearOf(YEAR), summary: 'Written in January.' };
    const { user, saved, sn } = openApp(year);
    await view(user, 'Edit year');
    const box = screen.getByRole('dialog', { name: 'Edit year' });
    // Still waiting to be saved when the other device's version comes in.
    await user.type(within(box).getByRole('textbox', { name: 'Theme of the year' }), 'P');
    sn.openNote(serializeMarkdown({ ...latest(sn, year), summary: 'Rewritten on the phone.' }));
    act(() => void vi.advanceTimersByTime(400));
    expect(saved()).toMatchObject({ theme: 'P', summary: 'Rewritten on the phone.' });
  });

  it('a year is written when it is one, also in Arabic digits', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await view(user, 'Edit year');
    const year = screen.getByRole('textbox', { name: 'Year' });
    await user.clear(year);
    await user.type(year, '20');
    act(() => void vi.advanceTimersByTime(1000));
    expect(saved()).toBeNull();
    await user.clear(year);
    await user.type(year, '٢٠٢٥');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(saved()!.year).toBe(2025);
  });

  it('a year that is none is said, for the year itself and for a book', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await view(user, 'Edit year');
    const own = screen.getByRole('textbox', { name: 'Year' });
    await user.clear(own);
    await user.type(own, 'next year');
    await user.tab();
    expect(status()).toHaveTextContent('“next year” is not a year.');
    expect(own).toHaveValue('2026');
    await user.keyboard('{Escape}');

    await view(user, 'References');
    await user.click(screen.getByRole('button', { name: 'Edit Meditations' }));
    const book = screen.getByRole('textbox', { name: /^Year/ });
    await user.type(book, 'c. 180');
    await user.tab();
    // It stays in the field, so that he can put it right.
    expect(book).toHaveValue('c. 180');
    expect(screen.getByText('A number, such as 1978 or -400.')).toBeInTheDocument();
    expect(status()).toHaveTextContent('“c. 180” is not a year.');
    expect(saved()).toBeNull();
    await user.clear(book);
    await user.type(book, '١٨٠');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(saved()!.references[0].year).toBe(180);
  });

  describe('a name that is there already', () => {
    const doubles = () => {
      const y = yearOf(YEAR);
      y.sources[0].name = 'C.S. Lewis';
      y.sources[1].name = 'C. S. Lewis';
      return y;
    };
    const edit = async (user: App['user'], name: string) => {
      await view(user, 'People');
      await user.click(screen.getByRole('button', { name: new RegExp(`${name.replace(/\./g, '\\.')} *1$`) }));
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      return screen.getByRole('dialog', { name });
    };

    it('two spellings in an old note: each can still be edited, and a merge keeps what was typed', async () => {
      const { user, saved } = openApp(doubles());
      const box = await edit(user, 'C.S. Lewis');
      expect(within(box).getByRole('status')).toHaveTextContent('C. S. Lewis is there as well.');
      await user.type(within(box).getByRole('textbox', { name: 'Role' }), 'author of Narnia');
      act(() => void vi.advanceTimersByTime(400));
      expect(person(saved(), 'C.S. Lewis')).toMatchObject({ role: 'author of Narnia' });
      await user.type(within(box).getByRole('textbox', { name: 'Notes' }), 'Typed just now.');
      await user.click(within(box).getByRole('button', { name: 'Merge into C. S. Lewis' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('heading', { name: 'C. S. Lewis' })).toBeInTheDocument();
      const y = saved()!;
      expect(y.sources.map((s) => s.name)).toEqual(['C. S. Lewis']);
      expect(y.sources[0]).toMatchObject({ role: 'author of Narnia', notes: 'Typed just now.' });
      expect(y.lessons.slice(0, 2).map((l) => who(y, l.sourceIds))).toEqual([['C. S. Lewis'], ['C. S. Lewis']]);
    });

    it('a taken name is said right below the field, is not saved, and the other fields are', async () => {
      const { user, saved } = openApp(yearOf(YEAR));
      const box = await edit(user, 'Henry David Thoreau');
      const name = within(box).getByRole('textbox', { name: 'Name' });
      await user.clear(name);
      await user.type(name, 'marcus aurelius');
      await user.type(within(box).getByRole('textbox', { name: 'Role' }), 'of Concord');
      expect(name.closest('.cp-form-field:not(label)')).toContainElement(within(box).getByRole('status'));
      expect(within(box).getByRole('status')).toHaveTextContent('Marcus Aurelius is there already.');
      await user.click(within(box).getByRole('button', { name: 'Done' }));
      expect(saved()!.sources.map((s) => [s.name, s.role])).toEqual([['Marcus Aurelius', undefined], ['Henry David Thoreau', 'of Concord']]);
      expect(status()).toHaveTextContent('Marcus Aurelius is there already, so this one is still Henry David Thoreau.');
      await user.click(within(status()).getByRole('button', { name: 'Merge them' }));
      expect(saved()!.sources.map((s) => [s.name, s.role])).toEqual([['Marcus Aurelius', 'of Concord']]);
      await user.click(within(status()).getByRole('button', { name: 'Undo' }));
      expect(saved()!.sources).toHaveLength(2);
    });

    it('an emptied name keeps the old one', async () => {
      const { user, saved } = openApp(yearOf(YEAR));
      const box = await edit(user, 'Marcus Aurelius');
      await user.clear(within(box).getByRole('textbox', { name: /^Name/ }));
      await user.type(within(box).getByRole('textbox', { name: 'Role' }), 'emperor');
      expect(within(box).getByText('It needs one. Until then it stays Marcus Aurelius.')).toBeInTheDocument();
      await user.click(within(box).getByRole('button', { name: 'Done' }));
      expect(person(saved(), 'Marcus Aurelius')).toMatchObject({ role: 'emperor' });
    });
  });

  it('a new person is there from the first letter, and is taken back with one undo', async () => {
    const { user, saved, store } = openApp(yearOf(YEAR));
    await user.keyboard('s');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Z');
    act(() => void vi.advanceTimersByTime(400));
    expect(person(saved(), 'Z')).toBeDefined();
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'eno{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saved()!.sources.map((s) => s.name)).toEqual(['Marcus Aurelius', 'Henry David Thoreau', 'Zeno']);
    act(() => store.undo());
    expect(status()).toHaveTextContent('Undone: add Zeno');
    expect(saved()!.sources).toHaveLength(2);
  });

  it('a new person who is there already: nothing is doubled, what was typed goes to that one', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.keyboard('s');
    // Slowly, so that “Marcus” is saved on the way.
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Marcus');
    act(() => void vi.advanceTimersByTime(400));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), ' Aurelius');
    await user.type(screen.getByRole('textbox', { name: 'Role' }), 'emperor');
    await user.keyboard('{Escape}');
    expect(saved()!.sources.map((s) => [s.name, s.role])).toEqual([['Marcus Aurelius', 'emperor'], ['Henry David Thoreau', undefined]]);
  });

  it('notes without a name are not lost: the message opens them again', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.keyboard('s');
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'Met on the train.');
    await user.keyboard('{Escape}');
    expect(status()).toHaveTextContent('A person without a name is not kept.');
    await user.click(within(status()).getByRole('button', { name: 'Open it again' }));
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('Met on the train.');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'The conductor');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(person(saved(), 'The conductor')).toMatchObject({ notes: 'Met on the train.' });
  });

  it('Delete says how many lessons lose it, and Undo brings it back to them', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await view(user, 'Themes');
    await user.click(screen.getByRole('button', { name: 'Edit theme path' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(status()).toHaveTextContent('path deleted, and taken off 1 lesson.');
    expect(lesson(saved(), '26#1').themeIds).toEqual([]);
    await user.click(within(status()).getByRole('button', { name: 'Undo' }));
    expect(status()).toHaveTextContent('path is back.');
    expect(lesson(saved(), '26#1').themeIds).toHaveLength(1);
  });
});

describe('every window', () => {
  it('takes the focus, keeps it, and gives it back', async () => {
    const { user } = openApp(yearOf(YEAR));
    for (const opener of ['Export', 'Keyboard shortcuts', 'Edit year', 'New lesson']) {
      screen.getByRole('button', { name: opener }).focus();
      await user.keyboard('{Enter}');
      const box = screen.getByRole('dialog');
      expect(box).toContainElement(document.activeElement as HTMLElement);
      // Round both edges of the window.
      for (const shift of [true, true, false, false, false, true, true]) {
        await user.tab({ shift });
        expect(box, opener).toContainElement(document.activeElement as HTMLElement);
      }
      act(() => within(box).getAllByRole('button').at(-1)!.focus());
      await user.tab();
      expect(box, opener).toContainElement(document.activeElement as HTMLElement);
      await user.keyboard('{Escape}');
      if (screen.queryByRole('dialog')) await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('button', { name: opener })).toHaveFocus();
    }
  });

  it('gives the focus back to the lesson it was opened from, also after going on to the next', async () => {
    const { user } = openApp(yearOf(YEAR));
    const first = screen.getByRole('article', { name: 'Lesson 26#1' });
    act(() => first.focus());
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('button', { name: 'Next lesson' }));
    expect(screen.getByRole('dialog', { name: 'Lesson 26#2' })).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    expect(first).toHaveFocus();
  });

  it('never writes into another note that was opened meanwhile', async () => {
    const { user, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.type(screen.getByRole('textbox', { name: /^Text/ }), 'Typed a moment ago.');
    await act(async () => sn.openNote(serializeMarkdown({ ...yearOf('25#1\nAnother year.'), year: 2025 }), { uuid: 'note-2' }));
    act(() => void vi.advanceTimersByTime(2000));
    expect(sn.saves().filter((s) => s.uuid === 'note-2')).toEqual([]);
    expect(screen.queryByText('Typed a moment ago.')).toBeNull();
    // And it is not lost in silence.
    expect(status()).toHaveTextContent('The last change in the other note was not saved.');
  });

  it('writes a date, a number or a name still being typed before another note opens, or says that it is lost', async () => {
    for (const [label, typed, open] of [['Date', '9 Sep', true], ['Number', '77', true], ['Who', 'Zenobia', false]] as const) {
      const { user, sn } = openApp(yearOf(YEAR));
      await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
      if (open) await user.click(screen.getByRole('button', { name: /^Title, date/ }));
      const field = screen.getByRole(open ? 'textbox' : 'combobox', { name: label });
      await user.clear(field);
      await user.type(field, typed);
      await act(async () => sn.openNote(serializeMarkdown({ ...yearOf('25#1\nAnother year.'), year: 2025 }), { uuid: 'note-2' }));
      expect(sn.saves().filter((s) => s.uuid === 'note-2'), label).toEqual([]);
      expect(status(), label).toHaveTextContent('The last change in the other note was not saved.');
      cleanup();
    }
  });

  it('closes on a press beside it, not on one that ends inside', async () => {
    const { user } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    const box = screen.getByRole('dialog');
    const shade = box.parentElement!;
    fireEvent.pointerDown(shade);
    fireEvent.pointerUp(box);
    // What a browser sends then: a click on what holds both.
    fireEvent.click(shade);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(shade);
    fireEvent.pointerUp(shade);
    fireEvent.click(shade);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the second half of a double tap presses nothing in the window that has come up', async () => {
    const { user, sn } = openApp(yearOf(YEAR));
    const open = () => screen.getByRole('dialog', { name: 'Lesson 26#1' });
    for (const under of [() => screen.getByRole('button', { name: 'Remove Marcus Aurelius' }), () => screen.getByRole('button', { name: 'Delete' }), () => screen.getByRole('button', { name: 'Done' }), () => open().parentElement!]) {
      doubleTap(screen.getByRole('article', { name: 'Lesson 26#1' }), under, 40, 600);
      expect(open()).toBeInTheDocument();
      await user.keyboard('{Escape}');
    }
    expect(sn.saves()).toHaveLength(0);

    // Elsewhere, a moment later, or after something was done, it is a press like any other. Next goes as fast as he likes.
    const next = () => screen.getByRole('button', { name: 'Next lesson' });
    tap(screen.getByRole('article', { name: 'Lesson 26#1' }), 40, 600);
    tap(next(), 380, 20);
    tap(next(), 380, 20);
    expect(screen.getByRole('dialog', { name: 'Lesson 26#3' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await view(user, 'Themes');
    tap(screen.getByRole('button', { name: 'Edit theme path' }), 480, 700);
    act(() => void vi.advanceTimersByTime(600));
    tap(screen.getByRole('button', { name: 'Plum' }), 480, 700);
    act(() => void vi.advanceTimersByTime(400));
    expect(sn.saves()).toHaveLength(1);
    await user.keyboard('{Escape}');
    tap(screen.getByRole('button', { name: 'Edit theme path' }), 480, 700);
    await user.keyboard('{Tab}');
    tap(screen.getByRole('button', { name: 'Done' }), 480, 700);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a double tap on Done closes the window and does not open a new lesson, whose plus is under it on a phone', () => {
    openApp(yearOf(YEAR));
    tap(screen.getByRole('article', { name: 'Lesson 26#1' }), 40, 600);
    act(() => void vi.advanceTimersByTime(600));
    doubleTap(screen.getByRole('button', { name: 'Done' }), () => screen.getByRole('button', { name: 'New lesson' }), 460, 920);
    expect(screen.queryByRole('dialog')).toBeNull();
    tap(screen.getByRole('button', { name: 'New lesson' }), 462, 921);
    expect(screen.getByRole('dialog', { name: 'New lesson' })).toBeInTheDocument();
  });

  it('Next and Previous keep the focus when a key presses them, so that Enter goes on and writes nothing', async () => {
    const { user, sn } = openApp(yearOf(YEAR));
    act(() => screen.getByRole('article', { name: 'Lesson 26#1' }).focus());
    await user.keyboard('{Enter}');
    act(() => screen.getByRole('button', { name: 'Next lesson' }).focus());
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Next lesson' })).toHaveFocus();
    await user.keyboard('{Enter}{Enter}{Enter}');
    // The last one: there is no Next any more.
    expect(screen.getByRole('dialog', { name: 'Lesson 26#3' })).toHaveFocus();
    act(() => screen.getByRole('button', { name: 'Previous lesson' }).focus());
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', { name: 'Lesson 26#2' })).toContainElement(screen.getByRole('button', { name: 'Previous lesson' }));
    expect(screen.getByRole('button', { name: 'Previous lesson' })).toHaveFocus();
    act(() => void vi.advanceTimersByTime(400));
    expect(sn.saves()).toHaveLength(0);
  });

  it('a key that is held a little long writes nothing into the window it has opened', async () => {
    const { user } = openApp(yearOf(YEAR));
    await user.keyboard('{n>}');
    const field = screen.getByRole('textbox', { name: /^Text/ });
    expect(field).toHaveFocus();
    // False: what the key would have done was prevented.
    expect(fireEvent.keyDown(field, { key: 'n', code: 'KeyN', repeat: true })).toBe(false);
    await user.keyboard('{/n}');
    expect(fireEvent.keyDown(field, { key: 'n', code: 'KeyN' })).toBe(true);
    expect(fireEvent.keyDown(field, { key: 'n', code: 'KeyN', repeat: true })).toBe(true);
  });

  it('is gone when the note became plain text, and does not come up again with the year', async () => {
    const { user, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    sn.openNote('Milk, bread');
    expect(screen.getByText('This note is plain text, not a book yet')).toBeInTheDocument();
    sn.openNote(serializeMarkdown(yearOf(YEAR)));
    expect(screen.getByRole('article', { name: 'Lesson 26#3' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when what it shows was deleted on the phone; a word typed then brings it back', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    const without = yearOf(YEAR);
    without.lessons.pop();
    sn.openNote(serializeMarkdown(without));
    const box = screen.getByRole('dialog', { name: 'Lesson 26#3' });
    expect(within(box).getByRole('status')).toHaveTextContent('This lesson is no longer in the book. Write something here, and it is back.');
    await user.type(screen.getByRole('textbox', { name: /^Text/ }), ' Or five.');
    act(() => void vi.advanceTimersByTime(400));
    expect(within(box).queryByRole('status')).toBeNull();
    expect(lesson(saved(), '26#3').body).toBe('Leave ten minutes earlier. Or five.');
    await user.keyboard('{Escape}');

    await view(user, 'Themes');
    await user.click(screen.getByRole('button', { name: 'Edit theme path' }));
    const now = saved()!;
    now.themes = now.themes.filter((t) => t.name !== 'path');
    now.lessons[0].themeIds = [];
    sn.openNote(serializeMarkdown(now));
    expect(within(screen.getByRole('dialog', { name: 'path' })).getByRole('status')).toHaveTextContent('path is no longer in the book.');
  });

  it('what comes back so comes with its names, though they were gone with it', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#1' }));
    sn.openNote(serializeMarkdown(yearOf(YEAR.slice(YEAR.indexOf('26#2')))));
    await user.type(screen.getByRole('textbox', { name: 'Reflection' }), 'I still think of this one.');
    act(() => void vi.advanceTimersByTime(400));
    const back = saved()!;
    const l = lesson(back, '26#1');
    expect([who(back, l.sourceIds), back.themes.find((t) => t.id === l.themeIds[0])?.name, back.references.find((r) => r.id === l.referenceIds[0])?.title]).toEqual([['Marcus Aurelius'], 'path', 'Meditations']);
    expect(l.reflection).toBe('I still think of this one.');
  });

  it('words typed just before the note was locked wait in the window until it is open again', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    const note = serializeMarkdown(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    fireEvent.change(screen.getByRole('textbox', { name: /^Text/ }), { target: { value: 'Leave twenty minutes earlier.' } });
    sn.openNote(note, { locked: true });
    act(() => void vi.advanceTimersByTime(400));
    expect(sn.saves()).toHaveLength(0);
    sn.openNote(note);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(lesson(saved(), '26#3').body).toBe('Leave twenty minutes earlier.');
  });

  it('keeps its keys to itself: the Book behind it does not hear them', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.keyboard('jj');
    await user.keyboard(' ');
    await user.click(screen.getByRole('button', { name: 'Next lesson' }));
    act(() => within(screen.getByRole('dialog')).getByRole('button', { name: 'Star' }).focus());
    await user.keyboard('fjp3');
    expect(screen.getByRole('dialog', { name: 'Lesson 26#3' })).toBeInTheDocument();
    expect(saved()).toBeNull();
  });
});

describe('the lesson window', () => {
  const text = () => screen.getByRole('textbox', { name: /^Text/ });
  const names = (label: string) => screen.getByRole('combobox', { name: label });
  const chips = (label: string) => [...names(label).closest('.cp-mschips')!.querySelectorAll('.cp-mschips-chip')].map((c) => c.textContent);

  it('asks about a list that is pasted into it, and saves nothing before the answer', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.click(text());
    await user.paste('26#29\nFirst of the list.\n\n26#30\nSecond of the list.');
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByText('This looks like 2 lessons.')).toBeInTheDocument();
    expect(saved()).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open them on the Desk' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saved()!.lessons).toHaveLength(3);
    expect(saved()!.draft!.text).toBe('26#29\nFirst of the list.\n\n26#30\nSecond of the list.');
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    expect(saved()!.lessons.map((l) => l.number)).toEqual(['26#1', '26#2', '26#3', '26#29', '26#30']);
  });

  it('asks nothing in a locked note', async () => {
    const year = yearOf(YEAR);
    year.lessons[2].body = '';
    year.lessons[2].title = 'Only a title';
    const { user, sn } = openApp(year, { locked: true });
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    fireEvent.paste(text(), { clipboardData: { getData: () => '26#29\nFirst.\n\n26#30\nSecond.' } });
    expect(screen.queryByText('This looks like 2 lessons.')).toBeNull();
    await user.keyboard('{Escape}');
    expect(sn.saves()).toHaveLength(0);
  });

  it('keeps such a list as one lesson when that is what he wants, and on the Desk when he just leaves', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    const list = 'First stanza,\nfirst line.\n\nSecond stanza,\nsecond line.';
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.click(text());
    await user.paste(list);
    await user.click(screen.getByRole('button', { name: 'Keep as one' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(lesson(saved(), '26#4').body).toBe(list);

    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.click(text());
    await user.paste(list);
    await user.keyboard('{Escape}');
    expect(status()).toHaveTextContent('2 lessons wait on the Desk.');
    expect(saved()!.lessons).toHaveLength(4);
    expect(saved()!.draft!.text).toBe(list);
  });

  it('puts what stands beside a pasted quote where it belongs', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.click(text());
    await user.paste('26#7 ★ Wounds\n“The wound is the place where the light enters.”\n— Rumi\nThemes: path\nDate: 12 Mar');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const y = saved()!;
    expect(lesson(y, '26#7')).toMatchObject({ title: 'Wounds', important: true, body: '“The wound is the place where the light enters.”', date: '2026-03-12' });
    expect(who(y, lesson(y, '26#7').sourceIds)).toEqual(['Rumi']);
    expect(y.themes).toHaveLength(2);
  });

  it('takes a pasted lesson that has everything also where the number is asked for', async () => {
    const year = yearOf(YEAR);
    year.settings.autoNumber = false;
    const { user, saved } = openApp(year);
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.click(text());
    await user.paste('26#7 ★ Wounds\n“The wound is the place where the light enters.”\n— Rumi\nDate: 12 Mar\nOriginal (persian): زخم\nShareable: yes');
    // Every field is on the screen, so there is nothing more to open.
    expect(screen.getByRole('textbox', { name: 'Original' })).toHaveValue('زخم');
    expect(document.querySelector('.cp-window-more')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(lesson(saved(), '26#7')).toMatchObject({ title: 'Wounds', date: '2026-03-12', originalText: 'زخم', visibility: 'shareable' });
  });

  it('keeps the name with its quote when a second one is added', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.type(text(), 'What you seek is seeking you.');
    await user.type(names('Who'), 'Rumi{Enter}');
    await user.type(text(), ' /{Enter}The obstacle is the way.');
    expect(chips('Who said quote 1')).toEqual(['Rumi']);
    expect(chips('Who said quote 2')).toEqual([]);
    await user.type(names('Who said quote 2'), 'marcus aurelius{Enter}');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const y = saved();
    expect(lesson(y, '26#4').bodyAttributions!.map((ids) => who(y, ids))).toEqual([['Rumi'], ['Marcus Aurelius']]);
  });

  describe('the names of a lesson with two quotes', () => {
    const two = () => {
      const y = yearOf(`${YEAR}\n\n26#4\nThe obstacle on the road helps us. /\nWhat does not kill me makes me stronger.\n— Marcus Aurelius / Friedrich Nietzsche`);
      const l = lesson(y, '26#4');
      l.bodyAttributions = l.sourceIds.map((id) => [id]);
      return y;
    };
    const by = (y: CommonplaceYear | null, number = '26#4') => lesson(y, number).bodyAttributions?.map((ids) => who(y, ids));
    const all = (y: CommonplaceYear | null) => who(y, lesson(y, '26#4').sourceIds);
    const open = async () => {
      const app = openApp(two());
      await app.user.click(screen.getByRole('article', { name: 'Lesson 26#4' }));
      return { ...app, wait: () => act(() => void vi.advanceTimersByTime(400)) };
    };

    it('stay with them when the slash is deleted and typed again', async () => {
      const { user, saved, wait, sn } = await open();
      const [a, b] = lesson(saved() ?? two(), '26#4').body.split(' /\n');
      expect(chips('Who said quote 2')).toEqual(['Friedrich Nietzsche']);
      act(() => (text() as HTMLTextAreaElement).setSelectionRange(a.length + 2, a.length + 2));
      await user.type(text(), '{Backspace}', { initialSelectionStart: a.length + 2 });
      wait();
      // One quote now, by both.
      expect(chips('Who')).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche']);
      expect(all(saved())).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche']);
      await user.type(text(), '/', { initialSelectionStart: a.length + 1 });
      wait();
      expect(text()).toHaveValue(`${a} /\n${b}`);
      expect(by(saved())).toEqual([['Marcus Aurelius'], ['Friedrich Nietzsche']]);
      expect(sn.saves().length).toBeGreaterThan(1);
    });

    it('move with them when one is cut and pasted above the other, also a name that had nothing else', async () => {
      const { user, saved, wait } = await open();
      const [a, b] = lesson(two(), '26#4').body.split(' /\n');
      await user.clear(text());
      wait();
      expect(all(saved())).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche']);
      await user.click(text());
      await user.paste(a);
      wait();
      // Nobody else quotes him: without his quote he is gone from the year.
      expect(person(saved(), 'Friedrich Nietzsche')).toBeUndefined();
      await user.type(text(), `${b} /{Enter}`, { initialSelectionStart: 0 });
      wait();
      expect(text()).toHaveValue(`${b} /\n${a}`);
      expect(by(saved())).toEqual([['Friedrich Nietzsche'], ['Marcus Aurelius']]);
      expect(saved()!.sources.filter((s) => s.name === 'Friedrich Nietzsche')).toHaveLength(1);
    });

    it('do not come back once they were taken off by hand', async () => {
      const { user, saved } = await open();
      const [a, b] = lesson(two(), '26#4').body.split(' /\n');
      await user.click(screen.getByRole('button', { name: 'Remove Friedrich Nietzsche' }));
      await user.clear(text());
      await user.click(text());
      await user.paste(`${b} /\n${a}`);
      await user.click(screen.getByRole('button', { name: 'Done' }));
      expect(by(saved())).toEqual([[], ['Marcus Aurelius']]);
    });
  });

  it('Delete closes the window, so that a second press deletes nothing more, and the message has it back', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    const numbers = () => saved()!.lessons.map((l) => l.number);
    await user.click(screen.getByRole('article', { name: 'Lesson 26#1' }));
    doubleTap(screen.getByRole('button', { name: 'Delete' }), () => screen.getByRole('article', { name: 'Lesson 26#2' }), 40, 600);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(numbers()).toEqual(['26#2', '26#3']);
    expect(status()).toHaveTextContent('26#1 deleted.');
    await user.click(within(status()).getByRole('button', { name: 'Undo' }));
    expect(numbers()).toEqual(['26#1', '26#2', '26#3']);
  });

  it('Ctrl+Z takes back the last tap in the window, and leaves the words he wrote before it', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#1' }));
    await user.type(text(), ' My own words.');
    await user.click(screen.getByRole('button', { name: 'Remove Marcus Aurelius' }));
    expect(who(saved(), lesson(saved(), '26#1').sourceIds)).toEqual([]);
    // The cross is gone, and the keys are still in the window.
    act(() => void vi.advanceTimersByTime(50));
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.keyboard('{Control>}z{/Control}');
    const now = saved();
    const l = lesson(now, '26#1');
    expect(who(now, l.sourceIds)).toEqual(['Marcus Aurelius']);
    expect(l.body).toBe('The obstacle on the road helps us on this road. My own words.');
    // What is left to take back is typing, and he is in no field: a browser would do it all the same.
    const more = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => void document.activeElement!.dispatchEvent(more));
    expect(more.defaultPrevented).toBe(true);
    act(() => text().focus());
    const inField = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => void text().dispatchEvent(inField));
    expect(inField.defaultPrevented).toBe(false);
  });

  it('says that a new lesson went in, and takes it back', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.type(text(), 'Bread first.');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(status()).toHaveTextContent('26#4 added.');
    await user.click(within(status()).getByRole('button', { name: 'Undo' }));
    expect(saved()!.lessons).toHaveLength(3);
    // Nothing was written, and nothing is said.
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(status()).not.toHaveTextContent('added');
  });

  it('who types without a pause is saved every so often all the same', async () => {
    const { user, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    for (let i = 0; i < 30; i++) {
      fireEvent.change(text(), { target: { value: `Leave ten minutes earlier.${' More.'.repeat(i)}` } });
      act(() => void vi.advanceTimersByTime(100));
    }
    expect(sn.saves().at(-1)?.text).toContain('Leave ten minutes earlier. More. More.');
  });

  it('a new lesson whose number was taken on the phone meanwhile gets the next one', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    sn.openNote(serializeMarkdown(yearOf(`${YEAR}\n\n26#4\nWritten on the phone.`)));
    await user.type(text(), 'Written here.');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(saved()!.lessons.map((l) => [l.number, l.body]).slice(-2)).toEqual([['26#4', 'Written on the phone.'], ['26#5', 'Written here.']]);
  });

  it('what the phone changed in the same lesson stays, however soon after a letter it arrives', async () => {
    for (const gap of [0, 100, 300]) {
      const { user, sn, store } = openApp(yearOf(YEAR));
      await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
      await user.type(text(), ' x');
      act(() => void vi.advanceTimersByTime(gap));
      const there = latest(sn, yearOf(YEAR));
      Object.assign(lesson(there, '26#3'), { reflection: 'Written on the phone.', title: 'From the phone', important: true });
      sn.openNote(serializeMarkdown(there));
      act(() => void vi.advanceTimersByTime(1000));
      const now = { reflection: 'Written on the phone.', title: 'From the phone', important: true, body: 'Leave ten minutes earlier. x' };
      expect(lesson(store.getSnapshot().data, '26#3'), `${gap} ms`).toMatchObject(now);
      expect(lesson(latest(sn, there), '26#3'), `${gap} ms`).toMatchObject(gap < 300 ? now : {});
      expect(screen.getByRole('textbox', { name: 'Reflection' })).toHaveValue(now.reflection);
      expect(text()).toHaveValue(now.body);
      cleanup();
    }
  });

  it('the cursor stays where he is typing when the phone changes the text round it', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    const area = text() as HTMLTextAreaElement;
    const write = async (there: string, letters: string) => {
      const y = latest(sn, yearOf(YEAR));
      lesson(y, '26#3').body = there;
      sn.openNote(serializeMarkdown(y));
      expect(area).toHaveValue(there);
      await user.keyboard(letters);
      act(() => void vi.advanceTimersByTime(400));
      return lesson(saved(), '26#3').body;
    };
    act(() => area.focus());
    act(() => area.setSelectionRange('Leave ten'.length, 'Leave ten'.length));
    expect(await write('Always leave ten minutes earlier.', ' good')).toBe('Always leave ten good minutes earlier.');
    expect(await write('Always leave ten good minutes earlier. Or more.', ' long')).toBe('Always leave ten good long minutes earlier. Or more.');
    expect(await write('Please leave ten good long minutes before.', '!')).toBe('Please leave ten good long! minutes before.');
    // Away and back: what he types then is in its order.
    act(() => void window.dispatchEvent(new Event('blur')));
    act(() => void vi.advanceTimersByTime(1));
    await user.keyboard('??');
    act(() => void vi.advanceTimersByTime(400));
    expect(lesson(saved(), '26#3').body).toBe('Please leave ten good long!?? minutes before.');
    expect(area.selectionStart).toBe('Please leave ten good long!??'.length);
  });

  it('the space behind his last word stays when a version from the phone comes in', async () => {
    for (const [end, more] of [[' ', 'Or more.'], ['{Enter}{Enter}', 'A second paragraph.'], ['{Enter}', 'سطر ثانٍ']]) {
      const { user, saved, sn } = openApp(yearOf(YEAR));
      await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
      const area = text() as HTMLTextAreaElement;
      act(() => area.focus());
      act(() => area.setSelectionRange(area.value.length, area.value.length));
      await user.keyboard(end);
      act(() => void vi.advanceTimersByTime(400));
      const y = latest(sn, yearOf(YEAR));
      lesson(y, '26#1').important = true;
      sn.openNote(serializeMarkdown(y));
      await user.keyboard(more);
      const gap = end.replaceAll('{Enter}', '\n');
      expect(area).toHaveValue(`Leave ten minutes earlier.${gap}${more}`);
      act(() => void vi.advanceTimersByTime(400));
      const now = saved();
      expect(lesson(now, '26#3').body).toBe(`Leave ten minutes earlier.${gap}${more}`);
      expect(lesson(now, '26#1').important).toBe(true);
      cleanup();
    }
  });

  it('a person who is renamed on the phone keeps the lesson, and has the new name in the window', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#2' }));
    const there = yearOf(YEAR);
    person(there, 'Henry David Thoreau')!.name = 'H. D. Thoreau';
    sn.openNote(serializeMarkdown(there));
    expect(chips('Who')).toEqual(['H. D. Thoreau']);
    await user.type(names('Who'), 'Emerson{Enter}');
    const y = saved();
    expect(who(y, lesson(y, '26#2').sourceIds)).toEqual(['H. D. Thoreau', 'Emerson']);
  });

  it('shows the people of a lesson who said none of its quotes, and lets them go', async () => {
    const year = yearOf(YEAR);
    year.lessons[0].body = 'One. /\nTwo.';
    year.lessons[0].sourceIds = year.sources.map((s) => s.id);
    const { user, saved } = openApp(year);
    await user.click(screen.getByRole('article', { name: 'Lesson 26#1' }));
    expect(chips('For the lesson as a whole')).toEqual(['Marcus Aurelius', 'Henry David Thoreau']);
    await user.type(names('Who said quote 1'), 'Marcus{Enter}');
    expect(chips('For the lesson as a whole')).toEqual(['Henry David Thoreau']);
    await user.click(screen.getByRole('button', { name: 'Remove Henry David Thoreau' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const y = saved();
    expect(who(y, lesson(y, '26#1').sourceIds)).toEqual(['Marcus Aurelius']);
    expect(who(y, lesson(y, '26#1').bodyAttributions![0])).toEqual(['Marcus Aurelius']);
  });

  it('without automatic numbers it asks for one, with the next free one in the field', async () => {
    const year = yearOf(YEAR);
    year.settings.autoNumber = false;
    const { user, saved } = openApp(year);
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    expect(screen.getByRole('textbox', { name: 'Number' })).toHaveValue('26#4');
    await user.type(text(), 'Numbered as offered.');
    await user.click(screen.getByRole('button', { name: 'Write another' }));
    await user.clear(screen.getByRole('textbox', { name: 'Number' }));
    await user.type(screen.getByRole('textbox', { name: 'Number' }), '٩');
    await user.type(text(), 'Numbered by hand.');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(saved()!.lessons.slice(-2).map((l) => `${l.number} ${l.body}`)).toEqual(['26#4 Numbered as offered.', '26#9 Numbered by hand.']);
  });

  it('a name typed for a lesson that never came is not left behind', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.type(names('Who'), 'Zeno{Enter}');
    expect(chips('Who')).toEqual(['Zeno']);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(saved()).toBeNull();
  });

  it('writes a date and a name that were still being typed when it closes', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    await user.click(screen.getByRole('button', { name: /^Title, date/ }));
    await user.type(screen.getByRole('textbox', { name: 'Date' }), '12 Mar');
    await user.keyboard('{Escape}');
    expect(lesson(saved(), '26#3').date).toBe('2026-03-12');
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    await user.type(names('Who'), 'Seneca');
    await user.keyboard('{Escape}{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    const y = saved();
    expect(who(y, lesson(y, '26#3').sourceIds)).toEqual(['Seneca']);
  });

  it('says why a number is not taken', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    await user.click(screen.getByRole('button', { name: /^Title, date/ }));
    const number = screen.getByRole('textbox', { name: 'Number' });
    await user.clear(number);
    await user.type(number, '1{Enter}');
    expect(status()).toHaveTextContent('26#1 is another lesson.');
    expect(number).toHaveValue('26#3');
    await user.clear(number);
    await user.type(number, 'third{Enter}');
    expect(status()).toHaveTextContent('“third” is not a number.');
    await user.clear(number);
    await user.type(number, '7{Enter}');
    expect(saved()!.lessons.map((l) => l.number)).toEqual(['26#1', '26#2', '26#7']);
    expect(screen.getByRole('dialog', { name: 'Lesson 26#7' })).toBeInTheDocument();
  });

  it('a date that is none is said, also when the window goes', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    await user.click(screen.getByRole('button', { name: /^Title, date/ }));
    await user.type(screen.getByRole('textbox', { name: 'Date' }), '31 Foo');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(status()).toHaveTextContent('“31 Foo” is not a date.');
    expect(saved()).toBeNull();
  });
});

describe('a field of names', () => {
  const field = () => screen.getByRole('combobox', { name: 'Who' });
  const chips = () => [...field().closest('.cp-mschips')!.querySelectorAll('.cp-mschips-chip')].map((c) => c.textContent);
  const start = async (label = 'Who') => {
    const app = openApp(yearOf(YEAR));
    await app.user.click(screen.getByRole('button', { name: 'New lesson' }));
    await app.user.type(screen.getByRole('textbox', { name: /^Text/ }), 'A test.');
    await app.user.click(screen.getByRole('combobox', { name: label }));
    return app;
  };

  it('Enter on an empty field adds nobody and closes the list; the list closes after a choice', async () => {
    const { user } = await start();
    expect(screen.getByRole('listbox', { name: 'Who' })).toBeInTheDocument();
    await user.keyboard('Zeno{Enter}');
    expect(chips()).toEqual(['Zeno']);
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{Enter}{Enter}');
    expect(chips()).toEqual(['Zeno']);
    await user.click(field());
    await user.click(screen.getByRole('option', { name: 'Marcus Aurelius' }));
    expect(chips()).toEqual(['Zeno', 'Marcus Aurelius']);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(field()).toHaveFocus();
  });

  it('on a phone, Done on an empty field puts the keyboard away', async () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    const { user } = await start();
    await user.keyboard('Zeno{Enter}');
    expect(field()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(field()).not.toHaveFocus();
    expect(chips()).toEqual(['Zeno']);
  });

  it('takes what was typed, one name that begins with it, or the one the arrows are on', async () => {
    const { user } = await start();
    // In the middle of a name: not that one.
    await user.keyboard('reli{Enter}');
    expect(chips()).toEqual(['reli']);
    await user.keyboard('Henry{Enter}');
    expect(chips()).toEqual(['reli', 'Henry David Thoreau']);
    await user.keyboard('reli{ArrowDown}');
    expect(field()).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'Marcus Aurelius' }).id);
    await user.keyboard('{Enter}');
    expect(chips()).toEqual(['reli', 'Henry David Thoreau', 'Marcus Aurelius']);
  });

  it('a name typed in full is that name, also when a longer one holds it', async () => {
    const y = yearOf(`${YEAR}\nThemes: heart, art\n— Jean-Paul Sartre / Paul`);
    const { user, saved } = openApp(y);
    await user.click(screen.getByRole('article', { name: 'Lesson 26#1' }));
    for (const [label, typed] of [['Themes', 'art'], ['Who', 'Paul']]) await user.type(screen.getByRole('combobox', { name: label }), `${typed}{Enter}`);
    const now = saved()!;
    expect(who(now, lesson(now, '26#1').sourceIds)).toEqual(['Marcus Aurelius', 'Paul']);
    expect(lesson(now, '26#1').themeIds.map((id) => now.themes.find((t) => t.id === id)!.name)).toEqual(['path', 'art']);
  });

  it('two names that are only a picture are two names', async () => {
    const { user, saved } = openApp(yearOf(`${YEAR}\nThemes: 🔥`));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    await user.type(screen.getByRole('combobox', { name: 'Themes' }), '💡');
    expect(screen.getByRole('option', { name: 'New: 💡' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    const now = saved()!;
    expect(lesson(now, '26#3').themeIds.map((id) => now.themes.find((t) => t.id === id)!.name)).toEqual(['🔥', '💡']);
    await user.keyboard('{Escape}');
    await view(user, 'Themes');
    await user.click(screen.getByRole('button', { name: 'Edit theme 💡' }));
    expect(within(screen.getByRole('dialog')).queryByRole('status')).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Ideas that came while walking');
    await user.keyboard('{Escape}');
    expect(saved()!.themes.find((t) => t.name === '💡')).toMatchObject({ description: 'Ideas that came while walking' });
  });

  it('several at once: commas between themes, also Arabic ones; a semicolon or a slash between people', async () => {
    const { user, saved } = await start('Themes');
    await user.keyboard('path, صبر، hope{Enter}');
    await user.click(field());
    await user.keyboard('Martin Luther King, Jr.; Rumi / Kabir');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const y = saved()!;
    expect(y.lessons.at(-1)!.themeIds.map((id) => y.themes.find((t) => t.id === id)!.name)).toEqual(['path', 'صبر', 'hope']);
    expect(who(y, y.lessons.at(-1)!.sourceIds)).toEqual(['Martin Luther King, Jr.', 'Rumi', 'Kabir']);
  });

  it('several names that a phone’s keyboard hands over at once, as spoken words come, are several', async () => {
    const speak = (el: HTMLElement, words: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, words);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: words, inputType: 'insertCompositionText' }));
      });
    const { user, saved } = await start('Themes');
    speak(screen.getByRole('combobox', { name: 'Themes' }), 'path, صبر، hope');
    await user.keyboard('{Enter}');
    act(() => field().focus());
    speak(field(), 'Rumi / Kabir');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const y = saved()!;
    expect(y.lessons.at(-1)!.themeIds.map((id) => y.themes.find((t) => t.id === id)!.name)).toEqual(['path', 'صبر', 'hope']);
    expect(who(y, y.lessons.at(-1)!.sourceIds)).toEqual(['Rumi', 'Kabir']);
  });

  it('Escape closes the list first, then the window; Tab leaves it at once', async () => {
    const { user } = await start();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(field());
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'From' })).toHaveFocus();
    expect(screen.queryByRole('listbox', { name: 'Who' })).toBeNull();
    await user.keyboard('{Escape}{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a book’s address', () => {
  it('leads to the web, also when it was typed without https://', async () => {
    const y = yearOf(YEAR);
    y.references[0].url = 'www.gutenberg.org/ebooks/205';
    const { user, saved } = openApp(y);
    await view(user, 'References');
    await user.click(screen.getByRole('button', { name: /^Meditations/ }));
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://www.gutenberg.org/ebooks/205');
    await user.click(screen.getByRole('button', { name: 'Edit Meditations' }));
    for (const [typed, href] of [['http://example.com/a', 'http://example.com/a'], ['mailto:me@example.com', 'mailto:me@example.com'], ['localhost:8080/x', 'https://localhost:8080/x']]) {
      await user.clear(screen.getByRole('textbox', { name: 'Web address' }));
      await user.type(screen.getByRole('textbox', { name: 'Web address' }), typed);
      act(() => void vi.advanceTimersByTime(400));
      // It stays as he typed it.
      expect(saved()!.references[0].url).toBe(typed);
      expect(screen.getByRole('link', { hidden: true })).toHaveAttribute('href', href);
    }
  });
});

describe('with the keyboard alone', () => {
  it('the star in the Book is starred, not opened, and Space on Export opens Export', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    const first = screen.getByRole('article', { name: 'Lesson 26#1' });
    act(() => first.focus());
    await user.tab();
    expect(first).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard(' ');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(lesson(saved(), '26#1').important).toBe(true);
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(lesson(saved(), '26#1').important).toBe(false);
    expect(sn.saves()).toHaveLength(2);
    act(() => screen.getByRole('button', { name: 'Export' }).focus());
    await user.keyboard(' ');
    expect(screen.getByRole('dialog', { name: 'Export' })).toBeInTheDocument();
  });

  it('everything that can be pressed can be reached and pressed', async () => {
    const { user } = openApp(yearOf(YEAR));
    const press = async (name: RegExp | string, role = 'button') => {
      const el = screen.getAllByRole(role, { name })[0];
      expect(el.tabIndex, String(name)).toBeGreaterThanOrEqual(0);
      act(() => el.focus());
      expect(el, String(name)).toHaveFocus();
      await user.keyboard('{Enter}');
    };
    const close = async () => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      await user.keyboard('{Escape}');
    };
    await press('Quotes');
    await press(/Simplicity, simplicity/);
    await close();
    await press('People');
    await press(/Henry David Thoreau/);
    expect(screen.getByRole('heading', { name: 'Henry David Thoreau' })).toBeInTheDocument();
    await press(/Simplicity, simplicity/);
    await close();
    await press('Themes');
    await press(/^path/);
    await press(/The obstacle on the road/);
    await close();
    await press(/^Without a theme/);
    await press(/Leave ten minutes/);
    await close();
    await press('References');
    await press(/^Meditations/);
    await press(/The obstacle on the road/);
    await close();
    await press('Calendar');
    await press(/Leave ten minutes/);
    await close();
  });

  it('letters are not commands while a list, a menu or a marked cell waits for them', async () => {
    const { user, sn } = openApp(yearOf(YEAR));
    const list = document.createElement('div');
    list.setAttribute('data-takes-keys', '');
    document.body.appendChild(list);
    await user.keyboard('pesn');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sn.saves()).toHaveLength(0);
    list.remove();
    await user.keyboard('e');
    expect(screen.getByRole('dialog', { name: 'Edit year' })).toBeInTheDocument();
  });

  it('a double tap on Undo in the message undoes, and does not do it again', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#1' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    act(() => void vi.advanceTimersByTime(600));
    doubleTap(within(status()).getByRole('button', { name: 'Undo' }), () => within(status()).getByRole('button', { name: 'Redo' }), 300, 700);
    expect(saved()!.lessons).toHaveLength(3);
    expect(status()).toHaveTextContent('26#1 is back.');
    act(() => void vi.advanceTimersByTime(600));
    tap(within(status()).getByRole('button', { name: 'Redo' }), 300, 700);
    expect(saved()!.lessons).toHaveLength(2);
  });

  it('Ctrl+Z works with the Arabic layout on', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(within(screen.getByRole('article', { name: 'Lesson 26#1' })).getByRole('button', { name: 'Star' }));
    expect(lesson(saved(), '26#1').important).toBe(true);
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ئ', code: 'KeyZ', ctrlKey: true })));
    await waitFor(() => expect(lesson(saved(), '26#1').important).toBe(false));
    expect(status()).toHaveTextContent('Undone: star 26#1');
  });
});

describe('the Book', () => {
  it('a long name at a quote may break over the edge of a phone, a short one stays whole', () => {
    const long = 'Abu Hamid Muhammad ibn Muhammad al-Ghazali of Tus';
    const year = yearOf(`26#1\nOne. /\nTwo.\n— ${long} / Rumi`);
    year.lessons[0].bodyAttributions = [year.lessons[0].sourceIds, [year.lessons[0].sourceIds[1]]];
    openApp(year);
    const [first, second] = document.querySelectorAll('.cp-book-paragraph');
    expect(first).toHaveTextContent(`One. — ${long}, Rumi`);
    expect(within(first as HTMLElement).getByText(long)).not.toHaveClass('cp-unbroken');
    expect(within(second as HTMLElement).getByText('Rumi')).toHaveClass('cp-unbroken');
  });
});

describe('searching', () => {
  const search = async (user: App['user'], words: string) => {
    const field = screen.getByRole('searchbox');
    await user.clear(field);
    if (words) await user.type(field, words);
  };

  it('in the Book puts what is found on top, below nothing but how much it is', async () => {
    const { user } = openApp(yearOf(YEAR));
    expect(screen.getByRole('button', { name: 'Edit year' })).toBeInTheDocument();
    await search(user, 'road');
    expect(screen.queryByRole('button', { name: 'Edit year' })).toBeNull();
    expect(screen.getByText('1 lesson found')).toBeInTheDocument();
  });

  it('finds in Quotes what it finds in the Book: by the text of one, by the name of another', async () => {
    const { user } = openApp(yearOf(`${YEAR}\n\n26#4\nEvery sentence has an end.\n\n26#5\nWe suffer in imagination.\n— Seneca`));
    await search(user, 'sen');
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Lesson 26#4', 'Lesson 26#5']);
    await view(user, 'Quotes');
    expect(screen.getByRole('button', { name: /Every sentence/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /We suffer/ })).toBeInTheDocument();
  });

  it('rests where there are no lessons to search, and / goes to where there are', async () => {
    const { user } = openApp(yearOf(YEAR));
    for (const name of ['People', 'Themes', 'References', 'Insights']) {
      await view(user, name);
      expect(screen.getByRole('searchbox', { name: 'Search lessons…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Starred only' })).toBeDisabled();
    }
    await user.keyboard('/');
    expect(screen.getByRole('button', { name: 'Book' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('the Calendar', () => {
  it('shows the lessons of a day right below its month', async () => {
    const { user } = openApp(yearOf(`${YEAR}\nDate: 3 Jan`));
    await view(user, 'Calendar');
    await user.click(screen.getByRole('button', { name: /^January 3(,|$)/ }));
    const list = screen.getByRole('button', { name: /Leave ten minutes/ }).closest('.cp-calendar-popover-list')!;
    expect(list.previousElementSibling).toHaveTextContent('January');
    expect(list.nextElementSibling).toHaveTextContent('February');
  });
});

describe('Quotes', () => {
  it('credits a quote only to those who said it', async () => {
    const year = yearOf('26#1\nWhat you seek is seeking you.\n— Rumi');
    year.lessons[0].body += ' /\nThe obstacle is the way.';
    year.lessons[0].bodyAttributions = [year.lessons[0].sourceIds, []];
    const { user } = openApp(year);
    await view(user, 'Quotes');
    expect(screen.getByRole('button', { name: /What you seek/ })).toHaveTextContent('Rumi');
    expect(screen.getByRole('button', { name: /The obstacle/ })).not.toHaveTextContent('Rumi');
  });
});
