import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { insertText, NARROW, placeIn, useMedia, useText } from '../../lib/hooks';
import { commandOf } from '../../lib/keys';
import { CloseIcon, UndoIcon } from '../../lib/icons';
import { broughtTexts, changePage, choicesOf, insertApart, isClearing, isPageStep, leftAfterAdding, loadedOn, sayAdded, stepsOnPage, tidyPage } from '../../lib/page';
import { applyPlan, lessonsOnPage, makePlan, NO_CHOICES, plural, sayApplied, sayChecks, sayTally, tally, toCheck, type Applied, type Check, type Choices, type Loaded, type Plan } from '../../lib/plan';
import { looksLikeCells, rowsFromHtml, rowsFromText } from '../../lib/reading/cells';
import { withHeadings } from '../../lib/reading/headings';
import { normalizeBreaks } from '../../lib/reading/text';
import type { YearStore } from '../../lib/store';
import { cellsToText } from '../../lib/table';
import { isOutOfOrder, listOn, loadedOnWhole, nextOnPage, numberBelow, planWhole, putList, restingPage, sayPut, tidyWhole, typedOn, waitsAt, wholeAfterAdding, withNext, withoutWaiting, type PutOn } from '../../lib/whole-page';
import type { CommonplaceYear, Draft } from '../../types/commonplace';
import { ErrorBoundary } from '../ErrorBoundary';
import { Understood, type Choose } from './Understood';

type Side = 'page' | 'read';

