import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMarkdown, serializeMarkdown } from '../../lib/markdown';
import { removeLessons, updateLessons, withBody } from '../../lib/ops';
import { createNewLesson } from '../../lib/data';
import { openApp, yearOf } from '../../test/openApp';
import type { CommonplaceYear, Lesson } from '../../types/commonplace';

const YEAR = `26#1
One thing at a time.
— Epictetus
Themes: path
Date: 1 Mar

26#2
Most important thing first.
— Seneca
Themes: work
Date: 2 Mar

26#3
Leave ten minutes earlier.
Themes: work
Date: 3 Mar

26#4
The heart has its reasons.
— Blaise Pascal
Date: 4 Mar

26#5
“That which is an obstacle on the road helps us.” /
“What does not kill me makes me stronger.”
— Marcus Aurelius / Friedrich Nietzsche

26#6
Simplicity, simplicity!
— Henry David Thoreau`;
const [NUMBER, TEXT, WHO, THEMES, , DATE] = [0, 1, 2, 3, 4, 5];

type App = ReturnType<typeof openApp>;
const cell = (row: number, column: number) => document.querySelector<HTMLElement>(`[data-cell="${row}:${column}"]`)!;
const click = (app: App, row: number, column: number, keys = '[MouseLeft]') => app.user.pointer({ keys, target: cell(row, column) });
const marked = () => document.querySelector('.cp-td.at')?.getAttribute('data-cell') ?? null;
const inRange = () => [...document.querySelectorAll('.cp-td.in')].map((e) => e.getAttribute('data-cell'));
const editor = () => document.querySelector<HTMLTextAreaElement>('.cp-cell-editor');
const lesson = (y: CommonplaceYear | null, number: string) => y?.lessons.find((l) => l.number === number);
const names = (y: CommonplaceYear, l: Lesson) => l.sourceIds.map((id) => y.sources.find((s) => s.id === id)!.name);
const themes = (y: CommonplaceYear, l: Lesson) => l.themeIds.map((id) => y.themes.find((t) => t.id === id)!.name);

/** The Table, open, and a way for the note to change on another device. */
async function openTable(note = YEAR, options: Parameters<typeof openApp>[1] = {}) {
  const app = openApp(yearOf(note), options);
  let text = serializeMarkdown(yearOf(note));
  await app.desk('Table');
  return {
    ...app,
    arrives: (change: (y: CommonplaceYear) => CommonplaceYear) => {
      text = app.sn.saves().at(-1)?.text ?? text;
      text = serializeMarkdown(change(parseMarkdown(text)));
      app.sn.openNote(text);
    },
  };
}
const without = (number: string) => (y: CommonplaceYear) => removeLessons(y, y.lessons.filter((l) => l.number === number).map((l) => l.id));
const plus = (number: string, body: string) => (y: CommonplaceYear) => ({ ...y, lessons: [...y.lessons, createNewLesson(number, { body })] });
const corrected = (number: string, body: string) => (y: CommonplaceYear) => updateLessons(y, y.lessons.filter((l) => l.number === number).map((l) => l.id), (l) => withBody(l, body));

afterEach(() => void vi.useRealTimers());

