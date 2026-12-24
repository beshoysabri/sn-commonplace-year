import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNewLesson } from '../../lib/data';
import { insertByNumber } from '../../lib/numbering';
import type { Plan } from '../../lib/plan';
import { openApp, yearOf } from '../../test/openApp';

/** Nothing is known that the reading fails on; should it ever, it must not take the page away from him. */
vi.mock('../../lib/plan', async (original) => {
  const plan = await original<typeof import('../../lib/plan')>();
  return {
    ...plan,
    makePlan: (text: string, ...rest: unknown[]) => {
      if (text.includes('unreadable')) throw new Error('unreadable');
      return (plan.makePlan as (...a: unknown[]) => unknown)(text, ...rest);
    },
    cardsOf: (made: Plan) => {
      if (made.items.some((i) => i.read.body.includes('undrawable'))) throw new Error('undrawable');
      return plan.cardsOf(made);
    },
  };
});

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

it('a page that can’t be read is still his to write on, and is kept', async () => {
  const { user, desk, saved } = openApp(yearOf('26#1\nOne thing.'));
  await desk('Write');
  const field = screen.getByLabelText<HTMLTextAreaElement>('Your page');
  await user.clear(field);
  await user.type(field, 'Something unreadable');
  expect(screen.getByText(/This page can’t be read as it is/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Nothing to add' })).toBeDisabled();
  await user.type(field, ', and more');
  expect(field.value).toBe('Something unreadable, and more');
  expect(saved()!.draft?.text).toBe('Something unreadable, and more');
  // He finds what it was, and all is well.
  await user.clear(field);
  await user.type(field, 'Something else');
  await user.click(screen.getByRole('button', { name: 'Add 1 lesson' }));
  expect(saved()!.lessons.map((l) => l.body)).toEqual(['One thing.', 'Something else']);
});

it('so is the whole year with something in it that can’t be read, also when the book changes meanwhile', async () => {
  const { user, desk, saved, store } = openApp(yearOf('26#1\nOne thing.'));
  await desk('Write');
  const field = screen.getByLabelText<HTMLTextAreaElement>('Your page');
  await user.type(field, 'Something unreadable');
  expect(screen.getByText(/This page can’t be read as it is/)).toBeInTheDocument();
  expect(saved()!.draft?.text).toBe('// = 26#1\n\n26#2\nSomething unreadable');
  act(() => void store.change('Add', (y) => insertByNumber(y, [createNewLesson('26#5', { body: 'From elsewhere.' })])));
  expect(field.value).toBe('26#1\nOne thing.\n\n26#5\nFrom elsewhere.\n\n26#2\nSomething unreadable');
});

it('a card that can’t be drawn takes only the cards away', async () => {
  const { user, desk, saved } = openApp(yearOf('26#1\nOne thing.'));
  await desk('Write');
  const field = screen.getByLabelText<HTMLTextAreaElement>('Your page');
  await user.clear(field);
  await user.type(field, 'An undrawable thing');
  expect(screen.getByText('This part could not be shown')).toBeInTheDocument();
  await user.type(field, ', and more');
  expect(saved()!.draft?.text).toBe('An undrawable thing, and more');
  await user.click(screen.getByRole('button', { name: 'Clear the page' }));
  await user.type(field, 'Something else');
  expect(screen.getByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
  expect(screen.queryByText('This part could not be shown')).toBeNull();
});