/** What the field itself remembers of his typing, since the page was last put there from here. */
interface Typing {
  /** There is something it can take back, or do again. */
  undo: boolean;
  redo: boolean;
  typed: boolean;
  /** The page as he typed it last. */
  last: string;
  /** Something was done with it after that, and it still says the same: it went into the book. Undo takes that back first. */
  step: boolean;
}
const newTyping = (page: string): Typing => ({ undo: false, redo: false, typed: false, last: page, step: false });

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
  onBare: (bare: boolean) => void;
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
export function Write({ store, data, draft, locked, startAt, bare, onBare, onAll, onShow, onClose }: WriteProps) {
  const narrow = useMedia(NARROW);
  const touch = useMedia('(pointer: coarse)');
  const page = useRef<HTMLTextAreaElement>(null);
  const pasted = useRef(0);
  const rest = useMemo(() => restingPage(data, locked), [data, locked]);
  const kept = draft?.text ?? (bare ? '' : rest);
  const [text, setText] = useState(kept);
  const [pushed, setPushed] = useState(kept);
  /** The page as a step, Undo, another device or the book left it. What he has typed since then the field takes back by itself. */
  const [set, setSet] = useState(kept);
  const typing = useRef<Typing>(newTyping(kept));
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
  if (kept !== pushed && !(kept === '' && !text.trim())) {
    setPushed(kept);
    setText(kept);
    setSet(kept);
  }

  // Another text than the one he typed: what the field remembers of its letters belongs to the old one.
  useLayoutEffect(() => {
    if (page.current && page.current.value !== text) typing.current = newTyping(text);
  });
  useText(page, text);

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
  const type = (value: string) => {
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
    if (!next) onBare(!clean.trim() && data.lessons.length > 0);
    store.setDraft(next);
  };

  const choices = choicesOf(draft);
  const choose = useCallback<Choose>(
    (change) => {
      const now = store.getSnapshot().draft;
      if (now) store.setDraft({ ...now, choices: { ...choicesOf(now), ...change(choicesOf(now)) } });
    },
    [store],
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
    if (!store.change(sayApplied(applied), applied.data, { toast: sayAdded(applied, latest, choices), draft: next })) return;
    typing.current.step = true;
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
    onBare(!goesBack && data.lessons.length > 0);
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

  /** What is put in from here as if it were typed: it is heard of as such, or not at all. */
  const ours = useRef<'typed' | 'unheard' | null>(null);
  const insert = (el: HTMLTextAreaElement, words: string, as: 'typed' | 'unheard' = 'typed'): boolean => {
    ours.current = as;
    const isNative = insertText(el, words);
    ours.current = null;
    return isNative;
  };
  /** The page is a step further. The field gets only the lines that are new, as if he had typed them: so Ctrl+Z goes on from there to what he did before. */
  const putOn = (el: HTMLTextAreaElement, was: string, put: Pick<PutOn, 'text' | 'caret'> & Partial<PutOn>, step: 'list' | 'cells', said: string): boolean => {
    const { from, to, lines, page: goal } = linesBetween(was, put.text);
    const next = listOn(pageBefore(goal), goal, data, put.news);
    if (!next) return false;
    el.setSelectionRange(from, to);
    if (insert(el, lines, 'unheard') && el.value === goal) {
      typing.current = { undo: true, redo: false, typed: true, last: goal, step: false };
      setText(goal);
      setPushed(goal);
    } else typing.current = newTyping(goal);
    workHere();
    onceShown(() => caretAt(put.caret));
    changePage(store, step, next, said);
    return true;
  };
  /**
   * Puts a list from elsewhere among the lessons of the year, in our own form: one step, that Undo takes back.
   * One lesson by itself goes in as if he had typed it there, and so do lessons that he has only moved.
   * Says how many there are; none when the text goes in as it stands.
   */
  const putIn = (el: HTMLTextAreaElement, was: string, at: [number, number], list: string): number => {
    const put = (resting || whole) && data.lessons.length > 0 ? putList(was, at, list, data) : null;
    if (!put) return 0;
    if (el.value !== was) {
      // It stands there already, as it came: that goes first.
      ours.current = 'unheard';
      document.execCommand?.('undo');
      ours.current = null;
      if (el.value !== was) {
        el.value = was;
        setSet(was);
      }
    }
    if (put.count > 1 && putOn(el, was, put, 'list', sayPut(put))) return put.count;
    const { from, to, lines } = linesBetween(was, put.text);
    el.setSelectionRange(from, to);
    insert(el, lines);
    caretAt(put.caret);
    return put.count;
  };
  /** He has just taken words away by dragging them: they are about to come down in another place. */
  const dragging = useRef(false);
  const onType = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (ours.current === 'unheard') return;
    const el = e.currentTarget;
    const { inputType = '' } = e.nativeEvent as InputEvent;
    const isMoved = dragging.current;
    dragging.current = inputType === 'deleteByDrag';
    const now = typing.current;
    const back = inputType === 'historyUndo';
    if (back || inputType === 'historyRedo') {
      // The menu of the browser knows nothing of our steps: what it brings then belongs to another page.
      if (back ? !now.undo : !now.redo) {
        el.value = text;
        return;
      }
      typing.current = { ...now, undo: !back || el.value !== set, redo: back || el.value !== now.last };
      // A list that came as a step goes, and comes back, as one: with all that was decided about it.
      const behind = store.pageBehind(back ? 'undo' : 'redo');
      if (behind === undefined || el.value !== (behind?.text ?? rest)) return type(el.value);
      setText(el.value);
      setPushed(el.value);
      if (back) store.undo();
      else store.redo();
      return;
    }
    // Some keyboards put in what was copied as if he had typed it, and what is dragged here comes so too.
    if (!ours.current && !isMoved && /^insert(?:Text|CompositionText|ReplacementText|FromDrop)$/.test(inputType)) {
      const to = el.selectionEnd;
      const end = text.length - (el.value.length - to);
      let start = 0;
      while (start < Math.min(end, to) && text[start] === el.value[start]) start += 1;
      const words = normalizeBreaks(el.value.slice(start, to));
      const isOne = words.split('\n').filter((s) => s.trim()).length < 2;
      const count = isOne || text.slice(end) !== el.value.slice(to) ? 0 : putIn(el, text, [start, end], words);
      if (count > 0) {
        justPasted.current = true;
        setLine(-1);
        if (count > 1) lookSoon();
        return;
      }
    }
    typing.current = { undo: true, redo: false, typed: true, last: normalizeBreaks(el.value), step: false };
    workHere();
    type(el.value);
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    justPasted.current = true;
    setLine(-1);
    const el = e.currentTarget;
    const plain = e.clipboardData.getData('text/plain');
    const html = e.clipboardData.getData('text/html');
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
        putOn(el, text, insertApart(text, from, to, readable), 'cells', 'The cells are on the page, as text.');
      }
    } else {
      const headed = withHeadings(normalizeBreaks(plain), html);
      const lessons = lessonsIn(headed, data);
      isList = lessons.length > 1;
      const takesPlace = from !== el.selectionStart && (isList || !!lessons[0]?.read.number);
      if (putIn(el, text, [el.selectionStart, el.selectionEnd], headed) > 0) e.preventDefault();
      else if (takesPlace || headed !== normalizeBreaks(plain)) {
        e.preventDefault();
        // The line break behind the number stays: Chrome could not do it again after an Undo.
        if (takesPlace) el.setSelectionRange(from, text.trimEnd().length);
        insert(el, headed);
        follow(el);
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

  // He has pressed Undo in a message, or above the page, and writes on: his next letter belongs on the page.
  const { turns } = store.getSnapshot();
  const turned = useRef(turns);
  useLayoutEffect(() => {
    if (turned.current === turns) return;
    turned.current = turns;
    const on = document.activeElement;
    if (touch || !page.current || (on && on !== document.body && !on.closest('.cp-toast-place, .cp-desk-steps'))) return;
    comeBack();
    page.current.focus({ preventScroll: true });
    // Only when something was taken back or done again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns]);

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
    const forward = key === 'y' || e.shiftKey;
    const state = store.getSnapshot();
    const steps = stepsOnPage(state);
    // What he has discarded does not come back into the middle of what he wrote after that.
    const isOver = !forward && isClearing(steps.undo) && !state.withPage.undo;
    const step = forward ? steps.redo : isOver ? null : steps.undo;
    const now = typing.current;
    // What he typed, the field itself takes back and does again; what was done with the page since goes before that.
    if (forward ? now.redo : now.undo && !(now.step && step)) return;
    // It has nothing more of this page. Then come the steps: on an unfinished page its own, else those of the
    // book that the page shows, but never by one Ctrl+Z too many after his own letters.
    e.preventDefault();
    if (!step || (!isPageStep(step) && now.typed && !now.step && !(forward && draft))) return;
    if (forward) store.redo();
    else store.undo();
    typing.current.step = forward;
  };

  // Wherever he pressed last, on a card or beside it: as long as the page is unfinished
  // Ctrl+Z speaks of the page, never of the lessons that went into the book before.
  const onKeyBeside = useSteady((e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    const isField = !!el?.closest?.('textarea, select, [contenteditable], input:not([type=checkbox])');
    if (!store.getSnapshot().draft || isField || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('[aria-modal="true"]')) return;
    const key = commandOf(e).toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    e.stopPropagation();
    const { undo, redo } = stepsOnPage(store.getSnapshot());
    if (key === 'y' || e.shiftKey) {
      if (redo) store.redo();
    } else if (undo) store.undo();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyBeside, true);
    return () => window.removeEventListener('keydown', onKeyBeside, true);
  }, [onKeyBeside]);

  const undoable = stepsOnPage(store.getSnapshot()).undo;
  // What was done elsewhere in the book is not offered here: he would not see what it takes back.
  const takeBack = draft || added || isPageStep(undoable) ? undoable : null;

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
      {blank && !narrow && <Examples onTry={(t) => { type(t); writeOn(); }} />}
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
            <button type="button" className="cp-icon-btn" onClick={() => store.undo()} aria-label={`Undo: ${takeBack}`}>
              <UndoIcon size={16} />
            </button>
          )}
        </div>
      )}
      <div className={narrow ? 'cp-write-one' : 'cp-write-two'}>
        {(!narrow || side === 'page') && paper}
        {narrow && side === 'page' && blank && <Examples onTry={(t) => { type(t); setSide('read'); }} />}
        {(!narrow || side === 'read') && understood}
      </div>
      {foot}
    </section>
  );
}

