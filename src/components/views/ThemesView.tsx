import { useMemo, useState } from 'react';
import type { CommonplaceYear, Lesson, Theme } from '../../types/commonplace';
import { EmptyState } from '../shared/EmptyState';
import { LessonRow } from '../shared/LessonRow';
import { TagIcon, PlusIcon, EditIcon } from '../../lib/icons';
import { asFill, asInk, asLine } from '../../lib/colors';

interface ThemesViewProps {
  data: CommonplaceYear;
  onOpenLesson: (lesson: Lesson) => void;
  onOpenTheme: (theme: Theme) => void;
  onNewTheme: () => void;
}

const NO_THEME = '';

export function ThemesView({
  data,
  onOpenLesson,
  onOpenTheme,
  onNewTheme,
}: ThemesViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const lessonsByTheme = useMemo(() => {
    const m = new Map<string, Lesson[]>();
    for (const l of data.lessons) {
      if (l.themeIds.length === 0) {
        if (!m.has(NO_THEME)) m.set(NO_THEME, []);
        m.get(NO_THEME)!.push(l);
      } else {
        for (const t of l.themeIds) {
          if (!m.has(t)) m.set(t, []);
          m.get(t)!.push(l);
        }
      }
    }
    return m;
  }, [data.lessons]);

  const sortedThemes = useMemo(() => {
    return [...data.themes].sort(
      (a, b) =>
        (lessonsByTheme.get(b.id)?.length ?? 0) -
          (lessonsByTheme.get(a.id)?.length ?? 0) ||
        a.name.localeCompare(b.name),
    );
  }, [data.themes, lessonsByTheme]);

  if (data.themes.length === 0 && !lessonsByTheme.has(NO_THEME)) {
    return (
      <div className="cp-themes-view cp-themes-empty">
        <EmptyState
          icon={<TagIcon size={32} />}
          title="No themes yet"
          description="Give a lesson a theme, and everything on it comes together here."
          action={
            <button className="cp-btn cp-btn-primary" onClick={onNewTheme}>
              <PlusIcon size={14} /> New theme
            </button>
          }
        />
      </div>
    );
  }

  const without = lessonsByTheme.get(NO_THEME);

  return (
    <div className="cp-themes-view">
      <div className="cp-themes-grid">
        {sortedThemes.map((t) => {
          const ls = lessonsByTheme.get(t.id) ?? [];
          const isOpen = expandedId === t.id;
          return (
            <article
              key={t.id}
              className={`cp-theme-card ${isOpen ? 'open' : ''}`}
              style={{ borderColor: asLine(t.color, 35) }}
            >
              <div
                className="cp-theme-band"
                style={{ background: asFill(t.color) }}
                aria-hidden="true"
              />
              <header className="cp-theme-card-head">
                <h3>
                  <button
                    type="button"
                    className="cp-theme-card-open"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId(isOpen ? null : t.id)}
                  >
                    <span className="cp-theme-card-words">
                      <span className="cp-theme-card-name" style={{ color: asInk(t.color) }} dir="auto">
                        {t.name}
                      </span>
                      {t.description && (
                        <span className="cp-theme-card-desc" dir="auto">{t.description}</span>
                      )}
                    </span>
                    <span className="cp-theme-card-count">{ls.length}</span>
                  </button>
                </h3>
                <button
                  type="button"
                  className="cp-btn cp-btn-ghost cp-btn-icon"
                  onClick={() => onOpenTheme(t)}
                  aria-label={`Edit theme ${t.name}`}
                  title="Edit theme"
                >
                  <EditIcon size={12} />
                </button>
              </header>
              {isOpen && (
                <ThemeLessonList lessons={ls} onOpenLesson={onOpenLesson} />
              )}
            </article>
          );
        })}
        {without && without.length > 0 && (
          <article className="cp-theme-card cp-theme-card-untagged">
            <header className="cp-theme-card-head">
              <h3>
                <button
                  type="button"
                  className="cp-theme-card-open"
                  aria-expanded={expandedId === NO_THEME}
                  onClick={() => setExpandedId(expandedId === NO_THEME ? null : NO_THEME)}
                >
                  <span className="cp-theme-card-words">
                    <span className="cp-theme-card-name cp-theme-card-untagged-name">Without a theme</span>
                    <span className="cp-theme-card-desc">Still waiting for one.</span>
                  </span>
                  <span className="cp-theme-card-count">{without.length}</span>
                </button>
              </h3>
            </header>
            {expandedId === NO_THEME && (
              <ThemeLessonList lessons={without} onOpenLesson={onOpenLesson} />
            )}
          </article>
        )}
      </div>
    </div>
  );
}

function ThemeLessonList({
  lessons,
  onOpenLesson,
}: {
  lessons: Lesson[];
  onOpenLesson: (lesson: Lesson) => void;
}) {
  return (
    <ul className="cp-theme-lessons">
      {lessons.map((l) => (
        <LessonRow key={l.id} lesson={l} onOpen={onOpenLesson} />
      ))}
    </ul>
  );
}
