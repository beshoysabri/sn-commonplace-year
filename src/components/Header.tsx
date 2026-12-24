import { forwardRef } from 'react';
import { SearchBar } from './shared/SearchBar';
import {
  BookOpenIcon,
  CalendarIcon,
  DownloadIcon,
  KeyboardIcon,
  MenuIcon,
  PlusIcon,
  QuillIcon,
  SearchIcon,
  StarOutlineIcon,
  StarFilledIcon,
  TagIcon,
  UndoIcon,
  UserSilhouetteIcon,
  InfoIcon,
  BookmarkIcon,
} from '../lib/icons';
import { langOf } from '../lib/arabic';
import type { ViewMode } from '../types/commonplace';
import { LISTS_LESSONS } from '../types/commonplace';

interface HeaderProps {
  year: number;
  themeLabel?: string;
  view: ViewMode;
  onViewChange: (v: ViewMode) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  showImportantOnly: boolean;
  onToggleImportant: () => void;
  paperMode: boolean;
  onTogglePaperMode: () => void;
  onNewLesson: () => void;
  /** What Undo would take back, or null. */
  undoLabel: string | null;
  onUndo: () => void;
  /** The Desk holds an unfinished page. */
  deskWaiting: boolean;
  onShowExport: () => void;
  onShowShortcuts: () => void;
  searchRef?: React.Ref<HTMLInputElement>;
  /** Narrow layouts tuck the search field behind a toggle; wide ones always show it. */
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  /** Views that are actually implemented and clickable in this build. */
  enabledViews?: readonly ViewMode[];
}

/** The Desk has the sign of the List whose place it took, and Quotes the feather it always had. */
const VIEW_META: Record<
  ViewMode,
  { label: string; Icon: React.FC<{ size?: number }>; shortcut: string }
> = {
  book:       { label: 'Book',       Icon: BookOpenIcon,        shortcut: '1' },
  desk:       { label: 'Desk',       Icon: MenuIcon,            shortcut: '2' },
  quotes:     { label: 'Quotes',     Icon: QuillIcon,           shortcut: '3' },
  calendar:   { label: 'Calendar',   Icon: CalendarIcon,        shortcut: '4' },
  people:     { label: 'People',     Icon: UserSilhouetteIcon,  shortcut: '5' },
  themes:     { label: 'Themes',     Icon: TagIcon,             shortcut: '6' },
  references: { label: 'References', Icon: BookmarkIcon,        shortcut: '7' },
  insights:   { label: 'Insights',   Icon: InfoIcon,            shortcut: '8' },
};

const ALL_VIEWS: ViewMode[] = [
  'book',
  'desk',
  'quotes',
  'calendar',
  'people',
  'themes',
  'references',
  'insights',
];

