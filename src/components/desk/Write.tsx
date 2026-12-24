import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { insertText, NARROW, useMedia, useText } from '../../lib/hooks';
import { commandOf } from '../../lib/keys';
import { CloseIcon, UndoIcon } from '../../lib/icons';
import { broughtTexts, changePage, choicesOf, insertApart, isPageStep, leftAfterAdding, loadedOn, PAGE_STEPS, sayAdded, stepsOnPage, tidyPage, withText } from '../../lib/page';
import { applyPlan, lessonsOnPage, makePlan, plural, sayApplied, sayChecks, sayTally, tally, toCheck, type Applied, type Check, type Choices, type Loaded, type Plan } from '../../lib/plan';
import { looksLikeCells, rowsFromHtml, rowsFromText } from '../../lib/reading/cells';
import { withHeadings } from '../../lib/reading/headings';
import { normalizeBreaks } from '../../lib/reading/text';
import type { YearStore } from '../../lib/store';
import { cellsToText } from '../../lib/table';
import type { CommonplaceYear, Draft } from '../../types/commonplace';
import { ErrorBoundary } from '../ErrorBoundary';
import { Understood, type Choose } from './Understood';

type Side = 'page' | 'read';
/** Turning the phone builds the page anew; he stays on the side he was on. */
const sides = new WeakMap<YearStore, Side>();
/** The page as it was before he deleted all of it: with Ctrl+Z, or pasted back into the same note, it is that page again. */
const emptied = new WeakMap<YearStore, { noteId: string | null; draft: Draft }>();

interface WriteProps {
  store: YearStore;
  data: CommonplaceYear;
  draft: Draft | null;
  locked: boolean;
  /** The line of the page to begin at: the first lesson that was just brought in. */
  startAt?: number;
  onDone: (applied: Applied) => void;
  onClose: () => void;
}

/**
 * One page for writing, pasting and editing lessons as text, and beside it
 * what it means for the year. The page is kept in the note until its lessons
 * are in the book, and so is what was decided about them.
 */
