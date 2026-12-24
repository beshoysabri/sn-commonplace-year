import { forwardRef, Fragment } from 'react';
import type {
  CommonplaceYear,
  Lesson,
  Source,
} from '../types/commonplace';
import { isMarking } from './shared/pressable';
import { PriorityToggle } from './shared/PriorityToggle';
import { DatePill } from './shared/DatePill';
import { ThemeChip } from './shared/ThemeChip';
import {
  fragmentsWithAttributions,
  hasPerFragmentAttribution,
  sourcesOfTheWhole,
} from '../lib/fragments';
import { langOf } from '../lib/arabic';

/** A name of so many letters fits on one line of the narrowest phone, and stays on one. */
const UNBROKEN = 28;

interface LessonBookEntryProps {
  lesson: Lesson;
  data: CommonplaceYear;
  showNumbers?: boolean;
  focused?: boolean;
  /** Only the printed lesson: no number, no star, nothing to press. */
  compact?: boolean;
  onTogglePriority?: () => void;
  onOpen?: () => void;
  onFocus?: () => void;
}

/**
 * Typographic representation of a lesson inside Book view. Single column,
 * serif body, sans-serif chrome. Gold margin rule when important.
 */
export const LessonBookEntry = forwardRef<HTMLElement, LessonBookEntryProps>(
  function LessonBookEntry(
    { lesson, data, showNumbers = false, focused = false, compact = false, onTogglePriority, onOpen, onFocus },
    ref,
  ) {
    const sources: Source[] = sourcesOfTheWhole(lesson)
      .map((id) => data.sources.find((s) => s.id === id))
      .filter((s): s is Source => !!s);
    const themes = lesson.themeIds
      .map((id) => data.themes.find((t) => t.id === id))
      .filter((t): t is NonNullable<typeof t> => !!t);

    const references = lesson.referenceIds
      .map((id) => data.references.find((r) => r.id === id))
      .filter((r): r is NonNullable<typeof r> => !!r);

    const fragmentPairs = fragmentsWithAttributions(lesson, data);
    const hasPerFragment = hasPerFragmentAttribution(lesson);

    return (
      <article
        ref={ref}
        className={`cp-book-entry ${compact ? 'cp-book-entry-compact' : ''} ${lesson.important ? 'important' : ''} ${focused ? 'focused' : ''}`}
        tabIndex={compact ? undefined : 0}
        role="article"
        aria-label={`Lesson ${lesson.number}`}
        onClick={onOpen && (() => isMarking() || onOpen())}
        onFocus={onFocus}
        onKeyDown={(e) => {
          // Pressed on the star, they are the star's.
          if (!onOpen || e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          onOpen();
        }}
      >
        {showNumbers && (
          <aside className="cp-book-gutter" aria-hidden="true">
            <span className="cp-book-num">{lesson.number}</span>
          </aside>
        )}

        {onTogglePriority && (
          <div className="cp-book-actions">
            <PriorityToggle
              important={lesson.important}
              onToggle={onTogglePriority}
              size={16}
            />
          </div>
        )}

        {lesson.title && <h2 className="cp-book-title" dir="auto">{lesson.title}</h2>}

        {lesson.originalText && (
          <div className="cp-book-original">
            <p className="cp-book-original-text" lang={langOf(lesson.originalText)}>
              {lesson.originalText}
            </p>
            {lesson.originalLanguage && (
              <span className="cp-book-original-lang" lang={langOf(lesson.originalLanguage)}>
                {lesson.originalLanguage}
              </span>
            )}
          </div>
        )}

        <div className="cp-book-body">
          {fragmentPairs.map(({ text, sources: fragSources }, idx) => (
            <p key={idx} className="cp-book-paragraph">
              {text}
              {hasPerFragment && fragSources.length > 0 && (
                <span className="cp-book-fragment-attribution">
                  {' —\u00A0'}
                  {fragSources.map((s, i) => (
                    <Fragment key={s.id}>
                      {i > 0 && ', '}
                      <span className={s.name.length <= UNBROKEN ? 'cp-unbroken' : undefined}>{s.name}</span>
                    </Fragment>
                  ))}
                </span>
              )}
            </p>
          ))}
        </div>

        {lesson.reflection && (
          <aside className="cp-book-reflection">
            <span className="cp-book-reflection-label">— Reflection</span>
            <p className="cp-book-reflection-text">{lesson.reflection}</p>
          </aside>
        )}

        <footer className="cp-book-footer">
          {lesson.date && (
            <span className="cp-book-date">
              <DatePill date={lesson.date} withWeekday />
            </span>
          )}
          {themes.length > 0 && (
            <span className="cp-book-themes">
              {themes.map((t) => (
                <ThemeChip key={t.id} theme={t} />
              ))}
            </span>
          )}
          {references.length > 0 && (
            <span className="cp-book-reference">
              from{' '}
              {references.reduce<React.ReactNode[]>((acc, r, i) => {
                if (i > 0) acc.push(<span key={`sep-${i}`}> · </span>);
                acc.push(
                  <span key={r.id}>
                    <em>{r.title}</em>
                    {r.author && <span>, {r.author}</span>}
                  </span>,
                );
                return acc;
              }, [])}
            </span>
          )}
          {sources.length > 0 && (
            <span className="cp-book-attribution" dir="auto">
              {hasPerFragment ? 'also' : '—'}{' '}
              {sources
                .map((s) => s.name)
                .reduce<React.ReactNode[]>((acc, name, i) => {
                  if (i > 0) acc.push(<span key={`sep-${i}`}> / </span>);
                  acc.push(<span key={`n-${i}`}>{name}</span>);
                  return acc;
                }, [])}
            </span>
          )}
        </footer>
      </article>
    );
  },
);

