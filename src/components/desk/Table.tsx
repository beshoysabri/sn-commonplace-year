import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEvent, useGrow } from '../../lib/hooks';
import { StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { ensureNamed, setImportant, setLink, tidyNames, type Entity, type LinkKind } from '../../lib/ops';
import { rowsFromHtml } from '../../lib/reading/cells';
import { splitSynthesis } from '../../lib/fragments';
import { writeDate } from '../../lib/lesson-text';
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
  pasteBlock,
  readClipboard,
  setCell,
  showLinks,
  swapNumbers,
  type Block,
  type ColumnId,
  type Names,
} from '../../lib/table';
import { createNewLesson } from '../../lib/data';
import { nextNumber } from '../../lib/numbering';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { Picker } from './Picker';

/** Where to go after a cell is written; 'all' writes it into every selected cell. */
type To = 'down' | 'right' | 'left' | 'all';

const PICKED: Partial<Record<ColumnId, LinkKind>> = { who: 'sources', themes: 'themes', from: 'references' };
const PROSE = new Set<ColumnId>(['text', 'title', 'reflection', 'original']);

interface Spot {
  r: number;
  c: number;
}

interface TableProps {
  store: YearStore;
  data: CommonplaceYear;
  rows: Lesson[];
  columns: ColumnId[];
  /** Show texts in full instead of three lines. */
  full: boolean;
  selected: Set<UUID>;
  onSelect: (ids: Set<UUID>) => void;
  /** The rows a block of cells covers, for the selection bar. */
  onBlock: (ids: UUID[]) => void;
  onOpen: (id: UUID) => void;
  /** Cells that carry lesson numbers go to the page, where they are matched. */
  onNumbered: (text: string) => void;
  /** A column to start in, when a filter asks for one. */
  startIn?: ColumnId;
  /** The empty last row, where typing adds a lesson. */
  canAdd: boolean;
}

/**
 * The year as a sheet. While a cell is selected the focus sits in a hidden
 * text area: it takes the typing (accents, Arabic and all), the pasting and
 * the copying, and keeps the app's one-letter shortcuts quiet.
 */
