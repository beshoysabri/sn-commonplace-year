import { useCallback, useMemo, useRef, useState } from 'react';
import { NARROW, useMedia, useMenu, useWriting } from '../../lib/hooks';
import { RedoIcon, UndoIcon } from '../../lib/icons';
import { sameContent } from '../../lib/identity';
import { broughtTexts, bringOnto, changePage, loadedOn, stepsOnPage } from '../../lib/page';
import { plural, type Applied } from '../../lib/plan';
import { columnOf, countMissing, inOrder, isMissing, MISSING, ORDERS, sayLeft, type Missing, type Order } from '../../lib/missing';
import { filterLessons } from '../../lib/search';
import type { StoreState, YearStore } from '../../lib/store';
import { COLUMNS, DEFAULT_COLUMNS, type ColumnId } from '../../lib/table';
import { addBelow, asWhole, bringBack } from '../../lib/whole-page';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { Cards } from './Cards';
import { lessonsWord } from './kinds';
import { Replace } from './Replace';
import { SelectionBar } from './SelectionBar';
import { Table, type TableHandle } from './Table';
import { Write } from './Write';

export type DeskPage = 'write' | 'table';

interface DeskProps {
  store: YearStore;
  state: StoreState;
  page: DeskPage;
  onPage: (page: DeskPage) => void;
  searchQuery: string;
  showImportantOnly: boolean;
  onOpenLesson: (id: UUID, among: UUID[]) => void;
  onNewLesson: () => void;
}

interface Filter {
  missing: Missing | null;
  /** What has just come from the page, and the year it came into. */
  only: { added: UUID[]; changed: UUID[]; before: CommonplaceYear } | null;
}
const ALL: Filter = { missing: null, only: null };

/** Undone: nothing that was added is there any more, and what was changed reads as it did before. */
function takenBack({ added, changed, before }: NonNullable<Filter['only']>, data: CommonplaceYear): boolean {
  const now = new Map(data.lessons.map((l) => [l.id, l]));
  const was = new Map(before.lessons.map((l) => [l.id, l]));
  return !added.some((id) => now.has(id)) && changed.every((id) => sameContent(now.get(id) ?? {}, was.get(id) ?? {}));
}

