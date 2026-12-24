import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createNewLesson } from '../../lib/data';
import { splitSynthesis } from '../../lib/fragments';
import { insertText, useEvent, useInSight, useLongPress, useMedia } from '../../lib/hooks';
import { StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { wholeLesson, writeDate } from '../../lib/lesson-text';
import { nextNumber } from '../../lib/numbering';
import { setImportant, type LinkKind } from '../../lib/ops';
import { applyPlan, makePlan } from '../../lib/plan';
import { knownIn, readLessons } from '../../lib/reading';
import type { YearStore } from '../../lib/store';
import {
  bareCell,
  cellsToText,
  cellText,
  clearBlock,
  COLUMNS,
  copyBlock,
  fillDown,
  hasNumbers,
  namesIn,
  numberHolder,
  pasteBlock,
  readPaste,
  setCell,
  showLinks,
  swapNumbers,
  type Block,
  type ColumnId,
  type Names,
} from '../../lib/table';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { Field, type FieldActions, type To } from './Field';
import { lessonsWord, link, newNames, sayPasted } from './kinds';
import { away, holding, isRange, oneCell, samePlace, stretch, type Mark, type Place, type Sheet } from './mark';
import { Picker } from './Picker';
import { PROSE, Typing } from './typing';

const PICKED: Partial<Record<ColumnId, LinkKind>> = { who: 'sources', themes: 'themes', from: 'references' };
const labelOf = (column: ColumnId) => COLUMNS.find((c) => c.id === column)!.label;
/** What takes typing by itself, and what is open above the table. */
const FIELDS = 'input:not([type="checkbox"]), textarea, select';
const ELSEWHERE = '[role="dialog"], [data-takes-keys]:not(.cp-table)';
/** So near to its edge a drag moves the sheet. */
const EDGE = 16;

export interface TableHandle {
  /** The keys come back to the marked cell, or to the table. False when they are not wanted here. */
  focus: () => boolean;
  unmark: () => void;
  /** Brings the marked cell into sight: its lesson may stand somewhere else now. */
  show: () => void;
}

interface TableProps {
  ref?: React.Ref<TableHandle>;
  store: YearStore;
  data: CommonplaceYear;
  rows: Lesson[];
  columns: ColumnId[];
  /** Show texts in full instead of three lines. */
  full: boolean;
  /** The note can be read, not changed. */
  locked: boolean;
  /** Lessons are being ticked: a finger on a row ticks it. */
  selecting: boolean;
  selected: Set<UUID>;
  onSelect: (ids: Set<UUID>) => void;
  /** The lessons a range of cells covers, for the selection bar. */
  onBlock: (ids: UUID[]) => void;
  onOpen: (id: UUID) => void;
  /** What is to be looked at first goes to the page: several lessons, or cells that carry lesson numbers. */
  onPage: (text: string, why: string) => void;
  /** F6: the keys go to the selection bar. */
  onBar: () => void;
  /** A column to start in, when a filter asks for one. */
  startIn?: ColumnId;
  /** The empty last row, where typing adds a lesson. */
  canAdd: boolean;
}

/**
 * The year as a sheet. The marked cell holds a field of its own (see Field):
 * it takes the typing, the pasting and the copying, and as long as nothing is
 * typed its keys walk through the table.
 *
 * Everything that is remembered here, the mark, the open cell, the names being
 * picked, is remembered by lesson and column. Rows are only for drawing.
 */
export function Table({ ref, store, data, rows, columns, full, locked, selecting, selected, onSelect, onBlock, onOpen, onPage, onBar, startIn, canAdd }: TableProps) {
  const [marked, setMarked] = useState<Mark | null>(null);
  /** The marked cell is open; `typed` is null as long as he only looks at it. */
  const [writing, setWriting] = useState<{ typed: string | null } | null>(null);
  /** Names are being picked for these lessons. After a tap they are picked by tapping, without a keyboard. */
  const [picking, setPicking] = useState<{ ids: UUID[]; query: string; tapped?: boolean } | null>(null);
  /** The door to the table for the keyboard is left closed after Escape, until he goes away from it. */
  const [resting, setResting] = useState(false);
  /**
   * The empty last row is a lesson that isn't there yet. It has its id already, so that the open
   * cell stays the open cell when its first words make it a lesson. One more is kept behind it.
   */
  const [blanks, setBlanks] = useState<Lesson[]>(() => [createNewLesson(''), createNewLesson('')]);
  const typing = useRef<Typing | null>(null);
  /** Where a run of Tabs began: Enter goes back under it. */
  const tabbedFrom = useRef<ColumnId | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  /** What was used last: 'mouse', 'touch', 'pen' or 'key'. A click does not say so in every browser. */
  const used = useRef('');
  /** The press began in a cell. The click of a drag goes to what the two cells have in common. */
  const inCell = useRef(false);
  /** The cell a finger went down on. */
  const downAt = useRef<Place | null>(null);
  const lastTicked = useRef<UUID | null>(null);
  /** Lessons were selected since he was last in a cell. */
  const chosenLast = useRef(false);
  const touch = useMedia('(pointer: coarse)');
  useInSight('.cp-cell-box');

  const lessons = useMemo(() => new Map(data.lessons.map((l) => [l.id, l])), [data.lessons]);
  const unused = blanks.filter((b) => !lessons.has(b.id));
  if (unused.length < 2) setBlanks([...blanks, createNewLesson('')]);
  const blank = unused[0] ?? blanks[blanks.length - 1];
  const sheet = useMemo<Sheet>(() => ({ rows: [...rows.map((l) => l.id), ...(canAdd ? [blank.id] : [])], columns }), [rows, canAdd, blank.id, columns]);

  // A cell that is gone is not marked any more. The empty last row is always there: a mark on
  // one that was a lesson until Undo took it back is on the one that is empty now.
  const lost = marked && marked.at.row !== blank.id && !lessons.has(marked.at.row) && blanks.some((b) => b.id === marked.at.row);
  const mark = marked && holding(lost ? oneCell({ ...marked.at, row: blank.id }) : marked, sheet);
  if (mark !== marked) {
    setMarked(mark);
    if (!mark) {
      setWriting(null);
      setPicking(null);
    }
  }
  /** The cell went away, or the whole table did, while he was typing. */
  const lastWords = useEvent(() => {
    const problem = typing.current?.leave();
    typing.current = null;
    if (problem) store.toast(`${problem}.`);
  });
  useEffect(() => {
    if (!mark) lastWords();
  }, [mark, lastWords]);

  // A filter such as "without a theme" puts the cursor where the work is. On a touch screen
  // that would bring the keyboard up before he has chosen a lesson.
  const [startedIn, setStartedIn] = useState<ColumnId | undefined>();
  if (startIn !== startedIn) {
    setStartedIn(startIn);
    if (startIn && rows.length > 0 && !touch) setMarked(oneCell({ row: rows[0].id, column: startIn }));
  }

  const { year, sources, themes, references } = data;
  const names = useMemo(() => namesIn({ year, sources, themes, references }), [year, sources, themes, references]);
  /** The marked cells, in the order they are shown. The empty last row is no lesson. */
  const block = useMemo<Block | null>(
    () => mark && { rows: sheet.rows.filter((id) => mark.rows.includes(id) && lessons.has(id)), columns: columns.filter((c) => mark.columns.includes(c)) },
    [mark, sheet, lessons, columns],
  );
  const covered = block && block.rows.length > 1 ? block.rows : null;
  useEffect(() => {
    onBlock(covered ?? []);
  }, [covered, onBlock]);
  useEffect(
    () => () => {
      lastWords();
      onBlock([]);
    },
    [lastWords, onBlock],
  );

  useEffect(() => {
    chosenLast.current = selected.size > 0;
  }, [selected]);
  /**
   * He ticks two lessons and presses Delete: that is not meant for the cell that is still marked
   * somewhere else. Nothing that changes a cell unopened does so before he goes to one again.
   */
  const forLessons = () => {
    if (!chosenLast.current || selected.size === 0) return false;
    store.toast(`${lessonsWord(selected.size)} ${selected.size === 1 ? 'is' : 'are'} selected. What you can do with ${selected.size === 1 ? 'it' : 'them'} is in the bar below.`);
    return true;
  };

  // ---------------------------------------------------------------
  // The open cell
  // ---------------------------------------------------------------

  /** Names are picked, except where each quote of a lesson has its own: those are written `A / B`. */
  const picks = ({ row, column }: Place) => !!PICKED[column] && !(column === 'who' && splitSynthesis(lessons.get(row)?.body ?? '').length > 1);
  const fieldOf = (at: Place): NonNullable<RowProps['field']> => {
    const lesson = lessons.get(at.row);
    const text = lesson ? cellText(data, lesson, at.column) : '';
    return {
      column: at.column,
      text,
      name: `${labelOf(at.column)}, ${lesson?.number ?? 'a new lesson'}, ${text || 'empty'}`,
      open: !!writing,
      typed: writing?.typed ?? null,
      picks: !!PICKED[at.column],
      silent: !!picking?.tapped,
      locked,
    };
  };
  /** Writes what is typed in the open cell, and closes it. */
  const leave = () => {
    const { current: typed } = typing;
    typing.current = null;
    setWriting(null);
    const problem = typed?.leave();
    if (!typed || !problem) return;
    const mine = lessons.get(typed.id);
    const other = typed.column === 'number' && numberHolder(data, typed.id, typed.text);
    if (!mine || !other) store.toast(`${problem}.`);
    else {
      store.toast(`${problem}.`, {
        label: 'Swap them',
        run: () => store.change(`Swap ${mine.number} and ${other.number}`, (y) => swapNumbers(y, mine.id, other.id)),
      });
    }
  };
  const putBack = () => {
    typing.current?.putBack();
    typing.current = null;
    setWriting(null);
  };

  // ---------------------------------------------------------------
  // The keys
  // ---------------------------------------------------------------

  const field = () => box.current?.querySelector<HTMLTextAreaElement>('.cp-table-catcher, .cp-cell-editor');
  const focus = () => field()?.focus({ preventScroll: true });
  /** A finger that wants to type taps: on a tablet the keyboard would come up unasked. */
  const finger = () => used.current === 'touch' || used.current === 'pen';
  const show = () => box.current?.querySelector('.cp-td.at')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const unmark = () => {
    leave();
    setMarked(null);
    setPicking(null);
  };
  useImperativeHandle(ref, () => ({
    focus: () => {
      if (finger() || (!mark && used.current !== 'key')) return false;
      if (mark) focus();
      else setResting(true);
      return true;
    },
    unmark,
    show,
  }));

  /** Something else is open and has the keys: a window, a menu, a list of names. */
  const elsewhere = () => !!document.querySelector(ELSEWHERE);
  const takeKeys = () => {
    if (mark && !finger() && !elsewhere() && !document.activeElement?.closest(FIELDS)) focus();
  };
  const keysBack = useEvent(takeKeys);
  // A window, a menu or a message that closes leaves the focus to nobody. A marked cell takes it:
  // what is typed next is for that cell.
  useEffect(() => {
    if (document.activeElement === document.body) takeKeys();
  });
  const onClickAnywhere = useEvent((e: MouseEvent) => {
    if (e.detail === 0) return; // pressed with the keyboard, which stays where it is
    // What was pressed may be gone by now, like the star that is another star: the path is not.
    const on = (what: string) => e.composedPath().some((x) => x instanceof Element && x.matches(what));
    // On a control: its work is done, the keys come back. Beside everything: he has left the table.
    if (on(`button, a, label, input, ${FIELDS}, ${ELSEWHERE}`)) setTimeout(takeKeys);
    else if (!inCell.current) unmark();
  });
  const onKeyAnywhere = useEvent((e: KeyboardEvent) => {
    const el = e.target as Element;
    if (elsewhere() || el.closest?.(FIELDS)) return;
    const letter = e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (el.closest?.('button, a, input, [tabindex]') && !letter) return;
    focus();
    e.stopPropagation();
    // A letter lands in the field by itself, any other key is handed on.
    if (letter) return;
    e.preventDefault();
    field()?.dispatchEvent(new KeyboardEvent('keydown', e));
  });
  const has = !!mark;
  useEffect(() => {
    if (!has) return;
    window.addEventListener('click', onClickAnywhere);
    window.addEventListener('keydown', onKeyAnywhere, true);
    return () => {
      window.removeEventListener('click', onClickAnywhere);
      window.removeEventListener('keydown', onKeyAnywhere, true);
    };
  }, [has, onClickAnywhere, onKeyAnywhere]);

  // ---------------------------------------------------------------
  // Going from cell to cell
  // ---------------------------------------------------------------

  const go = (to: Place, extend = false) => {
    leave();
    chosenLast.current = false;
    setMarked(extend && mark ? stretch(mark, to, sheet) : oneCell(to));
    requestAnimationFrame(show);
  };
  /** The row under a lesson, as they stand now: behind the empty last row comes the next empty one. */
  const under = (row: UUID): UUID => {
    const all = canAdd ? [...sheet.rows, unused[1]?.id ?? blank.id] : sheet.rows;
    return all[all.indexOf(row) + 1] ?? row;
  };
  const afterTab = ({ row, column }: Place, by: 1 | -1): Place => {
    tabbedFrom.current ??= column;
    const c = columns.indexOf(column) + by;
    if (columns[c]) return { row, column: columns[c] };
    const r = sheet.rows.indexOf(row);
    if (by > 0) return under(row) === row || (row === blank.id && !typing.current) ? { row, column } : { row: under(row), column: columns[0] };
    return r > 0 ? { row: sheet.rows[r - 1], column: columns[columns.length - 1] } : { row, column };
  };
  const afterEnter = ({ row, column }: Place): Place => {
    const back = tabbedFrom.current;
    tabbedFrom.current = null;
    return { row: under(row), column: back && columns.includes(back) ? back : column };
  };

  // ---------------------------------------------------------------
  // Writing
  // ---------------------------------------------------------------

  /** The store says why nothing in a locked note opens. */
  const sayLocked = () => store.change('', (y) => y);
  const open = (at: Place, query = '') => {
    if (locked) sayLocked();
    else if (picks(at)) setPicking({ ids: covered && mark && mark.columns.includes(at.column) && covered.includes(at.row) ? covered : [at.row], query });
    else setWriting({ typed: null });
  };
  const type = (text: string) => {
    if (!mark || locked) return;
    const { row, column } = mark.at;
    // What he types into a cell of names adds one, also where each quote has its own: Enter opens those to be written.
    if (!writing && PICKED[column]) return setPicking({ ids: covered?.includes(row) && mark.columns.includes(column) ? covered : [row], query: text });
    typing.current ??= new Typing(store, row, column, {
      ...(lessons.has(row) ? {} : { fresh: blank }),
      onTaken: () => {
        typing.current = null;
        setWriting((w) => w && { typed: null });
      },
      onBoth: (both) => setWriting({ typed: both }),
    });
    typing.current.type(text);
    setWriting({ typed: text });
  };
  const commit = (to: To) => {
    if (!mark) return;
    if (to === 'all' && isRange(mark) && block) {
      const text = typing.current?.text ?? fieldOf(mark.at).text;
      typing.current?.forget();
      typing.current = null;
      setWriting(null);
      const now = store.getSnapshot().data;
      const result = pasteBlock(now, [[text]], block, { rows: rows.map((l) => l.id), columns });
      const said = sayPasted(result, now, 'filled');
      if (!store.change(`Fill ${result.cells} cells`, result.data, { toast: said }) && !locked) store.toast(said);
      return;
    }
    // Where it goes on is settled before anything is written: a new number moves the lesson away.
    const next = to === 'right' ? afterTab(mark.at, 1) : to === 'left' ? afterTab(mark.at, -1) : to === 'down' ? afterEnter(mark.at) : mark.at;
    go(next);
  };
  /** The lesson that is begun in the empty last row. */
  const begin = (y: CommonplaceYear, like: Partial<Lesson> = {}): CommonplaceYear => {
    if (y.lessons.some((l) => l.id === blank.id)) return y;
    const at = new Date().toISOString();
    return { ...y, lessons: [...y.lessons, { ...blank, ...like, id: blank.id, number: nextNumber(y), createdAt: at, updatedAt: at }] };
  };

  // ---------------------------------------------------------------
  // Clipboard
  // ---------------------------------------------------------------

  const copy = (e: React.ClipboardEvent) => {
    const chosen = chosenLast.current && selected.size > 0;
    const what = chosen ? { rows: rows.filter((l) => selected.has(l.id)).map((l) => l.id), columns } : block;
    if (!what || what.rows.length === 0) return;
    e.preventDefault();
    if (e.type === 'cut' && forLessons()) return;
    // With its numbers a block may come back from a spreadsheet: the headings say what is what.
    const copied = copyBlock(data, what, what.columns.length > 1 && what.columns.includes('number'));
    e.clipboardData.setData('text/plain', copied.text);
    e.clipboardData.setData('text/html', copied.html);
    if (e.type === 'cut') store.change(`Cut ${what.rows.length * what.columns.length} cells`, (y) => clearBlock(y, what));
    else if (chosen || what.rows.length > 1) store.toast(`${lessonsWord(what.rows.length)} copied.`);
  };

  const paste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const plain = e.clipboardData.getData('text/plain');
    const html = e.clipboardData.getData('text/html');
    // The empty last row is no lesson yet: a list pasted into it is a list, also when a tap has opened it.
    if (writing && mark?.at.row === blank.id && !e.currentTarget.value.trim()) leave();
    else if (writing) {
      // Into the open cell it goes like into any field, only without the marks a sheet puts around it.
      const bare = bareCell(plain, html);
      if (bare === plain) return;
      e.preventDefault();
      insertText(e.currentTarget, bare);
      return;
    }
    e.preventDefault();
    if (!mark || !block) return;
    if (locked) return sayLocked();
    if (forLessons()) return;
    const { text, cells, heading, columns: named } = readPaste(plain, html, mark.at.column, data);
    const values = cells ?? (text === undefined ? [] : [[text]]);
    const last = block.rows.length === 0; // the empty last row
    if (values.length === 0 || (last && !values.flat().some((v) => v.trim()))) return store.toast('There is nothing to paste.');
    if (last && text !== undefined) return begun(text);
    if (named ? named.includes('number') : hasNumbers(values, data)) {
      const page = cellsToText(heading ? [heading, ...values] : values, data, true);
      if (page) onPage(page, 'These cells carry lesson numbers, so they are matched by them. Look before they go in.');
      else store.toast('These cells hold nothing but numbers.');
      return;
    }
    const result = pasteBlock(data, values, block.rows.length > 0 ? block : { rows: [], columns: [mark.at.column] }, { rows: rows.map((l) => l.id), columns }, named ?? null);
    const said = sayPasted(result, data);
    const label = result.cells === 1 ? `Paste ${labelOf(mark.at.column).toLowerCase()}` : `Paste ${result.cells} cells`;
    if (!store.change(label, result.data, said ? { toast: said } : {}) && said) store.toast(said);
  };
  /** A text pasted into the empty last row is a new lesson; when it reads as several, he looks first. */
  const begun = (text: string) => {
    const { column } = mark!.at;
    if (column !== 'text') {
      const result = setCell(begin(data), blank.id, column, text);
      if (result.problem) store.toast(`${result.problem}.`);
      else add(result.data);
      return;
    }
    const read = readLessons(text, knownIn(data));
    if (read.lessons.length > 1) return onPage(text, `This looks like ${read.lessons.length} lessons. Look before they go in.`);
    const [one] = read.lessons;
    if (one?.number) return onPage(text, 'This lesson has a number, so it is matched by it. Look before it goes in.');
    // “Quote” — Name: the name goes where names go, if it is sure to be one and nothing is left over.
    const alone = { ...data, lessons: [] };
    const applied = wholeLesson(read) ? applyPlan(alone, makePlan(text, alone)) : null;
    const made = applied?.data.lessons.find((l) => l.id === applied.added[0]);
    if (applied && made) add(begin({ ...applied.data, lessons: data.lessons }, made));
    else add(setCell(begin(data), blank.id, 'text', text).data);
  };
  const add = (next: CommonplaceYear) => {
    const number = next.lessons.find((l) => l.id === blank.id)?.number;
    store.change(`Add ${number}`, next, { toast: [`${number} added.`, newNames(data, next)].filter(Boolean).join(' ') });
  };

  // ---------------------------------------------------------------
  // Keys while no cell is open
  // ---------------------------------------------------------------

  const walk = (e: React.KeyboardEvent) => {
    if (!mark) return;
    const ctrl = e.ctrlKey || e.metaKey;
    // With the Arabic layout on, Ctrl+Z says "ئ": then its place on the keyboard counts.
    const key = (e.key.length === 1 && e.key > '~' ? (/^Key(.)$/.exec(e.code)?.[1] ?? '') : e.key).toLowerCase();
    const step = (down: number, right: number) => {
      e.preventDefault();
      tabbedFrom.current = null;
      go(away(mark.at, down, right, sheet), e.shiftKey);
    };
    if (ctrl && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) store.redo();
      else store.undo();
    } else if (ctrl && key === 'y') {
      e.preventDefault();
      store.redo();
    } else if (ctrl && key === 'a') {
      e.preventDefault();
      chosenLast.current = false;
      if (rows.length > 0) setMarked(stretch(oneCell({ row: rows[0].id, column: columns[0] }), { row: rows[rows.length - 1].id, column: columns[columns.length - 1] }, sheet));
    } else if (ctrl && key === 'd') {
      e.preventDefault();
      if (!block || forLessons()) return;
      // One cell: the one above it is copied down.
      const above = rows[rows.findIndex((l) => l.id === mark.at.row) - 1];
      const down = block.rows.length > 1 || !above ? block : { ...block, rows: [above.id, ...block.rows] };
      if (down.rows.length < 2) return;
      const n = down.rows.length - 1;
      store.change(`Fill ${n} rows`, (y) => fillDown(y, down), n > 1 ? { toast: `Filled down ${n} rows.` } : {});
    } else if (ctrl || e.altKey) {
      // In the unseen field these would take a word away.
      if (e.key === 'Backspace' || e.key === 'Delete') e.preventDefault();
    } else if (e.key === 'ArrowUp') step(-1, 0);
    else if (e.key === 'ArrowDown') step(1, 0);
    else if (e.key === 'ArrowLeft') step(0, -1);
    else if (e.key === 'ArrowRight') step(0, 1);
    else if (e.key === 'Home') step(0, -columns.length);
    else if (e.key === 'End') step(0, columns.length);
    else if (e.key === 'PageDown') step(10, 0);
    else if (e.key === 'PageUp') step(-10, 0);
    else if (e.key === 'Tab') {
      e.preventDefault();
      go(afterTab(mark.at, e.shiftKey ? -1 : 1));
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      open(mark.at);
    } else if (e.key === 'F6') {
      if (!covered && selected.size === 0) return;
      e.preventDefault();
      onBar();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      tabbedFrom.current = null;
      if (isRange(mark)) setMarked(oneCell(mark.at));
      else if (selected.size > 0) onSelect(new Set());
      else {
        unmark();
        setResting(true);
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (!block || block.rows.length === 0 || forLessons()) return;
      const [column, ...others] = block.columns.filter((c) => c !== 'number');
      if (!column) return;
      const cells = block.rows.length * (others.length + 1);
      const what = `${labelOf(column)} of ${lessons.get(block.rows[0])!.number}`;
      // One key can wipe a whole passage: that is said.
      const said = cells > 1 ? `${cells} cells cleared.` : PROSE.has(column) ? `${what} cleared.` : '';
      store.change(cells > 1 ? `Clear ${cells} cells` : what, (y) => clearBlock(y, block), said ? { toast: said } : {});
    } else if (e.key === ' ') {
      e.preventDefault();
      if (lessons.has(mark.at.row)) onOpen(mark.at.row);
    } else if (locked && e.key.length === 1) sayLocked();
  };
  /** The keyboard comes in through the door, and stands on the first cell. */
  const enter = () => {
    setResting(false);
    chosenLast.current = false;
    if (sheet.rows.length > 0) setMarked(oneCell({ row: sheet.rows[0], column: columns[0] }));
  };

  // ---------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------

  const press = (e: React.PointerEvent, at: Place) => {
    if ((e.target as HTMLElement).closest('button, input, textarea')) return;
    tabbedFrom.current = null;
    if (e.pointerType !== 'mouse') {
      downAt.current = at; // a tap is a click, a drag scrolls
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    chosenLast.current = false;
    const again = mark && !isRange(mark) && samePlace(mark.at, at) && document.activeElement === field();
    if (e.shiftKey && mark) {
      leave();
      setMarked(stretch(mark, at, sheet));
      return;
    }
    dragging.current = true;
    if (again) {
      if (!writing) open(at);
      return;
    }
    leave();
    setMarked(oneCell(at));
    if (mark && samePlace(mark.at, at)) focus();
  };
  const drag = (e: React.PointerEvent, at: Place) => {
    if (!dragging.current || e.buttons !== 1 || !mark || writing || picking) return;
    setMarked(stretch(mark, at, sheet));
  };
  useEffect(() => {
    const down = (e: PointerEvent) => {
      used.current = e.pointerType;
      inCell.current = !!(e.target as Element).closest?.('[data-cell]');
      downAt.current = null;
    };
    const key = () => {
      used.current = 'key';
    };
    const up = () => {
      dragging.current = false;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerup', up);
    // Back from another window: the caret is where it was.
    window.addEventListener('focus', keysBack);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('focus', keysBack);
    };
  }, [keysBack]);
  /** Dragged to the edge, the sheet goes on, as any sheet does, and the mark with it. */
  const reach = useEvent((x: number, y: number): boolean => {
    const el = box.current;
    if (!el || !dragging.current || !mark || writing || picking) return false;
    const { left, right, top, bottom } = el.getBoundingClientRect();
    const head = el.querySelector('.cp-tr-head')?.getBoundingClientRect().bottom ?? top;
    const past = (at: number, from: number, to: number) => (at > to - EDGE ? Math.min(24, at - to + EDGE) : at < from + EDGE ? Math.max(-24, at - from - EDGE) : 0);
    const [across, down] = [past(x, left, right), past(y, head, bottom)];
    const outside = x < left || x > right || y < head || y > bottom;
    if ((!across && !down) || (!outside && !isRange(mark))) return false;
    const { scrollLeft, scrollTop } = el;
    el.scrollLeft += across / 2;
    el.scrollTop += down / 2;
    const under = document.elementFromPoint(Math.min(right - 4, Math.max(left + 4, x)), Math.min(bottom - 4, Math.max(head + 4, y)));
    const [row, column] = (under?.closest('[data-cell]')?.getAttribute('data-cell') ?? '').split(':').map(Number);
    if (sheet.rows[row] && sheet.columns[column]) setMarked(stretch(mark, { row: sheet.rows[row], column: sheet.columns[column] }, sheet));
    return el.scrollTop !== scrollTop || el.scrollLeft !== scrollLeft;
  });
  useEffect(() => {
    let frame = 0;
    let at = { x: 0, y: 0 };
    const go = () => {
      frame = reach(at.x, at.y) ? requestAnimationFrame(go) : 0;
    };
    const move = (e: PointerEvent) => {
      if (!dragging.current || e.buttons !== 1) return;
      at = { x: e.clientX, y: e.clientY };
      frame ||= requestAnimationFrame(go);
    };
    window.addEventListener('pointermove', move);
    return () => {
      window.removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
    };
  }, [reach]);
  const tick = (id: UUID, range: boolean) => {
    const next = new Set(selected);
    const from = lastTicked.current ? rows.findIndex((l) => l.id === lastTicked.current) : -1;
    const to = rows.findIndex((l) => l.id === id);
    if (range && from >= 0) for (const l of rows.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(l.id);
    else if (next.has(id)) next.delete(id);
    else next.add(id);
    lastTicked.current = id;
    onSelect(next);
  };
  const tap = (e: React.MouseEvent, at: Place) => {
    // Finger and pen: the first tap opens the cell, in a field the keyboard belongs to.
    if (used.current === 'mouse' || (e.target as HTMLElement).closest('button, input, textarea')) return;
    if (selecting) {
      if (lessons.has(at.row)) tick(at.row, false);
      return;
    }
    leave();
    chosenLast.current = false;
    // In a locked note there is nothing to write: a tap opens the lesson, to be read in full.
    if ((at.column === 'number' || locked) && lessons.has(at.row)) {
      onOpen(at.row);
      return;
    }
    const to = at.column === 'number' ? { ...at, column: 'text' as const } : at;
    setMarked(oneCell(to));
    if (picks(to)) setPicking({ ids: [to.row], query: '', tapped: true });
    else setWriting({ typed: null });
  };

  const actions: Actions = {
    walk: useEvent(walk),
    copy: useEvent(copy),
    paste: useEvent(paste),
    type: useEvent(type),
    commit: useEvent(commit),
    leave: useEvent(leave),
    putBack: useEvent(putBack),
    press: useEvent(press),
    drag: useEvent(drag),
    tap: useEvent(tap),
    tick: useEvent(tick),
    hold: useEvent((id: UUID) => {
      downAt.current = null;
      leave();
      tick(id, selecting);
    }),
    star: useEvent((l: Lesson) => {
      store.change(l.important ? `Star off ${l.number}` : `Star ${l.number}`, (y) => setImportant(y, [l.id], !l.important));
    }),
    open: useEvent(onOpen),
  };
  const [steady] = useState(actions);

  const widths = columns.map((c) => {
    if (c === 'number') return 'var(--cp-number)';
    const { width, least } = COLUMNS.find((x) => x.id === c)!;
    return `minmax(${least}px, ${c === 'text' ? '1fr' : c === 'reflection' || c === 'title' || c === 'original' ? '0.7fr' : `${width}px`})`;
  });
  const least = columns.reduce((sum, c) => sum + (c === 'number' ? 0 : COLUMNS.find((x) => x.id === c)!.least), 0);
  // "26#100" fits its column. "2026#100" needs more room, or its last sign goes under the words beside it.
  const signs = rows.reduce((most, l) => Math.max(most, l.number.length), 7);

  return (
    <div
      ref={box}
      className={`cp-table ${full ? 'cp-table-full' : ''} ${selecting || selected.size > 0 ? 'cp-table-selecting' : ''} ${picking ? 'cp-table-picking' : ''}`}
      role="grid"
      aria-label="Lessons"
      aria-rowcount={rows.length + 1}
      // The app's one-letter shortcuts keep quiet as long as a cell is marked.
      data-takes-keys={mark ? '' : undefined}
      // A long cell folds up as soon as another one is touched, and that one moves away from under the
      // finger. The tap is still meant for it, though the click finds only the table.
      onClick={(e) => {
        if (used.current !== 'mouse' && downAt.current && !(e.target as Element).closest('[data-cell]')) tap(e, downAt.current);
      }}
      // What goes under the number and the words gets a line to go under.
      onScroll={(e) => e.currentTarget.toggleAttribute('data-aside', e.currentTarget.scrollLeft > 0)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || mark || selected.size === 0) return;
        e.stopPropagation();
        onSelect(new Set());
      }}
      style={
        {
          '--cp-columns': widths.join(' '),
          '--cp-table-width': `calc(${least}px + var(--cp-number))`,
          ...(signs > 7 ? { '--cp-number': `${(4.875 + 0.45 * (Math.min(signs, 14) - 7)).toFixed(3)}rem` } : {}),
        } as React.CSSProperties
      }
    >
      {!mark && (
        <div
          ref={(el) => {
            if (el && resting) el.focus({ preventScroll: true });
          }}
          className="cp-table-door"
          tabIndex={0}
          aria-label="Lessons. The arrow keys go from cell to cell."
          onFocus={() => !resting && enter()}
          onBlur={() => setResting(false)}
          onKeyDown={(e) => {
            if (!/^(Arrow|Enter$|Home$|End$)/.test(e.key)) return;
            e.preventDefault();
            enter();
          }}
        />
      )}
      <div className="cp-tr cp-tr-head" role="row">
        {columns.map((c) => (
          <div key={c} className={`cp-th cp-td-${c}`} role="columnheader">
            {labelOf(c)}
          </div>
        ))}
      </div>
      {sheet.rows.map((id, r) => (
        <Row
          key={id}
          id={id}
          r={r}
          lesson={lessons.get(id) ?? null}
          names={names}
          columns={columns}
          selected={selected.has(id)}
          selecting={selecting}
          marked={mark && isRange(mark) && mark.rows.includes(id) ? mark.columns : null}
          field={mark?.at.row === id ? fieldOf(mark.at) : null}
          locked={locked}
          actions={steady}
        />
      ))}
      {picking && mark && PICKED[mark.at.column] && (
        <Picker
          key={`${mark.at.row}:${mark.at.column}`}
          kind={PICKED[mark.at.column]!}
          data={data}
          lessons={picking.ids.flatMap((id) => lessons.get(id) ?? [])}
          anchor={() => box.current?.querySelector('.cp-td.at')?.getBoundingClientRect() ?? null}
          query={picking.query}
          // A theme for one lesson after the other: two taps each, on the cell and on the name.
          goesOn="[data-cell]:not(.cp-td-number)"
          onPick={(names, on) => link(store, PICKED[mark.at.column]!, picking.ids, names, on, (y) => (picking.ids.includes(blank.id) ? begin(y) : y))}
          onClose={(next) => {
            setPicking(null);
            if (next === 'down') go(afterEnter(mark.at));
            else if (next === 'right') go(afterTab(mark.at, 1));
            else if (finger()) setMarked(null);
            else focus();
          }}
        />
      )}
    </div>
  );
}

