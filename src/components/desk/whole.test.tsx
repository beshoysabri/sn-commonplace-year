import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyYear } from '../../lib/data';
import { NARROW } from '../../lib/hooks';
import { parseMarkdown, serializeMarkdown } from '../../lib/markdown';
import { setImportant } from '../../lib/ops';
import { hisClock } from '../../test/clock';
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

const clock = hisClock();
const field = () => screen.getByLabelText('Your page') as HTMLTextAreaElement;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const message = () => screen.getByRole('status');
const lessons = (y: CommonplaceYear | null) => y?.lessons.map((l) => `${l.number} ${l.body}`);
const onPhone = () => {
  window.matchMedia = ((query: string) => ({ matches: query === NARROW || query.includes('coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
};
/** A window that he makes narrow, and wide again. */
const onDesktop = () => {
  let narrow = false;
  const listening = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === NARROW && narrow;
    },
    media: query,
    addEventListener: (_: string, tell: () => void) => listening.add(tell),
    removeEventListener: (_: string, tell: () => void) => listening.delete(tell),
  })) as unknown as typeof window.matchMedia;
  return () =>
    act(() => {
      narrow = !narrow;
      for (const tell of [...listening]) tell();
    });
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

  it('Ctrl+Z on it takes back what was added last, but first what he has typed since', async () => {
    const { user, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    await user.click(field());
    await user.keyboard('x{Backspace}{Control>}z{/Control}');
    expect(field().value.endsWith('26#5\nx')).toBe(true);
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value.endsWith('26#5\n')).toBe(true);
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

describe('Ctrl+Z and Ctrl+Shift+Z', () => {
  const undo = '{Control>}z{/Control}';
  const redo = '{Control>}{Shift>}z{/Shift}{/Control}';

  it('a change that has gone into the book comes back out of it, though the page says the same', async () => {
    const { user, saved } = await open();
    await typeAt(user, 'simplicity!', ' I say.');
    await user.click(await screen.findByRole('button', { name: 'Change 1 lesson' }));
    await user.click(field());
    await user.keyboard(undo);
    expect(lessons(saved())![1]).toBe('26#2 Simplicity, simplicity, simplicity!');
    expect(field().value).toContain('simplicity! I say.');
    expect(within(message()).getByText('Undone: 1 changed')).toBeInTheDocument();
    // Then what he typed. And the other way round it goes in again.
    await user.keyboard(undo);
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    await user.keyboard(redo + redo);
    expect(lessons(saved())![1]).toBe('26#2 Simplicity, simplicity, simplicity! I say.');
  });

  it('a deletion too, also when something else waits on the page', async () => {
    const { user, saved } = await open();
    fireEvent.change(field(), { target: { value: `${field().value.replace(/26#2[\s\S]*?\n\n/, '')}Not yet.` } });
    await user.click(await screen.findByRole('button', { name: 'Delete it' }));
    await user.click(button('Leave out'));
    await user.click(button('Delete 1 lesson'));
    expect(saved()!.lessons).toHaveLength(2);
    await user.click(field());
    await user.keyboard(undo);
    expect(saved()!.lessons).toHaveLength(3);
    expect(field().value).toContain('Not yet.');
    expect(button('Delete 1 lesson')).toBeEnabled();
  });

  it('a list that he has written on below stays, and nothing of it is there twice', async () => {
    const { user, saved } = await open();
    paste({ 'text/plain': '1. Bread is a slow teacher.\n2. Festina lente.' });
    await user.type(field(), '{Enter}{Enter}Salt remembers the sea.', { skipClick: true });
    const page = field().value;
    await user.click(await screen.findByRole('button', { name: 'Add 3 lessons' }));
    await user.click(field());
    await user.keyboard(undo);
    expect(field().value).toBe(page);
    expect(saved()!.lessons).toHaveLength(3);
    await user.keyboard(undo.repeat(6));
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    expect(saved()!.lessons).toHaveLength(3);
    await user.keyboard(redo.repeat(7));
    expect(saved()!.lessons).toHaveLength(6);
    expect(field().value).toBe(`${page.trimEnd()}\n\n26#7\n`);
  });

  it('goes back letter run by letter run, through all he has done on the page, and forward again', async () => {
    const { user, saved } = await open();
    const seen = [field().value];
    const note = () => void (field().value !== seen.at(-1) && seen.push(field().value));
    await user.type(field(), 'First words.', { skipClick: true });
    note();
    await user.click(button('Discard changes'));
    note();
    await user.click(field());
    field().setSelectionRange(field().value.length, field().value.length);
    await user.keyboard('"Second words." - Somebody');
    note();
    paste({ 'text/plain': '\n\n1. Salt remembers the sea.\n2. Festina lente.' });
    note();
    const [a, , c] = YEAR.split('\n\n');
    fireEvent.input(field(), { target: { value: field().value.replace(`${a}\n\n`, '') }, inputType: 'deleteByCut' });
    note();
    fireEvent.input(field(), { target: { value: field().value.replace(c, `${a}\n\n${c}`) }, inputType: 'insertFromPaste' });
    note();
    await user.click(screen.getByRole('button', { name: 'Tidy the page' }));
    note();
    await user.click(await screen.findByRole('button', { name: 'Add 3 lessons' }));
    note();
    expect(seen).toHaveLength(9);
    expect(saved()!.lessons).toHaveLength(6);
    field().focus();
    for (const page of [...seen].reverse().slice(1)) {
      await user.keyboard(undo);
      expect(field().value).toBe(page);
    }
    expect(saved()!.lessons).toHaveLength(3);
    await user.keyboard(undo);
    expect(field().value).toBe(seen[0]);
    for (const page of seen.slice(1)) {
      await user.keyboard(redo);
      expect(field().value).toBe(page);
    }
    expect(lessons(saved())).toEqual([...YEAR.split('\n\n').map((l) => expect.stringContaining(l.split('\n')[1])), '26#4 "Second words."', '26#5 Salt remembers the sea.', '26#6 Festina lente.']);
  });

  it('the caret goes back to where he had it, and forward to where it was then', async () => {
    const { user } = await open();
    const put = (words: string) => {
      const at = field().value.indexOf(words) + words.length;
      field().focus();
      field().setSelectionRange(at, at);
      return at;
    };
    // The letter that goes in is the same as the one behind it: by the text alone nobody could tell where it was.
    for (const [behind, keys] of [['Marcus Aurelius', '{Enter}'], ['The obstacle', ' '], ['simplicity, simplicity', '{Delete}'], ['Answer', '{Backspace}']]) {
      const at = put(behind);
      await user.keyboard(keys);
      const then = field().selectionEnd;
      await user.keyboard(undo);
      expect([behind, field().selectionStart, field().selectionEnd]).toEqual([behind, at, at]);
      await user.keyboard(redo);
      expect([behind, field().selectionEnd]).toEqual([behind, then]);
      await user.keyboard(undo);
      expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    }
    const at = put('Themes: path\n');
    paste({ 'text/plain': '1. Salt remembers the sea.\n2. Festina lente.' });
    await user.keyboard(undo);
    expect(field().selectionEnd).toBe(at);
  });

  it('what he typed before he went to another view, and after it, goes back one after the other', async () => {
    const { user, desk } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    const page = field().value;
    await desk('Table');
    await desk('Write');
    await typeAt(user, 'Answer', ' now');
    await user.keyboard(undo);
    expect(field().value).toBe(page);
  });

  it('words that he types over others go, and those come back, with one press', async () => {
    const { user } = await open();
    const at = field().value.indexOf('the message');
    await user.type(field(), 'every letter', { initialSelectionStart: at, initialSelectionEnd: at + 'the message'.length });
    expect(field().value).toContain('Answer every letter you have');
    await user.keyboard(undo);
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    await user.keyboard('{Enter}');
    // Letters taken away one after the other come back together as well.
    await user.type(field(), '{Backspace}{Backspace}{Backspace}{Backspace}', { initialSelectionStart: YEAR.length, initialSelectionEnd: YEAR.length });
    await user.keyboard(undo);
    expect(field().value).toContain('avoiding.');
  });

  it('what he has decided on a card is taken back in its turn', async () => {
    const { user } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await user.click(await screen.findByRole('button', { name: 'Leave out' }));
    expect(button('Take it')).toBeInTheDocument();
    const page = field().value;
    await user.keyboard(undo);
    expect(field().value).toBe(page);
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeEnabled();
    await user.keyboard(undo);
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    await user.keyboard(redo + redo);
    expect(field().value).toBe(page);
    expect(await screen.findByRole('button', { name: 'Take it' })).toBeInTheDocument();
  });

  it('pressed again and again, or held down, stops before the book', async () => {
    const { user, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    await user.type(field(), 'Salt', { skipClick: true });
    await user.keyboard(undo.repeat(5));
    expect(field().value.endsWith('26#5\n')).toBe(true);
    expect(saved()!.lessons).toHaveLength(4);
    expect(within(message()).getByText('Wait a moment, then press Undo again to take this back: 1 lesson added')).toBeInTheDocument();
    clock.pause();
    await user.keyboard(undo);
    expect(saved()!.lessons).toHaveLength(3);
    expect(field().value.endsWith('26#4\nBread is a slow teacher.')).toBe(true);
  });

  it('the Undo of the browser’s menu does the same, whether it can be kept from its own or not', async () => {
    await open();
    paste({ 'text/plain': '1. Salt remembers the sea.\n2. Festina lente.' });
    const list = field().value;
    const ask = new InputEvent('beforeinput', { inputType: 'historyUndo', cancelable: true, bubbles: true });
    act(() => void field().dispatchEvent(ask));
    expect(ask.defaultPrevented).toBe(true);
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    fireEvent.input(field(), { target: { value: 'whatever the browser remembers' }, inputType: 'historyRedo' });
    expect(field().value).toBe(list);
  });

  it('on the page as the book has it a change from the Table is taken back too, but not by one too many', async () => {
    const { user, desk, saved } = await open();
    await desk('Table');
    await user.click(screen.getAllByRole('button', { name: 'Star' })[1]);
    await desk('Write');
    field().focus();
    await user.keyboard(undo);
    expect(saved()!.lessons[1].important).toBe(false);
    await user.keyboard(redo);
    expect(saved()!.lessons[1].important).toBe(true);
    await user.type(field(), 'x{Backspace}', { skipClick: true });
    await user.keyboard(undo.repeat(5));
    expect(field().value).toBe(`${YEAR.replace('26#2', '26#2 ★')}\n\n26#4\n`);
    expect(saved()!.lessons[1].important).toBe(true);
  });

  describe('on a machine that is slow to draw', () => {
    /** The next frame is late, and his fingers are not. */
    beforeEach(() => {
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((draw) => window.setTimeout(() => draw(performance.now()), 40));
    });
    afterEach(() => vi.restoreAllMocks());
    const pause = () => act(() => new Promise((done) => setTimeout(done, 60)));

    it('what he types right behind a list, or behind cells, stays behind it', async () => {
      const { user } = await open();
      paste({ 'text/plain': '1. Bread is a slow teacher.\n2. Festina lente.' });
      await user.keyboard('{Enter}{Enter}Salt');
      await pause();
      await user.keyboard(' remembers.');
      expect(field().value.trimEnd().endsWith('26#5\nFestina lente.\n\n26#6\nSalt remembers.')).toBe(true);
      paste({ 'text/plain': 'Quote\tAuthor\nFestina lente.\tAugustus\nKnow thyself.\tPausanias' });
      await user.keyboard(' the');
      await pause();
      await user.keyboard(' Greek');
      expect(field().value.trimEnd().endsWith('— Pausanias the Greek')).toBe(true);
    });

    it('and what he types right after Ctrl+Enter, in the middle of the page, stays where it is', async () => {
      const { user } = await open();
      await typeAt(user, 'simplicity!', ' I say.');
      await user.keyboard('{Control>}{Enter}{/Control} And');
      await pause();
      await user.keyboard(' again.');
      expect(field().value).toContain('Simplicity, simplicity, simplicity! I say. And again.\n— Henry David Thoreau');
    });
  });

  it('pressed with the mouse, in the message or above the page, leads him back to the page: his next letter is no command', async () => {
    const { user, saved } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    expect(field()).toHaveFocus();
    await user.keyboard(' No more.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saved()!.lessons).toHaveLength(3);
    expect(field().value.endsWith('26#4\nBread is a slow teacher. No more.')).toBe(true);
    paste({ 'text/plain': '1. Salt remembers the sea.\n2. Festina lente.' });
    const above = () => within(document.querySelector<HTMLElement>('.cp-desk-head')!);
    await user.click(above().getByRole('button', { name: 'Undo' }));
    expect(field()).toHaveFocus();
    await user.click(above().getByRole('button', { name: 'Redo' }));
    expect(field()).toHaveFocus();
  });

  it('what he has discarded does not stand beside what he wrote after that', async () => {
    const { user } = await open();
    await user.type(field(), 'First words.', { skipClick: true });
    await user.click(button('Discard changes'));
    await user.click(field());
    field().setSelectionRange(field().value.length, field().value.length);
    await user.keyboard('Second words.');
    const page = field().value;
    field().setSelectionRange(page.indexOf('26#3'), page.indexOf('26#3'));
    paste({ 'text/plain': '1. Salt remembers the sea.\n2. Festina lente.' });
    await user.keyboard(undo);
    expect(field().value).toBe(page);
    await user.keyboard(undo);
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    await user.keyboard(undo);
    expect(field().value).toBe(`${YEAR}\n\n26#4\nFirst words.`);
  });

  it('works with the Arabic keyboard as well', async () => {
    await open();
    paste({ 'text/plain': '1. Salt remembers the sea.\n2. Festina lente.' });
    const list = field().value;
    fireEvent.keyDown(field(), { key: 'ئ', code: 'KeyZ', ctrlKey: true });
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
    fireEvent.keyDown(field(), { key: '~', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(field().value).toBe(list);
  });

  it('goes on where he was when he comes back to the page', async () => {
    const { user, desk } = await open();
    await user.type(field(), 'Bread is a slow teacher.', { skipClick: true });
    await desk('Table');
    await desk('Write');
    field().focus();
    await user.keyboard(undo);
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
  });
});

describe('the window gets narrow while he writes, and wide again', () => {
  it('the field is the same one, and keeps the focus', async () => {
    const turn = onDesktop();
    const { user } = await open();
    await user.type(field(), 'Rest is part of', { skipClick: true });
    const el = field();
    turn();
    expect(button('Close the page')).toBeInTheDocument();
    expect(field()).toBe(el);
    expect(el).toHaveFocus();
    await user.keyboard(' the work.');
    turn();
    expect(field()).toBe(el);
    expect(el).toHaveFocus();
    expect(el.value.endsWith('26#4\nRest is part of the work.')).toBe(true);
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeEnabled();
  });
});

describe('a list that a keyboard puts in without a word', () => {
  const comesIn = (words: string, inputType: string) => {
    const el = field();
    el.focus();
    const at = el.value.length;
    fireEvent.input(el, { target: { value: el.value + words }, inputType });
    expect(at).toBeLessThan(el.value.length);
  };

  it('is a list all the same, as if he had pasted it', async () => {
    const { user } = await open();
    comesIn('1. Bread is a slow teacher.\n2. Festina lente.', 'insertText');
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.\n\n26#5\nFestina lente.`);
    expect(within(message()).getByText('2 lessons put on the page.')).toBeInTheDocument();
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
  });

  it('lessons that he drags to another place are only moved', async () => {
    await open();
    const [a, b, c] = YEAR.split('\n\n');
    const el = field();
    fireEvent.input(el, { target: { value: `${b}\n\n${c}\n\n26#4\n` }, inputType: 'deleteByDrag' });
    fireEvent.input(el, { target: { value: `${b}\n\n${a}\n\n${c}\n\n26#4\n` }, inputType: 'insertFromDrop' });
    expect(screen.queryByText(/put on the page/)).toBeNull();
    expect(button('No changes')).toBeDisabled();
    // Also when he has marked only its words, and drops it right in front of a number: it does not run into that one.
    fireEvent.input(el, { target: { value: `${b}\n\n\n\n${c}\n\n26#4\n` }, inputType: 'deleteByDrag' });
    el.setRangeText(a, 0, 0, 'end');
    fireEvent.input(el, { inputType: 'insertFromDrop' });
    expect(el.value.startsWith(`${a}\n\n${b}`)).toBe(true);
    expect(button('No changes')).toBeDisabled();
    expect(el.selectionStart).toBe(a.length);
  });

  it('one lesson, and what was pasted, go in as they are', async () => {
    await open();
    comesIn('Bread is a slow teacher.\n— Somebody', 'insertText');
    expect(field().value).toBe(`${YEAR}\n\n26#4\nBread is a slow teacher.\n— Somebody`);
    comesIn('\n\n1. Salt.\n2. Water.', 'insertFromPaste');
    expect(field().value.endsWith('— Somebody\n\n1. Salt.\n2. Water.')).toBe(true);
  });
});

it('lessons that he has only moved are nothing unfinished, and he is told where they stand', async () => {
  const { store } = await open();
  const [a, b, c] = YEAR.split('\n\n');
  fireEvent.change(field(), { target: { value: `${a}\n\n${c}\n\n${b}\n\n26#4\n` } });
  expect(await screen.findByText(/In the book the lessons stand in the order of their numbers/)).toBeInTheDocument();
  expect(button('No changes')).toBeDisabled();
  expect(store.getSnapshot().draft).toBeNull();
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

  it('between two others is one of its own; a lesson that he has only moved there is nothing new', async () => {
    const { user } = await open();
    const putAt = (words: string, text: string) => {
      const at = field().value.indexOf(words);
      field().focus();
      field().setSelectionRange(at, at);
      paste({ 'text/plain': text });
    };
    putAt('26#3', 'Festina lente.\n— Augustus');
    expect(field().value).toBe(`${YEAR.replace('26#3', '26#4\nFestina lente.\n— Augustus\n\n26#3')}\n\n26#5\n`);
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeEnabled();
    await user.click(button('Discard changes'));
    const [a, b, c] = YEAR.split('\n\n');
    fireEvent.change(field(), { target: { value: `${b}\n\n${c}\n\n26#4\n` } });
    putAt('26#3', `${a}\n\n`);
    expect(field().value).toBe(`${b}\n\n${a}\n\n${c}\n\n26#4\n`);
    expect(button('No changes')).toBeDisabled();
  });

  it('what he has cut out here is what it was, wherever he puts it: with its number and all he has decided', async () => {
    const { user, saved } = await open();
    const cut = (words: string) => {
      const at = field().value.indexOf(words);
      field().focus();
      field().setSelectionRange(at, at + words.length);
      fireEvent.cut(field());
      fireEvent.input(field(), { target: { value: field().value.replace(words, '') }, inputType: 'deleteByCut' });
    };
    const putAt = (words: string, text: string) => {
      const at = words ? field().value.indexOf(words) : field().value.length;
      field().focus();
      field().setSelectionRange(at, at);
      paste({ 'text/plain': text });
    };
    // One that he has written anew under its number, and a new one that he does not want yet.
    fireEvent.input(field(), { target: { value: field().value.replace('The obstacle on the road helps us on this road.', 'Bread is a slow teacher.') }, inputType: 'insertFromPaste' });
    await user.type(field(), 'Not yet.', { skipClick: true, initialSelectionStart: field().value.length });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Leave out' })).toHaveLength(2));
    await user.click(screen.getAllByRole('button', { name: 'Leave out' })[1]);
    expect(await screen.findByRole('button', { name: 'Change 1 lesson' })).toBeEnabled();
    const first = '26#1\nBread is a slow teacher.\n— Marcus Aurelius\nThemes: path\n\n';
    cut(first);
    putAt('26#3', first);
    expect(field().value).toContain('Thoreau\n\n26#1\nBread is a slow teacher.');
    expect(screen.queryByText(/put on the page/)).toBeNull();
    const last = '26#4\nNot yet.';
    cut(last);
    putAt('26#1', last);
    expect(field().value).toContain('Thoreau\n\n26#4\nNot yet.\n\n26#1\nBread is a slow teacher.');
    expect(button('Take it')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Change 1 lesson' }));
    expect(lessons(saved())).toEqual(['26#1 Bread is a slow teacher.', '26#2 Simplicity, simplicity, simplicity!', '26#3 Answer the message you have been avoiding.']);
    expect(field().value).toContain('Not yet.');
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

  it('the number on a card leads from Check to that lesson on the page', async () => {
    onPhone();
    const { user } = await open();
    fireEvent.change(field(), { target: { value: field().value.replace('Simplicity, simplicity', 'Simplicity, and simplicity') } });
    await user.click(await screen.findByRole('button', { name: 'Check 1 lesson' }));
    expect(screen.queryByLabelText('Your page')).toBeNull();
    await user.click(screen.getByTitle('Go to it on the page'));
    const el = field();
    expect(el.value.slice(el.selectionStart, el.selectionEnd)).toBe('26#2');
    expect(el).toHaveFocus();
  });

  it('a card with a remark can be looked at, though nothing is to be added', async () => {
    onPhone();
    const { user } = await open(yearOf(`${YEAR}\nDate: 12 Mar`));
    fireEvent.change(field(), { target: { value: field().value.replace('Date: 12 Mar', 'Date: 12 Mar\nDate: 13 Mar') } });
    await user.click(await screen.findByRole('button', { name: 'Check the page' }));
    expect(screen.getByText(/Not kept: Date: 13 Mar/)).toBeInTheDocument();
  });

  it('an emptied page has a way back to the lessons', async () => {
    onPhone();
    const { user } = await open();
    await user.clear(field());
    await user.click(button('All 3 lessons'));
    expect(field().value).toBe(`${YEAR}\n\n26#4\n`);
  });
});