/** The Book is where he reads the year; the Desk is where he works on it. */
export function Desk({ store, state, page, onPage, searchQuery, showImportantOnly, onOpenLesson, onNewLesson }: DeskProps) {
  const { data, draft, locked } = state;
  useWriting();
  const narrow = useMedia(NARROW);
  const [filter, setFilter] = useState<Filter>(ALL);
  const [order, setOrder] = useState<Order>('book');
  const [selected, setSelected] = useState<Set<UUID>>(new Set());
  const [blockRows, setBlockRows] = useState<UUID[]>([]);
  const [choosing, setSelecting] = useState(false);
  const [replacing, setReplacing] = useState(false);
  /** The line of the page he is brought to. */
  const [startAt, setStartAt] = useState<number | null>(null);
  /** He has emptied the page. Until he leaves it, it stays empty, whatever is in the book. */
  const [bare, setBare] = useState(false);
  if (page !== 'write' && (startAt !== null || bare)) {
    setStartAt(null);
    setBare(false);
  }
  const touch = useMedia('(pointer: coarse)');
  /** With a finger, lessons are chosen by tapping them: after "Select", or after holding one. A mouse has ticks for it. */
  const tapping = narrow || touch;
  const selecting = choosing && tapping;
  const table = useRef<TableHandle>(null);
  const bar = useRef<HTMLDivElement>(null);

  // The settings are kept by Standard Notes. In a locked note they can't be, but he can look.
  const [looking, setLooking] = useState<object>({});
  const prefs: { columns?: ColumnId[]; full?: boolean } = { ...((state.prefs.desk ?? {}) as object), ...(locked ? looking : {}) };
  const wanted = prefs.columns ?? DEFAULT_COLUMNS;
  // What a filter asks for is shown as long as it is on.
  const needed = filter.missing ? columnOf(filter.missing) : null;
  const columns = useMemo(() => COLUMNS.map((c) => c.id).filter((c) => c === 'number' || c === 'text' || c === needed || wanted.includes(c)), [wanted, needed]);

  // Which lessons are shown is settled when a filter is set, not while he
  // works: a lesson that got its theme stays where it is until he moves on.
  const filterKey = JSON.stringify([searchQuery, showImportantOnly, filter.missing, filter.only?.added, filter.only?.changed, order]);
  const idsKey = data.lessons.map((l) => l.id).join();
  const found = () => filterLessons(data.lessons, data, searchQuery).filter((l) => !showImportantOnly || l.important);
  const settle = () => {
    const { missing, only } = filter;
    let list = found();
    if (missing) list = list.filter((l) => isMissing(l, missing));
    if (only) list = list.filter((l) => only.added.includes(l.id) || only.changed.includes(l.id));
    return inOrder(data, list, order).map((l) => l.id);
  };
  const [shown, setShown] = useState(() => ({ filterKey, idsKey, ids: settle() }));
  const narrowed = !!(searchQuery.trim() || showImportantOnly || filter.missing || filter.only);
  if (shown.filterKey !== filterKey) {
    const ids = settle();
    setShown({ filterKey, idsKey, ids });
    // What is no longer on screen is no longer selected.
    if (selected.size > 0) setSelected(new Set([...selected].filter((id) => ids.includes(id))));
  } else if (shown.idsKey !== idsKey) {
    const known = new Set(shown.idsKey.split(','));
    const there = new Set(data.lessons.map((l) => l.id));
    const kept = shown.ids.filter((id) => there.has(id));
    const added = data.lessons.filter((l) => !known.has(l.id)).map((l) => l.id);
    setShown({ filterKey, idsKey, ids: narrowed || order !== 'book' ? [...kept, ...added] : data.lessons.map((l) => l.id) });
    if ([...selected].some((id) => !there.has(id))) setSelected(new Set([...selected].filter((id) => there.has(id))));
  }
  const byId = useMemo(() => new Map(data.lessons.map((l) => [l.id, l])), [data.lessons]);
  const rows = useMemo(() => shown.ids.flatMap((id) => byId.get(id) ?? []), [shown.ids, byId]);

  const chosen = selected.size > 0 ? rows.filter((l) => selected.has(l.id)).map((l) => l.id) : blockRows;
  const clear = () => {
    setSelected(new Set());
    setSelecting(false);
  };
  const select = (ids: Set<UUID>) => {
    setSelected(ids);
    if (tapping && ids.size > 0) setSelecting(true);
  };
  if (filter.only && takenBack(filter.only, data)) {
    setFilter(ALL);
    clear();
  }
  const onBlock = useCallback((ids: UUID[]) => setBlockRows((now) => (now.join() === ids.join() ? now : ids)), []);

  /** Puts lessons on the page: below what is there, or where they belong when the page is the whole year. */
  const bring = (ids: UUID[]) => {
    const list = data.lessons.filter((l) => ids.includes(l.id));
    const { draft: next, put, line } = draft?.whole ? bringBack(draft, data, list) : bringOnto(draft, data, list, broughtTexts(store));
    if (put > 0) {
      // In a locked note he is told so, and stays where he is.
      if (!changePage(store, 'bring', next, `${plural(put, 'lesson')} put on the page.`)) return;
    } else store.toast(list.length === 1 ? `${list[0].number} is on the page already.` : 'They are on the page already.');
    setStartAt(line);
    clear();
    onPage('write');
  };
  /** The page is the whole year again, and what he has written stays on it. */
  const bringAll = () => {
    setBare(false);
    if (!draft) return;
    const { draft: next, put } = bringOnto(draft, data, data.lessons, broughtTexts(store));
    changePage(store, 'bring', asWhole(next, loadedOn(next, data, broughtTexts(store)), data), put > 0 ? `${plural(put, 'lesson')} put on the page.` : undefined);
  };
  /** What has just come from the page, in the Table. */
  const showInTable = ({ added, changed }: Applied, before: CommonplaceYear) => {
    const n = added.length + changed.length;
    setFilter({ missing: null, only: n > 0 && n < before.lessons.length + added.length ? { added, changed, before } : null });
    setSelected(new Set(added));
    setSelecting(added.length > 0);
    onPage('table');
  };
  const missesSome = data.lessons.length > 0 && (draft ? !draft.whole : bare);

  if (page === 'write') {
    const write = (
      <Write
        store={store}
        data={data}
        draft={draft}
        locked={locked}
        startAt={startAt}
        bare={bare}
        onBare={setBare}
        onAll={missesSome ? bringAll : undefined}
        onClose={() => onPage('table')}
        onShow={showInTable}
      />
    );
    return narrow ? (
      <div className="cp-desk cp-desk-writing">{write}</div>
    ) : (
      <div className="cp-desk">
        <Head page={page} onPage={onPage} state={{ ...state, ...stepsOnPage(store, state) }} store={store}>
          {missesSome && !locked && (
            <button type="button" className="cp-link" onClick={bringAll}>
              Bring in all {data.lessons.length} lessons
            </button>
          )}
        </Head>
        {write}
      </div>
    );
  }

  const total = data.lessons.length;
  const setPrefs = (patch: object) => (locked ? setLooking({ ...looking, ...patch }) : store.setPrefs({ desk: { ...prefs, ...patch } }));
  const back = () => table.current?.focus() ?? false;

  return (
    <div className="cp-desk">
      <Head page={page} onPage={onPage} state={state} store={store}>
        {total > 0 && (
          <>
            {tapping && (
              <button type="button" className="cp-link" onClick={() => (selecting ? clear() : setSelecting(true))}>
                {selecting ? 'Done' : 'Select'}
              </button>
            )}
            {!locked && (
              <button type="button" className="cp-link" onClick={() => setReplacing(true)}>
                Replace
              </button>
            )}
            <ViewMenu
              narrow={narrow}
              order={order}
              onOrder={(o) => {
                setOrder(o);
                requestAnimationFrame(() => table.current?.show());
              }}
              columns={wanted}
              needed={needed}
              onColumns={(c) => setPrefs({ columns: c })}
              full={!!prefs.full}
              onFull={(full) => setPrefs({ full })}
              onBack={back}
            />
          </>
        )}
      </Head>

      {total === 0 ? (
        <div className="cp-desk-blank">
          <h2>A blank page</h2>
          <p>Write your first lesson, or paste a list you already have.</p>
          <div>
            <button type="button" className="cp-btn cp-btn-primary" onClick={() => onPage('write')}>
              Paste a list
            </button>
            <button type="button" className="cp-btn cp-btn-ghost" onClick={onNewLesson}>
              Write a lesson
            </button>
          </div>
        </div>
      ) : (
        <>
          <FilterLine
            data={data}
            filter={filter}
            rows={rows}
            narrowed={narrowed}
            all={searchQuery.trim() || showImportantOnly ? `Show all ${found().length} found` : `Show all ${total}`}
            selecting={selecting}
            selected={selected}
            onFilter={(f) => {
              setFilter(f);
              clear();
            }}
            onSelectAll={() => {
              setSelected(new Set(rows.map((l) => l.id)));
              setSelecting(true);
            }}
          />
          <div className="cp-desk-body">
            {rows.length === 0 && (
              <p className="cp-read-quiet cp-desk-none">{filter.missing ? 'Every lesson has one.' : 'No lesson matches.'}</p>
            )}
            {narrow ? (
              <Cards store={store} data={data} rows={rows} fill={filter.missing} locked={locked} selecting={selecting || selected.size > 0} selected={selected} onSelect={select} onOpen={(id) => onOpenLesson(id, shown.ids)} />
            ) : (
              <Table
                ref={table}
                store={store}
                data={data}
                rows={rows}
                columns={columns}
                full={!!prefs.full}
                locked={locked}
                selecting={touch && (selecting || selected.size > 0)}
                selected={selected}
                onSelect={select}
                onBlock={onBlock}
                onOpen={(id) => onOpenLesson(id, shown.ids)}
                onPage={(text, why) => {
                  const next = addBelow(draft, text, data);
                  if (changePage(store, 'list', next, why)) setStartAt(next.text.split('\n').length - text.split('\n').length);
                  onPage('write');
                }}
                onBar={() => bar.current?.querySelector('button')?.focus()}
                startIn={filter.missing ? columnOf(filter.missing) : undefined}
                canAdd={!narrowed && !locked}
              />
            )}
          </div>
          {chosen.length > 0 && (
            <SelectionBar
              ref={bar}
              store={store}
              data={data}
              ids={chosen}
              onClear={() => {
                clear();
                table.current?.unmark();
              }}
              onBack={back}
              onEditAsText={bring}
            />
          )}
        </>
      )}
      {replacing && <Replace store={store} data={data} lessons={rows} find={searchQuery.trim()} onClose={() => setReplacing(false)} />}
    </div>
  );
}