export const Header = forwardRef<HTMLElement, HeaderProps>(function Header(
  {
    year,
    themeLabel,
    view,
    onViewChange,
    searchQuery,
    onSearchChange,
    showImportantOnly,
    onToggleImportant,
    paperMode,
    onTogglePaperMode,
    onNewLesson,
    undoLabel,
    onUndo,
    deskWaiting,
    onShowExport,
    onShowShortcuts,
    searchRef,
    searchOpen,
    onSearchOpenChange,
    enabledViews = ALL_VIEWS,
  },
  ref,
) {
  // A query keeps the field on screen even if the toggle was closed, so an
  // active filter is never hidden.
  const lists = LISTS_LESSONS.has(view);
  const showSearch = lists && (searchOpen || searchQuery !== '');

  const toggleSearch = () => {
    if (showSearch) {
      onSearchOpenChange(false);
      if (searchQuery) onSearchChange('');
      return;
    }
    onSearchOpenChange(true);
    // The field is display:none until the open state renders.
    requestAnimationFrame(() => {
      if (searchRef && typeof searchRef === 'object') searchRef.current?.focus();
    });
  };

  return (
    <header className={`cp-header ${showSearch ? 'search-open' : ''}`} ref={ref}>
      <div className="cp-header-identity">
        <span className="cp-header-year">{year}</span>
        {themeLabel && (
          <>
            <span className="cp-header-dot">·</span>
            <span className="cp-header-theme" lang={langOf(themeLabel)}>{themeLabel}</span>
          </>
        )}
      </div>
      <nav className="cp-header-viewswitch" aria-label="Views">
        {ALL_VIEWS.map((v) => {
          const meta = VIEW_META[v];
          const active = v === view;
          const enabled = enabledViews.includes(v);
          return (
            <button
              key={v}
              type="button"
              className={`cp-view-tab ${active ? 'active' : ''} ${!enabled ? 'disabled' : ''}`}
              onClick={() => enabled && onViewChange(v)}
              disabled={!enabled}
              title={`${meta.label} (${meta.shortcut})`}
              aria-label={meta.label}
              aria-pressed={active}
              aria-description={v === 'desk' && deskWaiting ? 'Has an unfinished page' : undefined}
            >
              <meta.Icon size={14} />
              <span className="cp-view-tab-label">{meta.label}</span>
              {v === 'desk' && deskWaiting && <span className="cp-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>
      <div className="cp-header-search">
        <SearchBar
          ref={searchRef}
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search lessons…"
          disabled={!lists}
        />
      </div>
      <div className="cp-header-controls">
        <button
          type="button"
          className={`cp-btn cp-btn-ghost cp-btn-icon cp-hdr-search-toggle ${showSearch ? 'active' : ''}`}
          onClick={toggleSearch}
          disabled={!lists}
          title={showSearch ? 'Close search' : 'Search (/)'}
          aria-label={showSearch ? 'Close search' : 'Search'}
          aria-expanded={showSearch}
        >
          <SearchIcon size={16} />
        </button>
        <button
          type="button"
          className="cp-btn cp-btn-primary cp-btn-icon cp-hdr-new"
          onClick={onNewLesson}
          title="New lesson (n)"
          aria-label="New lesson"
        >
          <PlusIcon size={14} /> <span className="cp-hdr-new-label">Lesson</span>
        </button>
        <button
          type="button"
          className={`cp-btn cp-btn-ghost cp-btn-icon cp-hdr-important ${showImportantOnly ? 'active' : ''}`}
          onClick={onToggleImportant}
          disabled={!lists}
          title={showImportantOnly ? 'Only starred lessons are shown (i)' : 'Starred only (i)'}
          aria-label="Starred only"
          aria-pressed={showImportantOnly}
        >
          {showImportantOnly ? (
            <StarFilledIcon size={14} />
          ) : (
            <StarOutlineIcon size={14} />
          )}
        </button>
        <button
          type="button"
          className={`cp-btn cp-btn-ghost cp-btn-icon cp-hdr-paper ${paperMode ? 'active' : ''}`}
          onClick={onTogglePaperMode}
          title={paperMode ? 'Paper mode is on (p)' : 'Paper mode (p)'}
          aria-label="Paper mode"
          aria-pressed={paperMode}
        >
          <BookOpenIcon size={14} />
        </button>
        {undoLabel && (
          <button
            type="button"
            className="cp-btn cp-btn-ghost cp-btn-icon cp-hdr-undo"
            onClick={onUndo}
            title={`Undo: ${undoLabel}`}
            aria-label="Undo"
          >
            <UndoIcon size={14} />
          </button>
        )}
        <button
          type="button"
          className="cp-btn cp-btn-ghost cp-btn-icon cp-hdr-export"
          onClick={onShowExport}
          title="Export"
          aria-label="Export"
        >
          <DownloadIcon size={14} />
        </button>
        <button
          type="button"
          className="cp-btn cp-btn-ghost cp-btn-icon cp-hdr-shortcuts"
          onClick={onShowShortcuts}
          title="Keyboard shortcuts"
          aria-label="Keyboard shortcuts"
        >
          <KeyboardIcon size={14} />
        </button>
      </div>
    </header>
  );
});