describe('a change from another device', () => {
  it('leaves an open cell with its lesson, and the words in it', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter} And I agree.');
    app.arrives(without('26#2'));
    expect(marked()).toBe('2:1');
    expect(editor()).toHaveValue('The heart has its reasons. And I agree.');
    await app.user.keyboard(' More.{Enter}');
    const y = app.saved()!;
    expect(lesson(y, '26#4')!.body).toBe('The heart has its reasons. And I agree. More.');
    expect(lesson(y, '26#5')!.body).toContain('obstacle');
    expect(y.lessons).toHaveLength(5);
  });

  it('comes before the lesson that is being typed in the last row', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    await app.user.keyboard('A new lesson');
    app.arrives(plus('26#7', 'Written on the phone.'));
    expect(editor()).toHaveValue('A new lesson');
    await app.user.keyboard(' on the computer.{Enter}');
    expect(app.saved()!.lessons.slice(-2).map((l) => [l.number, l.body])).toEqual([['26#7', 'Written on the phone.'], ['26#8', 'A new lesson on the computer.']]);
    expect(marked()).toBe('8:1');
  });

  it('that takes away what was just saved from an open cell does not take it from the cell', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    const older = serializeMarkdown(plus('26#7', 'Written on the phone.')(yearOf(YEAR)));
    await click(app, 6, TEXT);
    await app.user.keyboard('A new lesson.');
    act(() => void vi.advanceTimersByTime(600));
    expect(app.sn.saves().at(-1)!.text).toContain('A new lesson.');
    app.sn.openNote(older);
    expect(editor()).toHaveValue('A new lesson.');
    act(() => void vi.advanceTimersByTime(600));
    expect(app.saved()!.lessons.slice(-2).map((l) => l.body)).toEqual(['Written on the phone.', 'A new lesson.']);
  });

  it('leaves the open list of names and a marked range with their lessons', async () => {
    const app = await openTable();
    await click(app, 3, THEMES);
    await app.user.keyboard('{Enter}');
    app.arrives(without('26#2'));
    await app.user.keyboard('love{Enter}');
    let y = app.saved()!;
    expect(themes(y, lesson(y, '26#4')!)).toEqual(['love']);
    expect(themes(y, lesson(y, '26#5')!)).toEqual([]);
    await click(app, 1, DATE); // 26#3
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}'); // and 26#4
    app.arrives(without('26#1'));
    await app.user.keyboard('{Delete}');
    y = app.saved()!;
    expect(['26#3', '26#4'].map((n) => lesson(y, n)!.date)).toEqual([undefined, undefined]);
  });

  it('is not overwritten by a cell that was only looked at', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter}');
    app.arrives(corrected('26#4', 'The heart has its reasons, of which reason knows nothing.'));
    expect(editor()).toHaveValue('The heart has its reasons, of which reason knows nothing.');
    await click(app, 1, TEXT);
    expect(app.sn.saves()).toHaveLength(0);
  });

  it('that changes the same cell is said, and Undo has it', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter} Mine.');
    app.arrives(corrected('26#4', 'The heart has its reasons. Theirs.'));
    await app.user.keyboard('{Enter}');
    expect(lesson(app.saved(), '26#4')!.body).toBe('The heart has its reasons. Mine.');
    expect(screen.getByText('Text of 26#4 was changed on another device too. What you typed here is kept.')).toBeInTheDocument();
    await app.user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(lesson(app.saved(), '26#4')!.body).toBe('The heart has its reasons. Theirs.');
  });

  it('that deletes the lesson he is writing in does not take his words with it', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter} And I have more to say.');
    app.arrives(without('26#4'));
    const y = app.saved()!;
    expect(lesson(y, '26#4')!.body).toBe('The heart has its reasons. And I have more to say.');
    expect(names(y, lesson(y, '26#4')!)).toEqual(['Blaise Pascal']);
    expect(screen.getByText('26#4 was deleted on another device while you wrote in it. It is kept.')).toBeInTheDocument();
  });

  it('that opens another note never gets words that were typed for this one', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    await app.user.keyboard('For this note only.');
    app.sn.openNote(serializeMarkdown(yearOf('26#1\nAnother book.')), { uuid: 'note-2' });
    act(() => app.store.flush());
    expect(app.sn.saves().filter((s) => s.uuid === 'note-2')).toEqual([]);
  });
});

describe('a new number', () => {
  it('moves the lesson, and Enter goes on with the one that stood below it', async () => {
    const app = await openTable();
    await click(app, 1, NUMBER);
    await app.user.keyboard('26#41{Enter}26#42{Enter}26#43{Enter}');
    expect(app.saved()!.lessons.slice(-3).map((l) => [l.number, l.body.slice(0, 9)])).toEqual([['26#41', 'Most impo'], ['26#42', 'Leave ten'], ['26#43', 'The heart']]);
  });

  it('and Tab goes on in the lesson itself', async () => {
    const app = await openTable();
    await click(app, 1, NUMBER);
    await app.user.keyboard('26#40{Tab}{Tab}Kabir{Enter}');
    const y = app.saved()!;
    expect(names(y, lesson(y, '26#40')!)).toEqual(['Seneca', 'Kabir']);
    expect(names(y, lesson(y, '26#3')!)).toEqual([]);
  });
});

