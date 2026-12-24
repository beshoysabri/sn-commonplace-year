import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewLesson, createSampleYear } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { changePage } from './page';
import { previewOf, YearStore } from './store';
import { FakeStandardNotes } from '../test/fakeStandardNotes';
import type { CommonplaceYear, Draft, Lesson } from '../types/commonplace';
import * as old from '../test/markdown-0.1.11';

const NOTE = serializeMarkdown(createSampleYear(2023));
const star = (number: string) => (y: CommonplaceYear) => ({
  ...y,
  lessons: y.lessons.map((l) => (l.number === number ? { ...l, important: !l.important } : l)),
});
const add = (number: string, body: string) => (y: CommonplaceYear) => ({
  ...y,
  lessons: [...y.lessons, createNewLesson(number, { body })],
});
const lesson = (y: CommonplaceYear, number: string) => y.lessons.find((l) => l.number === number)!;

describe('YearStore inside Standard Notes', () => {
  let sn: FakeStandardNotes;
  let store: YearStore;

  beforeEach(() => {
    vi.useFakeTimers();
    sn = new FakeStandardNotes();
    store = new YearStore(sn.bridge);
  });
  afterEach(() => {
    store.dispose();
    sn.dispose();
    vi.useRealTimers();
  });

  const open = (text = NOTE, options = {}) => {
    sn.register();
    sn.openNote(text, options);
  };

  it('opens a year and saves nothing', () => {
    expect(store.getSnapshot().kind).toBe('loading');
    open();
    vi.advanceTimersByTime(5000);
    expect(store.getSnapshot()).toMatchObject({ kind: 'year', locked: false, undo: null });
    expect(store.getSnapshot().data.lessons).toHaveLength(5);
    expect(sn.saves()).toEqual([]);
  });

  it('saves a change at once, with a line for the notes list', () => {
    open();
    store.change('Star', star('23#1'));
    expect(sn.saves()).toHaveLength(1);
    expect(lesson(parseMarkdown(sn.saves()[0].text), '23#1').important).toBe(true);
    expect(sn.saves()[0].preview).toMatch(/^5 lessons · A year spent learning/);
  });

  it('typing in one window is one step to undo', () => {
    open();
    const type = (title: string) =>
      store.change('Edit 23#1', (y) => ({ ...y, lessons: y.lessons.map((l) => (l.number === '23#1' ? { ...l, title } : l)) }), { key: 'window-1' });
    type('B');
    type('Be');
    expect(lesson(parseMarkdown(sn.saves().at(-1)!.text), '23#1').title).toBe('Be');
    store.undo();
    expect(lesson(store.getSnapshot().data, '23#1').title).toBeUndefined();
    expect(store.getSnapshot().undo).toBeNull();
  });

  it('saves every so often who types on the page without a pause', () => {
    open();
    for (let i = 1; i <= 50; i++) {
      store.setDraft({ text: 'a'.repeat(i) });
      vi.advanceTimersByTime(100);
    }
    const kept = () => sn.saves().map((s) => parseMarkdown(s.text).draft!.text.length);
    expect(kept()).toEqual([20, 40]);
    vi.advanceTimersByTime(300);
    expect(kept()).toEqual([20, 40, 50]);
  });

  it('never writes an edit made before the note arrived over the note', () => {
    sn.register();
    store.change('Typed too early', add('26#1', 'Lost?'));
    vi.advanceTimersByTime(1000);
    sn.openNote(NOTE);
    vi.advanceTimersByTime(1000);
    expect(sn.saves()).toEqual([]);
    expect(store.getSnapshot().data.lessons).toHaveLength(5);
  });

  it('never writes one note’s text into another', () => {
    open(NOTE, { uuid: 'note-a' });
    store.setDraft({ text: 'Typed a moment ago.' });
    sn.openNote(serializeMarkdown(createSampleYear(2024)), { uuid: 'note-b' });
    vi.advanceTimersByTime(1000);
    expect(sn.saves()).toEqual([]);
    expect(store.getSnapshot()).toMatchObject({ noteId: 'note-b', undo: null, draft: null });
    expect(store.getSnapshot().toast?.text).toMatch(/was not saved/);
  });

  it('refuses a change that was meant for another note', () => {
    open();
    expect(store.change('Star', star('23#1'), { note: 'note-0' })).toBe(false);
    expect(store.change('Star', star('23#1'), { note: 'note-1' })).toBe(true);
    expect(sn.saves()).toHaveLength(1);
  });

  describe('words that still wait in a window', () => {
    /** As a window does it: they are written a moment later, or when there is no later. */
    const wait = (title: string) => {
      let waits = true;
      return store.onLastCall(() => {
        if (waits) store.change('Edit 23#1', (y) => ({ ...y, lessons: y.lessons.map((l) => (l.number === '23#1' ? { ...l, title } : l)) }), { note: 'note-1' });
        waits = false;
      });
    };

    it('are saved when the editor loses the focus', () => {
      open();
      wait('Typed just now');
      window.dispatchEvent(new Event('blur'));
      expect(lesson(parseMarkdown(sn.saves()[0].text), '23#1').title).toBe('Typed just now');
    });

    it('never go into the note that is opened next; it is said that they are lost', () => {
      open();
      wait('Typed just now');
      sn.openNote(serializeMarkdown(createSampleYear(2022)), { uuid: 'note-2' });
      vi.advanceTimersByTime(5000);
      expect(sn.saves()).toEqual([]);
      expect(store.getSnapshot()).toMatchObject({ noteId: 'note-2', undo: null, toast: { text: 'The last change in the other note was not saved.' } });
    });

    it('are merged with what arrives from another device, and saved once', () => {
      open();
      wait('Typed just now');
      sn.openNote(serializeMarkdown({ ...star('23#1')(parseMarkdown(NOTE)), summary: 'Rewritten on the phone.' }));
      expect(sn.saves()).toEqual([]);
      vi.advanceTimersByTime(400);
      expect(sn.saves()).toHaveLength(1);
      const y = parseMarkdown(sn.saves()[0].text);
      expect(y.summary).toBe('Rewritten on the phone.');
      expect(lesson(y, '23#1')).toMatchObject({ title: 'Typed just now', important: !lesson(parseMarkdown(NOTE), '23#1').important });
    });

    it('are not asked for once the window is gone', () => {
      open();
      wait('Typed just now')();
      window.dispatchEvent(new Event('blur'));
      expect(sn.saves()).toEqual([]);
    });
  });

  it('sends a waiting save when the editor loses focus, before the next note opens', () => {
    open(NOTE, { uuid: 'note-a' });
    store.setDraft({ text: 'Typed a moment ago.' });
    window.dispatchEvent(new Event('blur'));
    expect(sn.saves()).toHaveLength(1);
    expect(sn.saves()[0].uuid).toBe('note-a');
  });

  it('shows a plain note’s text and never saves over it', () => {
    open('- 23#1 some old list');
    expect(store.getSnapshot()).toMatchObject({ kind: 'other', otherText: '- 23#1 some old list' });
    store.change('Anything', add('26#1', 'x'));
    vi.advanceTimersByTime(1000);
    expect(sn.saves()).toEqual([]);
  });

  it('starts a year from a plain note, keeping its text as a draft until something is changed', () => {
    open('- 23#1 some old list');
    store.start({ ...createSampleYear(2023), lessons: [] }, { text: '- 23#1 some old list' });
    vi.advanceTimersByTime(1000);
    expect(sn.saves()).toEqual([]);
    store.change('Add', add('23#1', 'x'));
    vi.advanceTimersByTime(1000);
    expect(parseMarkdown(sn.saves()[0].text).draft).toEqual({ text: '- 23#1 some old list' });
  });

  it('leaves a locked note alone and says why', () => {
    open(NOTE, { locked: true });
    expect(store.change('Star', star('23#1'))).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(sn.saves()).toEqual([]);
    expect(store.getSnapshot().toast?.text).toMatch(/locked/);
    expect(lesson(store.getSnapshot().data, '23#1').important).toBe(false);
  });

  it('undoes and redoes, and saves the result', () => {
    open();
    store.change('Star 23#1', star('23#1'), { toast: '1 lesson starred' });
    store.change('Add 23#6', add('23#6', 'New.'));
    expect(store.getSnapshot()).toMatchObject({ undo: 'Add 23#6', redo: null });
    store.undo();
    expect(store.getSnapshot()).toMatchObject({ undo: 'Star 23#1', redo: 'Add 23#6' });
    expect(store.getSnapshot().toast?.text).toBe('Undone: add 23#6');
    store.undo();
    expect(lesson(store.getSnapshot().data, '23#1').important).toBe(false);
    store.redo();
    store.redo();
    expect(store.getSnapshot().data.lessons).toHaveLength(6);
    vi.advanceTimersByTime(300);
    expect(parseMarkdown(sn.saves().at(-1)!.text).lessons).toHaveLength(6);
  });

  it('an update that changes nothing is not a step and not a save', () => {
    open();
    expect(store.change('Nothing', (y) => y)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot().undo).toBeNull();
    expect(sn.saves()).toEqual([]);
  });

  describe('a note with a damaged line', () => {
    it('opens whole, and the first change takes nothing away', () => {
      let bars = 0;
      open(NOTE.split('\n').filter((l) => l !== '---' || (bars += 1) !== 3).join('\n'));
      expect(store.getSnapshot()).toMatchObject({ kind: 'year', toast: null, draft: null });
      store.setDraft({ text: 'a' });
      vi.advanceTimersByTime(300);
      expect(parseMarkdown(sn.saves()[0].text).lessons).toHaveLength(5);
    });

    it('puts what has no place onto the page, says so, and saves nothing by itself', () => {
      open(`${NOTE}\n“Whoever is patient has great understanding.” Proverbs\n`);
      expect(store.getSnapshot().draft?.text).toBe('“Whoever is patient has great understanding.” Proverbs');
      expect(store.getSnapshot().toast?.text).toBe('One line of this note had no place in the year. Look on the Write page of the Desk.');
      expect(store.getSnapshot().data).not.toHaveProperty('homeless');
      vi.advanceTimersByTime(5000);
      expect(sn.saves()).toEqual([]);
      store.change('Star', star('23#1'));
      expect(parseMarkdown(sn.saves()[0].text).draft?.text).toBe('“Whoever is patient has great understanding.” Proverbs');
    });

    it('gives a lesson that lost its number the next free one', () => {
      open(NOTE.replace('@lesson: 23#4\n', ''));
      expect(store.getSnapshot().data.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#6', '23#5']);
    });
  });

  describe('when the note changes on another device', () => {
    const elsewhere = (update: (y: CommonplaceYear) => CommonplaceYear) =>
      sn.openNote(serializeMarkdown(update(parseMarkdown(NOTE))));

    it('shows the change and keeps every lesson’s identity', () => {
      open();
      const before = store.getSnapshot().data;
      elsewhere(add('23#6', 'From the phone.'));
      const after = store.getSnapshot().data;
      expect(after.lessons).toHaveLength(6);
      expect(after.lessons.slice(0, 5).map((l) => l.id)).toEqual(before.lessons.map((l) => l.id));
      vi.advanceTimersByTime(1000);
      expect(sn.saves()).toEqual([]);
    });

    it('keeps an unsaved change made here and saves both', () => {
      open();
      vi.spyOn(sn.bridge, 'save').mockReturnValueOnce(false);
      store.change('Star', star('23#1'));
      elsewhere(add('23#6', 'From the phone.'));
      vi.advanceTimersByTime(300);
      const saved = parseMarkdown(sn.saves().at(-1)!.text);
      expect(lesson(saved, '23#1').important).toBe(true);
      expect(lesson(saved, '23#6').body).toBe('From the phone.');
    });

    it('undo still works, and takes back only what was done here', () => {
      open();
      store.change('Delete 23#4', (y) => ({ ...y, lessons: y.lessons.filter((l) => l.number !== '23#4') }), { toast: 'Deleted' });
      sn.openNote(serializeMarkdown(add('23#6', 'From the phone.')(parseMarkdown(sn.saves()[0].text))));
      store.undo();
      const numbers = store.getSnapshot().data.lessons.map((l) => l.number);
      expect(numbers).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']);
      expect(parseMarkdown(sn.saves().at(-1)!.text).lessons.map((l) => l.number)).toEqual(numbers);
    });

    describe('and it crosses a save from here', () => {
      const patch = (number: string, change: Partial<Lesson>) => (y: CommonplaceYear) => ({ ...y, lessons: y.lessons.map((l) => (l.number === number ? { ...l, ...change, updatedAt: new Date().toISOString() } : l)) });
      const there = (text: string, number: string, change: Partial<Lesson>) => old.serializeMarkdown(patch(number, change)(old.parseMarkdown(text)));
      const saved = () => parseMarkdown(sn.saves().at(-1)!.text);

      it('both are in the note a moment later, as Standard Notes has only the save', () => {
        open();
        const phone = there(NOTE, '23#1', { title: 'From the phone' });
        store.change('Star', star('23#5'));
        sn.openNote(phone);
        vi.advanceTimersByTime(300);
        expect(sn.saves()).toHaveLength(2);
        expect(lesson(saved(), '23#1').title).toBe('From the phone');
        expect(lesson(saved(), '23#5').important).toBe(true);
      });

      it('what the old copy lost by it is not taken for something it has deleted', () => {
        open();
        store.change('Star', star('23#5'));
        const [first] = sn.saves();
        const title = there(first.text, '23#1', { title: 'From the phone' });
        store.change('Star', star('23#4'));
        const second = sn.saves()[1];
        sn.openNote(title);
        // It got the second save meanwhile, which has no title, and writes something else on that.
        sn.openNote(there(second.text, '23#1', { reflection: 'Also from the phone' }));
        expect(lesson(store.getSnapshot().data, '23#1')).toMatchObject({ title: 'From the phone', reflection: 'Also from the phone' });
        expect(store.getSnapshot().toast).toBeNull();
      });

      it('and the later of two titles from there stands', () => {
        open();
        store.change('Star', star('23#5'));
        sn.openNote(there(sn.saves()[0].text, '23#1', { title: 'One' }));
        vi.advanceTimersByTime(5000);
        store.change('Edit', patch('23#1', { body: 'Typed here.' }));
        sn.openNote(there(sn.saves().at(-1)!.text, '23#1', { title: 'Two' }));
        expect(lesson(store.getSnapshot().data, '23#1')).toMatchObject({ title: 'Two', body: 'Typed here.' });
      });
    });

    it('unfinished text: cleared there is cleared here, typed on both sides is kept', () => {
      const withDraft = (text?: string) => (y: CommonplaceYear) => (text ? { ...y, draft: { text } } : { ...y, draft: undefined });
      open(serializeMarkdown(withDraft('Twelve quotes.')(parseMarkdown(NOTE))));
      elsewhere(withDraft());
      expect(store.getSnapshot().draft).toBeNull();
      store.setDraft({ text: 'Typed here.' });
      elsewhere(withDraft('Typed there.'));
      expect(store.getSnapshot().draft?.text).toBe('Typed here.\n\nTyped there.');
    });

    it('what else belongs to the unfinished page goes field by field', () => {
      const page = (text: string, more = {}) => ({ text, loaded: ['23#1'], ...more }) as Draft;
      const there = (text: string) => elsewhere((y) => ({ ...y, draft: page(text) }));
      open(serializeMarkdown({ ...parseMarkdown(NOTE), draft: page('One.') }));
      // Decided here a moment ago, written on there.
      store.setDraft(page('One.', { choices: { as: { one: 'skip' } } }));
      there('One.\n\nTwo.');
      expect(store.getSnapshot().draft).toEqual(page('One.\n\nTwo.', { choices: { as: { one: 'skip' } } }));
      // The other way round, and with nothing decided: the page as it is there.
      vi.advanceTimersByTime(300);
      there('Three.');
      expect(store.getSnapshot().draft).toMatchObject({ text: 'Three.', loaded: ['23#1'] });
    });

    describe('and a copy of version 0.1 saves it there', () => {
      /** A star tapped on a device with the old copy, which had this text of the note. */
      const starredThere = (text: string) => old.serializeMarkdown(star('23#1')(old.parseMarkdown(text)));
      const page = { text: '23#6\n“Written on the train.”\n\n---\n— Kabir', loaded: ['23#2'], since: '2023-05-01T08:00:00.000Z' };

      beforeEach(() => {
        open();
        store.setDraft(page);
        vi.advanceTimersByTime(300);
      });
      const saved = () => sn.saves().at(-1)!.text;

      it('the unfinished page stays, and the star is there', () => {
        sn.openNote(starredThere(saved()));
        expect(store.getSnapshot().draft).toEqual(page);
        expect(lesson(store.getSnapshot().data, '23#1').important).toBe(true);
      });

      it('it stays also when that copy had never seen it, and goes into the note again', () => {
        const before = sn.saves().length;
        sn.openNote(starredThere(NOTE));
        expect(store.getSnapshot().draft).toEqual(page);
        vi.advanceTimersByTime(60_000);
        expect(sn.saves().length).toBe(before + 1);
        expect(parseMarkdown(saved())).toMatchObject({ draft: page });
        expect(lesson(parseMarkdown(saved()), '23#1').important).toBe(true);
      });

      it('what was typed since stays too', () => {
        const there = starredThere(saved());
        store.setDraft({ ...page, text: `${page.text}\nAnd one more line.` });
        sn.openNote(there);
        expect(store.getSnapshot().draft?.text).toBe(`${page.text}\nAnd one more line.`);
      });

      it('a device where the note was closed finds the page as well', () => {
        const there = starredThere(saved());
        sn.openNote(NOTE, { uuid: 'another' });
        sn.openNote(there);
        expect(store.getSnapshot().draft).toEqual(page);
      });

      it('a page that was added or cleared here does not come back', () => {
        store.setDraft(null);
        vi.advanceTimersByTime(300);
        sn.openNote(starredThere(saved()));
        expect(store.getSnapshot().draft).toBeNull();
      });
    });

    it('ignores the echo of a sync', () => {
      open();
      store.change('Star', star('23#1'));
      sn.openNote(NOTE, { metadataOnly: true });
      expect(lesson(store.getSnapshot().data, '23#1').important).toBe(true);
    });
  });

  it('the Undo button of a message takes back that change, not the last one', () => {
    open();
    store.change('Delete 23#4', (y) => ({ ...y, lessons: y.lessons.filter((l) => l.number !== '23#4') }), { toast: '1 lesson deleted' });
    const undo = store.getSnapshot().toast!.action!;
    store.change('Star 23#1', star('23#1'));
    undo.run();
    const { data } = store.getSnapshot();
    expect(data.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    expect(lesson(data, '23#1').important).toBe(true);
  });

  describe('the message about a change', () => {
    const toast = () => store.getSnapshot().toast;
    const press = () => toast()!.action!.run();
    const starred = () => store.getSnapshot().data.lessons.filter((l) => l.important).map((l) => l.number);

    it('goes when something else is changed, so its button never speaks of an older one', () => {
      open();
      store.change('Star 23#1', star('23#1'), { toast: '23#1 starred.' });
      expect(toast()).toMatchObject({ text: '23#1 starred.', action: { label: 'Undo' } });
      store.change('Star 23#5', star('23#5'));
      expect(toast()).toBeNull();
      store.undo();
      expect(toast()).toMatchObject({ text: 'Undone: star 23#5', action: { label: 'Redo' } });
      // A Redo would have nothing to do any more after this.
      store.change('Star off 23#2', star('23#2'));
      expect(toast()).toBeNull();
      expect(store.getSnapshot().redo).toBeNull();
    });

    it('its Redo and Undo take turns, and both say what they did', () => {
      open();
      store.change('Star 23#1', star('23#1'));
      store.undo();
      press();
      expect(toast()).toMatchObject({ text: 'Done again: star 23#1', action: { label: 'Undo' } });
      expect(starred()).toContain('23#1');
      press();
      expect(toast()).toMatchObject({ text: 'Undone: star 23#1', action: { label: 'Redo' } });
      expect(starred()).not.toContain('23#1');
    });

    it('an earlier change taken back leaves the later ones, and no step of its own', () => {
      open();
      store.change('Star 23#1', star('23#1'), { toast: '23#1 starred.' });
      const undo = toast()!.action!;
      store.change('Star 23#5', star('23#5'));
      undo.run();
      expect(starred()).toEqual(['23#2', '23#3', '23#4', '23#5']);
      expect(store.getSnapshot()).toMatchObject({ undo: 'Star 23#5', redo: 'Star 23#1' });
      store.undo();
      expect(toast()!.text).toBe('Undone: star 23#5');
      expect(starred()).toEqual(['23#2', '23#3', '23#4']);
      store.redo();
      store.redo();
      expect(starred()).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    });

    it('says that what was deleted is back', () => {
      open();
      const without = (...gone: string[]) => (y: CommonplaceYear) => ({ ...y, lessons: y.lessons.filter((l) => !gone.includes(l.number)) });
      store.change('Delete 23#4', without('23#4'), { toast: '23#4 deleted.' });
      press();
      expect(toast()!.text).toBe('23#4 is back.');
      store.change('Delete 2 lessons', without('23#4', '23#5'));
      store.undo();
      expect(toast()!.text).toBe('2 lessons are back.');
    });
  });

  describe('undoing a change when others were made since', () => {
    const toast = () => store.getSnapshot().toast;
    const now = () => store.getSnapshot().data;
    const without = (...gone: string[]) => (y: CommonplaceYear) => ({ ...y, lessons: y.lessons.filter((l) => !gone.includes(l.number)) });
    const patch = (number: string, change: Partial<Lesson>) => (y: CommonplaceYear) => ({ ...y, lessons: y.lessons.map((l) => (l.number === number ? { ...l, ...change } : l)) });

    it('the old order and the old numbers come back together', () => {
      open();
      const before = now().lessons.map((l) => [l.number, l.body]);
      store.change('Number in this order', (y) => ({ ...y, lessons: [...y.lessons].reverse().map((l, i) => ({ ...l, number: `23#${i + 1}` })) }), { toast: 'Numbered.' });
      const undo = toast()!.action!;
      store.change('Star', star('23#5'));
      undo.run();
      expect(now().lessons.map((l) => [l.number, l.body])).toEqual(before);
      expect(lesson(now(), '23#1').important).toBe(true);
    });

    it('a number that was given again: the lesson that comes back takes the next one, and it says so', () => {
      open();
      store.change('Delete 23#5', without('23#5'), { toast: '23#5 deleted.' });
      const undo = toast()!.action!;
      store.change('Add 23#5', add('23#5', 'A new last one.'));
      undo.run();
      expect(now().lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']);
      expect(lesson(now(), '23#6').body).toMatch(/When you're sad/);
      expect(toast()!.text).toBe('23#5 is back as 23#6.');
    });

    it('lessons that were added go, starred or not; one whose words were changed stays, and it says so', () => {
      open();
      store.setDraft({ text: 'Six.\n\nSeven.\n\nEight.' });
      store.change('Add 3 lessons', (y) => ['Six.', 'Seven.', 'Eight.'].reduce((z, body, i) => add(`23#${i + 6}`, body)(z), y), { draft: null, toast: '3 lessons added.' });
      const undo = toast()!.action!;
      store.change('Star', star('23#6'));
      store.change('Edit', patch('23#7', { body: 'Seven, corrected.' }));
      undo.run();
      expect(now().lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#7']);
      expect(toast()!.text).toBe('Undone: add 3 lessons. 23#7 was changed since, and stays.');
      expect(store.getSnapshot().draft?.text).toBe('Six.\n\nSeven.\n\nEight.');
    });
  });

  it('refuses a change that was meant for another note', () => {
    open(NOTE, { uuid: 'note-b' });
    expect(store.change('Star', star('23#1'), { note: 'note-a' })).toBe(false);
    expect(sn.saves()).toEqual([]);
    expect(store.change('Star', star('23#1'), { note: 'note-b' })).toBe(true);
  });

  it('undoing an Add gives the text back, together with what was typed since', () => {
    open();
    store.setDraft({ text: '24 quotes' });
    store.change('Add 1 lesson', add('23#6', 'New.'), { draft: null });
    expect(store.getSnapshot().draft).toBeNull();
    store.undo();
    expect(store.getSnapshot().draft).toEqual({ text: '24 quotes' });
    store.redo();
    expect(store.getSnapshot().draft).toBeNull();
  });

  describe('a step of the page', () => {
    const list = () => changePage(store, 'list', { text: '1. One.\n2. Two.' });
    const says = () => {
      const { undo, redo, draft } = store.getSnapshot();
      return [undo, redo, draft?.text ?? null];
    };

    it('is taken back while the page is as it has left it, and never out of the middle of what was typed since', () => {
      open();
      store.change('Star', star('23#1'));
      store.setDraft({ text: 'Mine.' });
      list();
      expect(says()).toEqual(['A list on the page', null, '1. One.\n2. Two.']);
      store.setDraft({ text: '1. One.\n2. Two.\n3. Three.' });
      expect(says()[0]).toBe('Star');
      store.setDraft({ text: '1. One.\n2. Two.' });
      store.undo();
      expect(says()).toEqual(['Star', 'A list on the page', 'Mine.']);
      store.setDraft({ text: 'Mine, and more.' });
      expect(says()[1]).toBeNull();
      store.redo();
      expect(says()[2]).toBe('Mine, and more.');
      store.setDraft({ text: 'Mine.' });
      store.redo();
      expect(says()).toEqual(['A list on the page', null, '1. One.\n2. Two.']);
    });

    it('is passed over by who takes back what he did in the Table', () => {
      open();
      store.change('Star', star('23#1'));
      list();
      store.setDraft({ text: '1. One.\n2. Two.\n3. Three.' });
      store.undo();
      expect(store.getSnapshot().data.lessons[0].important).toBe(createSampleYear(2023).lessons[0].important);
      expect(says()).toEqual([null, 'Star', '1. One.\n2. Two.\n3. Three.']);
    });

    it('a cleared page comes back beside the new one', () => {
      open();
      store.setDraft({ text: 'Mine.' });
      changePage(store, 'clear', null);
      store.setDraft({ text: 'Something new.' });
      expect(says()[0]).toBe('Clear the page');
      store.undo();
      expect(says()[2]).toContain('Mine.');
      expect(says()[2]).toContain('Something new.');
    });
  });

  it('says so when a change could not be saved, and tries again', () => {
    open();
    const save = vi.spyOn(sn.bridge, 'save').mockReturnValueOnce(false);
    store.change('Star', star('23#1'));
    expect(store.getSnapshot().unsaved).toBe(true);
    store.flush();
    expect(store.getSnapshot().unsaved).toBe(false);
    expect(save).toHaveBeenCalledTimes(2);
    expect(sn.saves()).toHaveLength(1);
  });

  it('keeps unfinished text in the note, and forgets it when cleared', () => {
    open();
    store.setDraft({ text: '"One."\n\n---\n@year: 1999\n  — Kabir' });
    vi.advanceTimersByTime(300);
    const saved = sn.saves()[0].text;
    expect(parseMarkdown(saved).draft).toEqual({ text: '"One."\n\n---\n@year: 1999\n  — Kabir' });
    expect(parseMarkdown(saved).lessons).toHaveLength(5);
    expect(store.getSnapshot().undo).toBeNull();
    store.setDraft(null);
    vi.advanceTimersByTime(300);
    expect(sn.saves()[1].text).not.toContain('@draft');
  });
});

describe('previewOf', () => {
  it('says how many lessons there are and how the year sounds', () => {
    const y = createSampleYear(2023);
    expect(previewOf({ ...y, summary: undefined })).toMatch(/^5 lessons · "When you're sad/);
    expect(previewOf({ ...y, lessons: [], summary: 'Quiet.' })).toBe('Quiet.');
    expect(previewOf(y).length).toBeLessThanOrEqual(90);
  });
});