/** What a cell can ask for; the same object for the life of the table. */
interface Actions extends FieldActions {
  press: (e: React.PointerEvent, at: Place) => void;
  drag: (e: React.PointerEvent, at: Place) => void;
  tap: (e: React.MouseEvent, at: Place) => void;
  tick: (id: UUID, range: boolean) => void;
  hold: (id: UUID) => void;
  star: (lesson: Lesson) => void;
  open: (id: UUID) => void;
}

interface RowProps {
  id: UUID;
  /** Where it stands, for drawing only. */
  r: number;
  /** Null in the empty last row. */
  lesson: Lesson | null;
  names: Names;
  columns: ColumnId[];
  selected: boolean;
  selecting: boolean;
  /** The columns of the range that goes through it. */
  marked: ColumnId[] | null;
  /** The field of the marked cell, when it is in this row. */
  field: Omit<React.ComponentProps<typeof Field>, 'actions'> | null;
  locked: boolean;
  actions: Actions;
}

const Row = memo(function Row({ id, r, lesson, names, columns, selected, selecting, marked, field, locked, actions }: RowProps) {
  const hold = useLongPress(() => lesson && actions.hold(id));
  const star = lesson?.important ? 'Remove star' : 'Star';
  return (
    <div className={`cp-tr ${lesson ? '' : 'cp-tr-add'} ${selected ? 'selected' : ''} ${lesson?.important ? 'starred' : ''}`} role="row" aria-selected={selected} {...hold}>
      {columns.map((c, i) => {
        const at = { row: id, column: c };
        const mine = field?.column === c ? field : null;
        return (
          <div
            key={c}
            className={`cp-td cp-td-${c} ${mine ? 'at' : ''} ${marked?.includes(c) ? 'in' : ''} ${mine?.open ? 'live' : ''}`}
            role="gridcell"
            data-cell={`${r}:${i}`}
            onPointerDown={(e) => actions.press(e, at)}
            onPointerEnter={(e) => actions.drag(e, at)}
            onClick={(e) => actions.tap(e, at)}
          >
            {lesson ? <Cell lesson={lesson} column={c} names={names} /> : c === 'text' && <span className="cp-tr-add-hint">Write the next lesson here</span>}
            {mine && <Field key="field" {...mine} actions={actions} />}
            {c === 'number' && lesson && (
              <>
                <input
                  type="checkbox"
                  className="cp-check"
                  checked={selected}
                  aria-label={`Select ${lesson.number}`}
                  tabIndex={-1}
                  onChange={() => {}}
                  onClick={(e) => actions.tick(id, e.shiftKey)}
                />
                {!selecting && (
                  <button type="button" className={`cp-star ${lesson.important ? 'on' : ''}`} disabled={locked} onClick={() => actions.star(lesson)} aria-label={star} aria-pressed={lesson.important} title={star} tabIndex={-1}>
                    {lesson.important ? <StarFilledIcon size={12} /> : <StarOutlineIcon size={12} />}
                  </button>
                )}
                <button type="button" className="cp-td-open" onClick={() => actions.open(id)} tabIndex={-1} title="Open the lesson (Space)">
                  Open
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
});

function Cell({ lesson, column, names }: { lesson: Lesson; column: ColumnId; names: Names }) {
  switch (column) {
    case 'number':
      return <span className="cp-td-number">{lesson.number}</span>;
    case 'text':
      return (
        <div className="cp-td-in" dir="auto">
          {lesson.title && <strong>{lesson.title}</strong>}
          {lesson.body}
        </div>
      );
    case 'date':
      return <span className="cp-td-in">{lesson.date ? writeDate(lesson.date, names.year) : ''}</span>;
    case 'title':
    case 'reflection':
    case 'original':
      return (
        <div className="cp-td-in" dir="auto">
          {column === 'title' ? lesson.title : column === 'reflection' ? lesson.reflection : lesson.originalText}
        </div>
      );
    default:
      return (
        <div className="cp-td-in" dir="auto">
          {showLinks(lesson, column, names)}
        </div>
      );
  }
}