const newsIn = ({ added, changed }: Applied) => added.length + changed.length;

/**
 * The lines in which two texts differ, for putting the new ones in the place
 * of the old ones. Whole lines, so that Undo and Redo leave the caret at the
 * beginning of one. And never the last line break of the field: Chrome forgets
 * a line when it does such a change again.
 */
function linesBetween(was: string, now: string): { from: number; to: number; lines: string; page: string } {
  const goal = was.endsWith('\n') && !now.endsWith('\n') ? `${now}\n` : now;
  const least = Math.min(was.length, goal.length);
  let from = 0;
  while (from < least && was[from] === goal[from]) from += 1;
  from = was.slice(0, from).lastIndexOf('\n') + 1;
  let same = 0;
  while (same < least - from && was[was.length - 1 - same] === goal[goal.length - 1 - same]) same += 1;
  const end = was.slice(was.length - same);
  const rest = end.includes('\n') ? end.length - end.indexOf('\n') : 0;
  return { from, to: was.length - rest, lines: goal.slice(from, goal.length - rest), page: goal };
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

/** Brings the caret into sight. The browser does it for what is typed, not for what is put in from here. */
function follow(el: HTMLTextAreaElement) {
  if (!el.value.slice(el.selectionEnd).trim()) {
    el.scrollTop = el.scrollHeight;
    return;
  }
  const top = topOf(el, el.selectionEnd);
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
