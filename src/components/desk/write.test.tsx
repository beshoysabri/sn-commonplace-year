import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hisClock } from '../../test/clock';
import { openApp, yearOf } from '../../test/openApp';
import { createEmptyYear } from '../../lib/data';
import { NARROW } from '../../lib/hooks';
import { parseMarkdown, serializeMarkdown } from '../../lib/markdown';
import { NO_CHOICES, planReading } from '../../lib/plan';
import type { CommonplaceYear } from '../../types/commonplace';
import { Understood } from './Understood';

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
Answer the message you have been avoiding.`;

hisClock();
const field = () => screen.getByLabelText('Your page') as HTMLTextAreaElement;
const message = () => screen.getByRole('status');
const card = (words: string | RegExp) => screen.getAllByText(words).map((x) => x.closest('.cp-item')).find(Boolean)! as HTMLElement;
/** The arrow above the page. The message at the bottom has an Undo of its own. */
const arrow = () => within(document.querySelector<HTMLElement>('.cp-desk-head')!).getByRole('button', { name: 'Undo' });
const lessons = (y: CommonplaceYear | null) => y?.lessons.map((l) => `${l.number} ${l.body}`);
const people = (y: CommonplaceYear | null) => y?.sources.map((s) => s.name);

/** A screen as wide as a phone, touched with a finger, and a way to turn it on its side and back. */
const onPhone = () => {
  let upright = true;
  const listening = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === NARROW ? upright : query.includes('coarse');
    },
    media: query,
    addEventListener: (_: string, tell: () => void) => listening.add(tell),
    removeEventListener: (_: string, tell: () => void) => listening.delete(tell),
  })) as unknown as typeof window.matchMedia;
  return () =>
    act(() => {
      upright = !upright;
      for (const tell of [...listening]) tell();
    });
};
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

/** The app on the Write page. He has emptied it, and pasted a text there. */
async function writing(text = '', note: CommonplaceYear | string = yearOf(YEAR)) {
  const app = openApp(note);
  await app.desk('Write');
  await app.user.clear(field());
  if (text) await app.user.paste(text);
  return app;
}

describe('steps on the page', () => {
  it('a cleared page comes back with the message, and nothing else is taken back', async () => {
    const { user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await user.click(screen.getAllByRole('button', { name: 'Star' })[1]);
    expect(saved()!.lessons[1].important).toBe(true);
    await desk('Write');
    await user.clear(field());
    await user.paste('One thing.\n\nAnother thing.');
    await user.click(screen.getByRole('button', { name: 'Clear the page' }));
    expect(field().value).toBe('');
    expect(saved()!.draft).toBeUndefined();
    expect(within(message()).getByText('Page cleared.')).toBeInTheDocument();
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    expect(field().value).toBe('One thing.\n\nAnother thing.');
    expect(saved()!.draft!.text).toBe('One thing.\n\nAnother thing.');
    expect(saved()!.lessons[1].important).toBe(true);
  });

  it('Ctrl+Z in the field takes back Clear and Tidy, and Ctrl+Shift+Z does them again', async () => {
    const { user } = await writing('Here are two from the train:\n\n1. Festina lente.\n2. Know thyself.\n\nLet me know if you want more.');
    const before = field().value;
    await user.click(screen.getByRole('button', { name: 'Tidy the page' }));
    const tidy = field().value;
    expect(tidy).toBe('// Here are two from the train:\n\n26#4\nFestina lente.\n\n26#5\nKnow thyself.\n\n// Let me know if you want more.');
    await user.click(field());
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe(before);
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(field().value).toBe(tidy);
    await user.click(screen.getByRole('button', { name: 'Clear the page' }));
    await user.click(field());
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe(tidy);
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe(before);
  });

  it('cells go in as text of their own, away from the last line, and out again', async () => {
    const { user } = await writing('Bring an umbrella for someone else.');
    await user.paste('Quote\tAuthor\nFestina lente.\tAugustus\nKnow thyself.\tPausanias');
    expect(field().value).toBe('Bring an umbrella for someone else.\n\n#\nFestina lente.\n— Augustus\n\n#\nKnow thyself.\n— Pausanias');
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe('Bring an umbrella for someone else.');
  });

  it('cells out of our own Table say what they are, also when hardly any is filled', async () => {
    await writing();
    const paste = (columns: string, rows: string[][]) => {
      const html = `<table data-commonplace-columns="${columns}">${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
      const data: Record<string, string> = { 'text/html': html, 'text/plain': rows.map((r) => r.join('\t')).join('\n') };
      fireEvent.paste(field(), { clipboardData: { getData: (type: string) => data[type] ?? '' } });
    };
    // Themes and books look alike; what they are is written on the table.
    paste('number,text,from', [['26#1', 'The obstacle on the road helps us on this road.', 'Meditations'], ['26#2', 'Simplicity, simplicity, simplicity!', 'Walden']]);
    expect(field().value).toBe('26#1\nThe obstacle on the road helps us on this road.\nFrom: Meditations\n\n26#2\nSimplicity, simplicity, simplicity!\nFrom: Walden');
    expect(screen.getByRole('button', { name: 'Change 1 lesson' })).toBeInTheDocument();
    await act(async () => void screen.getByRole('button', { name: 'Clear the page' }).click());
    paste('number,text,themes,title', [['26#1', 'The obstacle on the road helps us on this road.', '', ''], ['26#2', 'Simplicity, simplicity, simplicity!', '', ''], ['26#3', 'Answer the message you have been avoiding.', '', 'Post']]);
    expect(field().value).toContain('26#3 Post\nAnswer the message you have been avoiding.');
    expect(field().value).not.toContain('\t');
  });

  it('a date in a cell that can’t be read is said on the card, and is still on the page', async () => {
    await writing('Date\tQuote\tAuthor\n31 Apr\tFestina lente.\tAugustus\n12 Mar\tKnow thyself.\tPausanias');
    expect(field().value).toContain('// “31 Apr” is not a date');
    expect(await within(card('Festina lente.')).findByText(/“31 Apr” is not a date/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '1 to check' }).length).toBeGreaterThan(0);
  });

  it('the arrows beside the page leave the year alone while something is written on it', async () => {
    const { user, desk, saved } = await writing('Festina lente.\n\nKnow thyself.');
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    await desk('Write');
    // A page on which nothing is unfinished has nothing of its own to take back.
    expect(arrow()).toBeEnabled();
    await user.type(field(), 'New words');
    expect(arrow()).toHaveAttribute('title', 'Undo: Typing');
    expect(saved()!.lessons).toHaveLength(5);
    expect(saved()!.draft!.text).toBe('// = 26#1 … 26#5\n\n26#6\nNew words');
    await user.click(arrow());
    expect(field().value.endsWith('26#6\n')).toBe(true);
    expect(saved()!.lessons).toHaveLength(5);
  });

  it('Ctrl+Z beside the field, on a card or nowhere, goes back on the page', async () => {
    const { user, desk, saved } = await writing('Festina lente.\n\nKnow thyself.');
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    await desk('Write');
    await user.clear(field());
    await user.paste('One thing.\n\nAnother thing.');
    await user.click(within(card('Another thing.')).getByRole('button', { name: 'Leave out' }));
    await user.keyboard('{Control>}z{/Control}');
    expect(within(card('Another thing.')).getByRole('button', { name: 'Leave out' })).toBeInTheDocument();
    act(() => (document.activeElement as HTMLElement).blur());
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe('');
    await user.keyboard('{Control>}y{/Control}');
    // With the Arabic layout on, the same key writes another letter.
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.keyDown(document.body, { key: 'ئ', code: 'KeyZ', ctrlKey: true });
    expect(field().value).toBe('');
    fireEvent.keyDown(document.body, { key: '~', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(saved()!.lessons).toHaveLength(5);
    expect(field().value).toBe('One thing.\n\nAnother thing.');
    // What was done to the page is taken back from there as well.
    await user.click(screen.getByRole('button', { name: 'Tidy the page' }));
    expect(field().value).toBe('26#6\nOne thing.\n\n26#7\nAnother thing.');
    await user.keyboard('{Control>}z{/Control}');
    expect(field().value).toBe('One thing.\n\nAnother thing.');
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(field().value).toBe('26#6\nOne thing.\n\n26#7\nAnother thing.');
  });

  it('a tidy page says that it is one', async () => {
    const { user } = await writing('26#4\nFestina lente.');
    await user.click(screen.getByRole('button', { name: 'Tidy the page' }));
    expect(within(message()).getByText('The page is tidy already.')).toBeInTheDocument();
  });

  it('going on writing sends the message of the last step away', async () => {
    const { user } = await writing('1. Festina lente.\n2. Know thyself.');
    await user.click(screen.getByRole('button', { name: 'Tidy the page' }));
    expect(within(message()).getByText('Page tidied.')).toBeInTheDocument();
    await user.type(field(), ' More.');
    expect(within(message()).queryByText('Page tidied.')).toBeNull();
  });
});