function Head({ page, onPage, state, store, children }: { page: DeskPage; onPage: (p: DeskPage) => void; state: StoreState; store: YearStore; children?: React.ReactNode }) {
  return (
    <div className="cp-desk-head">
      <div
        className="cp-desk-switch"
        role="tablist"
        aria-label="Desk"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          const other = e.currentTarget.querySelector<HTMLElement>('[aria-selected="false"]');
          other?.focus();
          other?.click();
        }}
      >
        <button type="button" role="tab" aria-selected={page === 'write'} tabIndex={page === 'write' ? 0 : -1} onClick={() => onPage('write')}>
          Write
          {state.draft && page !== 'write' && <span className="cp-dot" aria-label="Unfinished page" />}
        </button>
        <button type="button" role="tab" aria-selected={page === 'table'} tabIndex={page === 'table' ? 0 : -1} onClick={() => onPage('table')}>
          Table
        </button>
      </div>
      <span className="cp-spacer" />
      {children}
      <span className="cp-desk-steps">
        <button type="button" className="cp-icon-btn" disabled={!state.undo} onClick={() => store.undo()} aria-label="Undo" title={state.undo ? `Undo: ${state.undo}` : 'Nothing to undo'}>
          <UndoIcon size={15} />
        </button>
        <button type="button" className="cp-icon-btn" disabled={!state.redo} onClick={() => store.redo()} aria-label="Redo" title={state.redo ? `Redo: ${state.redo}` : 'Nothing to redo'}>
          <RedoIcon size={15} />
        </button>
      </span>
    </div>
  );
}

