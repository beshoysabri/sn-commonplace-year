import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createNewLesson } from '../../lib/data';
import { splitSynthesis } from '../../lib/fragments';
import { useEvent, useLongPress, useMedia } from '../../lib/hooks';
import { StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { writeDate } from '../../lib/lesson-text';
import { nextNumber } from '../../lib/numbering';
import { setImportant, type LinkKind } from '../../lib/ops';
import { rowsFromHtml } from '../../lib/reading/cells';
import type { YearStore } from '../../lib/store';
import {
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
  readClipboard,
  showLinks,
  swapNumbers,
  type Block,
  type ColumnId,
  type Names,
} from '../../lib/table';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { Field, type FieldActions, type To } from './Field';
import { lessonsWord, link } from './kinds';
import { away, holding, isRange, oneCell, samePlace, stretch, type Mark, type Place, type Sheet } from './mark';
import { Picker } from './Picker';
import { Typing } from './typing';

const PICKED: Partial<Record<ColumnId, LinkKind>> = { who: 'sources', themes: 'themes', from: 'references' };
const labelOf = (column: ColumnId) => COLUMNS.find((c) => c.id === column)!.label;
/** What takes typing by itself, and what is open above the table. */
const FIELDS = 'input:not([type="checkbox"]), textarea, select';
const ELSEWHERE = '[role="dialog"], [data-takes-keys]:not(.cp-table)';

export interface TableHandle {
  /** The keys come back to the marked cell, or to the table. False when they are not wanted here. */
  focus: () => boolean;
  unmark: () => void;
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
  /** Cells that carry lesson numbers go to the page, where they are matched. */
  onNumbered: (text: string) => void;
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
export function Table({ ref, store, data, rows, columns, full, locked, selecting, selected, onSelect, onBlock, onOpen, onNumbered, onBar, startIn, canAdd }: TableProps) {
  const [marked, setMarked] = useState<Mark | null>(null);
  /** The marked cell is open; `typed` is null as long as he only looks at it. */
  const [writing, setWriting] = useState<{ typed: string | null } | null>(null);
  /** Names are being picked for these lessons. */
  const [picking, setPicking] = useState<{ ids: UUID[]; query: string } | null>(null);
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
  const lastTicked = useRef<UUID | null>(null);
  const touch = useMedia('(pointer: coarse)');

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
      picks: picks(at),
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
    else if (!on('[data-cell]')) unmark();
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
    setMarked(extend && mark ? stretch(mark, to, sheet) : oneCell(to));
    requestAnimationFrame(() => box.current?.querySelector('.cp-td.at')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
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
    if (!writing && picks(mark.at)) return open(mark.at, text);
    typing.current ??= new Typing(store, row, column, {
      ...(lessons.has(row) ? {} : { fresh: blank }),
      onTaken: () => {
        typing.current = null;
        setWriting((w) => w && { typed: null });
      },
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
      const result = pasteBlock(store.getSnapshot().data, [[text]], block, { rows: rows.map((l) => l.id), columns });
      store.change(`Fill ${result.cells} cells`, result.data, { toast: `${result.cells} cells filled.` });
      return;
    }
    // Where it goes on is settled before anything is written: a new number moves the lesson away.
    const next = to === 'right' ? afterTab(mark.at, 1) : to === 'left' ? afterTab(mark.at, -1) : to === 'down' ? afterEnter(mark.at) : mark.at;
    go(next);
  };
  /** The lesson that is begun in the empty last row. */
  const begin = (y: CommonplaceYear): CommonplaceYear => {
    if (!picking?.ids.includes(blank.id) || y.lessons.some((l) => l.id === blank.id)) return y;
    const at = new Date().toISOString();
    return { ...y, lessons: [...y.lessons, { ...blank, number: nextNumber(y), createdAt: at, updatedAt: at }] };
  };

  // ---------------------------------------------------------------
  // Clipboard
  // ---------------------------------------------------------------

  const copy = (e: React.ClipboardEvent) => {
    if (!block || block.rows.length === 0) return;
    e.preventDefault();
    const whole = block.rows.length === rows.length && block.columns.length === columns.length;
    const copied = copyBlock(data, block, whole);
    e.clipboardData.setData('text/plain', copied.text);
    e.clipboardData.setData('text/html', copied.html);
    if (e.type === 'cut') store.change(`Cut ${block.rows.length * block.columns.length} cells`, (y) => clearBlock(y, block));
    else if (block.rows.length > 1) store.toast(`${lessonsWord(block.rows.length)} copied.`);
  };

  const paste = (e: React.ClipboardEvent) => {
    if (writing) return;
    e.preventDefault();
    if (!mark || !block) return;
    const { column } = mark.at;
    const values = readClipboard(e.clipboardData.getData('text/plain'), rowsFromHtml(e.clipboardData.getData('text/html')), column);
    if (values.length === 0) return;
    if (hasNumbers(values, data)) {
      const text = cellsToText(values, data);
      if (text) onNumbered(text);
      return;
    }
    const result = pasteBlock(data, values, block, { rows: rows.map((l) => l.id), columns });
    const people = result.data.sources.length - data.sources.length;
    const said = [
      result.cells === 1 ? '' : `${result.cells} cells pasted`,
      result.added.length ? `${lessonsWord(result.added.length)} added` : '',
      people > 0 ? `${people} new ${people === 1 ? 'person' : 'people'}` : '',
      result.homeless ? `${result.homeless} rows had no lesson` : '',
      ...result.problems.slice(0, 1),
    ].filter(Boolean);
    store.change(`Paste ${result.cells} cells`, result.data, said.length > 0 ? { toast: `${said.join(', ')}.` } : {});
  };

  // ---------------------------------------------------------------
  // Keys while no cell is open
  // ---------------------------------------------------------------

  const walk = (e: React.KeyboardEvent) => {
    if (!mark) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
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
      if (rows.length > 0) setMarked(stretch(oneCell({ row: rows[0].id, column: columns[0] }), { row: rows[rows.length - 1].id, column: columns[columns.length - 1] }, sheet));
    } else if (ctrl && key === 'd') {
      e.preventDefault();
      if (!block || locked) return;
      // One cell: the one above it is copied down.
      const above = rows[rows.findIndex((l) => l.id === mark.at.row) - 1];
      const down = block.rows.length > 1 || !above ? block : { ...block, rows: [above.id, ...block.rows] };
      if (down.rows.length < 2) return;
      const n = down.rows.length - 1;
      store.change(`Fill ${n} rows`, (y) => fillDown(y, down), n > 1 ? { toast: `Filled down ${n} rows.` } : {});
    } else if (ctrl || e.altKey) return;
    else if (e.key === 'ArrowUp') step(-1, 0);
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
      if (!block || block.rows.length === 0) return;
      const cells = block.rows.length * block.columns.filter((c) => c !== 'number').length;
      if (cells > 0) store.change(cells === 1 ? 'Clear a cell' : `Clear ${cells} cells`, (y) => clearBlock(y, block), cells > 1 ? { toast: `${cells} cells cleared.` } : {});
    } else if (e.key === ' ') {
      e.preventDefault();
      if (lessons.has(mark.at.row)) onOpen(mark.at.row);
    } else if (locked && e.key.length === 1) sayLocked();
  };
  /** The keyboard comes in through the door, and stands on the first cell. */
  const enter = () => {
    setResting(false);
    if (sheet.rows.length > 0) setMarked(oneCell({ row: sheet.rows[0], column: columns[0] }));
  };

  // ---------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------

  const press = (e: React.PointerEvent, at: Place) => {
    if ((e.target as HTMLElement).closest('button, input, textarea')) return;
    tabbedFrom.current = null;
    if (e.pointerType !== 'mouse') return; // a tap is a click, a drag scrolls
    if (e.button !== 0) return;
    e.preventDefault();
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
    // In a locked note there is nothing to write: a tap opens the lesson, to be read in full.
    if ((at.column === 'number' || locked) && lessons.has(at.row)) {
      onOpen(at.row);
      return;
    }
    const to = at.column === 'number' ? { ...at, column: 'text' as const } : at;
    setMarked(oneCell(to));
    if (picks(to)) setPicking({ ids: [to.row], query: '' });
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
    const { width, least } = COLUMNS.find((x) => x.id === c)!;
    return `minmax(${least}px, ${c === 'text' ? '1fr' : c === 'reflection' || c === 'title' || c === 'original' ? '0.7fr' : `${width}px`})`;
  });
  const least = columns.reduce((sum, c) => sum + COLUMNS.find((x) => x.id === c)!.least, 0);

  return (
    <div
      ref={box}
      className={`cp-table ${full ? 'cp-table-full' : ''} ${selecting || selected.size > 0 ? 'cp-table-selecting' : ''} ${picking ? 'cp-table-picking' : ''}`}
      role="grid"
      aria-label="Lessons"
      aria-rowcount={rows.length + 1}
      // The app's one-letter shortcuts keep quiet as long as a cell is marked.
      data-takes-keys={mark ? '' : undefined}
      style={{ '--cp-columns': widths.join(' '), '--cp-table-width': `${least}px` } as React.CSSProperties}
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
          onPick={(names, on) => link(store, PICKED[mark.at.column]!, picking.ids, names, on, begin)}
          onClose={(next) => {
            setPicking(null);
            if (next === 'down') go(afterEnter(mark.at));
            else if (next === 'right') go(afterTab(mark.at, 1));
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
