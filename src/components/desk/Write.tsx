import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { insertText, NARROW, placeIn, useMedia, useText } from '../../lib/hooks';
import { commandOf } from '../../lib/keys';
import { CloseIcon, RedoIcon, UndoIcon } from '../../lib/icons';
import { broughtTexts, changePage, choicesOf, insertApart, isClearing, isPageStep, leftAfterAdding, loadedOn, ON_THE_PAGE, sayAdded, tidyPage } from '../../lib/page';
import { applyPlan, lessonsOnPage, makePlan, NO_CHOICES, plural, sayApplied, sayChecks, sayTally, tally, toCheck, type Applied, type Check, type Choices, type Loaded, type Plan } from '../../lib/plan';
import { looksLikeCells, rowsFromHtml, rowsFromText } from '../../lib/reading/cells';
import { withHeadings } from '../../lib/reading/headings';
import { normalizeBreaks } from '../../lib/reading/text';
import type { YearStore } from '../../lib/store';
import { cellsToText } from '../../lib/table';
import { isOutOfOrder, listOn, loadedOnWhole, nextOnPage, numberBelow, planWhole, putBack, putList, restingPage, sayPut, tidyWhole, typedOn, waitsAt, wholeAfterAdding, withNext, withoutWaiting, type PutOn } from '../../lib/whole-page';
import type { CommonplaceYear, Draft } from '../../types/commonplace';
import { ErrorBoundary } from '../ErrorBoundary';
import { Understood, type Choose } from './Understood';

type Side = 'page' | 'read';

/** Turning the phone builds the page anew; he stays on the side he was on. */
const sides = new WeakMap<YearStore, Side>();
/** The page as it was before he deleted all of it: with Ctrl+Z, or pasted back into the same note, it is that page again. */
const emptied = new WeakMap<YearStore, { noteId: string | null; draft: Draft }>();
/** Where he was on the page, for when he comes back to it. */
const places = new WeakMap<YearStore, { noteId: string | null; text: string; at: number; top: number }>();

interface WriteProps {
  store: YearStore;
  data: CommonplaceYear;
  draft: Draft | null;
  locked: boolean;
  /** The line of the page to begin at: the first lesson that was just brought in. */
  startAt: number | null;
  /** He has emptied the page himself: it does not show the year again before he asks for it. */
  bare: boolean;
  /** Brings all lessons onto a page that has only some. */
  onAll?: () => void;
  /** Shows in the Table what came from the page into the book as it was then. */
  onShow: (applied: Applied, before: CommonplaceYear) => void;
  onClose: () => void;
}

/**
 * One page for writing, pasting and editing lessons as text, and beside it
 * what it means for the year. It shows the whole year, and below the last
 * lesson he writes on. Once he has changed something the page is kept in the
 * note until that is in the book, and so is what was decided about it.
 */