export function Write({ store, data, draft, locked, startAt, onDone, onClose }: WriteProps) {
  const narrow = useMedia(NARROW);
  const touch = useMedia('(pointer: coarse)');
  const page = useRef<HTMLTextAreaElement>(null);
  const pasted = useRef(0);
  const [text, setText] = useState(draft?.text ?? '');
  const [pushed, setPushed] = useState(draft?.text ?? '');
  /** The page as a step, Undo or another device left it: what he typed since is the browser's to undo. */
  const [set, setSet] = useState(draft?.text ?? '');
  const [side, setSideNow] = useState<Side>(() => (startAt ? 'page' : (sides.get(store) ?? 'page')));
  const setSide = (next: Side) => {
    sides.set(store, next);
    setSideNow(next);
  };
  const [line, setLine] = useState(startAt ?? 0);
  /** What was pasted is looked through from its beginning, though the caret stands at its end. */
  const justPasted = useRef(false);
  const [looking, setLooking] = useState<{ check: Check; turn: number } | null>(null);

  // Undo, or another device, changed the page.
  const kept = draft?.text ?? '';
  if (kept !== pushed && !(kept === '' && !text.trim())) {
    setPushed(kept);
    setText(kept);
    setSet(kept);
  }

  useText(page, text);

  const type = (value: string) => {
    const clean = normalizeBreaks(value);
    setText(clean);
    setPushed(clean.trim() ? clean : '');
    // "Page tidied. Undo" speaks of the page as it was before he went on writing.
    const { toast, undo, noteId, draft: now } = store.getSnapshot();
    if (toast && isPageStep(undo) && undo !== PAGE_STEPS.clear) store.dismissToast(toast.id);
    if (now && !clean.trim()) emptied.set(store, { noteId, draft: now });
    const last = emptied.get(store);
    const back = last && last.noteId === noteId && last.draft.text === clean ? last.draft : null;
    store.setDraft(withText(now ?? back, clean, data));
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
  const loaded = useMemo(() => loadedOn(broughtIn ? { text: '', loaded: broughtIn, ...(since ? { since } : {}) } : null, data, broughtTexts(store)), [store, data, broughtIn, since]);

  // The reading comes a moment behind the typing, and what was decided comes with it.
  const now = useMemo(() => ({ text, choices }), [text, choices]);
  const calm = useCalm(now);
  const calmLine = useDeferredValue(line);
  const settled = calm.text === text ? choices : calm.choices;
  const plan = useMemo(() => planFor(calm.text, data, loaded, settled), [calm.text, data, loaded, settled]);
  const checks = useMemo(() => (plan ? toCheck(plan, settled) : []), [plan, settled]);
  const counts = plan ? tally(plan, settled) : { add: 0, change: 0, remove: 0, same: 0 };
  const total = counts.add + counts.change + counts.remove;
  const lessons = plan?.items.length ?? 0;

  const apply = () => {
    const latest = planFor(text, data, loaded, choices);
    if (!latest) return;
    const applied = applyPlan(data, latest, choices);
    if (applied.data === data) return;
    const next = leftAfterAdding(draft, latest, choices, data);
    if (!store.change(sayApplied(applied), applied.data, { toast: sayAdded(applied, latest, choices), draft: next })) return;
    setSide('page');
    onDone(applied);
  };

  // ---------------------------------------------------------------
  // The page
  // ---------------------------------------------------------------

  /** With a keyboard he writes on at once, and no letter goes astray; on a phone it would come up unasked. */
  const writeOn = () => {
    if (!touch) requestAnimationFrame(() => page.current?.focus({ preventScroll: true }));
  };
  const clear = () => {
    if (changePage(store, 'clear', null, 'Page cleared.')) writeOn();
  };

  const tidy = useSteady(() => {
    const done = tidyPage(text, data, loaded, choices);
    if (!done) store.toast('The page stays as it is. Written anew, it would be read differently.');
    else if (done.text !== text) changePage(store, 'tidy', { ...draft, text: done.text, choices: done.choices }, 'Page tidied.');
    else store.toast('The page is tidy already.');
  });

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    justPasted.current = true;
    setLine(-1);
    const el = e.currentTarget;
    const plain = e.clipboardData.getData('text/plain');
    const html = e.clipboardData.getData('text/html');
    const rows = rowsFromHtml(html) ?? (plain.includes('\t') ? rowsFromText(plain).map((r) => r.cells) : null);
    if (rows && looksLikeCells(rows.map((cells, i) => ({ cells, lines: [i, i] })))) {
      const readable = cellsToText(withHeader(rows, html), data);
      if (readable) {
        e.preventDefault();
        const put = insertApart(text, el.selectionStart, el.selectionEnd, readable);
        changePage(store, 'cells', withText(draft, put.text, data), 'The cells are on the page, as text.');
        requestAnimationFrame(() => page.current?.setSelectionRange(put.caret, put.caret));
      }
    } else {
      const headed = withHeadings(normalizeBreaks(plain), html);
      if (headed !== normalizeBreaks(plain)) {
        e.preventDefault();
        insertText(el, headed);
      }
    }
    // After a list is pasted on a phone, what matters is what became of it.
    if (narrow) {
      clearTimeout(pasted.current);
      pasted.current = window.setTimeout(() => {
        const now = store.getSnapshot().draft;
        if (now && lessonsOnPage(now.text, data, choicesOf(now)).length > 1) lookAt('read');
      }, 60);
    }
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
      requestAnimationFrame(() => show(from, true));
    } else show(from, true);
  });
  const goToItem = useSteady((key: string) => {
    const item = plan?.items.find((i) => i.key === key);
    if (item) goTo(item.source.lines[0]);
  });

  useLayoutEffect(() => {
    if (!narrow) page.current?.focus({ preventScroll: true });
    if (startAt) show(startAt, false);
    // Only when the page comes up: later he is where he put himself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrow]);

  const nextCheck = useSteady(() => {
    const at = looking ? checks.findIndex((c) => c.item === looking.check.item && c.name === looking.check.name) : -1;
    const check = checks[(at + 1) % checks.length];
    if (check) setLooking({ check, turn: (looking?.turn ?? 0) + 1 });
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    justPasted.current = false;
    if (!e.ctrlKey && !e.metaKey) return;
    const key = commandOf(e.nativeEvent).toLowerCase();
    if (e.key === 'Enter') {
      e.preventDefault();
      // On a phone nothing goes in before it was seen.
      if (narrow) lookAt('read');
      else apply();
      return;
    }
    // What he typed, the field itself takes back. Before that come the steps.
    if (text !== set || (key !== 'z' && key !== 'y')) return;
    const { undo, redo } = store.getSnapshot();
    const forward = key === 'y' || e.shiftKey;
    if (!isPageStep(forward ? redo : undo)) return;
    e.preventDefault();
    if (forward) store.redo();
    else store.undo();
  };

  const blank = !text.trim();
  // Wherever he pressed last, on a card or beside it: as long as something stands on the page
  // Ctrl+Z speaks of the page, never of the lessons that went into the book before.
  const onKeyBeside = useSteady((e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    const isField = !!el?.closest?.('textarea, select, [contenteditable], input:not([type=checkbox])');
    if (blank || isField || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('[aria-modal="true"]')) return;
    // With the Arabic layout on, the key Z writes another letter.
    const key = (e.key <= '~' ? e.key : e.code.replace('Key', '')).toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    e.stopPropagation();
    const { undo, redo } = stepsOnPage(store, store.getSnapshot());
    if (key === 'y' || e.shiftKey) {
      if (redo) store.redo();
    } else if (undo) store.undo();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyBeside, true);
    return () => window.removeEventListener('keydown', onKeyBeside, true);
  }, [onKeyBeside]);

  const undoable = stepsOnPage(store, store.getSnapshot()).undo;
  const takeBack = !blank || isPageStep(undoable) ? undoable : null;

  const add = (
    <button type="button" className="cp-btn cp-btn-primary" disabled={total === 0 || locked} onClick={apply}>
      {sayTally(counts)}
    </button>
  );
  const foot = narrow ? (
    side === 'page' ? (
      <div className="cp-write-foot">
        <span className="cp-spacer" />
        <button type="button" className="cp-btn cp-btn-primary" disabled={blank} onClick={() => lookAt('read')}>
          {lessons > 0 ? `Check ${plural(lessons, 'lesson')}` : 'Check the page'}
        </button>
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
      <span className="cp-write-note">{locked ? 'This note is locked.' : blank ? '' : 'Not in the book yet. The page is kept until you add it.'}</span>
      <span className="cp-spacer" />
      {!blank && (
        <button type="button" className="cp-link" onClick={clear}>
          Clear the page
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
        placeholder={'24#12\n“When you’re sad, learn something.”\n— Merlin\nThemes: learning\n\nPaste or type as many lessons as you like. You see each one before it goes into the book.'.replace('24#', `${String(data.year % 100).padStart(2, '0')}#`)}
        onChange={(e) => type(e.target.value)}
        onPaste={onPaste}
        onPointerDown={() => (justPasted.current = false)}
        onSelect={(e) => {
          if (!justPasted.current) setLine(e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n').length - 1);
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );

  const understood = (
    <div className="cp-write-read">
      {!blank && (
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

  if (narrow) {
    return (
      <section className="cp-write cp-write-narrow" aria-label="Write">
        <div className="cp-write-bar">
          <button type="button" className="cp-icon-btn" onClick={close} aria-label="Close the page">
            <CloseIcon size={16} />
          </button>
          <span className="cp-write-title">{side === 'page' ? 'Write' : 'Check'}</span>
          <span className="cp-spacer" />
          {!blank && side === 'page' && (
            <button type="button" className="cp-link" onClick={clear}>
              Clear
            </button>
          )}
          {takeBack && (
            <button type="button" className="cp-icon-btn" onClick={() => store.undo()} aria-label={`Undo: ${takeBack}`}>
              <UndoIcon size={16} />
            </button>
          )}
        </div>
        {side === 'page' ? (
          <>
            {paper}
            {blank && <Examples onTry={(t) => { type(t); setSide('read'); }} />}
          </>
        ) : (
          understood
        )}
        {foot}
      </section>
    );
  }
  return (
    <section className="cp-write" aria-label="Write">
      <div className="cp-write-two">
        {paper}
        {understood}
      </div>
      {foot}
    </section>
  );
}

/** Whatever stands on the page, writing goes on: a reading that fails is no reason to take the page away from him. */
function planFor(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): Plan | null {
  try {
    return makePlan(text, data, loaded, choices);
  } catch (error) {
    console.error(error);
    return null;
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