export function Table({ store, data, rows, columns, full, selected, onSelect, onBlock, onOpen, onNumbered, startIn, canAdd }: TableProps) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [from, setFrom] = useState<Spot | null>(null);
  const [editing, setEditing] = useState<{ spot: Spot; text: string; caret: 'end' | 'all' } | null>(null);
  const [picking, setPicking] = useState<{ spot: Spot; query: string; anchor: DOMRect } | null>(null);
  /** Where a run of Tabs began: Enter goes back under it. */
  const tabStart = useRef<number | null>(null);
  const catcher = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  /** What pressed last. The click that follows does not say so in every browser. */
  const pointer = useRef('');
  const lastRow = rows.length + (canAdd ? 0 : -1);

  const { year, sources, themes, references } = data;
  const names = useMemo(() => namesIn({ year, sources, themes, references }), [year, sources, themes, references]);
  const block = useMemo(() => {
    if (!spot) return null;
    const a = from ?? spot;
    return {
      top: Math.min(a.r, spot.r),
      bottom: Math.max(a.r, spot.r),
      left: Math.min(a.c, spot.c),
      right: Math.max(a.c, spot.c),
    };
  }, [spot, from]);
  const blockOf = useCallback(
    (): Block | null =>
      block && {
        rows: rows.slice(block.top, block.bottom + 1).map((l) => l.id),
        columns: columns.slice(block.left, block.right + 1),
      },
    [block, rows, columns],
  );

  useEffect(() => {
    onBlock(block && block.bottom > block.top ? rows.slice(block.top, block.bottom + 1).map((l) => l.id) : []);
  }, [block, rows, onBlock]);

  const cellAt = (s: Spot) => box.current?.querySelector<HTMLElement>(`[data-cell="${s.r}:${s.c}"]`) ?? null;
  const focusGrid = () => catcher.current?.focus({ preventScroll: true });

  const go = (to: Spot, extend = false, last = lastRow) => {
    const next = { r: Math.max(0, Math.min(last, to.r)), c: Math.max(0, Math.min(columns.length - 1, to.c)) };
    setSpot(next);
    if (!extend) setFrom(null);
    else setFrom((f) => f ?? spot);
    requestAnimationFrame(() => cellAt(next)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  };

  // A filter such as "without a theme" puts the cursor where the work is.
  const [startedIn, setStartedIn] = useState<ColumnId | undefined>();
  if (startIn !== startedIn) {
    setStartedIn(startIn);
    const c = startIn ? columns.indexOf(startIn) : -1;
    if (c >= 0 && rows.length > 0) {
      setSpot({ r: 0, c });
      setFrom(null);
    }
  }
  useEffect(() => {
    if (startIn) focusGrid();
  }, [startIn]);

  // ---------------------------------------------------------------
  // Editing
  // ---------------------------------------------------------------

  const open = (s: Spot, typed?: string) => {
    const column = columns[s.c];
    const lesson = rows[s.r];
    const kind = PICKED[column];
    if (kind && lesson && !(kind === 'sources' && splitSynthesis(lesson.body).length > 1)) {
      const el = cellAt(s);
      if (el) setPicking({ spot: s, query: typed ?? '', anchor: el.getBoundingClientRect() });
      return;
    }
    const now = lesson ? cellText(data, lesson, column) : '';
    // In a passage, a stray key must not wipe the words: typing adds to them.
    const text = typed === undefined ? now : PROSE.has(column) ? now + typed : typed;
    setEditing({ spot: s, text, caret: 'end' });
  };

  const commit = (value: string, to?: To) => {
    if (!editing) return;
    const s = editing.spot;
    const column = columns[s.c];
    const lesson = rows[s.r];
    const adds = !lesson && !!value.trim();
    setEditing(null);
    const b = blockOf();
    if (to === 'all' && b && b.rows.length * b.columns.length > 1) {
      const result = pasteBlock(data, [[value]], b, { rows: rows.map((l) => l.id), columns });
      store.change(`Fill ${result.cells} cells`, result.data, { toast: `${result.cells} cells filled.` });
    } else if (adds) addRow(column, value);
    else if (lesson && value !== cellText(data, lesson, column)) write(lesson, column, value);
    // A lesson that was just written stands where the empty row was.
    const last = lastRow + (adds ? 1 : 0);
    if (to === 'down') go(enter(s), false, last);
    if (to === 'right' || to === 'left') tab(s, to === 'right' ? 1 : -1, last);
    focusGrid();
  };

  const write = (lesson: Lesson, column: ColumnId, value: string) => {
    const result = setCell(data, lesson.id, column, value);
    const label = COLUMNS.find((c) => c.id === column)!.label;
    store.change(`${label} of ${lesson.number}`, tidyNames(data, result.data));
    if (!result.problem) return;
    const other = column === 'number' ? data.lessons.find((l) => l.id !== lesson.id && sameNumber(l.number, value)) : null;
    if (other) {
      store.toast(`${value.trim()} is another lesson.`, {
        label: 'Swap them',
        run: () => store.change(`Swap ${lesson.number} and ${other.number}`, (y) => swapNumbers(y, lesson.id, other.id)),
      });
    } else store.toast(`${result.problem}.`);
  };

  const addRow = (column: ColumnId, value: string) => {
    const lesson = createNewLesson(nextNumber(data));
    const year = { ...data, lessons: [...data.lessons, lesson] };
    const result = setCell(year, lesson.id, column, value);
    store.change(`Add ${lesson.number}`, result.data);
    if (result.problem) store.toast(`${result.problem}.`);
  };

  const pick = (kind: LinkKind, lessons: Lesson[], entity: Entity | string, on: boolean) => {
    const ids = lessons.map((l) => l.id);
    const name = typeof entity === 'string' ? entity : 'title' in entity ? entity.title : entity.name;
    const many = ids.length > 1;
    store.change(
      on ? `“${name}” on ${count(ids.length)}` : `“${name}” off ${count(ids.length)}`,
      (y) => {
        const made = typeof entity === 'string' ? ensureNamed(y, kind, [entity]) : { data: y, ids: [entity.id] };
        return tidyNames(y, setLink(made.data, ids, kind, made.ids[0], on));
      },
      many ? { toast: on ? `“${name}” on ${count(ids.length)}.` : `“${name}” taken off ${count(ids.length)}.` } : {},
    );
  };

  // ---------------------------------------------------------------
  // Clipboard
  // ---------------------------------------------------------------

  const onCopy = (e: React.ClipboardEvent) => {
    const b = blockOf();
    if (!b || b.rows.length === 0) return;
    e.preventDefault();
    const whole = b.rows.length === rows.length && b.columns.length === columns.length;
    const copied = copyBlock(data, b, whole);
    e.clipboardData.setData('text/plain', copied.text);
    e.clipboardData.setData('text/html', copied.html);
    if (e.type === 'cut') {
      store.change(`Cut ${b.rows.length * b.columns.length} cells`, (y) => clearBlock(y, b));
    } else if (b.rows.length > 1) store.toast(`${count(b.rows.length)} copied.`);
  };

  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    if (!spot) return;
    const column = columns[spot.c];
    const values = readClipboard(e.clipboardData.getData('text/plain'), rowsFromHtml(e.clipboardData.getData('text/html')), column);
    if (values.length === 0) return;
    if (hasNumbers(values, data)) {
      const text = cellsToText(values, data);
      if (text) onNumbered(text);
      return;
    }
    const b = blockOf() ?? { rows: [], columns: [column] };
    const result = pasteBlock(data, values, b, { rows: rows.map((l) => l.id), columns });
    const people = result.data.sources.length - data.sources.length;
    const said = [
      result.cells === 1 ? '' : `${result.cells} cells pasted`,
      result.added.length ? `${count(result.added.length)} added` : '',
      people > 0 ? `${people} new ${people === 1 ? 'person' : 'people'}` : '',
      result.homeless ? `${result.homeless} rows had no lesson` : '',
      ...result.problems.slice(0, 1),
    ].filter(Boolean);
    store.change(`Paste ${result.cells} cells`, result.data, said.length > 0 ? { toast: `${said.join(', ')}.` } : {});
  };

  // ---------------------------------------------------------------
  // Keys
  // ---------------------------------------------------------------

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!spot || e.nativeEvent.isComposing) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const step = (dr: number, dc: number) => {
      e.preventDefault();
      go({ r: spot.r + dr, c: spot.c + dc }, e.shiftKey);
    };
    const key = e.key.toLowerCase();
    if (ctrl && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) store.redo();
      else store.undo();
    } else if (ctrl && key === 'y') {
      e.preventDefault();
      store.redo();
    } else if (ctrl && key === 'a') {
      e.preventDefault();
      setFrom({ r: 0, c: 0 });
      setSpot({ r: rows.length - 1, c: columns.length - 1 });
    } else if (ctrl && key === 'd') {
      e.preventDefault();
      const b = blockOf();
      if (!b) return;
      // One cell: the one above it is copied down.
      const down = b.rows.length > 1 ? b : { ...b, rows: rows.slice(spot.r - 1, spot.r + 1).map((l) => l.id) };
      if (down.rows.length < 2) return;
      store.change(`Fill ${down.rows.length - 1} rows`, (y) => fillDown(y, down), down.rows.length > 2 ? { toast: `Filled down ${down.rows.length - 1} rows.` } : {});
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
      tab(spot, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      open(spot);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (from) setFrom(null);
      else if (selected.size > 0) onSelect(new Set());
      else {
        setSpot(null);
        catcher.current?.blur();
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const b = blockOf();
      if (b && b.rows.length > 0) {
        const cells = b.rows.length * b.columns.filter((c) => c !== 'number').length;
        if (cells > 0) store.change(cells === 1 ? 'Clear a cell' : `Clear ${cells} cells`, (y) => clearBlock(y, b), cells > 1 ? { toast: `${cells} cells cleared.` } : {});
      }
    } else if (e.key === ' ' && rows[spot.r]) {
      e.preventDefault();
      onOpen(rows[spot.r].id);
    }
  };

  const tab = (s: Spot, by: 1 | -1, last = lastRow) => {
    tabStart.current ??= s.c;
    const c = s.c + by;
    if (c < 0 && s.r > 0) go({ r: s.r - 1, c: columns.length - 1 });
    else if (c >= columns.length && s.r < last) go({ r: s.r + 1, c: 0 }, false, last);
    else go({ r: s.r, c }, false, last);
  };
  const enter = (s: Spot) => {
    const c = tabStart.current ?? s.c;
    tabStart.current = null;
    return { r: s.r + 1, c };
  };

  // ---------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------

  const onCellDown = (e: React.PointerEvent, s: Spot) => {
    pointer.current = e.pointerType;
    if ((e.target as HTMLElement).closest('button, input, textarea')) return;
    tabStart.current = null;
    if (e.pointerType !== 'mouse') return; // a tap is a click, a drag scrolls
    if (e.button !== 0) return;
    e.preventDefault();
    const again = spot && spot.r === s.r && spot.c === s.c && !from && document.activeElement === catcher.current;
    if (e.shiftKey && spot) {
      setFrom((f) => f ?? spot);
      setSpot(s);
    } else {
      setSpot(s);
      setFrom(null);
      dragging.current = true;
    }
    focusGrid();
    if (again) open(s);
  };
  const onCellEnter = (e: React.PointerEvent, s: Spot) => {
    if (!dragging.current || e.buttons !== 1 || !spot) return;
    setFrom((f) => f ?? spot);
    setSpot(s);
  };
  useEffect(() => {
    const up = () => {
      dragging.current = false;
    };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);
  const onCellClick = (e: React.MouseEvent, s: Spot) => {
    // Finger and pen: the first tap opens the cell, in a field the keyboard belongs to.
    if (pointer.current === 'mouse' || (e.target as HTMLElement).closest('button, input, textarea')) return;
    setSpot(s);
    setFrom(null);
    open(s);
  };

  const toggleRow = (r: number, range: boolean) => {
    const next = new Set(selected);
    const id = rows[r].id;
    const last = lastToggled.current;
    if (range && last !== null) {
      const [a, b] = last < r ? [last, r] : [r, last];
      for (let i = a; i <= b; i++) next.add(rows[i].id);
    } else if (next.has(id)) next.delete(id);
    else next.add(id);
    lastToggled.current = r;
    onSelect(next);
  };
  const lastToggled = useRef<number | null>(null);

  const press = useEvent(onCellDown);
  const enterCell = useEvent(onCellEnter);
  const tap = useEvent(onCellClick);
  const save = useEvent(commit);
  const cancel = useEvent(() => {
    setEditing(null);
    focusGrid();
  });
  const star = useEvent((l: Lesson) => {
    store.change(l.important ? `Star off ${l.number}` : `Star ${l.number}`, (y) => setImportant(y, [l.id], !l.important));
  });
  const toggle = useEvent(toggleRow);
  const openLesson = useEvent(onOpen);
  const actions = useMemo<Actions>(
    () => ({ press, enter: enterCell, tap, save, cancel, star, toggle, open: openLesson }),
    [press, enterCell, tap, save, cancel, star, toggle, openLesson],
  );

  const widths = columns.map((c) => {
    const { width, least } = COLUMNS.find((x) => x.id === c)!;
    return `minmax(${least}px, ${c === 'text' ? '1fr' : c === 'reflection' || c === 'title' || c === 'original' ? '0.7fr' : `${width}px`})`;
  });
  const least = columns.reduce((sum, c) => sum + COLUMNS.find((x) => x.id === c)!.least, 0);

  return (
    <div
      ref={box}
      className={`cp-table ${full ? 'cp-table-full' : ''} ${selected.size > 0 ? 'cp-table-selecting' : ''}`}
      role="grid"
      aria-label="Lessons"
      aria-rowcount={rows.length + 1}
      style={{ '--cp-columns': widths.join(' '), '--cp-table-width': `${least}px` } as React.CSSProperties}
    >
      <textarea
        ref={catcher}
        className="cp-table-catcher"
        aria-label={spot && rows[spot.r] ? `${COLUMNS.find((c) => c.id === columns[spot.c])!.label}, ${rows[spot.r].number}` : 'Table'}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCopy={onCopy}
        onCut={onCopy}
        onChange={(e) => {
          if ((e.nativeEvent as InputEvent).isComposing) return;
          const typed = e.target.value;
          e.target.value = '';
          if (spot && typed) open(spot, typed);
        }}
        onCompositionEnd={(e) => {
          const typed = e.currentTarget.value;
          e.currentTarget.value = '';
          if (spot && typed) open(spot, typed);
        }}
      />
      <div className="cp-tr cp-tr-head" role="row">
        {columns.map((c) => (
          <div key={c} className={`cp-th cp-td-${c}`} role="columnheader">
            {COLUMNS.find((x) => x.id === c)!.label}
          </div>
        ))}
      </div>
      {rows.map((lesson, r) => {
        const inside = !!block && r >= block.top && r <= block.bottom && (block.bottom > block.top || block.right > block.left);
        return (
          <Row
            key={lesson.id}
            r={r}
            lesson={lesson}
            names={names}
            columns={columns}
            selected={selected.has(lesson.id)}
            at={spot?.r === r ? spot.c : null}
            left={inside ? block.left : null}
            right={inside ? block.right : null}
            editing={editing?.spot.r === r ? editing : null}
            actions={actions}
          />
        );
      })}
      {canAdd && (
        <div className="cp-tr cp-tr-add" role="row">
          {columns.map((c, i) => {
            const s = { r: rows.length, c: i };
            const at = spot?.r === s.r && spot.c === i;
            const live = editing?.spot.r === s.r && editing.spot.c === i ? editing : null;
            return (
              <div
                key={c}
                className={`cp-td cp-td-${c} ${at ? 'at' : ''}`}
                role="gridcell"
                data-cell={`${s.r}:${i}`}
                onPointerDown={(e) => actions.press(e, s)}
                onClick={(e) => actions.tap(e, s)}
              >
                {live ? (
                  <CellEditor column={c} text={live.text} actions={actions} />
                ) : (
                  c === 'text' && <span className="cp-tr-add-hint">Write the next lesson here</span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {picking && rows[picking.spot.r] && (
        <Picker
          key={`${picking.spot.r}:${picking.spot.c}`}
          kind={PICKED[columns[picking.spot.c]]!}
          data={data}
          lessons={block && block.bottom > block.top && picking.spot.c >= block.left && picking.spot.c <= block.right ? rows.slice(block.top, block.bottom + 1) : [rows[picking.spot.r]]}
          anchor={picking.anchor}
          query={picking.query}
          onToggle={(entity, on) => {
            const inBlock = block && block.bottom > block.top;
            pick(PICKED[columns[picking.spot.c]]!, inBlock ? rows.slice(block.top, block.bottom + 1) : [rows[picking.spot.r]], entity, on);
          }}
          onClose={(next) => {
            const s = picking.spot;
            setPicking(null);
            if (next === 'down') go(enter(s));
            if (next === 'right') tab(s, 1);
            focusGrid();
          }}
        />
      )}
    </div>
  );
}

const count = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`;
const sameNumber = (a: string, b: string) => a.replace(/#0+/, '#').trim() === b.replace(/#0+/, '#').trim();

/** What a cell can ask for; the same object for the life of the table. */
interface Actions {
  press: (e: React.PointerEvent, s: Spot) => void;
  enter: (e: React.PointerEvent, s: Spot) => void;
  tap: (e: React.MouseEvent, s: Spot) => void;
  save: (text: string, to?: To) => void;
  cancel: () => void;
  star: (lesson: Lesson) => void;
  toggle: (r: number, range: boolean) => void;
  open: (id: UUID) => void;
}

interface RowProps {
  r: number;
  lesson: Lesson;
  names: Names;
  columns: ColumnId[];
  selected: boolean;
  at: number | null;
  left: number | null;
  right: number | null;
  editing: { spot: Spot; text: string } | null;
  actions: Actions;
}

const Row = memo(function Row({ r, lesson, names, columns, selected, at, left, right, editing, actions }: RowProps) {
  const star = lesson.important ? 'Remove star' : 'Star';
  return (
    <div className={`cp-tr ${selected ? 'selected' : ''} ${lesson.important ? 'starred' : ''}`} role="row" aria-selected={selected}>
      {columns.map((c, i) => {
        const s = { r, c: i };
        const live = editing?.spot.c === i ? editing : null;
        const inBlock = left !== null && right !== null && i >= left && i <= right;
        return (
          <div
            key={c}
            className={`cp-td cp-td-${c} ${at === i ? 'at' : ''} ${inBlock ? 'in' : ''} ${live ? 'live' : ''}`}
            role="gridcell"
            data-cell={`${r}:${i}`}
            onPointerDown={(e) => actions.press(e, s)}
            onPointerEnter={(e) => actions.enter(e, s)}
            onClick={(e) => actions.tap(e, s)}
          >
            {live ? <CellEditor column={c} text={live.text} actions={actions} /> : <Cell lesson={lesson} column={c} names={names} />}
            {c === 'number' && !live && (
              <>
                <input
                  type="checkbox"
                  className="cp-check"
                  checked={selected}
                  aria-label={`Select ${lesson.number}`}
                  tabIndex={-1}
                  onChange={() => {}}
                  onClick={(e) => actions.toggle(r, e.shiftKey)}
                />
                <button type="button" className={`cp-star ${lesson.important ? 'on' : ''}`} onClick={() => actions.star(lesson)} aria-label={star} aria-pressed={lesson.important} title={star} tabIndex={-1}>
                  {lesson.important ? <StarFilledIcon size={12} /> : <StarOutlineIcon size={12} />}
                </button>
              </>
            )}
            {c === 'text' && !live && (
              <button type="button" className="cp-td-open" onClick={() => actions.open(lesson.id)} tabIndex={-1} title="Open the lesson (Space)">
                Open
              </button>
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
      return <span>{lesson.date ? writeDate(lesson.date, names.year) : ''}</span>;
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

function CellEditor({ column, text, actions }: { column: ColumnId; text: string; actions: Actions }) {
  const [value, setValue] = useState(text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useGrow(ref, value);
  useLayoutEffect(() => {
    const el = ref.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);
  const finish = (to?: To) => {
    if (done.current) return;
    done.current = true;
    actions.save(value, to);
  };
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`cp-cell-editor cp-cell-editor-${column}`}
      value={value}
      dir="auto"
      enterKeyHint={PROSE.has(column) && column !== 'title' ? 'enter' : 'done'}
      aria-label={COLUMNS.find((c) => c.id === column)!.label}
      onChange={(e) => setValue(e.target.value)}
      // Pressing another cell takes the focus, and with it the text is written.
      onBlur={() => finish()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          done.current = true;
          actions.cancel();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          finish(e.shiftKey ? 'left' : 'right');
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          finish('all');
        } else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
          // A phone keyboard has no other Enter: there it is a line break in a passage.
          if (window.matchMedia?.('(pointer: coarse)').matches && PROSE.has(column) && column !== 'title') return;
          e.preventDefault();
          finish('down');
        } else if (e.key === 'Enter' && e.altKey) {
          e.preventDefault();
          const el = e.currentTarget;
          el.setRangeText('\n', el.selectionStart, el.selectionEnd, 'end');
          setValue(el.value);
        }
      }}
    />
  );
}
