import { useCallback, useMemo, useRef, useState } from 'react';
import { NARROW, useDismiss, useMedia } from '../../lib/hooks';
import { RedoIcon, UndoIcon } from '../../lib/icons';
import { lessonsToText, lessonToText } from '../../lib/lesson-text';
import { columnOf, countMissing, inOrder, isMissing, MISSING, ORDERS, type Missing, type Order } from '../../lib/missing';
import { filterLessons } from '../../lib/search';
import type { StoreState, YearStore } from '../../lib/store';
import { COLUMNS, DEFAULT_COLUMNS, type ColumnId } from '../../lib/table';
import type { UUID } from '../../types/commonplace';
import { Cards } from './Cards';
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
  /** Lessons that were just added or changed. */
  only: { ids: UUID[]; label: string } | null;
}

/** The Book is where he reads the year; the Desk is where he works on it. */
export function Desk({ store, state, page, onPage, searchQuery, showImportantOnly, onOpenLesson, onNewLesson }: DeskProps) {
  const { data, draft, locked } = state;
  const narrow = useMedia(NARROW);
  const [filter, setFilter] = useState<Filter>({ missing: null, only: null });
  const [order, setOrder] = useState<Order>('number');
  const [selected, setSelected] = useState<Set<UUID>>(new Set());
  const [blockRows, setBlockRows] = useState<UUID[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [asLoaded] = useState(() => new Map<UUID, string>());
  const touch = useMedia('(pointer: coarse)');
  const table = useRef<TableHandle>(null);
  const bar = useRef<HTMLDivElement>(null);

  const prefs = (state.prefs.desk ?? {}) as { columns?: ColumnId[]; full?: boolean };
  const columns = useMemo(() => {
    const wanted = new Set(prefs.columns ?? DEFAULT_COLUMNS);
    if (filter.missing) wanted.add(columnOf(filter.missing));
    return COLUMNS.map((c) => c.id).filter((c) => c === 'number' || c === 'text' || wanted.has(c));
  }, [prefs.columns, filter.missing]);

  // Which lessons are shown is settled when a filter is set, not while he
  // works: a lesson that got its theme stays where it is until he moves on.
  const filterKey = JSON.stringify([searchQuery, showImportantOnly, filter, order]);
  const idsKey = data.lessons.map((l) => l.id).join();
  const settle = () => {
    let list = filterLessons(data.lessons, data, searchQuery);
    if (showImportantOnly) list = list.filter((l) => l.important);
    if (filter.missing) list = list.filter((l) => isMissing(l, filter.missing!));
    if (filter.only) list = list.filter((l) => filter.only!.ids.includes(l.id));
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
    setShown({ filterKey, idsKey, ids: narrowed || order !== 'number' ? [...kept, ...added] : data.lessons.map((l) => l.id) });
    if ([...selected].some((id) => !there.has(id))) setSelected(new Set([...selected].filter((id) => there.has(id))));
  }
  const byId = useMemo(() => new Map(data.lessons.map((l) => [l.id, l])), [data.lessons]);
  const rows = useMemo(() => shown.ids.flatMap((id) => byId.get(id) ?? []), [shown.ids, byId]);

  const chosen = selected.size > 0 ? rows.filter((l) => selected.has(l.id)).map((l) => l.id) : blockRows;
  const clear = () => {
    setSelected(new Set());
    setSelecting(false);
  };
  const onBlock = useCallback((ids: UUID[]) => setBlockRows((now) => (now.join() === ids.join() ? now : ids)), []);

  /** Puts lessons on the page, below whatever is there already. */
  const bring = (ids: UUID[] | null) => {
    const list = data.lessons.filter((l) => !ids || ids.includes(l.id));
    for (const l of list) asLoaded.set(l.id, lessonToText(data, l));
    const here = draft?.text.trimEnd() ?? '';
    const already = new Set(draft?.loaded ?? []);
    const fresh = list.filter((l) => !already.has(l.number));
    store.setDraft({
      text: [here, lessonsToText(data, fresh.map((l) => l.id))].filter(Boolean).join('\n\n'),
      loaded: [...already, ...fresh.map((l) => l.number)],
      since: draft?.since ?? new Date().toISOString(),
    });
    clear();
    onPage('write');
  };

  if (page === 'write') {
    const write = (
      <Write
        store={store}
        data={data}
        draft={draft}
        locked={locked}
        canUndo={state.undo}
        asLoaded={asLoaded}
        onClose={() => onPage('table')}
        onDone={({ added, changed }) => {
          const ids = [...added, ...changed];
          setFilter({ missing: null, only: ids.length > 0 && ids.length < data.lessons.length + added.length ? { ids, label: added.length > 0 ? 'just added' : 'just changed' } : null });
          setSelected(new Set(added));
          setSelecting(added.length > 0);
          onPage('table');
        }}
      />
    );
    return narrow ? (
      <div className="cp-desk cp-desk-writing">{write}</div>
    ) : (
      <div className="cp-desk">
        <Head page={page} onPage={onPage} state={state} store={store}>
          {data.lessons.length > 0 && !draft && (
            <button type="button" className="cp-link" onClick={() => bring(null)}>
              Bring in all {data.lessons.length} lessons
            </button>
          )}
        </Head>
        {write}
      </div>
    );
  }

  const total = data.lessons.length;
  const setPrefs = (patch: object) => store.setPrefs({ desk: { ...prefs, ...patch } });

  return (
    <div className="cp-desk">
      <Head page={page} onPage={onPage} state={state} store={store}>
        {total > 0 && (
          <>
            {narrow && (
              <button type="button" className="cp-link" onClick={() => (selecting ? clear() : setSelecting(true))}>
                {selecting ? 'Done' : 'Select'}
              </button>
            )}
            <button type="button" className="cp-link" onClick={() => setReplacing(true)}>
              Replace
            </button>
            <ViewMenu narrow={narrow} order={order} onOrder={setOrder} columns={columns} onColumns={(c) => setPrefs({ columns: c })} full={!!prefs.full} onFull={(full) => setPrefs({ full })} />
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
            rows={rows.length}
            narrowed={narrowed}
            allSelected={rows.length > 0 && rows.every((l) => selected.has(l.id))}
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
              <Cards store={store} data={data} rows={rows} fill={filter.missing} selecting={selecting || selected.size > 0} selected={selected} onSelect={setSelected} onOpen={(id) => onOpenLesson(id, shown.ids)} />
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
                onSelect={setSelected}
                onBlock={onBlock}
                onOpen={(id) => onOpenLesson(id, shown.ids)}
                onNumbered={(text) => {
                  store.setDraft({ ...draft, text: [draft?.text.trimEnd(), text].filter(Boolean).join('\n\n') });
                  store.toast('These cells carry lesson numbers, so they are matched by them. Look before they go in.');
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
              onBack={() => table.current?.focus() ?? false}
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
      <div className="cp-desk-switch" role="tablist" aria-label="Desk">
        <button type="button" role="tab" aria-selected={page === 'write'} onClick={() => onPage('write')}>
          Write
          {state.draft && page !== 'write' && <span className="cp-dot" aria-label="Unfinished page" />}
        </button>
        <button type="button" role="tab" aria-selected={page === 'table'} onClick={() => onPage('table')}>
          Table
        </button>
      </div>
      <span className="cp-spacer" />
      {children}
      <button type="button" className="cp-icon-btn" disabled={!state.undo} onClick={() => store.undo()} aria-label="Undo" title={state.undo ? `Undo: ${state.undo}` : 'Nothing to undo'}>
        <UndoIcon size={15} />
      </button>
      <button type="button" className="cp-icon-btn" disabled={!state.redo} onClick={() => store.redo()} aria-label="Redo" title={state.redo ? `Redo: ${state.redo}` : 'Nothing to redo'}>
        <RedoIcon size={15} />
      </button>
    </div>
  );
}

interface FilterLineProps {
  data: StoreState['data'];
  filter: Filter;
  rows: number;
  narrowed: boolean;
  allSelected: boolean;
  onFilter: (f: Filter) => void;
  onSelectAll: () => void;
}

/** What is shown, and what is still missing, in one quiet line. */
function FilterLine({ data, filter, rows, narrowed, allSelected, onFilter, onSelectAll }: FilterLineProps) {
  const [more, setMore] = useState(false);
  const total = data.lessons.length;
  const n = `${rows} lesson${rows === 1 ? '' : 's'}`;
  const none: Filter = { missing: null, only: null };
  if (narrowed) {
    const why = filter.missing ? MISSING.find((m) => m.id === filter.missing)!.without.toLowerCase() : filter.only ? filter.only.label : `of ${total} shown`;
    return (
      <div className="cp-desk-line">
        <strong>
          {n} {why}
        </strong>
        {(filter.missing || filter.only) && (
          <button type="button" className="cp-link" onClick={() => onFilter(none)}>
            Show all {total}
          </button>
        )}
        {rows > 0 && !allSelected && (
          <button type="button" className="cp-link" onClick={onSelectAll}>
            Select {rows === 1 ? 'it' : `all ${rows}`}
          </button>
        )}
      </div>
    );
  }
  const counts = MISSING.map((m) => ({ ...m, n: countMissing(data, m.id) }));
  const shownFirst = counts.filter((m) => (m.id === 'who' || m.id === 'themes') && m.n > 0);
  const rest = counts.filter((m) => m.id !== 'who' && m.id !== 'themes' && m.n > 0);
  return (
    <div className="cp-desk-line">
      <strong>{n}</strong>
      {total >= 10 &&
        [...shownFirst, ...(more ? rest : [])].map((m) => (
          <button key={m.id} type="button" className="cp-link" onClick={() => onFilter({ missing: m.id, only: null })}>
            {m.without}: {m.n}
          </button>
        ))}
      {total >= 10 && rest.length > 0 && (
        <button type="button" className="cp-link" aria-expanded={more} onClick={() => setMore((v) => !v)}>
          {more ? 'Less' : 'More'}
        </button>
      )}
    </div>
  );
}

interface ViewMenuProps {
  narrow: boolean;
  order: Order;
  onOrder: (o: Order) => void;
  columns: ColumnId[];
  onColumns: (c: ColumnId[]) => void;
  full: boolean;
  onFull: (full: boolean) => void;
}

function ViewMenu({ narrow, order, onOrder, columns, onColumns, full, onFull }: ViewMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <span className="cp-menu-place">
      <button type="button" className="cp-link" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        View
      </button>
      {open && <ViewList {...{ narrow, order, onOrder, columns, onColumns, full, onFull }} onClose={() => setOpen(false)} />}
    </span>
  );
}

function ViewList({ narrow, order, onOrder, columns, onColumns, full, onFull, onClose }: ViewMenuProps & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose);
  return (
    <div ref={ref} className="cp-menu cp-menu-end" role="menu">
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
            <button key={c.id} type="button" role="menuitemcheckbox" aria-checked={columns.includes(c.id)} onClick={() => onColumns(columns.includes(c.id) ? columns.filter((x) => x !== c.id) : [...columns, c.id])}>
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
