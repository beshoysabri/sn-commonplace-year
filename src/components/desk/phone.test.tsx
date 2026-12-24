import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeMarkdown } from '../../lib/markdown';
import { openApp, yearOf } from '../../test/openApp';
import { NARROW } from '../../lib/hooks';

const LESSONS = Array.from({ length: 12 }, (_, i) => `26#${i + 1}\nThought number ${i + 1}.${i < 4 ? `\n— ${i % 2 ? 'Lao Tzu' : 'Epictetus'}\nThemes: path` : ''}`).join('\n\n');

/** A screen as wide as a phone, touched with a finger. */
beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: query === NARROW || query.includes('coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
  vi.useRealTimers();
});

const card = (n: number) => screen.getByText(`Thought number ${n}.`).closest('li')!;
const names = (y: ReturnType<ReturnType<typeof openApp>['saved']>, i: number) => y!.lessons[i].sourceIds.map((id) => y!.sources.find((s) => s.id === id)!.name);

describe('the Table on a phone', () => {
  it('fills in what is missing with a tap, and leaves the lesson where it is', async () => {
    const { user, desk, saved } = openApp(yearOf(LESSONS));
    await desk('Table');
    await user.click(screen.getByRole('button', { name: 'Without a name: 8' }));
    expect(screen.queryByText('Thought number 1.')).toBeNull();
    await user.click(within(card(5)).getByRole('button', { name: 'Epictetus' }));
    expect(names(saved(), 4)).toEqual(['Epictetus']);
    // It has a name now, and still stands there with the tap to take it back.
    expect(within(card(5)).getByRole('button', { name: 'Epictetus' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(card(6)).getByRole('button', { name: 'Same as above' }));
    expect(names(saved(), 5)).toEqual(['Epictetus']);
    // Next on the keyboard writes the name and goes on to the next lesson.
    const field = within(card(7)).getByRole('textbox', { name: 'Add a name to 26#7' });
    await user.type(field, 'lao tzu{Enter}');
    expect(names(saved(), 6)).toEqual(['Lao Tzu']);
    expect(within(card(8)).getByRole('textbox')).toHaveFocus();
    await user.keyboard('Rabia{Enter}');
    expect(names(saved(), 7)).toEqual(['Rabia']);
  });

  it('selects by holding a finger on a lesson, and gives all of them a theme', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user, desk, saved } = openApp(yearOf(LESSONS));
    await desk('Table');
    const hold = (n: number) => {
      const el = within(card(n)).getAllByRole('button')[0];
      fireEvent.pointerDown(el, { pointerType: 'touch', clientX: 10, clientY: 10 });
      act(() => void vi.advanceTimersByTime(900));
      fireEvent.pointerUp(el, { pointerType: 'touch', clientX: 10, clientY: 10 });
      fireEvent.click(el);
    };
    hold(6);
    expect(within(screen.getByRole('toolbar')).getByText('1 lesson')).toBeInTheDocument();
    hold(9);
    expect(within(screen.getByRole('toolbar')).getByText('4 lessons')).toBeInTheDocument();
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Themes' }));
    await user.click(screen.getByRole('option', { name: /path/ }));
    const y = saved()!;
    expect(y.lessons.filter((l) => l.themeIds.length > 0).map((l) => l.number)).toEqual(['26#1', '26#2', '26#3', '26#4', '26#6', '26#7', '26#8', '26#9']);
  });

  it('after a list is pasted, shows what became of it', async () => {
    const { user, desk, saved } = openApp(yearOf(LESSONS));
    await desk('Write');
    await user.click(screen.getByLabelText('Your page'));
    await user.paste('26#13\nOne more.\n\n26#14\nAnd another.');
    expect(await screen.findByText('Check')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add 2 lessons' }));
    expect(saved()!.lessons).toHaveLength(14);
    // He stays on the page, which has them now, and can go on writing.
    expect(screen.getByLabelText<HTMLTextAreaElement>('Your page').value).toMatch(/26#14\nAnd another\.\n\n26#15\n$/);
    await user.click(screen.getByRole('button', { name: 'Show in the Table' }));
    expect(screen.getByText(/2 lessons just added/)).toBeInTheDocument();
  });
});

describe('Replace', () => {
  it('changes a word across the year, except where it is unticked, in one step', async () => {
    const { user, desk, saved } = openApp(yearOf(LESSONS));
    await desk('Table');
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    const box = screen.getByRole('dialog', { name: 'Replace' });
    await user.type(within(box).getByRole('textbox', { name: 'Find' }), 'thought');
    await user.type(within(box).getByRole('textbox', { name: 'Put in its place' }), 'Idea');
    await user.click(within(box).getAllByRole('checkbox', { checked: true })[1]);
    await user.click(within(box).getByRole('button', { name: 'Replace in 11 places' }));
    expect(saved()!.lessons.map((l) => l.body).slice(0, 3)).toEqual(['Idea number 1.', 'Thought number 2.', 'Idea number 3.']);
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(saved()!.lessons.every((l) => l.body.startsWith('Thought'))).toBe(true);
  });
});

describe('filling in what is missing', () => {
  const themes = (y: ReturnType<ReturnType<typeof openApp>['saved']>, i: number) => y!.lessons[i].themeIds.map((id) => y!.themes.find((t) => t.id === id)!.name);
  const undo = () => screen.getAllByRole('button', { name: 'Undo' })[0];
  const fill = async (what: string) => {
    const app = openApp(yearOf(`${LESSONS}\nThemes: courage, stillness`));
    await app.desk('Table');
    if (!/name|theme/.test(what)) await app.user.click(screen.getByRole('button', { name: 'More' }));
    await app.user.click(screen.getByRole('button', { name: new RegExp(`Without a ${what}`) }));
    return app;
  };

  it('takes what is typed like the Table does: half a word, several, and a new one with a word about it', async () => {
    const { user, saved } = await fill('theme');
    const field = (n: number) => within(card(n)).getByRole('textbox');
    await user.type(field(5), 'cour');
    expect(within(card(5)).getAllByRole('button').slice(2).map((b) => b.textContent)).toEqual(['courage', 'New theme: cour']);
    await user.keyboard('{Enter}path, courage{Enter}');
    expect(field(7)).toHaveFocus();
    // Leaving the field takes it like Next does.
    await user.keyboard('still');
    await user.click(field(8));
    await user.keyboard('art{Enter}');
    const y = saved()!;
    expect([4, 5, 6, 7].map((i) => themes(y, i))).toEqual([['courage'], ['path', 'courage'], ['stillness'], ['art']]);
    expect(y.themes.map((t) => t.name)).toEqual(['path', 'courage', 'stillness', 'art']);
    expect(screen.getByText('“art” is a new theme.')).toBeInTheDocument();
  });

  it('counts what is left', async () => {
    const { user } = await fill('name');
    const line = () => document.querySelector('.cp-desk-line strong')!.textContent;
    expect(line()).toBe('8 lessons without a name');
    await user.click(within(card(5)).getByRole('button', { name: 'Epictetus' }));
    expect(line()).toBe('7 of 8 still without a name');
    for (let n = 6; n <= 12; n++) await user.click(within(card(n)).getByRole('button', { name: 'Epictetus' }));
    expect(line()).toBe('All 8 have a name now');
  });

  it('is one step for each field, and a wrong date stays to be corrected', async () => {
    const { user, saved, sn } = await fill('date');
    await user.type(within(card(1)).getByRole('textbox'), '5 Mar{Enter}');
    expect([saved()!.lessons[0].date, sn.saves().length]).toEqual(['2026-03-05', 1]);
    await user.keyboard('someday{Enter}');
    expect(screen.getByText('“someday” is not a date.')).toBeInTheDocument();
    expect(within(card(2)).getByRole('textbox')).toHaveValue('someday');
    await user.click(undo());
    expect(saved()!.lessons[0].date).toBeUndefined();
    expect(undo()).toBeDisabled();
  });

  it('saves a reflection while it is typed, and when the phone is turned', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user, saved, sn } = await fill('reflection');
    const field = within(card(2)).getByRole('textbox');
    await user.type(field, 'I walked home.');
    act(() => void vi.advanceTimersByTime(500));
    expect(sn.saves().at(-1)!.text).toContain('I walked home.');
    await user.type(field, ' The whole way.');
    await user.click(screen.getByRole('button', { name: 'Quotes' }));
    expect(saved()!.lessons[1].reflection).toBe('I walked home. The whole way.');
  });

  it('goes to the next card at once for who asked his phone for less motion', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { user } = await fill('title');
    await user.type(within(card(1)).getByRole('textbox'), 'One{Enter}');
    expect(scrolled).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' });
    const usual = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...usual(query), matches: query.includes('reduced-motion') || usual(query).matches })) as typeof window.matchMedia;
    await user.keyboard('Two{Enter}');
    expect(scrolled).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' });
    scrolled.mockRestore();
  });

  it('keeps the field when the names to choose from change', async () => {
    const { user } = await fill('theme');
    const inside = () => [...card(5).querySelector('.cp-fill')!.children].map((e) => e.className);
    expect(inside()).toEqual(['cp-input', 'cp-fill-chips']);
    // "Same as above" has its place from the start, so nothing moves when it can be used.
    expect(within(card(6)).getByRole('button', { name: 'Same as above' })).toBeDisabled();
    await user.click(within(card(5)).getByRole('button', { name: 'courage' }));
    expect(within(card(6)).getByRole('button', { name: 'Same as above' })).toBeEnabled();
  });

  it('is written before the button acts that he pressed to leave it, also in Safari', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user, saved } = await fill('name');
    // There a button gets no focus: the press takes it from the field, and does not say where it goes.
    const press = (button: HTMLElement) => {
      fireEvent.mouseDown(button);
      act(() => (document.activeElement as HTMLElement).blur());
      fireEvent.mouseUp(button);
      fireEvent.click(button);
      act(() => void vi.advanceTimersByTime(600));
    };
    await user.click(within(card(6)).getByRole('button', { name: 'Epictetus' }));
    await user.type(within(card(7)).getByRole('textbox'), 'Rabia');
    press(undo());
    expect([5, 6].map((i) => names(saved(), i))).toEqual([['Epictetus'], []]);
    await user.click(screen.getByRole('button', { name: 'Show all 12' }));
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: /Without a reflection/ }));
    await user.type(within(card(2)).getByRole('textbox'), 'I walked home.');
    act(() => void vi.advanceTimersByTime(600));
    expect(saved()!.lessons[1].reflection).toBe('I walked home.');
    press(undo());
    expect(saved()!.lessons[1].reflection).toBeUndefined();
    expect(within(card(2)).getByRole('textbox')).toHaveValue('');
  });

  it('makes no name for nobody: the lesson was deleted elsewhere, or another note is open by now', async () => {
    const { user, store, sn } = await fill('theme');
    const made = () => store.getSnapshot().data.themes.map((t) => t.name);
    const year = store.getSnapshot().data;
    await user.type(within(card(5)).getByRole('textbox'), 'hope');
    sn.openNote(serializeMarkdown({ ...year, lessons: year.lessons.filter((l) => l.number !== '26#5') }));
    expect(screen.getByText('26#5 was deleted on another device. “hope” was not saved.')).toBeInTheDocument();
    expect(made()).not.toContain('hope');
    await user.type(within(card(6)).getByRole('textbox'), 'patience');
    sn.openNote(serializeMarkdown(yearOf('26#1\nAnother book.')), { uuid: 'note-2' });
    expect(screen.getByText('The last words typed in the other note were not saved.')).toBeInTheDocument();
    expect(made()).toEqual([]);
    expect(sn.saves()).toHaveLength(0);
  });

  it('that makes a card grow does not swallow the tap on the next lesson', async () => {
    const { user, saved } = await fill('name');
    await user.type(within(card(5)).getByRole('textbox'), 'Somebody with a very long name');
    // The browser finds only the list under the finger, for the cards below have moved.
    fireEvent.pointerDown(screen.getByText('Thought number 7.'), { pointerType: 'touch' });
    fireEvent.blur(within(card(5)).getByRole('textbox'), { relatedTarget: card(7).querySelector('.cp-card-tap') });
    fireEvent.click(document.querySelector('.cp-cards')!);
    expect(screen.getByRole('dialog', { name: 'Lesson 26#7' })).toBeInTheDocument();
    expect(names(saved(), 4)).toEqual(['Somebody with a very long name']);
  });

  it('offers the new name also where many sound like it', async () => {
    const people = ['Annie Dillard', 'Hannah Arendt', 'Joanna Macy', 'Susannah York', 'Thomas Mann', 'Johannes Kepler', 'Yann Martel'];
    const { user, desk, saved } = openApp(yearOf(`${LESSONS}\n— ${people.join('; ')}`));
    await desk('Table');
    await user.click(screen.getByRole('button', { name: /Without a name/ }));
    await user.type(within(card(5)).getByRole('textbox'), 'Ann');
    const chips = () => [...card(5).querySelectorAll('.cp-chip')].map((b) => b.textContent);
    expect([chips()[0], chips().length, chips().at(-1)]).toEqual(['Annie Dillard', 6, 'New person: Ann']);
    await user.click(within(card(5)).getByRole('button', { name: 'New person: Ann' }));
    expect(names(saved(), 4)).toEqual(['Ann']);
  });

  it('is not offered in a locked note', async () => {
    const { user, desk } = openApp(yearOf(LESSONS), { locked: true });
    await desk('Table');
    await user.click(screen.getByRole('button', { name: 'Without a name: 8' }));
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });
});

