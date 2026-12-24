import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createEmptyYear, createSampleYear } from './lib/data';
import { onThisDayLessons } from './lib/calendar';
import { NARROW, useMedia, useStore } from './lib/hooks';
import { commandOf, keysTaken } from './lib/keys';
import { parseMarkdown } from './lib/markdown';
import { setImportant, type Entity, type LinkKind } from './lib/ops';
import { YearStore, type Standalone } from './lib/store';
import { readSnThemeIsDark, SN_THEME_CHANGED_EVENT } from './lib/theme-luminance';
import { foldPage } from './lib/year-page';
import { LISTS_LESSONS, VIEW_MODES, type CommonplaceYear, type Lesson, type UUID, type ViewMode } from './types/commonplace';
import { Desk, type DeskPage } from './components/desk/Desk';
import { EntityWindow } from './components/EntityWindow';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExportDialog } from './components/ExportDialog';
import { Header } from './components/Header';
import { LessonWindow } from './components/LessonWindow';
import { OnThisDayBanner } from './components/OnThisDayBanner';
import { PlainNote } from './components/PlainNote';
import { Toast } from './components/Toast';
import { YearWindow } from './components/YearWindow';
import { ShortcutsHelp } from './components/shared/ShortcutsHelp';
import { BookView } from './components/views/BookView';
import { CalendarView } from './components/views/CalendarView';
import { PeopleView } from './components/views/PeopleView';
import { QuotesView } from './components/views/QuotesView';
import { ReferencesView } from './components/views/ReferencesView';
import { ThemesView } from './components/views/ThemesView';

// Recharts is ~400KB; it is only fetched when Insights is opened.
const InsightsView = lazy(() =>
  import('./components/views/InsightsView').then((m) => ({ default: m.InsightsView })),
);

const KEPT_AS = 'sn-commonplace-year';

/** Outside Standard Notes (development), a sample year kept in the browser. */
function browserStorage(): Standalone {
  return {
    load(): CommonplaceYear {
      try {
        const saved = localStorage.getItem(KEPT_AS);
        if (saved?.trim()) return parseMarkdown(saved);
      } catch {
        // No storage here: the sample will do.
      }
      return createSampleYear();
    },
    save(text) {
      try {
        localStorage.setItem(KEPT_AS, text);
      } catch {
        // Nothing to keep it in.
      }
    },
  };
}

type Dialog =
  | { kind: 'lesson'; id: UUID | null; seed?: Partial<Lesson>; among: UUID[]; turn: number; paged?: string }
  /** A person, a theme or a book; no id: a new one, and what it starts with. */
  | { kind: 'entity'; list: LinkKind; id: UUID | null; start?: Entity }
  | { kind: 'year' }
  | { kind: 'export' }
  | { kind: 'shortcuts' };

