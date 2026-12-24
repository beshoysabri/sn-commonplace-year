import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyYear } from '../../lib/data';
import { NARROW } from '../../lib/hooks';
import { parseMarkdown, serializeMarkdown } from '../../lib/markdown';
import { setImportant } from '../../lib/ops';
import { openApp, yearOf } from '../../test/openApp';
import type { CommonplaceYear } from '../../types/commonplace';

// Write opens on the whole year: he changes what he likes, and goes on below the last lesson.

const YEAR = `26#1
The obstacle on the road helps us on this road.
— Marcus Aurelius
Themes: path

26#2
Simplicity, simplicity, simplicity!
— Henry David Thoreau

26#3
Answer the message you have been avoiding.`;

const field = () => screen.getByLabelText('Your page') as HTMLTextAreaElement;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const message = () => screen.getByRole('status');
const lessons = (y: CommonplaceYear | null) => y?.lessons.map((l) => `${l.number} ${l.body}`);
const onPhone = () => {
  window.matchMedia = ((query: string) => ({ matches: query === NARROW || query.includes('coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
};
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

async function open(note: CommonplaceYear | string = yearOf(YEAR), options?: { locked?: boolean }) {
  const app = openApp(note, options);
  await app.desk('Write');
  return app;
}
/** He puts the caret somewhere and types. */
const typeAt = (user: Awaited<ReturnType<typeof open>>['user'], behind: string, keys: string) => {
  const at = field().value.indexOf(behind) + behind.length;
  return user.type(field(), keys, { initialSelectionStart: at, initialSelectionEnd: at });
};
const paste = (data: Record<string, string>) => fireEvent.paste(field(), { clipboardData: { getData: (type: string) => data[type] ?? '' } });

describe('the page is the whole year', () => {
  it('as text, with the next number waiting, and nothing is saved by looking at it', async () => {
    const { sn, store } = await open();
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    expect(field()).toHaveFocus();
    expect(field().selectionStart).toBe(field().value.length);
    expect(screen.getByText(/All 3 lessons of 2026 are on this page\./)).toBeInTheDocument();
    expect(button('No changes')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Discard|Clear|Bring in/ })).toBeNull();
    act(() => store.flush());
    expect(sn.saves()).toHaveLength(0);
  });

  it('he writes one lesson after the other below it, and Enter twice gives the next number', async () => {
    const { user, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.{Enter}— Somebody{Enter}{Enter}Salt remembers the sea.{Enter}{Enter}', { skipClick: true });
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.\n— Somebody\n\n26#5\nSalt remembers the sea.\n\n26#6\n`);
    // One more Enter below a number without words is only a line.
    await user.keyboard('{Enter}{Enter}');
    expect(field().value.endsWith('\n\n26#6\n\n\n')).toBe(true);
    expect(lessons(saved())).toEqual(lessons(yearOf(YEAR)));
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    expect(lessons(saved())!.slice(3)).toEqual(['26#4 Bread is a slow teacher.', '26#5 Salt remembers the sea.']);
    expect(saved()!.draft).toBeUndefined();
    // He is still on the page. It has them now, and he can go on.
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.\n— Somebody\n\n26#5\nSalt remembers the sea.\n\n26#6\n`);
    expect(button('No changes')).toBeDisabled();
    await user.click(button('Show them in the Table'));
    expect(screen.getByText('2 lessons just added')).toBeInTheDocument();
  });

  it('he changes a word anywhere; when it is as it was, nothing is unfinished', async () => {
    const { user, saved } = await open();
    await typeAt(user, 'Simplicity, simplicity, simplicity', '{Backspace}');
    expect(await screen.findByRole('button', { name: 'Change 1 lesson' })).toBeEnabled();
    expect(saved()!.draft!.text).toBe('// = 26#1\n\n26#2\nSimplicity, simplicity, simplicit!\n— Henry David Thoreau\n\n// = 26#3\n\n26#4\n');
    await typeAt(user, 'Simplicity, simplicity, simplicit', 'y');
    expect(button('No changes')).toBeDisabled();
    expect(saved()!.draft).toBeUndefined();
    await typeAt(user, 'simplicity!', ' I say.');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(lessons(saved())![1]).toBe('26#2 Simplicity, simplicity, simplicity! I say.');
    expect(field().value).toContain('simplicity! I say.\n— Henry David Thoreau');
    expect(button('Show it in the Table')).toBeInTheDocument();
  });

  it('a number that he deletes does not come back while he writes', async () => {
    const { user, saved } = await open();
    await user.type(field(), '{Backspace}{Backspace}{Backspace}', { skipClick: true });
    expect(field().value).toBe(`${YEAR}\n\n26`);
    await user.keyboard('{Backspace}{Backspace}');
    expect(field().value).toBe(`${YEAR}\n\n`);
    expect(saved()).toBeNull();
  });

  it('what is taken off the page stays in the book, and is offered for deletion', async () => {
    const { user, saved } = await open();
    fireEvent.change(field(), { target: { value: field().value.replace(/26#2[\s\S]*?\n\n/, '') } });
    expect(await screen.findByText(/26#2 is no longer on the page\. It stays in the book\./)).toBeInTheDocument();
    expect(button('Nothing to add')).toBeDisabled();
    await user.click(button('Delete it'));
    await user.click(button('Delete 1 lesson'));
    expect(saved()!.lessons.map((l) => l.number)).toEqual(['26#1', '26#3']);
    expect(field().value).not.toContain('Thoreau');
  });

  it('changes are discarded with one press, and come back with another', async () => {
    const { user, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    const page = field().value;
    await user.click(button('Discard changes'));
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    expect(saved()?.draft).toBeUndefined();
    expect(within(message()).getByText('Changes discarded.')).toBeInTheDocument();
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    expect(field().value).toBe(page);
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeEnabled();
  });

  it('Ctrl+Z on it takes back what was added last, but never while he has typed something', async () => {
    const { user, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    await user.click(field());
    await user.keyboard('x{Backspace}{Control>}z{/Control}');
    expect(saved()!.lessons).toHaveLength(4);
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    expect(saved()!.lessons).toHaveLength(3);
    expect(field().value.endsWith('26#4\nBread is a slow teacher.')).toBe(true);
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    await user.click(field());
    await user.keyboard('{Control>}z{/Control}');
    expect(saved()!.lessons).toHaveLength(3);
    expect(saved()!.draft!.text).toContain('Bread is a slow teacher.');
  });
});

describe('what is pasted at the end', () => {
  it('goes below the number that waits, when it is one lesson', async () => {
    const { user } = await open();
    await user.paste('Bread is a slow teacher.');
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.`);
  });

  it('is numbered on, when it is a list, and Undo takes all of it off again', async () => {
    const { user, saved } = await open();
    paste({ 'text/plain': 'Here are two:\n\n1. Bread is a slow teacher.\n2. **Seneca**: "While we are postponing, life speeds by."' });
    expect(field().value).toBe(`${YEAR}\n\n// Here are two:\n\n26#4\nBread is a slow teacher.\n\n26#5\n"While we are postponing, life speeds by."\n— Seneca`);
    expect(within(message()).getByText('2 lessons put on the page.')).toBeInTheDocument();
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    expect(button('No changes')).toBeDisabled();
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    // The words around the list go with it, and nothing of them is in the lesson above.
    expect(lessons(saved())!.slice(2)).toEqual(['26#3 Answer the message you have been avoiding.', '26#4 Bread is a slow teacher.', '26#5 "While we are postponing, life speeds by."']);
    expect(field().value).not.toContain('Here are two');
  });

  it('takes its place, when it has a number of its own', async () => {
    await open();
    paste({ 'text/plain': '26#7 ★\nA closed door is also an answer.' });
    expect(field().value).toBe(`${YEAR}\n\n26#7 ★\nA closed door is also an answer.\n`);
  });

  it('into the middle of a lesson is a part of it', async () => {
    const { user } = await open();
    const at = field().value.indexOf('simplicity!');
    await user.click(field());
    field().setSelectionRange(at, at);
    await user.paste('one thing.\n\nAnother thing, ');
    expect(field().value).toContain('Simplicity, simplicity, one thing.\n\nAnother thing, simplicity!\n— Henry David Thoreau');
  });

  it('cells as well', async () => {
    await open();
    paste({ 'text/plain': 'Quote\tAuthor\nFestina lente.\tAugustus\nKnow thyself.\tPausanias' });
    expect(field().value).toBe(`${YEAR}\n\n#\nFestina lente.\n— Augustus\n\n#\nKnow thyself.\n— Pausanias`);
    expect(await screen.findByRole('button', { name: 'Add 2 lessons' })).toBeEnabled();
  });

  it('changes the lessons that it has in another version', async () => {
    const { user, saved } = await open();
    paste({ 'text/plain': `${YEAR.replace('Answer', 'Always answer')}\n\n26#4\nBread is a slow teacher.` });
    await user.click(await screen.findByRole('button', { name: 'Add 1 and change 1' }));
    expect(lessons(saved())).toEqual(['26#1 The obstacle on the road helps us on this road.', '26#2 Simplicity, simplicity, simplicity!', '26#3 Always answer the message you have been avoiding.', '26#4 Bread is a slow teacher.']);
    expect(field().value).toBe(`${YEAR.replace('Answer', 'Always answer')}\n\n26#4\nBread is a slow teacher.\n\n26#5\n`);
  });
});

describe('an emptied page', () => {
  it('stays empty until he asks for the lessons, or comes back to it', async () => {
    const { user, desk, saved } = await open();
    await user.clear(field());
    expect(field().value).toBe('');
    await user.type(field(), 'Bread is a slow teacher.');
    expect(saved()!.draft!.text).toBe('Bread is a slow teacher.');
    await user.click(button('Bring in all 3 lessons'));
    expect(field().value).toBe(`Bread is a slow teacher.\n\n${YEAR}`);
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeEnabled();
    await user.clear(field());
    await user.click(button('Bring in all 3 lessons'));
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    await user.clear(field());
    await desk('Table');
    await desk('Write');
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
  });

  it('of a new year waits for his first lessons, and is the year once they are in', async () => {
    const { user, saved } = await open(createEmptyYear(2026));
    expect(field().value).toBe('');
    expect(field().placeholder).toContain('26#1\n');
    await user.type(field(), '26#1{Enter}Bread is a slow teacher.{Enter}{Enter}Salt remembers the sea.');
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    expect(saved()!.lessons).toHaveLength(2);
    expect(field().value).toBe('26#1\nBread is a slow teacher.\n\n26#2\nSalt remembers the sea.\n\n26#3\n');
  });
});

describe('the unfinished page and the rest of the plugin', () => {
  it('what is done in the Table, or on another device, is on the page', async () => {
    const { user, desk, store, sn, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await desk('Table');
    await user.click(screen.getAllByRole('button', { name: 'Star' })[1]);
    await desk('Write');
    expect(field().value).toBe(`${YEAR.replace('26#2', '26#2 ★')}\n\n26#4\nBread is a slow teacher.`);
    const there = parseMarkdown(sn.saves().at(-1)!.text);
    act(() => sn.openNote(serializeMarkdown({ ...there, lessons: there.lessons.map((l) => (l.number === '26#3' ? { ...l, title: 'Post' } : l)) })));
    expect(field().value).toContain('26#3 Post\nAnswer');
    act(() => void store.change('Star', (y) => setImportant(y, [y.lessons[1].id], false)));
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    expect(saved()!.lessons.map((l) => [l.number, l.important, l.title])).toEqual([['26#1', false, undefined], ['26#2', false, undefined], ['26#3', false, 'Post'], ['26#4', false, undefined]]);
  });

  it('a search, and the star, lead to the lessons in the Table; the page waits', async () => {
    const { user, desk } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await user.type(screen.getByRole('searchbox'), 'thoreau');
    expect(screen.getByRole('searchbox')).toHaveValue('thoreau');
    expect(screen.getByText('1 lesson of 3 shown')).toBeInTheDocument();
    await desk('Write');
    expect(field().value.endsWith('26#4\nBread is a slow teacher.')).toBe(true);
    await user.click(button('Starred only'));
    expect(screen.queryByLabelText('Your page')).toBeNull();
  });

  it('“Edit as text” brings him to the lesson, and puts it back when he has taken it off', async () => {
    const { user, desk } = await open();
    fireEvent.change(field(), { target: { value: `${field().value.replace(/26#2[\s\S]*?\n\n/, '')}Bread is a slow teacher.` } });
    const editAsText = async (number: string) => {
      await desk('Table');
      await user.click(screen.getByRole('checkbox', { name: `Select ${number}` }));
      await user.click(within(screen.getByRole('toolbar', { name: 'Selected lessons' })).getByRole('button', { name: 'More' }));
      await user.click(screen.getByRole('menuitem', { name: 'Edit as text' }));
    };
    await editAsText('26#3');
    expect(within(message()).getByText('26#3 is on the page already.')).toBeInTheDocument();
    await editAsText('26#2');
    expect(within(message()).getByText('1 lesson put on the page.')).toBeInTheDocument();
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.`);
  });

  it('a page of some lessons is the whole year with the others', async () => {
    const { user, desk, saved } = await open();
    await desk('Table');
    await user.click(screen.getByRole('checkbox', { name: 'Select 26#3' }));
    await user.click(within(screen.getByRole('toolbar', { name: 'Selected lessons' })).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit as text' }));
    fireEvent.change(field(), { target: { value: field().value.replace('Answer', 'Always answer') } });
    await user.click(button('Bring in all 3 lessons'));
    expect(screen.queryByRole('button', { name: /Bring in/ })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Change 1 lesson' }));
    expect(field().value).toBe(`${YEAR.replace('Answer', 'Always answer')}\n\n26#4\n`);
    expect(saved()!.lessons).toHaveLength(3);
  });

  it('in a locked note he can read and copy it, and nothing waits there', async () => {
    const { sn, user } = await open(yearOf(YEAR), { locked: true });
    expect(field().value).toBe(YEAR);
    expect(field().readOnly).toBe(true);
    await user.type(field(), 'x{Enter}{Enter}');
    expect(field().value).toBe(YEAR);
    expect(screen.getByText(/The note is locked: you can read them, not change them\./)).toBeInTheDocument();
    expect(sn.saves()).toHaveLength(0);
  });
});

describe('on a phone', () => {
  it('the next number is one tap away, and only what is new or changed is to be checked', async () => {
    onPhone();
    const { user, saved } = await open();
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    expect(button('No changes')).toBeDisabled();
    await user.click(button('Write 26#4, the next lesson'));
    await user.keyboard('Bread is a slow teacher.');
    await user.click(button('Write 26#5, the next lesson'));
    await user.keyboard('Salt remembers the sea.');
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.\n\n26#5\nSalt remembers the sea.`);
    await user.click(button('Check 2 lessons'));
    await user.click(button('Add 2 lessons'));
    expect(saved()!.lessons).toHaveLength(5);
    expect(field().value.endsWith('\n\n26#6\n')).toBe(true);
  });

  it('a word that is pasted does not lead away from the page; a list does', async () => {
    onPhone();
    const { user } = await open();
    await user.click(field());
    await user.paste('Bread is a slow teacher.');
    await new Promise((done) => setTimeout(done, 100));
    expect(field()).toBeInTheDocument();
    await user.click(button('Discard'));
    await user.click(field());
    await user.paste('1. One thing.\n2. Another thing.');
    expect(await screen.findByRole('button', { name: 'Add 2 lessons' })).toBeInTheDocument();
  });

  it('an emptied page has a way back to the lessons', async () => {
    onPhone();
    const { user } = await open();
    await user.clear(field());
    await user.click(button('All 3 lessons'));
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
  });
});