describe('an open cell', () => {
  it('is saved while he types, as one step to undo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter} Every');
    act(() => void vi.advanceTimersByTime(500));
    expect(app.sn.saves().at(-1)!.text).toContain('earlier. Every');
    await app.user.keyboard(' single day.');
    act(() => void vi.advanceTimersByTime(500));
    expect(app.sn.saves().at(-1)!.text).toContain('Every single day.');
    await app.user.keyboard('{Enter}{Control>}z{/Control}');
    expect(lesson(app.saved(), '26#3')!.body).toBe('Leave ten minutes earlier.');
    expect(app.store.getSnapshot().undo).toBeNull();
  });

  it('is as it was after Escape, also when it was saved in between', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter} Every day.');
    act(() => void vi.advanceTimersByTime(500));
    await app.user.keyboard('{Escape}');
    expect(lesson(app.saved(), '26#3')!.body).toBe('Leave ten minutes earlier.');
    expect(marked()).toBe('2:1');
    expect(editor()).toBeNull();
  });

  it('writes no half names: only the whole one, when he leaves it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    await click(app, 4, WHO);
    await app.user.keyboard('{Enter}');
    await app.user.clear(editor()!);
    await app.user.keyboard('Mar');
    act(() => void vi.advanceTimersByTime(2000));
    expect(app.sn.saves()).toHaveLength(0);
    await app.user.keyboard('cus Aurelius / F. Nietzsche{Enter}');
    const y = app.saved()!;
    expect(names(y, lesson(y, '26#5')!)).toEqual(['Marcus Aurelius', 'F. Nietzsche']);
    expect(y.sources.map((s) => s.name)).not.toContain('Mar');
  });

  it('keeps a name with its quote when the quote is cut out for a moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    await click(app, 4, TEXT);
    await app.user.keyboard('{Enter}');
    fireEvent.change(editor()!, { target: { value: '“What does not kill me makes me stronger.”' } });
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.change(editor()!, { target: { value: '“What does not kill me makes me stronger.” /\n“That which is an obstacle on the road helps us.”' } });
    await app.user.keyboard('{Tab}');
    const y = app.saved()!;
    expect(lesson(y, '26#5')!.bodyAttributions!.map((slot) => slot.map((id) => y.sources.find((s) => s.id === id)!.name))).toEqual([['Friedrich Nietzsche'], ['Marcus Aurelius']]);
  });

  it('stays open when the window loses the focus, with its words saved', async () => {
    const app = await openTable();
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter} He says:');
    act(() => {
      editor()!.blur();
      window.dispatchEvent(new Event('blur'));
    });
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(app.sn.saves().at(-1)!.text).toContain('He says:');
    expect(editor()).toHaveValue('Leave ten minutes earlier. He says:');
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(editor()).toHaveFocus();
    await app.user.keyboard(' go.{Enter}');
    expect(lesson(app.saved(), '26#3')!.body).toBe('Leave ten minutes earlier. He says: go.');
  });

  it('is written when the table goes away', async () => {
    const app = await openTable();
    await click(app, 2, DATE);
    await app.user.keyboard('9 May');
    await app.user.click(screen.getByRole('button', { name: 'Quotes' }));
    expect(lesson(app.saved(), '26#3')!.date).toBe('2026-05-09');
  });
});

