import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { serializeMarkdown, parseMarkdown } from '../lib/markdown';
import { createEmptyYear } from '../lib/data';
import { applyPlan, makePlan } from '../lib/plan';
import { YearStore } from '../lib/store';
import type { CommonplaceYear } from '../types/commonplace';
import { FakeStandardNotes } from './fakeStandardNotes';

/** A year made of the lessons in a text. */
export function yearOf(text: string): CommonplaceYear {
  const empty = createEmptyYear(2026);
  return applyPlan(empty, makePlan(text, empty)).data;
}

/** The whole editor inside a stand-in for Standard Notes, with a note open. */
export function openApp(note: CommonplaceYear | string, options: { locked?: boolean; environment?: string } = {}) {
  const sn = new FakeStandardNotes();
  const store = new YearStore(sn.bridge);
  render(<App store={store} />);
  sn.register({ environment: options.environment });
  sn.openNote(typeof note === 'string' ? note : serializeMarkdown(note), { locked: options.locked });
  const user = userEvent.setup();
  return {
    sn,
    store,
    user,
    /** The year as Standard Notes has it, once everything waiting is written. */
    saved: () => {
      act(() => store.flush());
      const last = sn.saves().at(-1);
      return last ? parseMarkdown(last.text) : null;
    },
    desk: async (page: 'Write' | 'Table') => {
      await user.click(screen.getByRole('button', { name: 'Desk' }));
      await user.click(within(screen.getByRole('tablist', { name: 'Desk' })).getByRole('tab', { name: new RegExp(page) }));
    },
  };
}