export function Write({ store, data, draft, locked, startAt, bare, onAll, onShow, onClose }: WriteProps) {
  const narrow = useMedia(NARROW);
  const touch = useMedia('(pointer: coarse)');
  const page = useRef<HTMLTextAreaElement>(null);
  const pasted = useRef(0);
  const rest = useMemo(() => restingPage(data, locked), [data, locked]);
  const kept = draft?.text ?? (bare ? '' : rest);
  const { turns, field, caret, onPage, toast } = store.getSnapshot();
  const [text, setText] = useState(kept);
  const [pushed, setPushed] = useState(kept);
  const [turned, setTurned] = useState(turns);
  const [letters] = useState(newLetters);
  const [side, setSideNow] = useState<Side>(() => (startAt !== null ? 'page' : (sides.get(store) ?? 'page')));
  const setSide = (next: Side) => {
    sides.set(store, next);
    setSideNow(next);
  };
  const [line, setLine] = useState(startAt ?? 0);
  /** What was pasted is looked through from its beginning, though the caret stands at its end. */
  const justPasted = useRef(false);
  const [looking, setLooking] = useState<{ check: Check; turn: number } | null>(null);

  // Undo, another device, or a change in the book: the page is another one.
  if (turns !== turned) {
    setTurned(turns);
    setPushed(kept);
    setText(field ?? kept);
  } else if (kept !== pushed && !(kept === '' && !text.trim())) {
    setPushed(kept);
    setText(kept);
  }

  // A message that he has answered is gone, and with it the button he pressed. His next letter belongs on the page.
  const said = toast?.id;
  useEffect(() => {
    const isFree = (!document.activeElement || document.activeElement === document.body) && window.getSelection()?.isCollapsed !== false;
    if (!touch && isFree && !document.querySelector('[aria-modal="true"]')) page.current?.focus({ preventScroll: true });
  }, [said, touch]);
  // When he comes back to it, the page shows the year.
  useEffect(() => () => store.leavePage(), [store]);

  /**
   * What is to be done as soon as the page says something else, such as putting the caret
   * behind a list. It must not wait for the next frame: he may have typed on by then.
   */
  const waiting = useRef<Array<() => void>>([]);
  const onceShown = (does: () => void) => void waiting.current.push(does);

  /** The unfinished page before this comes onto it: the one there is, or none, which is the whole year; on an emptied page only this. */
  const pageBefore = (clean: string): Draft | null => {
    const { noteId, draft: now } = store.getSnapshot();
    const last = emptied.get(store);
    const back = last && last.noteId === noteId && last.draft.text === clean ? last.draft : null;
    return now ?? back ?? (bare ? { text: '' } : null);
  };
  /** Where he was on the page before it said something else. */
  const caretWas = useRef<number | undefined>(undefined);
  /** `run` names the letters that belong together: Undo takes them back together. */
  const type = (value: string, run: string, at = page.current?.selectionEnd) => {
    const clean = normalizeBreaks(value);
    const { toast, undo, noteId, draft: now } = store.getSnapshot();
    // "Page tidied. Undo" speaks of the page as it was before he went on writing.
    if (toast && isPageStep(undo) && !isClearing(undo)) store.dismissToast(toast.id);
    // He writes on after a paste: he is not led away from the page.
    if (!justPasted.current) clearTimeout(pasted.current);
    if (now && !clean.trim()) emptied.set(store, { noteId, draft: now });
    const next = typedOn(pageBefore(clean), text, clean, data);
    setText(clean);
    setPushed(next ? clean : clean.trim() ? rest : '');
    store.type(next, { before: text, after: clean }, run, { caret: { before: caretWas.current, after: at } });
  };

  const choices = choicesOf(draft);
  const choose = useCallback<Choose>(
    (change) => {
      const now = store.getSnapshot().draft;
      if (now) store.type({ ...now, choices: { ...choicesOf(now), ...change(choicesOf(now)) } }, { before: now.text, after: now.text }, letters.alone(), { label: ON_THE_PAGE.choosing });
    },
    [store, letters],
  );

  const broughtIn = draft?.loaded;
  const since = draft?.since;
  /** The page is the year, and what he has written into it so far. */
  const whole = !!draft?.whole;
  const loaded = useMemo(() => {
    const on = broughtIn ? { text: '', loaded: broughtIn, ...(since ? { since } : {}) } : null;
    return on && whole ? loadedOnWhole(on, data) : loadedOn(on, data, broughtTexts(on));
  }, [data, broughtIn, since, whole]);

  // The reading comes a moment behind the typing, and what was decided comes with it.
  const now = useMemo(() => ({ text, choices }), [text, choices]);
  const calm = useCalm(now);
  const calmLine = useDeferredValue(line);
  const settled = calm.text === text ? choices : calm.choices;
  const blank = !text.trim();
  /** Nothing is unfinished: the page is the book, and there is nothing to understand. */
  const resting = !draft && !blank;
  const plan = useMemo(() => (resting ? null : planFor(calm.text, data, loaded, settled, whole)), [resting, calm.text, data, loaded, settled, whole]);
  const checks = useMemo(() => (plan ? toCheck(plan, settled) : []), [plan, settled]);
  const counts = plan ? tally(plan, settled) : { add: 0, change: 0, remove: 0, same: 0 };
  const total = counts.add + counts.change + counts.remove;

  /** What has just gone into the book from here, as long as the book is as it was then. */
  const [done, setDone] = useState<{ applied: Applied; before: CommonplaceYear } | null>(null);
  const added = done && done.applied.data.lessons === data.lessons ? done : null;

  const apply = () => {
    const latest = resting ? null : planFor(text, data, loaded, choices, whole);
    if (!latest) return;
    const applied = applyPlan(data, latest, choices);
    if (applied.data === data) return;
    const next = draft?.whole ? wholeAfterAdding(draft, latest, choices, data, applied.data) : leftAfterAdding(draft, latest, choices, data);
    stay();
    if (!store.change(sayApplied(applied), applied.data, { toast: sayAdded(applied, latest, choices), draft: next, made: applied.made })) return;
    setSide('page');
    if (!whole) return onShow(applied, data);
    // The page is the year with all of it, and he goes on where he was.
    setDone({ applied, before: data });
    writeOn();
  };

  // ---------------------------------------------------------------
  // The page
  // ---------------------------------------------------------------

  /** With a keyboard he writes on at once where he was, and no letter goes astray; on a phone it would come up unasked. */
  const writeOn = () => {
    onceShown(() => {
      comeBack();
      if (!touch) page.current?.focus({ preventScroll: true });
    });
  };
  /** There is a book to go back to; else the page is only emptied. */
  const goesBack = whole && data.lessons.length > 0;
  const clear = () => {
    stay();
    if (!(goesBack ? changePage(store, 'discard', null, 'Changes discarded.') : changePage(store, 'clear', null, 'Page cleared.'))) return;
    store.setBare(!goesBack && data.lessons.length > 0);
    writeOn();
  };

  const tidy = useSteady(() => {
    const neat = whole ? tidyWhole(text, data, loaded, choices) : tidyPage(withoutWaiting(text, data), data, loaded, choices);
    if (!neat) store.toast('The page stays as it is. Written anew, it would be read differently.');
    else if (neat.text !== withoutWaiting(text, data).trimEnd()) changePage(store, 'tidy', { ...draft, text: neat.text, choices: neat.choices }, 'Page tidied.');
    else store.toast('The page is tidy already.');
  });

  const caretAt = (at: number) => {
    page.current?.setSelectionRange(at, at);
    if (page.current) follow(page.current);
  };
  /** After a list has come in on a phone, what matters is what became of it. */
  const lookSoon = () => {
    // In a narrow window with a keyboard he may type on, and without the page his letters would be commands.
    if (!narrow || !touch) return;
    clearTimeout(pasted.current);
    pasted.current = window.setTimeout(() => {
      if (store.getSnapshot().draft) lookAt('read');
    }, 60);
  };
  /** On a wide screen both sides are there. Turned upright again, the phone shows the one he works on. */
  const workHere = () => {
    if (side === 'read') setSide('page');
  };

  /** A text comes onto the page in one piece, and Undo takes it off as one. */
  const putText = (words: string, at: number, run = letters.alone()) => {
    type(words, run, at);
    onceShown(() => caretAt(at));
  };
  /** The page is a step further: what has come onto it is said, and can be taken off again there. */
  const putOn = (put: Pick<PutOn, 'text' | 'caret'> & Partial<PutOn>, step: 'list' | 'cells', said: string): boolean => {
    const next = listOn(pageBefore(put.text), put.text, data, put.news);
    if (!next) return false;
    workHere();
    onceShown(() => caretAt(put.caret));
    changePage(store, step, next, said, { caret: { before: caretWas.current, after: put.caret } });
    return true;
  };
  /**
   * Puts a list from elsewhere among the lessons of the year, in our own form.
   * One lesson by itself goes in as if he had typed it there. Says how many
   * there are; none when the text goes in as it stands.
   */
  const putIn = (at: [number, number], list: string): number => {
    const put = (resting || whole) && data.lessons.length > 0 ? putList(text, at, list, data) : null;
    if (!put) return 0;
    if (put.count < 2 || !putOn(put, 'list', sayPut(put))) putText(put.text, put.caret);
    return put.count;
  };

  /** One step back on the page, or one forward again: his typing, a list, what has just gone into the book. */
  const turn = (forward: boolean) => (forward ? store.redo(true) : store.undo(true));
  /** He has just taken words away by dragging them: they are about to come down in another place. */
  const dragged = useRef('');
  const onType = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const { inputType = '' } = e.nativeEvent as InputEvent;
    if (/^history(?:Undo|Redo)$/.test(inputType)) {
      // The browser could not be kept from it. It knows only the letters, and nothing of what was done with the page.
      el.value = text;
      turn(inputType === 'historyRedo');
      return;
    }
    const isMoved = dragged.current;
    // Some keyboards put in what was copied as if he had typed it, and what is dragged here comes so too.
    if (/^insert(?:Text|CompositionText|ReplacementText|FromDrop)$/.test(inputType)) {
      const to = el.selectionEnd;
      const end = text.length - (el.value.length - to);
      let start = 0;
      while (start < Math.min(end, to) && text[start] === el.value[start]) start += 1;
      const words = normalizeBreaks(el.value.slice(start, to));
      const isOne = words.split('\n').filter((s) => s.trim()).length < 2;
      const stands = text.slice(end) === el.value.slice(to);
      // A lesson that he only drags to another place stays what it is, and stands apart from the others there too.
      const put = isMoved && stands && (resting || whole) ? putBack(text, [start, end], words, data) : null;
      if (put) return putText(put.text, put.caret, isMoved);
      const count = isMoved || isOne || !stands ? 0 : putIn([start, end], words);
      if (count > 0) {
        justPasted.current = true;
        setLine(-1);
        if (count > 1) lookSoon();
        return;
      }
    }
    const run = isMoved || letters.next(text, el.value, el.selectionEnd, inputType);
    dragged.current = inputType === 'deleteByDrag' ? run : '';
    workHere();
    type(el.value, run);
  };
  // The menu of the browser, and the Undo of some keyboards, do what Ctrl+Z does.
  const onHistory = useSteady((e: InputEvent) => {
    caretWas.current = page.current?.selectionEnd;
    if (!/^history(?:Undo|Redo)$/.test(e.inputType) || !e.cancelable) return;
    e.preventDefault();
    turn(e.inputType === 'historyRedo');
  });
  useEffect(() => {
    const el = page.current;
    el?.addEventListener('beforeinput', onHistory);
    return () => el?.removeEventListener('beforeinput', onHistory);
  }, [onHistory, narrow, side]);

  /** What he has cut out of this page last: where he puts it in again it is what it was, with its number and all he has decided. */
  const taken = useRef<{ noteId: string | null; words: string } | null>(null);
  const onCut = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart, selectionEnd } = e.currentTarget;
    if (selectionStart < selectionEnd) taken.current = { noteId: store.getSnapshot().noteId, words: value.slice(selectionStart, selectionEnd) };
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    justPasted.current = true;
    setLine(-1);
    const el = e.currentTarget;
    caretWas.current = el.selectionEnd;
    const plain = e.clipboardData.getData('text/plain');
    const html = e.clipboardData.getData('text/html');
    const { noteId, words } = taken.current ?? {};
    if (words !== undefined && noteId === store.getSnapshot().noteId && normalizeBreaks(plain) === words && !text.includes(words.trim())) {
      // Only moved. In the middle of a lesson it goes in as it stands.
      const put = resting || whole ? putBack(text, [el.selectionStart, el.selectionEnd], words, data) : null;
      if (!put) return;
      e.preventDefault();
      putText(put.text, put.caret);
      return;
    }
    const rows = rowsFromHtml(html) ?? (plain.includes('\t') ? rowsFromText(plain).map((r) => r.cells) : null);
    // Where a number waits, one lesson is pasted below it. What has a number of its own takes its place.
    const waits = waitsAt(text, data);
    const [from, to] = waits >= 0 && el.selectionStart >= waits ? [waits, text.length] : [el.selectionStart, el.selectionEnd];
    let isList = false;
    if (rows && looksLikeCells(rows.map((cells, i) => ({ cells, lines: [i, i] })))) {
      const readable = cellsToText(withHeader(rows, html), data);
      if (readable) {
        e.preventDefault();
        isList = true;
        putOn(insertApart(text, from, to, readable), 'cells', 'The cells are on the page, as text.');
      }
    } else {
      const headed = withHeadings(normalizeBreaks(plain), html);
      const lessons = lessonsIn(headed, data);
      isList = lessons.length > 1;
      const takesPlace = from !== el.selectionStart && (isList || !!lessons[0]?.read.number);
      if (putIn([el.selectionStart, el.selectionEnd], headed) > 0) e.preventDefault();
      else if (takesPlace || headed !== normalizeBreaks(plain)) {
        e.preventDefault();
        putText(text.slice(0, from) + headed + text.slice(takesPlace ? text.trimEnd().length : el.selectionEnd), from + headed.length);
      }
    }
    if (isList) lookSoon();
  };
  useEffect(() => () => clearTimeout(pasted.current), []);

  const close = () => {
    sides.delete(store);
    onClose();
  };

  const lookAt = (next: Side) => {
    if (next === 'read') page.current?.blur();
    setSide(next);
  };

  const show = (from: number, focus: boolean) => {
    const el = page.current;
    if (!el) return;
    const at = from > 0 ? el.value.split('\n').slice(0, from).join('\n').length + 1 : 0;
    const end = el.value.indexOf('\n', at);
    if (focus) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(at, end < 0 ? el.value.length : end);
    }
    el.scrollTop = Math.max(0, topOf(el, at) - el.clientHeight / 4);
    setLine(from);
  };
  const goTo = useSteady((from: number) => {
    if (narrow && side === 'read') {
      setSide('page');
      onceShown(() => show(from, true));
    } else show(from, true);
  });
  const goToItem = useSteady((key: string) => {
    const item = plan?.items.find((i) => i.key === key);
    if (item) goTo(item.source.lines[0]);
  });

  const stay = () => {
    const el = page.current;
    if (el) places.set(store, { noteId: store.getSnapshot().noteId, text: el.value, at: el.selectionEnd, top: el.scrollTop });
  };
  /** Back to where he was; who was at the end is at the end, whatever has come in above it. */
  const comeBack = () => {
    const el = page.current;
    if (!el) return;
    const last = places.get(store);
    const known = last && last.noteId === store.getSnapshot().noteId ? last : null;
    const atEnd = known ? !known.text.slice(known.at).trim() : !locked && (resting || whole);
    if (!known && !atEnd) return;
    const at = atEnd ? el.value.length : placeIn(known!.text, el.value, known!.at);
    // On some phones a caret that is put somewhere brings the keyboard up.
    if (!touch) el.setSelectionRange(at, at);
    el.scrollTop = atEnd ? el.scrollHeight : known!.top;
  };

  // Something was taken back or done again: he goes on at that place. When he has pressed a button for it, his next
  // letter belongs on the page as well.
  const seen = useRef(turns);
  useLayoutEffect(() => {
    const el = page.current;
    if (seen.current === turns) return;
    seen.current = turns;
    if (!el) return;
    const on = document.activeElement;
    const was = el.value;
    el.value = text;
    const comes = !touch && on !== el && (!on || on === document.body || !!on.closest('.cp-toast-place, .cp-desk-steps'));
    if (comes) el.focus({ preventScroll: true });
    if (was === text) return comes ? comeBack() : undefined;
    const at = caret !== null && caret <= text.length ? caret : endOfChange(was, text);
    // On some phones a caret that is put somewhere brings the keyboard up.
    if (!touch || on === el) el.setSelectionRange(at, at);
    follow(el, at);
  });
  useText(page, text);

  const brought = useRef(startAt);
  const shown = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = page.current;
    // The window has got narrower or wider, the phone was turned: it is the same field, and he goes on in it.
    if (el && el === shown.current) return;
    shown.current = el;
    if (!narrow) el?.focus({ preventScroll: true });
    if (brought.current !== null) show(brought.current, false);
    else comeBack();
    brought.current = null;
    // Only when the page comes up: later he is where he put himself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrow, side]);
  useLayoutEffect(() => {
    const all = waiting.current;
    waiting.current = [];
    for (const does of all) does();
  });

  // Lines break elsewhere on another width: where he writes stays in sight, also once all of it has found its place.
  useEffect(() => {
    let [width, timer] = [window.innerWidth, 0];
    const turned = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      clearTimeout(timer);
      timer = window.setTimeout(() => page.current === document.activeElement && page.current && follow(page.current), 150);
    };
    window.addEventListener('resize', turned);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', turned);
    };
  }, []);

  /** The next number waits at the end of the page, and he writes below it. */
  const goOn = () => {
    const el = page.current;
    if (!el) return;
    const next = withNext(el.value, data);
    let same = 0;
    while (same < next.length && next[same] === el.value[same]) same += 1;
    el.focus({ preventScroll: true });
    if (next !== el.value) {
      el.setSelectionRange(same, el.value.length);
      insertText(el, next.slice(same));
    }
    el.setSelectionRange(el.value.length, el.value.length);
    follow(el);
  };

  const nextCheck = useSteady(() => {
    const at = looking ? checks.findIndex((c) => c.item === looking.check.item && c.name === looking.check.name) : -1;
    const check = checks[(at + 1) % checks.length];
    if (check) setLooking({ check, turn: (looking?.turn ?? 0) + 1 });
  });

  /** The page before Enter gave him a number. When he takes that back, the next Enter is only a new line. */
  const given = useRef<string | null>(null);
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    justPasted.current = false;
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing && !locked) {
      const el = e.currentTarget;
      const next = el.selectionStart === el.selectionEnd && given.current !== el.value ? numberBelow(el.value, el.selectionEnd, data) : null;
      if (!next) return;
      e.preventDefault();
      given.current = el.value;
      insertText(el, `\n${next}\n`);
      follow(el);
      return;
    }
    if (!e.ctrlKey && !e.metaKey) return;
    const key = commandOf(e.nativeEvent).toLowerCase();
    if (e.key === 'Enter') {
      e.preventDefault();
      // On a phone nothing goes in before it was seen.
      if (narrow) lookAt('read');
      else apply();
      return;
    }
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    turn(key === 'y' || e.shiftKey);
  };

  // Wherever he pressed last, on a card or beside it: Ctrl+Z speaks of the page, never of the lessons that went into
  // the book before he began to write. And Ctrl+Enter is the button.
  const onKeyBeside = useSteady((e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    const isField = !!el?.closest?.('textarea, select, [contenteditable], input:not([type=checkbox])');
    if (isField || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('[aria-modal="true"]')) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (!locked) apply();
      return;
    }
    const key = commandOf(e).toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    e.stopPropagation();
    turn(key === 'y' || e.shiftKey);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyBeside, true);
    return () => window.removeEventListener('keydown', onKeyBeside, true);
  }, [onKeyBeside]);

  // What was done elsewhere in the book is not offered here: he would not see what it takes back.
  const takeBack = draft || added || !isBook(onPage.undo) ? onPage.undo : null;

  const add = (
    <button type="button" className="cp-btn cp-btn-primary" disabled={total === 0 || locked} onClick={apply}>
      {resting ? 'No changes' : sayTally(counts)}
    </button>
  );
  /** On a page with the whole year, the lessons that are in the book as they stand there need no look. */
  const toSee = !plan ? 0 : whole ? plan.items.filter((i) => i.kind !== 'same').length + plan.gone.length : plan.items.length;
  const waitsFor = useMemo(() => {
    if (locked || !data.settings.autoNumber || !(resting || whole)) return null;
    return withNext(calm.text, data).trimEnd().split('\n').at(-1) ?? null;
  }, [locked, data, resting, whole, calm.text]);
  const foot = narrow ? (
    side === 'page' ? (
      <div className="cp-write-foot">
        {waitsFor && (
          <button type="button" className="cp-link" onClick={goOn} aria-label={`Write ${waitsFor}, the next lesson`}>
            Next: {waitsFor}
          </button>
        )}
        {onAll && !locked && (
          <button type="button" className="cp-link" onClick={onAll}>
            All {plural(data.lessons.length, 'lesson')}
          </button>
        )}
        <span className="cp-spacer" />
        {resting && added && newsIn(added.applied) > 0 ? (
          <button type="button" className="cp-btn cp-btn-ghost" onClick={() => onShow(added.applied, added.before)}>
            Show in the Table
          </button>
        ) : (
          <button type="button" className="cp-btn cp-btn-primary" disabled={blank || resting || (whole && toSee + checks.length + (plan?.reading.leftOut.length ?? 0) === 0)} onClick={() => lookAt('read')}>
            {resting ? 'No changes' : toSee > 0 ? `Check ${plural(toSee, 'lesson')}` : 'Check the page'}
          </button>
        )}
      </div>
    ) : (
      <div className="cp-write-foot">
        <button type="button" className="cp-link" onClick={() => lookAt('page')}>
          Back<span className="cp-write-long"> to the page</span>
        </button>
        <span className="cp-spacer" />
        {checks.length > 0 && (
          <button type="button" className="cp-link cp-read-check" onClick={nextCheck}>
            {checks.length} to check
          </button>
        )}
        {add}
      </div>
    )
  ) : (
    <div className="cp-write-foot">
      <span className="cp-write-note">{locked ? 'This note is locked.' : blank || resting ? '' : 'Not in the book yet. The page is kept until you add it.'}</span>
      <span className="cp-spacer" />
      {!blank && !resting && (
        <button type="button" className="cp-link" onClick={clear}>
          {goesBack ? 'Discard changes' : 'Clear the page'}
        </button>
      )}
      {checks.length > 0 && (
        <button type="button" className="cp-link cp-read-check" onClick={nextCheck}>
          {sayChecks(checks)}
        </button>
      )}
      {add}
    </div>
  );

  const paper = (
    <div className="cp-write-page">
      <textarea
        ref={page}
        className="cp-write-text"
        readOnly={locked}
        dir="auto"
        spellCheck
        aria-label="Your page"
        placeholder={`${data.lessons.length > 0 ? '' : `${nextOnPage('', data)}\n“When you’re sad, learn something.”\n— Merlin\nThemes: learning\n\n`}Paste or type as many lessons as you like. You see each one before it goes into the book.`}
        onChange={onType}
        onCut={onCut}
        onPaste={onPaste}
        onPointerDown={() => {
          justPasted.current = false;
          workHere();
        }}
        onScroll={stay}
        onSelect={(e) => {
          stay();
          if (!justPasted.current) setLine(e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n').length - 1);
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );

  const understood = (
    <div className="cp-write-read">
      {resting && <Resting data={data} locked={locked} moved={isOutOfOrder(text, data)} added={added?.applied ?? null} onShow={() => added && onShow(added.applied, added.before)} />}
      {!blank && !resting && (
        <ErrorBoundary resetKey={calm.text}>
          {plan ? (
            <Understood data={data} plan={plan} choices={settled} checks={checks} looking={looking} line={calmLine} onChoose={choose} onGoTo={goTo} onGoToItem={goToItem} onTidy={tidy} onCheck={nextCheck} />
          ) : (
            <p className="cp-read-year">This page can’t be read as it is. What you wrote is kept, and nothing goes into the book.</p>
          )}
        </ErrorBoundary>
      )}
      {blank && !narrow && <Examples onTry={(t) => { type(t, letters.alone(), t.length); writeOn(); }} />}
    </div>
  );

  // One and the same field on every width: he may turn the phone in the middle of a word.
  return (
    <section className={narrow ? 'cp-write cp-write-narrow' : 'cp-write'} aria-label="Write">
      {narrow && (
        <div className="cp-write-bar">
          <button type="button" className="cp-icon-btn" onClick={close} aria-label="Close the page">
            <CloseIcon size={16} />
          </button>
          <span className="cp-write-title">{side === 'page' ? 'Write' : 'Check'}</span>
          <span className="cp-spacer" />
          {!blank && !resting && side === 'page' && (
            <button type="button" className="cp-link" onClick={clear}>
              {goesBack ? 'Discard' : 'Clear'}
            </button>
          )}
          {takeBack && (
            <button type="button" className="cp-icon-btn" onClick={() => turn(false)} aria-label={`Undo: ${takeBack}`}>
              <UndoIcon size={16} />
            </button>
          )}
          {onPage.redo && (
            <button type="button" className="cp-icon-btn" onClick={() => turn(true)} aria-label={`Redo: ${onPage.redo}`}>
              <RedoIcon size={16} />
            </button>
          )}
        </div>
      )}
      <div className={narrow ? 'cp-write-one' : 'cp-write-two'}>
        {(!narrow || side === 'page') && paper}
        {narrow && side === 'page' && blank && <Examples onTry={(t) => { type(t, letters.alone(), t.length); setSide('read'); }} />}
        {(!narrow || side === 'read') && understood}
      </div>
      {foot}
    </section>
  );
}

const newsIn = ({ added, changed }: Applied) => added.length + changed.length;

/** A step that has changed the book, not only the page. */
const isBook = (label: string | null) => !!label && !isPageStep(label) && !Object.values<string>(ON_THE_PAGE).includes(label);

/** Where a text goes on being the same after the place at which another one has changed into it. */
function endOfChange(was: string, now: string): number {
  const least = Math.min(was.length, now.length);
  let start = 0;
  while (start < least && was[start] === now[start]) start += 1;
  let same = 0;
  while (same < least - start && was[was.length - 1 - same] === now[now.length - 1 - same]) same += 1;
  return now.length - same;
}

let runs = 0;
/** A name that none has had before, also when he has left the page and come back: two runs of one name would go back together. */
const newRun = () => `run ${(runs += 1)}`;

/** So long he may stop to think, and what he types is still the same run of letters. */
const PAUSE = 1000;
const LONG_RUN = 40;

/**
 * Which letters belong together, so that Undo takes back neither one by one
 * nor all at once: what he types at one place without a pause, up to a new
 * line; what he deletes there; and everything that comes in one piece.
 */
function newLetters() {
  let [run, kind, at, time, long] = ['', '', -1, 0, 0];
  const alone = () => {
    kind = '';
    return newRun();
  };
  const next = (was: string, now: string, caret: number, inputType: string): string => {
    const more = now.length - was.length;
    const from = caret - more;
    const isIn = more > 0 && was.slice(0, from) === now.slice(0, from) && was.slice(from) === now.slice(caret);
    const isOut = more < 0 && was.slice(0, caret) === now.slice(0, caret) && was.slice(from) === now.slice(caret);
    const isTyped = /^insert(?:Text|CompositionText)$/.test(inputType) && !(isIn && now.slice(from, caret).includes('\n'));
    // A letter in the place of marked words begins a run, and what he types behind it goes on with it.
    const does = isTyped ? 'in' : isOut && /^deleteContent(?:Backward|Forward)$/.test(inputType) ? 'out' : '';
    const isNear = isIn ? at === from : isOut && (at === from || at === caret);
    const isLong = long >= LONG_RUN && isIn && /\s$/.test(was.slice(0, from));
    const goesOn = !!does && does === kind && isNear && !isLong && Date.now() - time < PAUSE;
    if (!goesOn) [run, long] = [newRun(), 0];
    [kind, at, time, long] = [does, caret, Date.now(), long + Math.abs(more)];
    return run;
  };
  return { alone, next };
}

/** Beside the year as it is: what can be done with this page. */
function Resting({ data, locked, moved, added, onShow }: { data: CommonplaceYear; locked: boolean; moved: boolean; added: Applied | null; onShow: () => void }) {
  const n = data.lessons.length;
  const news = added ? newsIn(added) : 0;
  return (
    <div className="cp-write-examples">
      {added && (
        <p className="cp-write-done">
          {sayApplied(added)}.{' '}
          {news > 0 && (
            <button type="button" className="cp-link" onClick={onShow}>
              Show {news === 1 ? 'it' : 'them'} in the Table
            </button>
          )}
        </p>
      )}
      {moved && <p className="cp-write-done">In the book the lessons stand in the order of their numbers. To move one, give it another number.</p>}
      <p>
        {n === 1 ? 'Your lesson is on this page.' : `All ${n} lessons of ${data.year} are on this page.`}{' '}
        {locked ? 'The note is locked: you can read them, not change them.' : 'Change what you like, and write on below the last one.'}
      </p>
      {!locked && (
        <>
          <p>{data.settings.autoNumber ? 'After a lesson, press Enter twice for the next number. A' : 'A'} whole list can be pasted there too.</p>
          <p>What you change is shown here first. It goes into the book when you press the button below.</p>
        </>
      )}
    </div>
  );
}

/** Whatever stands on the page, writing goes on: a reading that fails is no reason to take the page away from him. */
function planFor(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices, whole: boolean): Plan | null {
  try {
    return whole ? planWhole(text, data, loaded, choices) : makePlan(withoutWaiting(text, data), data, loaded, choices);
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** The lessons of a text by itself, before it is on the page. */
function lessonsIn(text: string, data: CommonplaceYear) {
  try {
    return lessonsOnPage(text, data, NO_CHOICES);
  } catch (error) {
    console.error(error);
    return [];
  }
}

interface OnThePage {
  text: string;
  choices: Choices;
}

/** About twenty lessons. Reading more than that with every letter would hold the typing up on a phone. */
const LONG_PAGE = 6000;

/** What he wrote once it has come to rest: a moment later, and on a long page when he pauses. What is pasted isn't waited for. */
function useCalm(now: OnThePage): OnThePage {
  const soon = useDeferredValue(now);
  const [rested, setRested] = useState(now);
  const waits = now.text.length > LONG_PAGE && now.text !== rested.text && Math.abs(now.text.length - rested.text.length) < 100;
  if (!waits && rested !== soon) setRested(soon);
  useEffect(() => {
    if (!waits) return;
    const pause = setTimeout(() => startTransition(() => setRested(now)), 250);
    return () => clearTimeout(pause);
  }, [now, waits]);
  return waits ? rested : soon;
}

/** A function that stays the same one, and does what the latest render says. */
function useSteady<A extends unknown[]>(does: (...args: A) => void): (...args: A) => void {
  const latest = useRef(does);
  useLayoutEffect(() => {
    latest.current = does;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

/** Cells copied from our own Table say what their columns are. */
function withHeader(rows: string[][], html: string): string[][] {
  const columns = /<table[^>]*\bdata-commonplace-columns="([^"]*)"/i.exec(html)?.[1].split(',');
  if (!columns || rows[0]?.every((c, i) => c.trim().toLowerCase() === columns[i])) return rows;
  return [columns, ...rows];
}

/** How far down a place in the page stands, measured in a copy of the field: the field itself can't say it. */
function topOf(el: HTMLTextAreaElement, at: number): number {
  const style = getComputedStyle(el);
  const copy = document.createElement('div');
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'padding', 'tabSize', 'direction'] as const) copy.style[p] = style[p];
  Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', boxSizing: 'border-box', width: `${el.clientWidth}px`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word', unicodeBidi: 'plaintext' });
  copy.textContent = el.value.slice(0, at);
  const mark = document.createElement('span');
  mark.textContent = el.value.slice(at).split('\n', 1)[0] || ' ';
  copy.append(mark);
  el.parentElement!.append(copy);
  const top = mark.offsetTop;
  copy.remove();
  return top;
}

/** Brings the caret into sight, or another place. The browser does it for what is typed, not for what is put in from here. */
function follow(el: HTMLTextAreaElement, at = el.selectionEnd) {
  if (!el.value.slice(at).trim()) {
    el.scrollTop = el.scrollHeight;
    return;
  }
  const top = topOf(el, at);
  if (top < el.scrollTop || top > el.scrollTop + el.clientHeight * 0.8) el.scrollTop = Math.max(0, top - el.clientHeight / 2);
}

const EXAMPLES: Array<{ label: string; text: string }> = [
  {
    label: 'A list with numbers',
    text: '#1\n“The art of being wise is the art of knowing what to overlook.” William James\n#2\nLeave ten minutes earlier & arrive a different person.\n#3\nNothing great was ever achieved without enthusiasm. -Ralph Waldo Emerson So I start before I am ready.',
  },
  {
    label: 'Quotes from one book',
    text: 'From: Walden\nWho: Henry David Thoreau\nThemes: simplicity\n\nOur life is frittered away by detail.\n\nTo affect the quality of the day, that is the highest of arts.\n\nThings do not change; we change.',
  },
  {
    label: 'Two voices in one lesson',
    text: '★ On beginning\nThe journey of a thousand li commenced with a single step. /\nNothing great was ever achieved without enthusiasm.\n— Lao Tzu / Ralph Waldo Emerson\nThemes: path\nReflection: Small first, then warm.',
  },
];

function Examples({ onTry }: { onTry: (text: string) => void }) {
  return (
    <div className="cp-write-examples">
      <p>It reads lists with numbers or bullets, paragraphs, and cells from a spreadsheet. Try one:</p>
      {EXAMPLES.map((e) => (
        <button key={e.label} type="button" className="cp-link" onClick={() => onTry(e.text)}>
          {e.label}
        </button>
      ))}
    </div>
  );
}