interface FilterLineProps {
  data: StoreState['data'];
  filter: Filter;
  rows: Lesson[];
  narrowed: boolean;
  /** What the way back is called: it says how many it shows. */
  all: string;
  selecting: boolean;
  selected: Set<UUID>;
  onFilter: (f: Filter) => void;
  onSelectAll: () => void;
}

/** What is shown, and what is still missing, in one quiet line. */
function FilterLine({ data, filter, rows, narrowed, all, selecting, selected, onFilter, onSelectAll }: FilterLineProps) {
  const [more, setMore] = useState(false);
  const total = data.lessons.length;
  const n = lessonsWord(rows.length);
  const selectAll = (narrowed || selecting) && rows.length > 0 && !rows.every((l) => selected.has(l.id)) && (
    <button type="button" className="cp-link" onClick={onSelectAll}>
      Select {rows.length === 1 ? 'it' : `all ${rows.length}`}
    </button>
  );
  const hint = selecting && selected.size === 1 && rows.length > 2 && <span className="cp-desk-hint">Hold another to take all between.</span>;
  if (narrowed) {
    return (
      <div className="cp-desk-line">
        <strong>{filter.missing ? sayLeft(rows, filter.missing) : filter.only ? sayCame(filter.only, data) : `${n} of ${total} shown`}</strong>
        {(filter.missing || filter.only) && (
          <button type="button" className="cp-link" onClick={() => onFilter(ALL)}>
            {all}
          </button>
        )}
        {selectAll}
        {hint}
      </div>
    );
  }
  const counts = MISSING.map((m) => ({ ...m, n: countMissing(data, m.id) }));
  const shownFirst = counts.filter((m) => (m.id === 'who' || m.id === 'themes') && m.n > 0);
  const rest = counts.filter((m) => m.id !== 'who' && m.id !== 'themes' && m.n > 0);
  return (
    <div className="cp-desk-line">
      <strong>{n}</strong>
      {selectAll}
      {hint}
      {total >= 10 &&
        !selecting &&
        [...shownFirst, ...(more ? rest : [])].map((m) => (
          <button key={m.id} type="button" className="cp-link" onClick={() => onFilter({ missing: m.id, only: null })}>
            {m.without}: {m.n}
          </button>
        ))}
      {total >= 10 && !selecting && rest.length > 0 && (
        <button type="button" className="cp-link" aria-expanded={more} onClick={() => setMore((v) => !v)}>
          {more ? 'Less' : 'More'}
        </button>
      )}
    </div>
  );
}