describe('what is marked', () => {
  it('goes with its lessons: a second Delete finds nothing', async () => {
    const app = await openTable();
    await click(app, 1, TEXT);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    const bar = screen.getByRole('toolbar', { name: 'Selected lessons' });
    await app.user.click(within(bar).getByRole('button', { name: 'More' }));
    await app.user.click(screen.getByRole('menuitem', { name: 'Delete 2 lessons' }));
    expect(app.saved()!.lessons).toHaveLength(4);
    expect(screen.queryByRole('toolbar', { name: 'Selected lessons' })).toBeNull();
    expect([marked(), ...inRange()]).toEqual([null]);
  });

  it('is what is on the screen: a search lets go of the rest, the x of all', async () => {
    const app = await openTable();
    await click(app, 1, THEMES);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await app.user.type(screen.getByPlaceholderText('Search lessons…'), 'heart');
    expect(screen.queryByRole('toolbar', { name: 'Selected lessons' })).toBeNull();
    await app.user.clear(screen.getByPlaceholderText('Search lessons…'));
    expect([marked(), ...inRange()]).toEqual([null]);
    await click(app, 1, THEMES);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await app.user.click(screen.getByRole('button', { name: 'Clear the selection' }));
    expect([marked(), ...inRange()]).toEqual([null]);
  });

  it('stays on its lessons when they are sorted', async () => {
    const app = await openTable();
    await click(app, 1, DATE); // 26#2 by Seneca
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}'); // and 26#3 by nobody
    await app.user.click(screen.getByRole('button', { name: 'View' }));
    await app.user.click(screen.getByRole('menuitemradio', { name: 'Who' }));
    expect(within(screen.getByRole('toolbar', { name: 'Selected lessons' })).getByText('2 lessons')).toBeInTheDocument();
    await app.user.keyboard('{Delete}');
    const y = app.saved()!;
    expect(y.lessons.filter((l) => !l.date).map((l) => l.number)).toEqual(['26#2', '26#3', '26#5', '26#6']);
  });

  it('is a cell that is there, after a new lesson was undone', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    await app.user.keyboard('First try.{Enter}{Control>}z{/Control}');
    expect(marked()).toBe('6:1');
    await app.user.keyboard('Second try.{Tab}{Control>}z{/Control}');
    expect(marked()).toBe('6:2');
    await click(app, 6, TEXT);
    await app.user.keyboard('Third try.{Enter}');
    expect(app.saved()!.lessons.slice(5).map((l) => l.body)).toEqual(['Simplicity, simplicity!', 'Third try.']);
  });

  it('goes with its column', async () => {
    const app = await openTable();
    await click(app, 2, DATE);
    await app.user.click(screen.getByRole('button', { name: 'View' }));
    await app.user.click(screen.getByRole('menuitemcheckbox', { name: 'Date' }));
    expect(marked()).toBeNull();
    expect(cell(2, TEXT)).toHaveTextContent('Leave ten minutes earlier.');
  });

  it('a range of ticks starts at the lesson that was ticked, wherever it stands now', async () => {
    const app = await openTable();
    await app.user.click(screen.getByRole('checkbox', { name: 'Select 26#2' }));
    await app.user.click(screen.getByRole('button', { name: 'View' }));
    await app.user.click(screen.getByRole('menuitemradio', { name: 'Who' })); // Pascal, Epictetus, Thoreau, Aurelius, Seneca, nobody
    await app.user.keyboard('{Shift>}');
    await app.user.click(screen.getByRole('checkbox', { name: 'Select 26#3' }));
    await app.user.keyboard('{/Shift}');
    expect(within(screen.getByRole('toolbar')).getByText('2 lessons')).toBeInTheDocument();
  });
});

