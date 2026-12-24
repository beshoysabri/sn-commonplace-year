import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, yearOf } from '../../test/openApp';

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

const page = () => screen.getByLabelText('Your page') as HTMLTextAreaElement;
const bodies = (y: { lessons: Array<{ number: string; body: string }> } | null) => y?.lessons.map((l) => `${l.number} ${l.body}`);

describe('Write', () => {
  it('shows what it understood, changes nothing until the button, and puts everything back with one undo', async () => {
    const { sn, user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Write');
    await user.click(page());
    await user.paste('26#2\nSimplicity, simplicity, simplicity! I say, let your affairs be as two or three.\n— Henry David Thoreau\n\n26#4\n“Well begun is half done.”\n— Aristotle\nThemes: path');
    const button = await screen.findByRole('button', { name: 'Add 1 and change 1' });
    // The page itself is kept in the note, the year in it is as it was. The list has taken the place of the number that waited.
    expect(page().value).not.toContain('26#4\n26#2');
    expect(bodies(saved())).toEqual(bodies(yearOf(YEAR)));
    expect(saved()!.draft!.text).toContain('Well begun');
    await user.click(button);
    const after = saved()!;
    expect(bodies(after)).toEqual(['26#1 The obstacle on the road helps us on this road.', '26#2 Simplicity, simplicity, simplicity! I say, let your affairs be as two or three.', '26#3 Leave ten minutes earlier.', '26#4 “Well begun is half done.”']);
    expect(after.draft).toBeUndefined();
    expect(after.sources.map((s) => s.name)).toEqual(['Marcus Aurelius', 'Henry David Thoreau', 'Aristotle']);
    expect(after.themes).toHaveLength(2);
    await user.click(screen.getAllByRole('button', { name: 'Undo' }).at(-1)!);
    const undone = saved()!;
    expect(bodies(undone)).toEqual(bodies(yearOf(YEAR)));
    expect(undone.sources.map((s) => s.name)).toEqual(['Marcus Aurelius', 'Henry David Thoreau']);
    expect(undone.draft!.text).toContain('Well begun');
    expect(sn.saves().every((s) => s.uuid === 'note-1')).toBe(true);
  });

  it('never deletes a lesson because it left the page, unless it is ticked', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Write');
    expect(page().value).toContain('26#1');
    // All but the first is taken off the page.
    fireEvent.change(page(), { target: { value: page().value.slice(0, page().value.indexOf('26#2')) } });
    expect(await screen.findByText(/2 lessons are no longer on the page. They stay in the book./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nothing to add' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Delete some' }));
    await user.click(screen.getByRole('checkbox', { name: /Delete 26#3/ }));
    expect(screen.queryByText(/They stay in the book/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete 1 lesson' }));
    expect(bodies(saved())).toEqual(['26#1 The obstacle on the road helps us on this road.', '26#2 Simplicity, simplicity, simplicity!']);
  });

  it('asks before it joins two spellings, and does not join them unasked', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Write');
    await user.click(page());
    await user.paste('“Our life is frittered away by detail.”\n— H. D. Thoreau');
    expect(await screen.findByText(/Is H. D. Thoreau the same as Henry David Thoreau\?/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, the same' }));
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    const y = saved()!;
    expect(y.sources.map((s) => s.name)).toEqual(['Marcus Aurelius', 'Henry David Thoreau']);
    expect(y.lessons.at(-1)!.sourceIds).toEqual([y.sources[1].id]);
  });

  it('keeps an unfinished page for the next time the note opens', async () => {
    const first = openApp(yearOf(YEAR));
    await first.desk('Write');
    await first.user.type(page(), 'Half a thought');
    const kept = first.saved()!;
    // The lessons that are in the book are not written down once more.
    expect(kept.draft!.text).toBe('// = 26#1 … 26#3\n\n26#4\nHalf a thought');
    document.body.innerHTML = '';
    const again = openApp({ ...kept });
    expect(screen.getByText('There is an unfinished page on the Desk.')).toBeInTheDocument();
    await again.user.click(screen.getByRole('button', { name: 'Go on with it' }));
    expect(page().value).toBe(`${YEAR}\n\n26#4\nHalf a thought`);
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
  });
});

describe('Table', () => {
  const cell = (row: number, column: number) => document.querySelector<HTMLElement>(`[data-cell="${row}:${column}"]`)!;
  const mouse = async (user: ReturnType<typeof openApp>['user'], el: HTMLElement) => user.pointer({ keys: '[MouseLeft]', target: el });

  it('is edited like a sheet: a cell typed over, Enter goes down, Ctrl+Z goes back', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await mouse(user, cell(2, 5));
    await user.keyboard('12 Mar{Enter}');
    expect(saved()!.lessons[2].date).toBe('2026-03-12');
    await mouse(user, cell(2, 1));
    await user.keyboard('{Enter}');
    const editor = screen.getByRole('textbox', { name: 'Text' });
    await user.clear(editor);
    await user.type(editor, 'Leave early.{Enter}');
    expect(saved()!.lessons[2].body).toBe('Leave early.');
    await user.keyboard('{Control>}z{/Control}');
    expect(saved()!.lessons[2].body).toBe('Leave ten minutes earlier.');
    await user.keyboard('{Control>}z{/Control}');
    expect(saved()!.lessons[2].date).toBeUndefined();
  });

  it('writes a new lesson in its last row', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await mouse(user, cell(3, 1));
    await user.keyboard('A new one.{Enter}');
    expect(bodies(saved())!.at(-1)).toBe('26#4 A new one.');
    await waitFor(() => expect(cell(4, 1)).toHaveClass('at'));
  });

  it('takes a block of cells, several names in one of them', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await mouse(user, cell(1, 2));
    await user.paste('Seneca\tlife, time\nLao Tzu\tpath');
    const y = saved()!;
    const names = (ids: string[], list: Array<{ id: string; name: string }>) => ids.map((id) => list.find((x) => x.id === id)!.name);
    expect(names(y.lessons[1].sourceIds, y.sources)).toEqual(['Seneca']);
    expect(names(y.lessons[1].themeIds, y.themes)).toEqual(['life', 'time']);
    expect(names(y.lessons[2].sourceIds, y.sources)).toEqual(['Lao Tzu']);
    expect(names(y.lessons[2].themeIds, y.themes)).toEqual(['path']);
    // Thoreau was only on the lesson that has Seneca now: he is not kept as an empty name.
    expect(y.sources.map((s) => s.name)).toEqual(['Marcus Aurelius', 'Seneca', 'Lao Tzu']);
  });

  it('gives many lessons a theme at once', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await user.click(screen.getByRole('checkbox', { name: 'Select 26#2' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select 26#3' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected lessons' });
    expect(within(bar).getByText('2 lessons')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Themes' }));
    await user.keyboard('patience{Enter}');
    const y = saved()!;
    const patience = y.themes.find((t) => t.name === 'patience')!.id;
    expect(y.lessons.map((l) => l.themeIds.includes(patience))).toEqual([false, true, true]);
    expect(y.lessons[1].themeIds).toHaveLength(2);
  });
});

describe('the note', () => {
  it('that is not a year is left alone until a choice is made', async () => {
    const { sn, user, saved } = openApp('Shopping: milk, bread');
    expect(screen.getByText('This note is plain text, not a book yet')).toBeInTheDocument();
    expect(sn.saves()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Start an empty book' }));
    // Only looking so far: the note is still what it was.
    expect(sn.saves()).toHaveLength(0);
    await user.keyboard('n');
    await user.type(screen.getByRole('textbox', { name: /^Text/ }), 'First.');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(saved()!.lessons.map((l) => l.body)).toEqual(['First.']);
    expect(saved()!.draft!.text).toBe('Shopping: milk, bread');
  });

  it('that is locked can be read, not changed', async () => {
    const { sn, user, desk } = openApp(yearOf(YEAR), { locked: true });
    await desk('Table');
    const c = document.querySelector<HTMLElement>('[data-cell="2:1"]')!;
    await user.pointer({ keys: '[MouseLeft]', target: c });
    await user.keyboard('x{Enter}');
    expect(sn.saves()).toHaveLength(0);
    expect(c).toHaveTextContent('Leave ten minutes earlier.');
  });

  it('is not touched by opening it and looking around', async () => {
    const { sn, user, desk, store } = openApp(yearOf(YEAR));
    for (const name of ['Quotes', 'Calendar', 'People', 'Themes', 'References', 'Book']) await user.click(screen.getByRole('button', { name }));
    await desk('Table');
    await desk('Write');
    act(() => store.flush());
    expect(sn.saves()).toHaveLength(0);
  });
});

describe('the lesson window', () => {
  beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => void vi.useRealTimers());

  it('saves by itself, a moment after the typing stops', async () => {
    const { user, saved, sn } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('article', { name: 'Lesson 26#3' }));
    const box = screen.getByRole('dialog', { name: 'Lesson 26#3' });
    await user.type(within(box).getByRole('textbox', { name: /Reflection/ }), 'Every time.');
    act(() => void vi.advanceTimersByTime(3000));
    expect(sn.saves().at(-1)!.text).toContain('Every time.');
    await user.click(within(box).getByRole('button', { name: 'Done' }));
    expect(saved()!.lessons[2].reflection).toBe('Every time.');
  });

  it('writes one lesson after another', async () => {
    const { user, saved } = openApp(yearOf(YEAR));
    await user.click(screen.getByRole('button', { name: 'New lesson' }));
    await user.type(screen.getByRole('textbox', { name: /^Text/ }), 'One.');
    await user.click(screen.getByRole('button', { name: 'Write another' }));
    await user.type(screen.getByRole('textbox', { name: /^Text/ }), 'Two.');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(bodies(saved())!.slice(-2)).toEqual(['26#4 One.', '26#5 Two.']);
  });
});

describe('Export', () => {
  it('copies the year for WordPress in the phone app, where nothing can be saved', async () => {
    const copied: string[] = [];
    document.execCommand = vi.fn(() => {
      copied.push((document.activeElement as HTMLTextAreaElement).value);
      return true;
    });
    const { user } = openApp(yearOf(YEAR), { environment: 'native-mobile-web' });
    await user.click(screen.getByRole('button', { name: 'Export' }));
    const box = screen.getByRole('dialog', { name: 'Export' });
    expect(within(box).queryByRole('button', { name: 'Save file' })).toBeNull();
    await user.click(within(box).getByRole('button', { name: 'Copy' }));
    expect(copied[0]).toContain('<!-- wp:quote -->');
    expect(within(box).getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await user.click(within(box).getByRole('checkbox', { name: 'Reflections' }));
    expect(within(box).getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    await user.click(within(box).getByRole('radio', { name: /PDF/ }));
    expect(within(box).getByRole('button', { name: 'Export' })).toBeDisabled();
  });
});