describe('Edit as text', () => {
  const select = async (user: Awaited<ReturnType<typeof writing>>['user'], ...numbers: string[]) => {
    for (const n of numbers) await user.click(screen.getByRole('checkbox', { name: `Select ${n}` }));
    await user.click(within(screen.getByRole('toolbar', { name: 'Selected lessons' })).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit as text' }));
  };

  it('is a step, and brings back a lesson that was taken off the page', async () => {
    const { user, desk } = openApp(yearOf(YEAR));
    await desk('Table');
    await select(user, '26#1', '26#3');
    const both = field().value;
    expect(both).toContain('26#1\n');
    expect(within(message()).getByText('2 lessons put on the page.')).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: both.split('\n\n')[0] } });
    expect(await screen.findByText(/26#3 is no longer on the page/)).toBeInTheDocument();
    await desk('Table');
    await select(user, '26#3');
    expect(field().value).toBe(both);
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    expect(field().value).toBe(both.split('\n\n')[0]);
  });

  it('a lesson changed on another device meanwhile is shown as it is there, and not ticked', async () => {
    const { sn, user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await select(user, '26#3');
    const there = saved()!;
    sn.openNote(serializeMarkdown({ ...there, lessons: there.lessons.map((l) => (l.number === '26#3' ? { ...l, body: `${l.body} Kindly.` } : l)) }));
    // Untouched, the page asks for nothing.
    expect(await screen.findByRole('button', { name: 'Nothing to add' })).toBeDisabled();
    expect(screen.getByText(/1 lesson is already in the book/)).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: field().value.replace('message', 'letter') } });
    expect(await screen.findByText('The book has changed since')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Text/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Nothing to add' })).toBeDisabled();
    expect(saved()!.lessons[2].body).toBe('Answer the message you have been avoiding. Kindly.');
  });

  it('a lesson deleted on another device meanwhile does not come back by itself', async () => {
    const { sn, user, desk, saved } = openApp(yearOf(YEAR));
    await desk('Table');
    await select(user, '26#2', '26#3');
    const there = saved()!;
    sn.openNote(serializeMarkdown({ ...there, lessons: there.lessons.filter((l) => l.number !== '26#3') }));
    expect(await screen.findByText('deleted from the book')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nothing to add' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Take it' }));
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    expect(lessons(saved())).toEqual(lessons(yearOf(YEAR)));
  });

  it('in a locked note he is told so, and stays on the Table', async () => {
    const app = openApp(yearOf(YEAR), { locked: true });
    await app.desk('Table');
    await select(app.user, '26#3');
    expect(within(message()).getByText(/locked/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Your page')).toBeNull();
    expect(app.sn.saves()).toHaveLength(0);
  });

  it('remembers what was brought while he looks at another view', async () => {
    const { user, desk, saved, sn } = openApp(yearOf(YEAR));
    await desk('Table');
    await select(user, '26#3');
    await user.click(screen.getByRole('button', { name: 'Book' }));
    const there = saved()!;
    sn.openNote(serializeMarkdown({ ...there, lessons: there.lessons.map((l) => (l.number === '26#3' ? { ...l, reflection: 'From the phone.' } : l)) }));
    await desk('Write');
    fireEvent.change(field(), { target: { value: field().value.replace('message', 'letter') } });
    await user.click(await screen.findByRole('button', { name: 'Change 1 lesson' }));
    expect(saved()!.lessons[2]).toMatchObject({ body: 'Answer the letter you have been avoiding.', reflection: 'From the phone.' });
  });
});

