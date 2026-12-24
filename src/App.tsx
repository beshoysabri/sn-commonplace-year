import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createEmptyYear, createNewReference, createNewSource, createNewTheme, createSampleYear } from './lib/data';
import { onThisDayLessons } from './lib/calendar';
import { NARROW, useMedia, useStore } from './lib/hooks';
import { parseMarkdown } from './lib/markdown';
import { mergeEntities, removeEntity, type LinkKind } from './lib/ops';
import { YearStore, type Standalone } from './lib/store';
import { readSnThemeIsDark, SN_THEME_CHANGED_EVENT } from './lib/theme-luminance';
import { VIEW_MODES, type CommonplaceYear, type Lesson, type Reference, type Source, type Theme, type UUID, type ViewMode } from './types/commonplace';
import { Desk, type DeskPage } from './components/desk/Desk';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExportDialog } from './components/ExportDialog';
import { Header } from './components/Header';
import { LessonWindow } from './components/LessonWindow';
import { OnThisDayBanner } from './components/OnThisDayBanner';
import { PlainNote } from './components/PlainNote';
import { ReferenceModal } from './components/ReferenceModal';
import { SourceModal } from './components/SourceModal';
import { ThemeModal } from './components/ThemeModal';
import { Toast } from './components/Toast';
import { YearSummaryModal } from './components/YearSummaryModal';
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
  | { kind: 'lesson'; id: UUID | null; seed?: Partial<Lesson>; among: UUID[]; turn: number }
  | { kind: 'source'; source: Source; isNew: boolean }
  | { kind: 'reference'; reference: Reference; isNew: boolean }
  | { kind: 'theme'; theme: Theme; isNew: boolean }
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
  }

  useEffect(() => {
    if (kind !== 'loading') return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [kind]);

  const paperMode = data.settings.paperMode;
  // The parchment follows Standard Notes' own light or dark, read when it is on.
  const [snThemeIsDark, setSnThemeIsDark] = useState(false);
  useEffect(() => {
    if (!paperMode) return;
    const sync = () => setSnThemeIsDark(readSnThemeIsDark());
    sync();
    window.addEventListener(SN_THEME_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SN_THEME_CHANGED_EVENT, sync);
  }, [paperMode]);

  const togglePaperMode = useCallback(() => {
    store.change('Paper mode', (y) => ({ ...y, settings: { ...y.settings, paperMode: !y.settings.paperMode } }));
  }, [store]);

  const openLesson = useCallback(
    (id: UUID | null, among: UUID[], seed?: Partial<Lesson>) =>
      setDialog((d) => ({ kind: 'lesson', id, among, ...(seed ? { seed } : {}), turn: d?.kind === 'lesson' ? d.turn + 1 : 0 })),
    [],
  );
  const inBook = data.lessons.map((l) => l.id);
  const openFromView = (l: Lesson) => openLesson(l.id, inBook);
  const newLesson = useCallback(() => {
    if (!locked) openLesson(null, []);
  }, [locked, openLesson]);
  const goWrite = useCallback(() => {
    setView('desk');
    setPage('write');
  }, []);

  // One-letter shortcuts, outside fields and dialogs.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target?.closest?.('input, textarea, select, [contenteditable]');
      if (e.key === 'Escape') {
        if (dialog) setDialog(null);
        else if (searchQuery && target === searchInputRef.current) setSearchQuery('');
        else return;
        e.preventDefault();
        return;
      }
      if (typing || dialog || kind !== 'year') return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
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
      if (e.altKey) return;
      const actions: Record<string, () => void> = {
        '/': () => {
          setSearchOpen(true);
          requestAnimationFrame(() => searchInputRef.current?.focus());
        },
        i: () => setShowImportantOnly((v) => !v),
        p: togglePaperMode,
        '?': () => setDialog({ kind: 'shortcuts' }),
        n: newLesson,
        a: goWrite,
        s: () => setDialog({ kind: 'source', source: createNewSource(''), isNew: true }),
        r: () => setDialog({ kind: 'reference', reference: createNewReference(''), isNew: true }),
        t: () => setDialog({ kind: 'theme', theme: createNewTheme(''), isNew: true }),
        e: () => setDialog({ kind: 'year' }),
      };
      VIEW_MODES.forEach((v, i) => {
        actions[String(i + 1)] = () => setView(v);
      });
      const action = actions[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [dialog, kind, searchQuery, store, togglePaperMode, newLesson, goWrite]);

  const shell = (children: React.ReactNode, className = '') => (
    <div className={`app ${paperMode ? `cp-paper-mode ${snThemeIsDark ? 'cp-paper-mode-dark' : ''}` : ''} ${className}`}>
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

  const cited = (field: 'sourceIds' | 'referenceIds' | 'themeIds', id: UUID) => data.lessons.filter((l) => l[field].includes(id)).length;
  const save = <T extends { id: UUID }>(list: LinkKind, entity: T, name: string) =>
    store.change(name, (y) => {
      const all = y[list] as unknown as T[];
      return { ...y, [list]: all.some((x) => x.id === entity.id) ? all.map((x) => (x.id === entity.id ? entity : x)) : [...all, entity] };
    });
  const merge = (list: LinkKind, from: UUID, into: UUID, said: string) =>
    store.change(said, (y) => mergeEntities(y, list, from, into), { toast: `${said}.` });
  const remove = (list: LinkKind, id: UUID, name: string) =>
    store.change(`Delete ${name}`, (y) => removeEntity(y, list, id), { toast: `${name} deleted.` });
  const change = (label: string) => (next: CommonplaceYear) => {
    store.change(label, next);
  };
  const writing = view === 'desk' && page === 'write' && narrow;

  return shell(
    <>
      <Header
        year={data.year}
        themeLabel={data.theme}
        view={view}
        onViewChange={setView}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        showImportantOnly={showImportantOnly}
        onToggleImportant={() => setShowImportantOnly((v) => !v)}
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
          <BookView data={data} onChange={change('Star')} onOpenLesson={openFromView} onEditYear={() => setDialog({ kind: 'year' })} onWriteMany={goWrite} showImportantOnly={showImportantOnly} searchQuery={searchQuery} />
        )}
        {view === 'desk' && (
          <Desk store={store} state={state} page={page} onPage={setPage} searchQuery={searchQuery} showImportantOnly={showImportantOnly} onOpenLesson={(id, among) => openLesson(id, among)} onNewLesson={newLesson} />
        )}
        {view === 'quotes' && (
          <QuotesView data={data} onChange={change('Star')} onOpenLesson={openFromView} showImportantOnly={showImportantOnly} searchQuery={searchQuery} />
        )}
        {view === 'calendar' && <CalendarView data={data} onOpenLesson={openFromView} showImportantOnly={showImportantOnly} searchQuery={searchQuery} />}
        {view === 'people' && (
          <PeopleView data={data} onOpenLesson={openFromView} onOpenSource={(source) => setDialog({ kind: 'source', source, isNew: false })} onNewSource={() => setDialog({ kind: 'source', source: createNewSource(''), isNew: true })} />
        )}
        {view === 'themes' && (
          <ThemesView data={data} onOpenLesson={openFromView} onOpenTheme={(theme) => setDialog({ kind: 'theme', theme, isNew: false })} onNewTheme={() => setDialog({ kind: 'theme', theme: createNewTheme(''), isNew: true })} />
        )}
        {view === 'references' && (
          <ReferencesView data={data} onOpenLesson={openFromView} onOpenReference={(reference) => setDialog({ kind: 'reference', reference, isNew: false })} onNewReference={() => setDialog({ kind: 'reference', reference: createNewReference(''), isNew: true })} />
        )}
        {view === 'insights' && (
          <Suspense fallback={<div className="cp-loading">Loading insights…</div>}>
            <InsightsView data={data} />
          </Suspense>
        )}
      </ErrorBoundary>
      {dialog?.kind === 'lesson' && (
        <LessonWindow
          key={dialog.turn}
          store={store}
          data={data}
          locked={locked}
          id={dialog.id}
          seed={dialog.seed}
          among={dialog.among}
          onGo={(id, seed) => openLesson(id, dialog.among, seed)}
          onClose={() => setDialog(null)}
          onMany={(text) => {
            store.setDraft({ ...draft, text: [draft?.text.trimEnd(), text].filter(Boolean).join('\n\n') });
            setDialog(null);
            goWrite();
          }}
        />
      )}
      {dialog?.kind === 'source' && (
        <SourceModal
          source={dialog.source}
          isNew={dialog.isNew}
          citationCount={dialog.isNew ? 0 : cited('sourceIds', dialog.source.id)}
          others={data.sources.filter((s) => s.id !== dialog.source.id)}
          onSave={(s) => save('sources', s, dialog.isNew ? `Add ${s.name}` : `Edit ${s.name}`)}
          onMerge={(into) => merge('sources', dialog.source.id, into.id, `${dialog.source.name} merged into ${into.name}`)}
          onDelete={dialog.isNew ? undefined : () => remove('sources', dialog.source.id, dialog.source.name)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'reference' && (
        <ReferenceModal
          reference={dialog.reference}
          isNew={dialog.isNew}
          citationCount={dialog.isNew ? 0 : cited('referenceIds', dialog.reference.id)}
          others={data.references.filter((r) => r.id !== dialog.reference.id)}
          onSave={(r) => save('references', r, dialog.isNew ? `Add ${r.title}` : `Edit ${r.title}`)}
          onMerge={(into) => merge('references', dialog.reference.id, into.id, `${dialog.reference.title} merged into ${into.title}`)}
          onDelete={dialog.isNew ? undefined : () => remove('references', dialog.reference.id, dialog.reference.title)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'theme' && (
        <ThemeModal
          theme={dialog.theme}
          isNew={dialog.isNew}
          citationCount={dialog.isNew ? 0 : cited('themeIds', dialog.theme.id)}
          others={data.themes.filter((t) => t.id !== dialog.theme.id)}
          onSave={(t) => save('themes', t, dialog.isNew ? `Add ${t.name}` : `Edit ${t.name}`)}
          onMerge={(into) => merge('themes', dialog.theme.id, into.id, `${dialog.theme.name} merged into ${into.name}`)}
          onDelete={dialog.isNew ? undefined : () => remove('themes', dialog.theme.id, dialog.theme.name)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'year' && (
        <YearSummaryModal data={data} onSave={(patch) => store.change('Edit the year', (y) => ({ ...y, ...patch }))} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'export' && <ExportDialog data={data} canSave={store.canDownload} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'shortcuts' && <ShortcutsHelp onClose={() => setDialog(null)} />}
    </>,
    writing ? 'cp-app-writing' : '',
  );
}

export default App;
