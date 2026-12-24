import { useEffect, useMemo, useRef, useState } from 'react';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { ChapterOpener } from '../ChapterOpener';
import { LessonBookEntry } from '../LessonBookEntry';
import { EmptyState } from '../shared/EmptyState';
import { BookOpenIcon } from '../../lib/icons';
import { glide } from '../../lib/hooks';
import { commandOf, keysTaken } from '../../lib/keys';
import { filterLessons } from '../../lib/search';

interface BookViewProps {
  data: CommonplaceYear;
  onStar: (lesson: Lesson) => void;
  onOpenLesson: (lesson: Lesson) => void;
  onEditYear?: () => void;
  /** To the page where many lessons are pasted or typed. */
  onWriteMany?: () => void;
  showImportantOnly: boolean;
  searchQuery?: string;
}

export function BookView({
  data,
  onStar,
  onOpenLesson,
  onEditYear,
  onWriteMany,
  showImportantOnly,
  searchQuery = '',
}: BookViewProps) {
  const lessons = useMemo(() => {
    let ls = data.lessons;
    if (showImportantOnly) {
      ls = ls.filter((l) => l.important);
    }
    return filterLessons(ls, data, searchQuery);
  }, [data, showImportantOnly, searchQuery]);

  // What is found begins at the top, wherever in the year he was.
  const searching = searchQuery.trim() !== '';
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (searching && view.current) view.current.scrollTop = 0;
  }, [searching, searchQuery]);

  /** The lesson the keyboard is on. By lesson, not by place: others come and go. */
  const [focused, setFocused] = useState<UUID | null>(null);
  const entries = useRef(new Map<UUID, HTMLElement>());

  // j and k go through the lessons, f stars the one they are on.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || keysTaken()) return;
      if (target?.closest?.('input, textarea, select, [contenteditable]')) return;
      const at = lessons.findIndex((l) => l.id === focused);
      const go = (to: number) => {
        const el = entries.current.get(lessons[Math.max(0, Math.min(to, lessons.length - 1))]?.id ?? '');
        if (!el) return;
        e.preventDefault();
        el.scrollIntoView({ behavior: glide(), block: 'center' });
        el.focus({ preventScroll: true });
      };
      const command = commandOf(e);
      if (command === 'j' || command === 'ArrowDown') go(at + 1);
      else if (command === 'k' || command === 'ArrowUp') go(at - 1);
      else if (command === 'f' && at >= 0) {
        e.preventDefault();
        onStar(lessons[at]);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [focused, lessons, onStar]);

  return (
    <div ref={view} className="cp-book-view">
      <div className="cp-book-column">
        {!searching ? <ChapterOpener data={data} onEdit={onEditYear} /> : lessons.length > 0 && <p className="cp-book-found">{lessons.length === 1 ? '1 lesson' : `${lessons.length} lessons`} found</p>}

        {lessons.length === 0 && (
          <EmptyState
            icon={<BookOpenIcon size={36} />}
            title={
              showImportantOnly
                ? 'No starred lessons yet'
                : searchQuery
                  ? 'No matches for that search'
                  : 'A blank page'
            }
            description={
              showImportantOnly
                ? 'Star a lesson to see it here.'
                : searchQuery
                  ? 'Try different words, or clear the search.'
                  : 'Write your first lesson, or paste a list you already have.'
            }
            action={
              !showImportantOnly && !searchQuery && onWriteMany ? (
                <button type="button" className="cp-btn cp-btn-primary" onClick={onWriteMany}>
                  Write or paste lessons
                </button>
              ) : undefined
            }
          />
        )}

        {lessons.map((l) => (
          <LessonBookEntry
            key={l.id}
            ref={(el) => {
              if (el) entries.current.set(l.id, el);
              else entries.current.delete(l.id);
            }}
            lesson={l}
            data={data}
            showNumbers={data.settings.showNumbersInBookView}
            focused={focused === l.id}
            onTogglePriority={() => onStar(l)}
            onOpen={() => onOpenLesson(l)}
            onFocus={() => setFocused(l.id)}
          />
        ))}
      </div>
    </div>
  );
}