describe('on a phone nothing goes in before it was seen', () => {
  it('the button beside the page leads to Check, and adding happens there', async () => {
    onPhone();
    const { user, saved } = await writing();
    await user.type(field(), '26#1\nThe obstacle on the road helps us.\n— Aurelius\n\n26#4\nHe who has a why can bear any how.');
    expect(screen.queryByRole('button', { name: /^(Add|Change)/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Check 2 lessons' }));
    expect(lessons(saved())).toEqual(lessons(yearOf(YEAR)));
    expect(screen.getByText(/Is Aurelius the same as Marcus Aurelius\?/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to the page' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add 1 lesson' }));
    expect(saved()!.lessons).toHaveLength(4);
    expect(people(saved())).toEqual(['Marcus Aurelius', 'Henry David Thoreau']);
  });

  it('he stays on Check when the phone is turned, and begins on the page when he comes back to it', async () => {
    const turn = onPhone();
    const { user } = await writing('One thing.\n\nAnother thing.');
    // A list that is pasted leads to Check by itself.
    await screen.findByRole('button', { name: 'Back to the page' });
    await user.click(within(card('Another thing.')).getByRole('button', { name: 'Leave out' }));
    turn();
    expect(field()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
    turn();
    expect(screen.queryByLabelText('Your page')).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to the page' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close the page' }));
    await user.click(screen.getByRole('tab', { name: /Write/ }));
    expect(screen.getByRole('button', { name: 'Check 2 lessons' })).toBeInTheDocument();
  });

  it('neither with Ctrl+Enter on a keyboard', async () => {
    onPhone();
    const { user, saved } = await writing('Just one more.');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(saved()!.lessons).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
  });

  it('the arrow there takes back Clear, and is not shown for what was done elsewhere', async () => {
    onPhone();
    const { user, desk } = openApp(yearOf(YEAR));
    await desk('Table');
    await user.click(screen.getAllByRole('button', { name: 'Star' })[1]);
    await user.click(screen.getByRole('tab', { name: /Write/ }));
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    await user.clear(field());
    await user.paste('Just one more.');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await user.click(screen.getByRole('button', { name: 'Undo: Clear the page' }));
    expect(field().value).toBe('Just one more.');
    await user.click(screen.getByRole('button', { name: 'Undo: Typing' }));
    expect(field().value).toBe('');
    await user.click(screen.getByRole('button', { name: 'Redo: Typing' }));
    expect(field().value).toBe('Just one more.');
  });
});

