import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewLesson, createSampleYear } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { previewOf, YearStore } from './store';
import { FakeStandardNotes } from '../test/fakeStandardNotes';
import type { CommonplaceYear } from '../types/commonplace';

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

  it('saves a change once, 300 ms after the last one, with a line for the notes list', () => {
    open();
    store.change('Star', star('23#1'));
    vi.advanceTimersByTime(200);
    store.change('Star', star('23#5'));
    vi.advanceTimersByTime(299);
    expect(sn.saves()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(sn.saves()).toHaveLength(1);
    const saved = parseMarkdown(sn.saves()[0].text);
    expect(lesson(saved, '23#1').important).toBe(true);
    expect(lesson(saved, '23#5').important).toBe(true);
    expect(sn.saves()[0].preview).toMatch(/^5 lessons · A year spent learning/);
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
    store.change('Star', star('23#1'));
    sn.openNote(serializeMarkdown(createSampleYear(2024)), { uuid: 'note-b' });
    vi.advanceTimersByTime(1000);
    expect(sn.saves().filter((s) => s.uuid === 'note-b')).toEqual([]);
    expect(store.getSnapshot()).toMatchObject({ noteId: 'note-b', undo: null });
  });

  it('sends a waiting save when the editor loses focus, before the next note opens', () => {
    open(NOTE, { uuid: 'note-a' });
    store.change('Star', star('23#1'));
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
    store.start({ ...createSampleYear(2023), lessons: [] }, { mode: 'add', text: '- 23#1 some old list' });
    vi.advanceTimersByTime(1000);
    expect(sn.saves()).toEqual([]);
    store.change('Add', add('23#1', 'x'));
    vi.advanceTimersByTime(1000);
    expect(parseMarkdown(sn.saves()[0].text).draft).toEqual({ mode: 'add', text: '- 23#1 some old list' });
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
    expect(store.getSnapshot()).toMatchObject({ undo: 'Star 23#1', redo: 'Add 23#6', toast: null });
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
      store.change('Star', star('23#1'));
      elsewhere(add('23#6', 'From the phone.'));
      vi.advanceTimersByTime(300);
      const saved = parseMarkdown(sn.saves().at(-1)!.text);
      expect(lesson(saved, '23#1').important).toBe(true);
      expect(lesson(saved, '23#6').body).toBe('From the phone.');
    });

    it('starts undo afresh, so undo can’t take their change away', () => {
      open();
      store.change('Star', star('23#1'));
      vi.advanceTimersByTime(300);
      elsewhere(add('23#6', 'From the phone.'));
      expect(store.getSnapshot().undo).toBeNull();
    });

    it('ignores the echo of a sync', () => {
      open();
      store.change('Star', star('23#1'));
      sn.openNote(NOTE, { metadataOnly: true });
      expect(lesson(store.getSnapshot().data, '23#1').important).toBe(true);
    });
  });

  it('keeps unfinished text in the note, and forgets it when cleared', () => {
    open();
    store.setDraft({ mode: 'add', text: '"One."\n\n---\n@year: 1999\n  — Kabir' });
    vi.advanceTimersByTime(300);
    const saved = sn.saves()[0].text;
    expect(parseMarkdown(saved).draft).toEqual({ mode: 'add', text: '"One."\n\n---\n@year: 1999\n  — Kabir' });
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