describe('a low pane', () => {
  it('gives the words its height while he writes, and the header back when the next tap is over', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user, desk } = openApp(yearOf(LESSONS));
    await desk('Table');
    const app = document.querySelector<HTMLElement>('.app')!;
    const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    await user.click(screen.getByRole('button', { name: /Without a theme/ }));
    await user.click(within(card(5)).getByRole('textbox'));
    expect(app.dataset.writing).toBe('cell');
    // From field to field nothing moves; beside them it waits until the finger is up again.
    await user.click(within(card(6)).getByRole('textbox'));
    pass(400);
    expect(app.dataset.writing).toBe('cell');
    act(() => (document.activeElement as HTMLElement).blur());
    expect(app.dataset.writing).toBe('cell');
    pass(400);
    expect(app.dataset.writing).toBeUndefined();
    await desk('Write');
    await user.click(screen.getByLabelText('Your page'));
    expect(app.dataset.writing).toBe('page');
    await user.click(screen.getByRole('button', { name: 'Close the page' }));
    pass(400);
    expect(app.dataset.writing).toBeUndefined();
  });
});

describe('choosing with a finger', () => {
  const count = () => screen.queryByRole('toolbar')?.querySelector('.cp-selbar-count')?.textContent ?? null;

  it('all lessons at once, and the link says Done as soon as one is chosen', async () => {
    const { user, desk } = openApp(yearOf(LESSONS));
    await desk('Table');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('button', { name: 'Select all 12' }));
    expect(count()).toBe('12 lessons');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(count()).toBeNull();
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
  });

  it('a tap that closes a menu does nothing else', async () => {
    const { user, desk } = openApp(yearOf(LESSONS));
    await desk('Table');
    await user.click(screen.getByRole('button', { name: 'View' }));
    const tap = () => user.pointer({ keys: '[TouchA]', target: within(card(2)).getAllByRole('button')[0] });
    await tap();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    await tap();
    expect(screen.getByRole('dialog', { name: 'Lesson 26#2' })).toBeInTheDocument();
  });
});