describe('what he decides stays with the lesson', () => {
  const LIST = '26#4\nKeep this one for the book.\n\n26#5\nThis one is private, leave it out.\n\n26#3\nAnswer the message you have been avoiding.\n— Seneca\nThemes: work';

  it('through a look at the Table and the Book, a corrected word, and the next time the note is opened', async () => {
    const { user, desk, saved } = await writing(LIST);
    await user.click(within(card(/private/)).getByRole('button', { name: 'Leave out' }));
    await user.click(screen.getByRole('checkbox', { name: /Who/ }));
    const said = () => screen.findByRole('button', { name: 'Add 1 and change 1' });
    await said();
    await desk('Table');
    await desk('Write');
    await said();
    await user.click(screen.getByRole('button', { name: 'Book' }));
    await desk('Write');
    await said();
    fireEvent.change(field(), { target: { value: field().value.replace('is private', 'is very private') } });
    await said();
    expect(within(card(/very private/)).getByRole('button', { name: 'Take it' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Who/ })).not.toBeChecked();
    const kept = saved()!;
    document.body.innerHTML = '';
    const again = openApp(kept);
    await again.desk('Write');
    await user.click(await said());
    expect(lessons(again.saved())).toEqual([...lessons(yearOf(YEAR))!, '26#4 Keep this one for the book.']);
    expect(again.saved()!.lessons[2]).toMatchObject({ sourceIds: [], themeIds: [expect.any(String)] });
  });

  it('when all of the page is deleted and taken back, but not in another note', async () => {
    const { user, saved, sn, desk } = await writing(LIST);
    await user.click(within(card(/private/)).getByRole('button', { name: 'Leave out' }));
    const [text, kept] = [field().value, serializeMarkdown(saved()!)];
    fireEvent.change(field(), { target: { value: '' } });
    expect(saved()!.draft).toBeUndefined();
    fireEvent.change(field(), { target: { value: text } });
    expect(await screen.findByRole('button', { name: 'Add 1 and change 1' })).toBeInTheDocument();
    expect(within(card(/private/)).getByRole('button', { name: 'Take it' })).toBeInTheDocument();
    // Cut here, pasted there: there it is a page like any other.
    fireEvent.change(field(), { target: { value: '' } });
    act(() => sn.openNote(kept.replace(/\n@draft:[\s\S]*?\n---/, '\n---').replace(/^@choices.*\n/m, ''), { uuid: 'note-2' }));
    await desk('Write');
    fireEvent.change(field(), { target: { value: text } });
    expect(await screen.findByRole('button', { name: 'Add 2 and change 1' })).toBeInTheDocument();
  });

  it('a lesson that was left out stays on the page with its name, book and themes; Undo gives all of it back', async () => {
    const text = 'Sure! Two from Walden:\n\nFrom: Walden\nWho: Henry David Thoreau\n\nThings do not change; we change.\n\nTo affect the quality of the day, that is the highest of arts.';
    const { user, desk, saved } = await writing(text.slice(text.indexOf('From')));
    await user.click(within(card(/To affect/)).getByRole('button', { name: 'Leave out' }));
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    expect(within(message()).getByText('1 lesson added. 1 lesson left on the page.')).toBeInTheDocument();
    expect(saved()!.draft?.text).toBe('#\nTo affect the quality of the day, that is the highest of arts.\n— Henry David Thoreau\nFrom: Walden');
    expect(Object.values(saved()!.draft!.choices!.as!)).toEqual(['skip']);
    await user.click(within(message()).getByRole('button', { name: 'Undo' }));
    await desk('Write');
    expect(field().value).toBe(text.slice(text.indexOf('From')));
    expect(await screen.findByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
    expect(screen.getByText('left out')).toBeInTheDocument();
  });

  it('the words around a list go with it, and the message says so', async () => {
    const { user, desk, saved } = await writing('Sure! Here are two quotes:\n\n1. **Seneca**: "While we are postponing, life speeds by."\n2. **Epictetus**: "No great thing is created suddenly."\n\nWould you like more?');
    expect(screen.getByText('Not part of any lesson')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    expect(within(message()).getByText('2 lessons added. 2 lines that belonged to no lesson are gone.')).toBeInTheDocument();
    expect(saved()!.draft).toBeUndefined();
    await desk('Write');
    expect(field().value).not.toContain('Would you like more?');
  });
});

describe('while he writes and decides quickly', () => {
  it('the cursor is on the page after Clear and after an example: no letter opens a window', async () => {
    const { user } = await writing('One thing.');
    await user.click(screen.getByRole('button', { name: 'Clear the page' }));
    await waitFor(() => expect(field()).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'A list with numbers' }));
    await waitFor(() => expect(field()).toHaveFocus());
    await user.keyboard('e');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('headings of a copied document stand on the page as headings', async () => {
    const { user } = await writing();
    await user.click(field());
    const data = { 'text/plain': 'Lessons\nCourage\nFortune favors the bold.\n— Virgil', 'text/html': '<h1>Lessons</h1><h2><span>Courage</span></h2><p>Fortune favors the bold.</p><p>— Virgil</p>' };
    fireEvent.paste(field(), { clipboardData: { getData: (type: keyof typeof data) => data[type] ?? '' } });
    expect(field().value).toBe('# Lessons\n## Courage\nFortune favors the bold.\n— Virgil');
  });

  it('the cursor stays where he is typing when another device writes on the same page', async () => {
    const { user, store, sn } = await writing('Bread is a slow teacher.');
    await waitFor(() => expect(sn.saves()).not.toHaveLength(0));
    await user.type(field(), ' And a kind');
    const there = parseMarkdown(sn.saves().at(-1)!.text);
    act(() => sn.openNote(serializeMarkdown({ ...there, draft: { text: 'Bread is a slow teacher.\n\nSalt remembers the sea.' } })));
    expect(store.getSnapshot().draft?.text).toBe('Bread is a slow teacher. And a kind\n\nSalt remembers the sea.');
    await user.keyboard(' one.');
    expect(field().value).toBe('Bread is a slow teacher. And a kind one.\n\nSalt remembers the sea.');
  });

  it('two decisions at once are both kept', async () => {
    await writing('One thing.\n\nAnother thing.\n\nA third thing.');
    act(() => {
      within(card('One thing.')).getByRole('button', { name: 'Leave out' }).click();
      within(card('Another thing.')).getByRole('button', { name: 'Leave out' }).click();
    });
    expect(screen.getByRole('button', { name: 'Add 1 lesson' })).toBeInTheDocument();
  });

  it('a long page is read when he pauses, and the button takes what stands there at that moment', async () => {
    const long = Array.from({ length: 24 }, (_, i) => `26#${i + 10}\n${`The hour number ${i} of patience, `.repeat(9)}and so on.`).join('\n\n');
    const { user, saved } = await writing(long);
    expect(screen.getByRole('button', { name: 'Add 24 lessons' })).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: `${long}\n\n26#50\nOne more.` } });
    expect(screen.getByRole('button', { name: 'Add 24 lessons' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Add 25 lessons' }, { timeout: 20_000 })).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: `${long}\n\n26#50\nOne more.\n\n26#51\nAnd another.` } });
    await user.click(screen.getByRole('button', { name: /^Add 2/ }));
    expect(saved()!.lessons).toHaveLength(3 + 26);
  });
});

describe('numbers of another year, in an empty note', () => {
  const MIXED = '10#1\nBe kind first.\n\n11#1\nSay less.\n\n11#2\nWalk more.';
  const heads = () => [...document.querySelectorAll('.cp-item-head')].map((h) => h.textContent!.replace('Leave out', ''));
  const tick = (name: string) => screen.getByRole('checkbox', { name });

  it('are said before they change, and stay with a tick', async () => {
    const { user, saved } = await writing(MIXED, createEmptyYear(2026));
    const told = screen.getByText(/^3 lessons have numbers of other years, and this book is 2026\. They get the next free numbers\./);
    expect(heads()).toEqual(['26#1was 10#1new', '26#2was 11#1new', '26#3was 11#2new']);
    // What there is to check is this line.
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    await user.click(screen.getAllByRole('button', { name: '1 to check' })[0]);
    expect(scrolled.mock.contexts.at(-1)).toBe(told);
    scrolled.mockRestore();
    await user.click(tick('Keep their numbers as they are'));
    expect(heads()).toEqual(['10#1new', '11#1new', '11#2new']);
    expect(screen.queryByText(/They get the next free numbers/)).toBeNull();
    expect(screen.queryByRole('button', { name: /to check/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add 3 lessons' }));
    expect(lessons(saved())).toEqual(['10#1 Be kind first.', '11#1 Say less.', '11#2 Walk more.']);
  });

  it('under the heading of a list, and when he does not take its year', async () => {
    const { user } = await writing(`2011|CODE\n\n${MIXED}`, createEmptyYear(2026));
    expect(screen.getByText(/^10#1 is a number of another year, and this book is 2011\. The lesson gets the next free number\./)).toBeInTheDocument();
    expect(tick('Keep its number as it is')).not.toBeChecked();
    expect(heads()).toEqual(['11#3was 10#1new', '11#1new', '11#2new']);
    await user.click(tick('These are from 2011. Make this the book of 2011 · CODE.'));
    expect(heads()).toEqual(['26#1was 10#1new', '26#2was 11#1new', '26#3was 11#2new']);
    expect(screen.queryByText(/is a number of another year/)).toBeNull();
    await user.click(tick('Keep their numbers as they are'));
    expect(heads()).toEqual(['10#1new', '11#1new', '11#2new']);
  });
});

describe('the cards', () => {
  it('of a pasted list are looked through from the first; the one he writes in comes into sight', async () => {
    const { user } = await writing('One thing.\n\nAnother thing.');
    expect(document.querySelectorAll('.cp-item')).toHaveLength(2);
    // The caret stands at the end of what was pasted.
    expect(document.querySelector('.cp-item.current')).toBeNull();
    await user.keyboard(' More');
    await waitFor(() => expect(card('Another thing. More')).toHaveClass('current'));
  });

  it('"Add as new" shows the lesson with its own number and text', async () => {
    const { user, saved } = await writing('Answer the message you have been avoiding all week.\nThemes: work\n\nA wholly different thought about bread.');
    const first = () => card(/all week/);
    await user.click(within(first()).getByRole('checkbox', { name: /Themes/ }));
    await user.click(within(first()).getByRole('button', { name: 'Add as new' }));
    await screen.findByRole('button', { name: 'Add 2 lessons' });
    expect(within(first()).getByText('Answer the message you have been avoiding all week.')).toBeInTheDocument();
    expect(within(first()).getByTitle('Go to it on the page')).toHaveTextContent('26#4');
    expect(within(first()).queryByRole('checkbox')).toBeNull();
    expect(within(card(/bread/)).getByTitle('Go to it on the page')).toHaveTextContent('26#5');
    expect(within(first()).getByRole('button', { name: 'Change 26#3 instead' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add 2 lessons' }));
    expect(lessons(saved())!.slice(-2)).toEqual(['26#4 Answer the message you have been avoiding all week.', '26#5 A wholly different thought about bread.']);
    expect(saved()!.lessons[3].themeIds).toEqual([]);
  });

  it('a number with only a theme can’t be added as a lesson of its own', () => {
    const y = yearOf(YEAR);
    const read = { number: '26#3', body: '', themes: ['work'], emptied: [], guessed: [], checks: [], lines: [0, 1] as [number, number] };
    const plan = planReading({ lessons: [read], leftOut: [], split: 'numbers' }, '26#3\nThemes: work', y);
    const nothing = () => {};
    render(<Understood data={y} plan={plan} choices={NO_CHOICES} checks={[]} looking={null} line={0} onChoose={nothing} onGoTo={nothing} onGoToItem={nothing} onTidy={nothing} onCheck={nothing} />);
    expect(screen.getByRole('checkbox', { name: /Themes/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Leave out' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add as new' })).toBeNull();
  });

  it('say all that will be saved, also what the Book doesn’t print', async () => {
    await writing('26#4\n“One.” /\n“Two.”\n— Seneca / Augustus\nAlso: Epictetus\nSee also: 26#2, 25#11\nShareable: yes');
    expect(within(card('“One.”')).getByText('See also 26#2, 25#11 · Shareable')).toBeInTheDocument();
    expect(within(card('“One.”')).getByText('Epictetus')).toBeInTheDocument();
  });

  it('a sentence much like one in the book is new, and can be made that one', async () => {
    const { user, saved } = await writing('Answer the letter you have been avoiding.');
    await user.click(within(card(/letter/)).getByRole('button', { name: 'Change that one instead' }));
    await user.click(await screen.findByRole('button', { name: 'Change 1 lesson' }));
    expect(lessons(saved())!.at(-1)).toBe('26#3 Answer the letter you have been avoiding.');
  });

  it('names in doubt stand beside the button; answered, the change is gone and can come back', async () => {
    const { user, saved } = await writing('26#2\nSimplicity, simplicity, simplicity!\n— Thoreau');
    const foot = () => document.querySelector<HTMLElement>('.cp-write-foot')!;
    expect(within(foot()).getByRole('button', { name: '1 name to check' })).toBeInTheDocument();
    expect(within(foot()).getByRole('button', { name: 'Nothing to add' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Yes, the same' }));
    await waitFor(() => expect(within(foot()).queryByRole('button', { name: /to check/ })).toBeNull());
    expect(screen.getByText(/1 lesson is already in the book/)).toBeInTheDocument();
    expect(screen.getByText(/Thoreau is Henry David Thoreau\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'No, someone else' }));
    await user.click(await within(foot()).findByRole('button', { name: 'Change 1 lesson' }));
    expect(people(saved())).toContain('Thoreau');
  });

  it('two new spellings on one page are asked about', async () => {
    const { user, saved } = await writing('“I am what I choose to become.” — Carl Jung\n\n“Until you make the unconscious conscious.” — C. G. Jung');
    expect(screen.getByText(/Is C. G. Jung the same as Carl Jung\?/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, the same' }));
    await user.click(await screen.findByRole('button', { name: 'Add 2 lessons' }));
    expect(people(saved())).toEqual(['Marcus Aurelius', 'Henry David Thoreau', 'Carl Jung']);
  });

  it('the same lesson twice is taken once', async () => {
    const { user, saved } = await writing('Bring an umbrella.\n\nBring an umbrella.');
    expect(screen.getByText('twice on the page')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Add 1 lesson' }));
    expect(saved()!.lessons).toHaveLength(4);
    expect(saved()!.draft).toBeUndefined();
  });

  it('a saved year in an empty book comes along whole, and says so', async () => {
    const y = { ...yearOf(YEAR), theme: 'PATH', summary: 'A year of walking.' };
    y.sources = y.sources.map((s) => (s.name === 'Marcus Aurelius' ? { ...s, role: 'emperor', notes: 'Read him in the morning.' } : s));
    const { user, saved } = await writing(serializeMarkdown(y), { ...yearOf('One.'), lessons: [], sources: [], themes: [], references: [] });
    expect(screen.getByText(/A saved year. Its letter, its theme/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tidy the page' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Add 3 lessons' }));
    expect(saved()).toMatchObject({ theme: 'PATH', summary: 'A year of walking.' });
    expect(saved()!.sources[0]).toMatchObject({ name: 'Marcus Aurelius', role: 'emperor', notes: 'Read him in the morning.' });
  });

  it('in a locked note nothing can be decided', async () => {
    const note = serializeMarkdown({ ...yearOf(YEAR), draft: { text: 'Just one more.' } });
    const app = openApp(note, { locked: true });
    await app.desk('Write');
    await app.user.click(screen.getByRole('button', { name: 'Leave out' }));
    act(() => app.store.flush());
    expect(app.sn.saves()).toHaveLength(0);
    expect(within(message()).getByText(/locked/)).toBeInTheDocument();
  });
});