/** "20 lessons added, 4 changed": those that are still there. */
function sayCame({ added, changed }: NonNullable<Filter['only']>, data: CommonplaceYear): string {
  const there = new Set(data.lessons.map((l) => l.id));
  const [a, c] = [added, changed].map((ids) => ids.filter((id) => there.has(id)).length);
  if (a > 0 && c > 0) return `${lessonsWord(a)} added, ${c} changed`;
  return a > 0 ? `${lessonsWord(a)} just added` : `${lessonsWord(c)} just changed`;
}

interface ViewMenuProps {
  narrow: boolean;
  order: Order;
  onOrder: (o: Order) => void;
  columns: ColumnId[];
  /** Shown because of the filter, chosen or not. */
  needed: ColumnId | null;
  onColumns: (c: ColumnId[]) => void;
  full: boolean;
  onFull: (full: boolean) => void;
  /** Where the keys go when it closes. */
  onBack: () => boolean;
}

function ViewMenu(props: ViewMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <span className="cp-menu-place">
      <button type="button" className="cp-link" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        View
      </button>
      {open && <ViewList {...props} onClose={() => setOpen(false)} />}
    </span>
  );
}

function ViewList({ narrow, order, onOrder, columns, needed, onColumns, full, onFull, onBack, onClose }: ViewMenuProps & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useMenu(ref, onClose, onBack);
  return (
    <div ref={ref} className="cp-menu cp-menu-end" role="menu" aria-label="View" data-takes-keys="">
      <span className="cp-menu-title">Order</span>
      {ORDERS.map((o) => (
        <button key={o.id} type="button" role="menuitemradio" aria-checked={order === o.id} onClick={() => { onOrder(o.id); onClose(); }}>
          {o.label}
        </button>
      ))}
      {!narrow && (
        <>
          <span className="cp-menu-title">Columns</span>
          {COLUMNS.filter((c) => c.id !== 'number' && c.id !== 'text').map((c) => (
            <button key={c.id} type="button" role="menuitemcheckbox" aria-checked={c.id === needed || columns.includes(c.id)} disabled={c.id === needed} onClick={() => onColumns(columns.includes(c.id) ? columns.filter((x) => x !== c.id) : [...columns, c.id])}>
              {c.label}
            </button>
          ))}
          <span className="cp-menu-title">Texts</span>
          <button type="button" role="menuitemcheckbox" aria-checked={full} onClick={() => onFull(!full)}>
            In full
          </button>
        </>
      )}
    </div>
  );
}
