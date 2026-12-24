import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

  it('in the passage he is writing in: both are in the cell, and he goes on where he was', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter}');
    fireEvent.change(editor()!, { target: { value: 'The heart has its reasons. And its habits' } });
    act(() => app.arrives(corrected('26#4', 'So it is said: The heart has its reasons.')));
    expect(editor()!.value).toBe('So it is said: The heart has its reasons. And its habits');
    await app.user.keyboard(', too.');
    await app.user.keyboard('{Enter}');
    expect(lesson(app.saved(), '26#4')!.body).toBe('So it is said: The heart has its reasons. And its habits, too.');
    expect(app.store.getSnapshot().toast).toBeNull();
  });

  it('typing a name into the cell of two quotes adds it, as anywhere else; both names stay', async () => {
    const app = await openTable();
    await click(app, 4, WHO);
    await app.user.keyboard('Seneca{Enter}');
    const year = app.saved()!;
    expect(names(year, lesson(year, '26#5')!)).toEqual(['Marcus Aurelius', 'Friedrich Nietzsche', 'Seneca']);
  });

  it('shows that a quote has no name yet, also when the note is opened again', async () => {
    const app = await openTable('26#1\nOne quote.\n— Seneca');
    await click(app, 0, TEXT);
    await app.user.keyboard('{Enter}');
    fireEvent.change(editor()!, { target: { value: 'One quote. /\nMy answer to him.' } });
    await app.user.keyboard('{Enter}');
    expect(cell(0, WHO)).toHaveTextContent('Seneca / ?');
    const again = app.saved()!;
    app.sn.openNote(serializeMarkdown(again), { uuid: 'note-2' });
    await app.desk('Table');
    expect(cell(0, WHO)).toHaveTextContent('Seneca / ?');
  });

  it('knows the lesson that is typed in the last row by its first save: it has one time of birth', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    const born = async (words: string) => {
      const before = app.sn.saves().length;
      await app.user.keyboard(words);
      await waitFor(() => expect(app.sn.saves().length).toBeGreaterThan(before));
      return lesson(app.saved(), '26#7')!.createdAt;
    };
    const first = await born('Written down in two');
    expect(await born(' goes.')).toBe(first);
    expect(lesson(app.saved(), '26#7')!.body).toBe('Written down in two goes.');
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

  it('that changes the same words is said, and Undo has it', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter}');
    // At once: words that were saved by then would have been seen over there.
    fireEvent.change(editor()!, { target: { value: 'The mind has its reasons.' } });
    act(() => app.arrives(corrected('26#4', 'The soul has its reasons.')));
    await app.user.keyboard('{Enter}');
    expect(lesson(app.saved(), '26#4')!.body).toBe('The mind has its reasons.');
    expect(screen.getByText('Text of 26#4 was changed on another device too. What you typed here is kept.')).toBeInTheDocument();
    await app.user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(lesson(app.saved(), '26#4')!.body).toBe('The soul has its reasons.');
  });

  it('that deletes the lesson he is writing in does not take it from under his hands', async () => {
    const app = await openTable();
    await click(app, 3, TEXT);
    await app.user.keyboard('{Enter} And I have');
    app.arrives(without('26#4'));
    expect(editor()).toHaveValue('The heart has its reasons. And I have');
    await app.user.keyboard(' more to say.{Enter}');
    const y = app.saved()!;
    expect(y.lessons.map((l) => l.number)).toEqual(['26#1', '26#2', '26#3', '26#4', '26#5', '26#6']);
    expect(lesson(y, '26#4')!.body).toBe('The heart has its reasons. And I have more to say.');
    expect(names(y, lesson(y, '26#4')!)).toEqual(['Blaise Pascal']);
    expect(screen.getByText('26#4 was deleted on another device while you wrote in it. It is kept.')).toBeInTheDocument();
    // Undo takes back his words first, then lets the lesson go.
    await app.user.keyboard('{Control>}z{/Control}');
    expect(lesson(app.saved(), '26#4')!.body).toBe('The heart has its reasons. And I have');
    await app.user.keyboard('{Control>}z{/Control}');
    expect(lesson(app.saved(), '26#4')).toBeUndefined();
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

  it('is saved every so often while he types without a pause, and all of it is one step', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const app = await openTable();
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter}');
    const words = ' I leave the house before I have to and I walk';
    for (const letter of words) {
      await app.user.keyboard(letter);
      act(() => void vi.advanceTimersByTime(150));
    }
    // Seven seconds, and never still for longer than a sixth of one.
    expect(app.sn.saves().length).toBeGreaterThanOrEqual(3);
    expect(app.sn.saves().at(-1)!.text).toContain('Leave ten minutes earlier. I leave the house before');
    await app.user.keyboard('{Enter}');
    expect(lesson(app.saved(), '26#3')!.body).toBe(`Leave ten minutes earlier.${words}`);
    await app.user.keyboard('{Control>}z{/Control}');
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

  it('of a date, opened with a finger, is typed anew; a text goes on where it ends', async () => {
    const app = await openTable();
    const tap = (row: number, column: number) => app.user.pointer({ keys: '[TouchA]', target: cell(row, column) });
    await tap(3, DATE);
    expect(editor()).toHaveValue('4 Mar');
    await app.user.keyboard('5 mar');
    await tap(2, TEXT);
    await app.user.keyboard(' Every day.');
    await tap(0, DATE);
    const y = app.saved()!;
    expect([lesson(y, '26#4')!.date, lesson(y, '26#3')!.body]).toEqual(['2026-03-05', 'Leave ten minutes earlier. Every day.']);
  });

  it('that folds up under the finger does not swallow the tap on the next one', async () => {
    const app = await openTable();
    const table = document.querySelector('.cp-table')!;
    await app.user.pointer({ keys: '[TouchA]', target: cell(1, TEXT) });
    await app.user.keyboard(' All day.');
    // The row above has become lower meanwhile: the browser finds only the table under the finger.
    fireEvent.pointerDown(cell(2, DATE), { pointerType: 'touch' });
    fireEvent.click(table, { detail: 1 });
    expect([marked(), editor()?.value]).toEqual(['2:5', '3 Mar']);
    expect(lesson(app.saved(), '26#2')!.body).toBe('Most important thing first. All day.');
    // A tap beside the cells is for none of them.
    fireEvent.pointerDown(table, { pointerType: 'touch' });
    fireEvent.click(table, { detail: 1 });
    expect(marked()).toBeNull();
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

  it('can be drawn with the mouse, and stays when the button is let go beside the table', async () => {
    const app = await openTable();
    await app.user.pointer([{ keys: '[MouseLeft>]', target: cell(1, WHO) }, { target: cell(2, THEMES) }, { target: cell(3, THEMES) }, { keys: '[/MouseLeft]' }]);
    expect(marked()).toBe('3:3');
    expect(inRange()).toEqual(['1:2', '1:3', '2:2', '2:3', '3:2', '3:3']);
    expect(screen.getByRole('toolbar', { name: 'Selected lessons' })).toHaveTextContent('3 lessons');
    await app.user.pointer([{ keys: '[MouseLeft>]', target: cell(1, WHO) }, { target: screen.getByRole('button', { name: 'View' }) }, { keys: '[/MouseLeft]' }]);
    expect(marked()).toBe('1:2');
    // A click beside everything lets go of it.
    await app.user.click(document.querySelector('.cp-desk-line')!);
    expect(marked()).toBeNull();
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

  it('with a mouse there is no word about a finger, and what is missing can be asked for again', async () => {
    const app = await openTable(Array.from({ length: 12 }, (_, i) => `26#${i + 1}\nThought number ${i + 1}.`).join('\n\n'));
    const line = () => document.querySelector('.cp-desk-line')!.textContent;
    await app.user.type(screen.getByPlaceholderText('Search lessons…'), 'number 1');
    await app.user.click(screen.getByRole('button', { name: 'Select all 4' }));
    for (const n of [10, 11, 12]) await app.user.click(screen.getByRole('checkbox', { name: `Select 26#${n}` }));
    expect(screen.getByRole('toolbar')).toHaveTextContent('1 lesson');
    expect(line()).not.toContain('Hold');
    await click(app, 0, TEXT);
    await app.user.keyboard('{Escape}');
    expect(screen.queryByRole('toolbar')).toBeNull();
    await app.user.clear(screen.getByPlaceholderText('Search lessons…'));
    expect(line()).toContain('Without a theme: 12');
  });

  it('is let alone by Delete, cut, paste and Ctrl+D while lessons were chosen last', async () => {
    const app = await openTable();
    const change = async () => {
      await app.user.keyboard('{Delete}{Backspace}{Control>}d{/Control}');
      fireEvent.cut(document.activeElement!, { clipboardData: { setData: () => {} } });
      fireEvent.paste(document.activeElement!, { clipboardData: { getData: (type: string) => (type === 'text/html' ? '' : 'Pasted.') } });
    };
    await click(app, 3, TEXT);
    await app.user.click(screen.getByRole('checkbox', { name: 'Select 26#1' }));
    await app.user.click(screen.getByRole('checkbox', { name: 'Select 26#2' }));
    await change();
    expect(app.sn.saves()).toHaveLength(0);
    expect(screen.getByText('2 lessons are selected. What you can do with them is in the bar below.')).toBeInTheDocument();
    // Copying takes what he has chosen.
    const held: Record<string, string> = {};
    fireEvent.copy(document.activeElement!, { clipboardData: { setData: (type: string, text: string) => (held[type] = text) } });
    expect(held['text/plain'].split('\n').map((l) => l.split('\t')[0])).toEqual(['Number', '26#1', '26#2']);
    // He goes to a cell: now it is meant, by the mouse or by the keys.
    await click(app, 3, DATE);
    await app.user.keyboard('{Delete}{ArrowUp}{Delete}');
    expect(app.saved()!.lessons.map((l) => l.date)).toEqual(['2026-03-01', '2026-03-02', undefined, undefined, undefined, undefined]);
    expect(screen.getByRole('toolbar')).toHaveTextContent('2 lessons');
  });

  it('is emptied by Delete, with a word about it when a passage goes', async () => {
    const app = await openTable();
    const message = () => screen.getByRole('status').textContent;
    await click(app, 3, DATE);
    await app.user.keyboard('{Delete}');
    expect(message()).toBe('');
    await click(app, 3, TEXT);
    await app.user.keyboard('{Delete}');
    expect(message()).toContain('Text of 26#4 cleared.');
    expect([lesson(app.saved(), '26#4')!.body, lesson(app.saved(), '26#4')!.date]).toEqual(['', undefined]);
    await app.user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(lesson(app.saved(), '26#4')!.body).toBe('The heart has its reasons.');
  });

  it('counts only the lessons that are still there', async () => {
    const app = await openTable();
    await click(app, 1, THEMES);
    await app.user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}{Enter}calm');
    app.arrives(without('26#3'));
    await app.user.keyboard('{Enter}');
    expect(screen.getByText('“calm”, a new theme, on 2 lessons.')).toBeInTheDocument();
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

  it('Ctrl+Enter says what could not be filled in, and why', async () => {
    const app = await openTable();
    const message = () => screen.getByRole('status').textContent;
    await click(app, 0, THEMES);
    await app.user.keyboard('{Shift>}');
    await click(app, 2, DATE);
    await app.user.keyboard('{/Shift}soon{Control>}{Enter}{/Control}');
    expect(message()).toContain('6 cells filled, 1 new book, 1 new theme, 3 not: “soon” is not a date.');
    await click(app, 0, DATE);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}later{Control>}{Enter}{/Control}');
    expect(message()).toContain('2 cells not filled: “later” is not a date.');
    expect(app.saved()!.lessons.slice(0, 3).map((l) => l.date)).toEqual(['2026-03-01', '2026-03-02', '2026-03-03']);
  });

  it('work with the Arabic layout on', async () => {
    const app = await openTable();
    await click(app, 2, DATE);
    await app.user.keyboard('٩ مايو{Enter}');
    expect(lesson(app.saved(), '26#3')!.date).toBe('2026-05-09');
    fireEvent.keyDown(document.activeElement!, { key: 'ئ', code: 'KeyZ', ctrlKey: true });
    expect(lesson(app.saved(), '26#3')!.date).toBe('2026-03-03');
  });

  it('Ctrl+Backspace takes no word out of a cell that is only marked', async () => {
    const app = await openTable();
    await click(app, 2, TEXT);
    for (const init of [{ key: 'Backspace', ctrlKey: true }, { key: 'Backspace', altKey: true }, { key: 'Delete', ctrlKey: true }]) {
      expect(fireEvent.keyDown(document.activeElement!, init), JSON.stringify(init)).toBe(false);
    }
    expect(editor()).toBeNull();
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
    await app.user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await app.user.keyboard('{Control>}d{/Control}');
    expect(within(screen.getByRole('status')).getByText('This note is locked. You can read it, not change it.')).toBeInTheDocument();
    expect(app.sn.saves()).toHaveLength(0);
    await waitFor(() => expect(cell(2, TEXT)).toHaveTextContent('Leave ten minutes earlier.'));
  });
});

describe('scrolled aside', () => {
  it('shows where the columns go under the words', async () => {
    await openTable();
    const table = document.querySelector<HTMLElement>('.cp-table')!;
    for (const [left, line] of [[120, true], [0, false]] as const) {
      table.scrollLeft = left;
      fireEvent.scroll(table);
      expect(table.hasAttribute('data-aside'), `${left}`).toBe(line);
    }
  });
});

describe('the column of numbers', () => {
  it('has room for the longest of them', async () => {
    const width = () => document.querySelector<HTMLElement>('.cp-table')!.style.getPropertyValue('--cp-number');
    const app = await openTable();
    expect(width()).toBe('');
    app.arrives((y) => ({ ...y, lessons: y.lessons.map((l, i) => ({ ...l, number: `2026#${99 + i}` })) }));
    expect(width()).toBe('5.325rem');
  });
});

describe('the View menu', () => {
  const choose = async (app: App, name: string, role = 'menuitemcheckbox') => {
    await app.user.click(screen.getByRole('button', { name: 'View' }));
    await app.user.click(screen.getByRole(role, { name }));
  };
  const headings = () => screen.getAllByRole('columnheader').map((h) => h.textContent);
  const numbers = () => [...document.querySelectorAll('span.cp-td-number')].map((e) => e.textContent);

  it('sorts by number, and goes back to the order of the book', async () => {
    const year = yearOf('26#1\nFirst.\n\n26#2\nSecond.\n\n26#3\nThird.');
    const app = openApp({ ...year, lessons: [...year.lessons].reverse() });
    await app.desk('Table');
    expect(numbers()).toEqual(['26#3', '26#2', '26#1']);
    await choose(app, 'Number', 'menuitemradio');
    expect(numbers()).toEqual(['26#1', '26#2', '26#3']);
    await choose(app, 'As in the book', 'menuitemradio');
    expect(numbers()).toEqual(['26#3', '26#2', '26#1']);
  });

  it('shows and hides columns, also in a locked note, where nothing can be kept', async () => {
    const app = await openTable(YEAR, { locked: true });
    await choose(app, 'Reflection');
    expect(headings()).toEqual(['Number', 'Text', 'Who', 'Themes', 'From', 'Date', 'Reflection']);
    await app.user.click(screen.getByRole('menuitemcheckbox', { name: 'From' }));
    expect(headings()).toEqual(['Number', 'Text', 'Who', 'Themes', 'Date', 'Reflection']);
    expect(app.sn.saves()).toHaveLength(0);
  });
});

describe('pasting', () => {
  const paste = (plain: string, html = '') => fireEvent.paste(document.activeElement!, { clipboardData: { getData: (type: string) => (type === 'text/html' ? html : plain) } });
  const sheet = (rows: string[][]) => [rows.map((r) => r.join('\t')).join('\n'), `<table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`] as const;
  const message = () => screen.getByRole('status').textContent;

  it('a text goes into the one marked cell, whatever tabs are in it', async () => {
    const app = await openTable();
    await click(app, 0, TEXT);
    paste('•\tOne thing at a time.\n•\tMost important thing first.');
    const y = app.saved()!;
    expect(lesson(y, '26#1')!.body).toBe('•\tOne thing at a time.\n•\tMost important thing first.');
    expect(lesson(y, '26#2')!.body).toBe('Most important thing first.');
    expect(names(y, lesson(y, '26#1')!)).toEqual(['Epictetus']);
  });

  it('a text in the empty last row is a new lesson, with the name behind the dash where names go', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    paste('Work is love made visible.');
    expect(message()).toContain('26#7 added.');
    expect(marked()).toBe('6:1');
    await app.user.keyboard('{ArrowDown}');
    paste('“Be kind.”\n— Philo');
    const y = app.saved()!;
    expect(y.lessons.slice(-2).map((l) => [l.number, l.body, names(y, l)])).toEqual([['26#7', 'Work is love made visible.', []], ['26#8', '“Be kind.”', ['Philo']]]);
    expect(message()).toContain('“Philo” is a new person.');
    await app.user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(app.saved()!.lessons).toHaveLength(7);
  });

  it('a text that reads as several lessons is looked at on the page first, and Undo takes it off again', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    paste('1.\tBe kind to the unkind people.\n2.\tThey need it the most.');
    expect(message()).toContain('This looks like 2 lessons. Look before they go in.');
    expect((screen.getByLabelText('Your page') as HTMLTextAreaElement).value).toContain('Be kind to the unkind people.');
    expect(app.store.getSnapshot().data.lessons).toHaveLength(6);
    await app.user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(app.store.getSnapshot().draft).toBeNull();
  });

  it('into the empty last row is the same when it is open already, as it is after a tap', async () => {
    const app = await openTable();
    await app.user.pointer({ keys: '[TouchA]', target: cell(6, TEXT) });
    expect(editor()).toHaveFocus();
    paste('“Be kind.”\n— Philo');
    expect(message()).toContain('26#7 added. “Philo” is a new person.');
    // More goes on behind it, and a paste behind half a sentence is part of the sentence.
    await app.user.keyboard('He says so.');
    await app.user.pointer({ keys: '[TouchA]', target: cell(7, TEXT) });
    await app.user.keyboard('Two things: ');
    const event = createEvent.paste(editor()!, { clipboardData: { getData: (type: string) => (type === 'text/html' ? '' : '1. Walk.\n2. Read.') } });
    fireEvent(editor()!, event);
    expect(event.defaultPrevented).toBe(false);
    await app.user.pointer({ keys: '[TouchA]', target: cell(0, DATE) });
    await app.user.pointer({ keys: '[TouchA]', target: cell(8, TEXT) });
    paste('1. Be kind to the unkind people.\n2. They need it the most.');
    expect(message()).toContain('This looks like 2 lessons. Look before they go in.');
    expect(app.saved()!.lessons.slice(6).map((l) => l.body)).toEqual(['“Be kind.” He says so.', 'Two things:']);
  });

  it('cells with their headings find their columns, also in another order', async () => {
    const app = await openTable();
    await click(app, 6, TEXT);
    paste(...sheet([['Author', 'Quote', 'Book', 'Notes'], ['Kabir', 'The river flows.', 'Songs', 'Mine.'], ['Rumi', 'What you seek is seeking you.', 'Masnavi', '']]));
    const y = app.saved()!;
    expect(y.lessons.slice(-2).map((l) => [l.body, names(y, l), l.reflection])).toEqual([['The river flows.', ['Kabir'], 'Mine.'], ['What you seek is seeking you.', ['Rumi'], undefined]]);
    expect(message()).toContain('8 cells pasted, 2 lessons added, 2 new people, 2 new books. Reflection is filled too, and not shown here.');
  });

  it('says how many cells had no place and how many were refused, also when all were', async () => {
    const app = await openTable();
    await click(app, 0, THEMES);
    paste(...sheet([['path', 'Walden', '3 Mar', 'Lost'], ['work', 'Essays', 'soon', 'Lost too']]));
    expect(message()).toContain('5 cells pasted, 2 new books, 2 cells had no place, 1 not: “soon” is not a date.');
    await click(app, 0, DATE);
    paste('soon\nlater');
    expect(message()).toContain('2 cells not pasted: “soon” is not a date.');
    await click(app, 6, DATE);
    paste('soon');
    expect(message()).toContain('“soon” is not a date.');
    expect(app.saved()!.lessons).toHaveLength(6);
  });

  it('rows copied here and corrected elsewhere change only what was corrected', async () => {
    const app = await openTable();
    await click(app, 0, NUMBER);
    await app.user.keyboard('{Shift>}');
    await click(app, 3, DATE);
    await app.user.keyboard('{/Shift}');
    const held: Record<string, string> = {};
    fireEvent.copy(document.activeElement!, { clipboardData: { setData: (type: string, text: string) => (held[type] = text) } });
    expect(held['text/plain'].split('\n')[0]).toBe('Number\tText\tWho\tThemes\tFrom\tDate');
    paste(held['text/plain'].replace('ten minutes', 'twenty minutes'), held['text/html'].replace('ten minutes', 'twenty minutes'));
    expect(message()).toContain('These cells carry lesson numbers, so they are matched by them. Look before they go in.');
    await app.user.click(await screen.findByRole('button', { name: 'Change 1 lesson' }));
    const y = app.saved()!;
    expect(lesson(y, '26#3')!.body).toBe('Leave twenty minutes earlier.');
    expect(y.lessons.slice(0, 2).map((l) => [names(y, l), themes(y, l)])).toEqual([[['Epictetus'], ['path']], [['Seneca'], ['work']]]);
  });

  it('numbered rows go to the page, also when most of their cells are empty', async () => {
    const app = await openTable();
    await click(app, 0, THEMES);
    paste(...sheet([['Number', 'Themes'], ['26#1', ''], ['26#2', ''], ['26#3', ''], ['26#4', 'love'], ['26#5', '']]));
    expect(message()).toContain('These cells carry lesson numbers, so they are matched by them. Look before they go in.');
    expect((screen.getByLabelText('Your page') as HTMLTextAreaElement).value).toContain('26#4\nThemes: love');
    expect(app.store.getSnapshot().data.lessons.map((l) => l.themeIds.length)).toEqual([1, 1, 1, 0, 0, 0]);
  });

  it('a picture, or nothing at all, leaves the cell as it is', async () => {
    const app = await openTable();
    await click(app, 0, TEXT);
    paste('', '<img src="x.png">');
    expect(message()).toContain('There is nothing to paste.');
    await click(app, 0, WHO);
    paste('');
    paste('', '<table><tr><td><img src="x.png"></td></tr></table>');
    // An empty cell that was copied here empties another one, but makes no lesson.
    const empty = '<span data-commonplace-columns="who"></span>';
    await click(app, 6, TEXT);
    paste('', empty);
    expect(app.sn.saves()).toHaveLength(0);
    await click(app, 0, WHO);
    paste('', empty);
    const y = app.saved()!;
    expect([y.lessons.length, y.lessons[0].body, y.lessons[0].sourceIds]).toEqual([6, 'One thing at a time.', []]);
  });

  it('a cell from a sheet goes into an open cell without the marks around it', async () => {
    const app = await openTable();
    await click(app, 2, TEXT);
    await app.user.keyboard('{Enter}');
    await app.user.clear(editor()!);
    paste('"One line\nand ""another"""', '<google-sheets-html-origin><span data-sheets-root="1">x</span>');
    await app.user.keyboard('{Enter}');
    expect(lesson(app.saved(), '26#3')!.body).toBe('One line\nand "another"');
  });

  it('a wrong value in the empty last row adds no lesson', async () => {
    const app = await openTable();
    await click(app, 6, DATE);
    await app.user.keyboard('soon{Enter}');
    expect(message()).toContain('“soon” is not a date.');
    await click(app, 6, NUMBER);
    await app.user.keyboard('26#3{Enter}');
    expect(message()).toContain('26#3 is another lesson.');
    await click(app, 1, NUMBER);
    await app.user.keyboard('n');
    await click(app, 3, TEXT);
    expect(message()).toContain('“n” is not a number.');
    expect(app.sn.saves()).toHaveLength(0);
  });
});

describe('picking names', () => {
  const input = () => screen.getByRole('textbox', { name: 'Add a theme' });
  const first = () => document.querySelector('.cp-picker-option.at')?.textContent;
  const offered = () => [...document.querySelectorAll('.cp-picker-name')].map((e) => e.textContent);

  it('Enter takes what is typed, unless it begins one name that is there', async () => {
    const app = await openTable(`${YEAR}\nThemes: heart, courage`);
    await click(app, 2, THEMES);
    await app.user.keyboard('art');
    expect(first()).toBe('New theme: art');
    await app.user.keyboard('{Enter}');
    expect(screen.getByText('“art” is a new theme.')).toBeInTheDocument();
    await app.user.keyboard('cour');
    expect(first()).toBe('courage');
    await app.user.keyboard('{Enter}');
    const y = app.saved()!;
    expect([themes(y, lesson(y, '26#3')!), themes(y, lesson(y, '26#4')!)]).toEqual([['work', 'art'], ['courage']]);
  });

  it('several at once, and leaving takes them; Escape does not', async () => {
    const app = await openTable();
    await click(app, 3, THEMES);
    await app.user.keyboard('path, hope');
    expect(input()).toHaveValue('hope');
    await click(app, 5, TEXT);
    let y = app.saved()!;
    expect(themes(y, lesson(y, '26#4')!)).toEqual(['path', 'hope']);
    await click(app, 5, WHO);
    await app.user.keyboard('Kabir; Rumi{Enter}');
    y = app.saved()!;
    expect(names(y, lesson(y, '26#6')!)).toEqual(['Henry David Thoreau', 'Kabir', 'Rumi']);
    await click(app, 5, THEMES);
    await app.user.keyboard('nothing{Escape}');
    expect(app.saved()!.themes.map((t) => t.name)).not.toContain('nothing');
  });

  it('a name that is pressed takes the place of the letters he found it with', async () => {
    const app = await openTable(`${YEAR}\nThemes: simplicity, writing`);
    const press = (name: string) => app.user.click(screen.getByRole('option', { name }));
    await click(app, 3, THEMES);
    await app.user.keyboard('it');
    expect(offered()).toEqual(['New theme: it', 'simplicity', 'writing']);
    await press('simplicity');
    expect(input()).toHaveValue('');
    await click(app, 5, TEXT);
    await click(app, 1, THEMES);
    await app.user.keyboard('ri');
    await press('writing');
    await app.user.keyboard('{Enter}');
    // Taken away in the same way it stays away.
    await click(app, 0, THEMES);
    await app.user.keyboard('path');
    await press('path');
    await click(app, 5, TEXT);
    const y = app.saved()!;
    expect(['26#4', '26#2', '26#1'].map((n) => themes(y, lesson(y, n)!))).toEqual([['simplicity'], ['work', 'writing'], []]);
    expect(y.themes.map((t) => t.name)).not.toContain('it');
  });

  it('the arrow keys choose a name for Enter, and Space ticks it', async () => {
    const app = await openTable();
    await click(app, 3, THEMES);
    await app.user.keyboard('{Enter}{ArrowDown}{ArrowDown}');
    const name = first()!;
    await app.user.keyboard('{Enter}');
    const y = app.saved()!;
    expect(themes(y, lesson(y, '26#4')!)).toEqual([name]);
    await click(app, 3, THEMES);
    await app.user.keyboard('{Enter}{ArrowDown} ');
    expect(themes(app.saved()!, lesson(app.saved(), '26#4')!)).toEqual([]);
  });

  it('two that are only a picture are two', async () => {
    const app = await openTable(`${YEAR}\nThemes: 🌱`);
    await click(app, 2, THEMES);
    await app.user.keyboard('{Enter}🌿');
    expect(offered()[0]).toBe('New theme: 🌿');
    await app.user.keyboard(',');
    // The list is still open, and has the new one.
    expect(offered()).toContain('🌿');
    await app.user.keyboard('🌱,{Escape}');
    const y = app.saved()!;
    expect([themes(y, lesson(y, '26#3')!), themes(y, lesson(y, '26#6')!)]).toEqual([['work', '🌿', '🌱'], ['🌱']]);
  });

  it('going away takes the line that is marked, also by the button that opened the list', async () => {
    const app = await openTable(`${YEAR}\nThemes: simplicity, writing`);
    await click(app, 3, THEMES);
    await app.user.keyboard('it{ArrowDown}');
    expect(first()).toBe('simplicity');
    await click(app, 1, THEMES);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    const button = within(screen.getByRole('toolbar')).getByRole('button', { name: 'Themes' });
    await app.user.click(button);
    await app.user.keyboard('calm');
    await app.user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    const y = app.saved()!;
    expect(['26#2', '26#3', '26#4'].map((n) => themes(y, lesson(y, n)!))).toEqual([['work', 'calm'], ['work', 'calm'], ['simplicity']]);
    expect(document.activeElement).toHaveAccessibleName('Themes, 26#3, work, calm');
  });

  it('with a finger: a tap on the next cell goes on there, a tap on a star only closes the list', async () => {
    const app = await openTable();
    const tap = (target: Element) => app.user.pointer({ keys: '[TouchA]', target });
    for (const row of [3, 4]) {
      await tap(cell(row, THEMES));
      await tap(screen.getByRole('option', { name: 'path' }));
    }
    await tap(within(cell(0, NUMBER)).getByRole('button', { name: 'Star' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const y = app.saved()!;
    expect(['26#4', '26#5'].map((n) => themes(y, lesson(y, n)!))).toEqual([['path'], ['path']]);
    expect(y.lessons.some((l) => l.important)).toBe(false);
  });

  it('begin a lesson in the empty last row', async () => {
    const app = await openTable();
    await click(app, 6, WHO);
    await app.user.keyboard('marc{Tab}path{Enter}');
    const y = app.saved()!;
    const l = y.lessons.at(-1)!;
    expect([l.number, names(y, l), themes(y, l)]).toEqual(['26#7', ['Marcus Aurelius'], ['path']]);
  });

  it('close with the button that opened them', async () => {
    const app = await openTable();
    await click(app, 1, THEMES);
    await app.user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    const button = within(screen.getByRole('toolbar')).getByRole('button', { name: 'Themes' });
    await app.user.click(button);
    expect(screen.getByRole('dialog', { name: 'Themes' })).toBeInTheDocument();
    await app.user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    for (const name of ['View', 'More']) {
      const b = screen.getAllByRole('button', { name }).at(-1)!;
      await app.user.click(b);
      expect(screen.getByRole('menu')).toBeInTheDocument();
      await app.user.click(b);
      expect(screen.queryByRole('menu')).toBeNull();
    }
  });
});