describe('what has just come from the page', () => {
  it('keeps added and changed apart, and goes when the import is undone', async () => {
    const { user, desk, saved } = openApp(yearOf(LESSONS));
    await desk('Write');
    await user.click(screen.getByLabelText('Your page'));
    await user.paste('26#2\nThought number 2, and more of it.\n— Lao Tzu\nThemes: path\n\n26#13\nOne more.\n\n26#14\nAnd another.');
    await screen.findByText('Check');
    await user.click(screen.getByRole('button', { name: 'Add 2 and change 1' }));
    await user.click(screen.getByRole('button', { name: 'Show in the Table' }));
    const line = () => document.querySelector('.cp-desk-line strong')!.textContent;
    expect(line()).toBe('2 lessons added, 1 changed');
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(line()).toBe('12 lessons');
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
    expect(saved()!.lessons).toHaveLength(12);
  });
});

describe('Replace, once more', () => {
  it('makes one person of two', async () => {
    const { user, desk, saved } = openApp(yearOf(`${LESSONS}\n— Tzu`));
    await desk('Table');
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    const box = screen.getByRole('dialog', { name: 'Replace' });
    await user.type(within(box).getByRole('textbox', { name: 'Find' }), 'Tzu');
    const put = within(box).getByRole<HTMLInputElement>('textbox', { name: 'Put in its place' });
    await user.type(put, 'Lao Tzu');
    expect(within(box).getByText('Becomes one with Lao Tzu, who is here already.')).toBeInTheDocument();
    // The button stands below the form and is the one that Enter presses in it.
    const button = within(box).getByRole<HTMLButtonElement>('button', { name: 'Replace in 1 place' });
    expect([button.type, button.form]).toEqual(['submit', put.form]);
    await user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    const y = saved()!;
    expect(y.sources.map((s) => s.name)).toEqual(['Epictetus', 'Lao Tzu']);
    expect(names(y, 11)).toEqual(['Lao Tzu']);
  });
});