function App({ store: given }: { store?: YearStore }) {
  const [store] = useState(() => given ?? new YearStore(null, browserStorage()));
  const state = useStore(store);
  const { data, kind, draft, locked } = state;
  const [view, setView] = useState<ViewMode>('book');
  const [page, setPage] = useState<DeskPage>('table');
  const [showImportantOnly, setShowImportantOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Narrow layouts hide the search field until it is opened.
  const [searchOpen, setSearchOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [otdDismissed, setOtdDismissed] = useState(false);
  /** Whose page is open in People. */
  const [person, setPerson] = useState<UUID | null>(null);
  const [waitingSeen, setWaitingSeen] = useState(false);
  const [slow, setSlow] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const narrow = useMedia(NARROW);

  // Another note, or the first: its own view, nothing left over from the last one.
  const opened = `${kind === 'loading' ? '' : (state.noteId ?? 'here')}`;
  const [shownNote, setShownNote] = useState('');
  if (opened !== shownNote) {
    setShownNote(opened);
    setView(data.settings.defaultView);
    setPage('table');
    setDialog(null);
    setSearchQuery('');
    setShowImportantOnly(false);
    setOtdDismissed(false);
    setWaitingSeen(false);
    setPerson(null);
  }

  // The note became plain text, on another device or from its history: its lessons are gone, and their windows.
  if (kind === 'other' && dialog) setDialog(null);

  useEffect(() => {
    if (kind !== 'loading') return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [kind]);

  const paperMode = data.settings.paperMode;
  // Standard Notes' own light or dark: for the parchment, for a gold that can
  // be read, and for the boxes and lists the browser draws itself.
  const [dark, setDark] = useState(false);
  useLayoutEffect(() => {
    const sync = () => setDark(readSnThemeIsDark());
    sync();
    window.addEventListener(SN_THEME_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SN_THEME_CHANGED_EVENT, sync);
  }, []);

  const togglePaperMode = useCallback(() => {
    store.change('Paper mode', (y) => ({ ...y, settings: { ...y.settings, paperMode: !y.settings.paperMode } }));
  }, [store]);

  const openLesson = useCallback(
    (id: UUID | null, among: UUID[], seed?: Partial<Lesson>, paged?: string) =>
      setDialog((d) => ({ kind: 'lesson', id, among, ...(seed ? { seed } : {}), turn: d?.kind === 'lesson' ? d.turn + 1 : 0, paged })),
    [],
  );
  const inBook = data.lessons.map((l) => l.id);
  const openFromView = (l: Lesson) => openLesson(l.id, inBook);
  const newLesson = useCallback(() => {
    if (!locked) openLesson(null, []);
  }, [locked, openLesson]);
  const openEntity = useCallback(
    (list: LinkKind, id: UUID | null, start?: Entity) => {
      if (id || !locked) setDialog({ kind: 'entity', list, id, ...(start ? { start } : {}) });
    },
    [locked],
  );
  const goWrite = useCallback(() => {
    setView('desk');
    setPage('write');
  }, []);
  /** The Write page is all lessons as one text: what narrows them leads to the Table. */
  const toTable = useCallback(() => {
    if (view === 'desk') setPage('table');
  }, [view]);
  const toggleImportant = useCallback(() => {
    setShowImportantOnly((v) => !v);
    toTable();
  }, [toTable]);
  const star = useCallback(
    (l: Lesson) => store.change(`${l.important ? 'Star off' : 'Star'} ${l.number}`, (y) => setImportant(y, [l.id], !l.important)),
    [store],
  );

  // One-letter shortcuts, outside fields and windows. A window answers to Escape itself.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || dialog) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target?.closest?.('input, textarea, select, [contenteditable]');
      if (e.key === 'Escape' && searchQuery && target === searchInputRef.current) {
        setSearchQuery('');
        e.preventDefault();
        return;
      }
      if (typing || kind !== 'year') return;
      const command = commandOf(e);
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = command.toLowerCase();
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) store.redo();
          else store.undo();
        } else if (key === 'y') {
          e.preventDefault();
          store.redo();
        }
        return;
      }
      if (e.altKey || keysTaken()) return;
      const actions: Record<string, () => void> = {
        '/': () => {
          if (!LISTS_LESSONS.has(view)) setView('book');
          setSearchOpen(true);
          requestAnimationFrame(() => searchInputRef.current?.focus());
        },
        i: () => LISTS_LESSONS.has(view) && toggleImportant(),
        p: togglePaperMode,
        '?': () => setDialog({ kind: 'shortcuts' }),
        n: newLesson,
        a: goWrite,
        s: () => openEntity('sources', null),
        r: () => openEntity('references', null),
        t: () => openEntity('themes', null),
        e: () => setDialog({ kind: 'year' }),
      };
      VIEW_MODES.forEach((v, i) => {
        actions[String(i + 1)] = () => setView(v);
      });
      const action = actions[command];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [dialog, kind, view, searchQuery, store, togglePaperMode, newLesson, openEntity, goWrite, toggleImportant]);

  const shell = (children: React.ReactNode, className = '') => (
    <div className={`app ${dark ? 'cp-dark' : 'cp-light'} ${paperMode ? `cp-paper-mode ${dark ? 'cp-paper-mode-dark' : ''}` : ''} ${className}`}>
      {children}
      <Toast toast={state.toast} onDismiss={(id) => store.dismissToast(id)} />
    </div>
  );

  if (kind === 'loading') {
    return shell(<div className="cp-loading">{slow ? 'Waiting for the note…' : 'Loading…'}</div>);
  }
  if (kind === 'other') {
    const start = () => store.start(createEmptyYear(new Date().getFullYear()), { text: state.otherText });
    return shell(
      <PlainNote
        text={state.otherText}
        locked={locked}
        onTurn={() => {
          start();
          goWrite();
        }}
        onStart={() => {
          start();
          setView('desk');
        }}
      />,
    );
  }

  const writing = view === 'desk' && page === 'write' && narrow;

  return shell(
    <>
      <Header
        year={data.year}
        themeLabel={data.theme}
        view={view}
        onViewChange={setView}
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          if (q.trim()) toTable();
        }}
        showImportantOnly={showImportantOnly}
        onToggleImportant={toggleImportant}
        paperMode={paperMode}
        onTogglePaperMode={togglePaperMode}
        onNewLesson={newLesson}
        undoLabel={view === 'desk' ? null : state.undo}
        onUndo={() => store.undo()}
        deskWaiting={!!draft && view !== 'desk'}
        onShowExport={() => setDialog({ kind: 'export' })}
        onShowShortcuts={() => setDialog({ kind: 'shortcuts' })}
        searchRef={searchInputRef}
        searchOpen={searchOpen}
        onSearchOpenChange={setSearchOpen}
      />
      {locked && <div className="cp-line-banner">This note is locked. You can read it, not change it.</div>}
      {state.unsaved && <div className="cp-line-banner">Not saved yet. It is tried again with the next change.</div>}
      {draft && !waitingSeen && view !== 'desk' && (
        <div className="cp-line-banner" role="note">
          <span>There is an unfinished page on the Desk.</span>
          <button type="button" className="cp-link" onClick={goWrite}>
            Go on with it
          </button>
          <span className="cp-spacer" />
          <button type="button" className="cp-link" onClick={() => setWaitingSeen(true)}>
            Later
          </button>
        </div>
      )}
      {!otdDismissed && view !== 'desk' && (
        <OnThisDayBanner lessons={onThisDayLessons(data.lessons)} onOpenLesson={openFromView} onDismiss={() => setOtdDismissed(true)} />
      )}
      <ErrorBoundary resetKey={`${opened} ${view} ${page}`} text={() => store.noteText()}>
        {view === 'book' && (
          <BookView data={data} onStar={star} onOpenLesson={openFromView} onEditYear={() => setDialog({ kind: 'year' })} onWriteMany={goWrite} showImportantOnly={showImportantOnly} searchQuery={searchQuery} />
        )}
        {view === 'desk' && (
          <Desk key={opened} store={store} state={state} page={page} onPage={setPage} searchQuery={searchQuery} showImportantOnly={showImportantOnly} onOpenLesson={(id, among) => openLesson(id, among)} onNewLesson={newLesson} />
        )}
        {view === 'quotes' && (
          <QuotesView data={data} onStar={star} onOpenLesson={openFromView} showImportantOnly={showImportantOnly} searchQuery={searchQuery} />
        )}
        {view === 'calendar' && <CalendarView data={data} onOpenLesson={openFromView} showImportantOnly={showImportantOnly} searchQuery={searchQuery} />}
        {view === 'people' && (
          <PeopleView data={data} selectedId={person} onSelect={setPerson} onOpenLesson={openFromView} onOpenSource={(source) => openEntity('sources', source.id)} onNewSource={() => openEntity('sources', null)} />
        )}
        {view === 'themes' && (
          <ThemesView data={data} onOpenLesson={openFromView} onOpenTheme={(theme) => openEntity('themes', theme.id)} onNewTheme={() => openEntity('themes', null)} />
        )}
        {view === 'references' && (
          <ReferencesView data={data} onOpenLesson={openFromView} onOpenReference={(reference) => openEntity('references', reference.id)} onNewReference={() => openEntity('references', null)} />
        )}
        {view === 'insights' && (
          <Suspense fallback={<div className="cp-loading">Loading insights…</div>}>
            <InsightsView data={data} />
          </Suspense>
        )}
      </ErrorBoundary>
      <ErrorBoundary resetKey={dialog}>
        {dialog?.kind === 'lesson' && (
          <LessonWindow
            key={dialog.turn}
            store={store}
            data={data}
            locked={locked}
            id={dialog.id}
            seed={dialog.seed}
            among={dialog.among}
            paged={dialog.paged}
            onGo={(id, seed, paged) => openLesson(id, dialog.among, seed, paged)}
            onClose={() => setDialog(null)}
            onDesk={() => {
              setDialog(null);
              goWrite();
            }}
          />
        )}
        {dialog?.kind === 'entity' && (
          <EntityWindow
            key={dialog.start ? 'again' : (dialog.id ?? 'new')}
            store={store}
            data={data}
            locked={locked}
            kind={dialog.list}
            id={dialog.id}
            start={dialog.start}
            onClose={(id) => {
              setDialog(null);
              if (id && dialog.list === 'sources') setPerson(id);
            }}
            onAgain={(start) => openEntity(dialog.list, null, start)}
          />
        )}
        {dialog?.kind === 'year' && <YearWindow store={store} data={data} locked={locked} onClose={() => setDialog(null)} />}
        {dialog?.kind === 'export' && <ExportDialog data={draft ? { ...data, draft: foldPage(draft, data) } : data} canSave={store.canDownload} onClose={() => setDialog(null)} />}
        {dialog?.kind === 'shortcuts' && <ShortcutsHelp onClose={() => setDialog(null)} />}
      </ErrorBoundary>
    </>,
    writing ? 'cp-app-writing' : '',
  );
}

export default App;