describe('the keys', () => {
  const letters = async (app: App) => {
    await app.user.keyboard('path');
    expect(screen.getByRole('dialog', { name: 'Themes' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Add a theme' })).toHaveValue('path');
    expect(app.store.getSnapshot().data.settings.paperMode).toBe(false);
  };

  it.each<[string, (app: App) => Promise<void>]>([
    ['the lesson window, closed with Escape', async (app) => app.user.keyboard(' {Escape}')],
    ['the lesson window, closed with Done', async (app) => {
      await app.user.keyboard(' ');
      await app.user.click(screen.getByRole('button', { name: 'Done' }));
    }],
    ['the star of a row', async (app) => app.user.click(within(cell(3, NUMBER)).getByRole('button', { name: 'Star' }))],
    ['the tick of a row', async (app) => app.user.click(screen.getByRole('checkbox', { name: 'Select 26#4' }))],
    ['a list of names, closed with Escape', async (app) => app.user.keyboard('{Enter}{Escape}')],
    ['a menu, closed with Escape', async (app) => {
      await app.user.click(screen.getByRole('button', { name: 'View' }));
      await app.user.keyboard('{Escape}');
    }],
    ['an order, chosen', async (app) => {
      await app.user.click(screen.getByRole('button', { name: 'View' }));
      await app.user.click(screen.getByRole('menuitemradio', { name: 'As in the book' }));
    }],
    ['the Undo of a message', async (app) => {
      await app.user.keyboard('{Shift>}{ArrowUp}{/Shift}{Delete}{Escape}');
      await app.user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    }],
  ])('go on into the marked cell after %s', async (_, act) => {
    const app = await openTable();
    await click(app, 3, THEMES);
    await act(app);
    await letters(app);
  });

  it('come into the table with Tab, on the first cell, and leave it with Escape', async () => {
    const app = await openTable();
    act(() => screen.getByRole('button', { name: 'View' }).focus());
    await app.user.tab();
    expect(marked()).toBe('0:0');
    expect(document.activeElement).toHaveAccessibleName('Number, 26#1, 26#1');
    await app.user.keyboard('{ArrowDown}{ArrowRight}');
    expect(document.activeElement).toHaveAccessibleName('Text, 26#2, Most important thing first.');
    await app.user.keyboard('{Escape}');
    expect(marked()).toBeNull();
    expect(document.querySelector('.cp-table-door')).toHaveFocus();
    await app.user.keyboard('{ArrowDown}');
    expect(marked()).toBe('0:0');
  });

  it('go to the selection bar with F6 and back', async () => {
    const app = await openTable();
    await click(app, 1, THEMES);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}{F6}');
    const bar = screen.getByRole('toolbar', { name: 'Selected lessons' });
    expect(within(bar).getByRole('button', { name: 'Themes' })).toHaveFocus();
    await app.user.keyboard('{Enter}patience{Enter}');
    const y = app.saved()!;
    expect(['26#2', '26#3'].map((n) => themes(y, lesson(y, n)!))).toEqual([['work', 'patience'], ['work', 'patience']]);
    expect(document.activeElement).toHaveAccessibleName('Themes, 26#3, work, patience');
    await app.user.keyboard('{F6}{F6}{Shift>}{ArrowDown}{/Shift}');
    expect(within(bar).getByText('3 lessons')).toBeInTheDocument();
  });

  it('after a run of Tabs, Enter goes under its beginning; arrows end the run', async () => {
    const app = await openTable();
    await click(app, 1, TEXT);
    await app.user.keyboard('{Tab}{Tab}{Tab}{Tab}5 May{Enter}');
    expect(marked()).toBe('2:1');
    await app.user.keyboard('{Tab}{Tab}{ArrowRight}{ArrowRight}{ArrowDown}6 May{Enter}');
    expect(marked()).toBe('4:5');
  });

  it('Ctrl+Enter fills every marked cell, in one step', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    await click(app, 0, DATE);
    await app.user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}9 Sep');
    act(() => void vi.advanceTimersByTime(500));
    await app.user.keyboard('{Control>}{Enter}{/Control}');
    expect(app.saved()!.lessons.slice(0, 4).map((l) => l.date)).toEqual(['2026-09-09', '2026-09-09', '2026-09-09', '2026-03-04']);
    await app.user.keyboard('{Control>}z{/Control}');
    expect(app.saved()!.lessons.slice(0, 4).map((l) => l.date)).toEqual(['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04']);
  });

  it('a line break in an open cell is typed like any other sign', async () => {
    const app = await openTable();
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter}{Alt>}{Enter}{/Alt}Every day.{Enter}');
    expect(lesson(app.saved(), '26#3')!.body).toBe('Leave ten minutes earlier.\nEvery day.');
  });

  it('in a locked note open nothing, and say why', async () => {
    const app = await openTable(YEAR, { locked: true });
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter}');
    expect(editor()).toBeNull();
    expect(within(screen.getByRole('status')).getByText('This note is locked. You can read it, not change it.')).toBeInTheDocument();
    await app.user.keyboard('x');
    expect(app.sn.saves()).toHaveLength(0);
    await waitFor(() => expect(cell(2, TEXT)).toHaveTextContent('Leave ten minutes earlier.'));
  });
});
