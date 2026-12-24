import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
