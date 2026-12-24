import { useMemo, useState } from 'react';
import type { CommonplaceYear, Lesson, Source, UUID } from '../../types/commonplace';
import { EmptyState } from '../shared/EmptyState';
import { clip } from '../shared/clip';
import { LessonNumberBadge } from '../shared/LessonNumberBadge';
import { StarMark } from '../shared/LessonRow';
import { DatePill } from '../shared/DatePill';
import { pressable } from '../shared/pressable';
import {
  UserSilhouetteIcon,
  PlusIcon,
  EditIcon,
} from '../../lib/icons';
import { asFill, asInk, asLine, hexToRgba, contrastColor } from '../../lib/colors';
import { initials } from '../../lib/arabic';
import { compareNumbers } from '../../lib/numbering';
import { fold } from '../../lib/similar';

interface PeopleViewProps {
  data: CommonplaceYear;
  /** Whose page is open; kept outside, for a new person and for one that was merged. */
  selectedId: UUID | null;
  onSelect: (id: UUID) => void;
  onOpenLesson: (lesson: Lesson) => void;
  onOpenSource: (source: Source) => void;
  onNewSource: () => void;
}

type SortKey = 'name' | 'citations' | 'reverence';

export function PeopleView({
  data,
  selectedId,
  onSelect,
  onOpenLesson,
  onOpenSource,
  onNewSource,
}: PeopleViewProps) {
  const [sort, setSort] = useState<SortKey>('citations');
  const [query, setQuery] = useState('');

  // citationCount map — counts lessons where sourceIds includes s.id.
  const citations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of data.lessons) {
      for (const id of l.sourceIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [data.lessons]);

  const sorted = useMemo(() => {
    const q = fold(query.trim());
    const arr = data.sources.filter(
      (s) => !q || fold(s.name).includes(q) || fold(s.role ?? '').includes(q),
    );
    switch (sort) {
      case 'name':
        arr.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'citations':
        arr.sort(
          (a, b) =>
            (citations.get(b.id) ?? 0) - (citations.get(a.id) ?? 0) ||
            a.name.localeCompare(b.name),
        );
        break;
      case 'reverence':
        arr.sort((a, b) => (b.reverence ?? 0) - (a.reverence ?? 0));
        break;
    }
    return arr;
  }, [data.sources, sort, citations, query]);

  const selected = data.sources.find((s) => s.id === selectedId) ?? sorted[0];

  const lessonsForSelected = useMemo<Lesson[]>(() => {
    if (!selected) return [];
    return data.lessons
      .filter((l) => l.sourceIds.includes(selected.id))
      .sort((a, b) => compareNumbers(a.number, b.number));
  }, [data.lessons, selected]);

  // Co-citation ranking: which sources most frequently appear alongside
  // the selected source in multi-source lessons.
  const coCitations = useMemo<Array<{ source: Source; count: number }>>(() => {
    if (!selected) return [];
    const counts = new Map<string, number>();
    for (const l of data.lessons) {
      if (!l.sourceIds.includes(selected.id)) continue;
      for (const other of l.sourceIds) {
        if (other === selected.id) continue;
        counts.set(other, (counts.get(other) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => {
        const s = data.sources.find((x) => x.id === id);
        return s ? { source: s, count } : null;
      })
      .filter((x): x is { source: Source; count: number } => !!x)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [selected, data.lessons, data.sources]);

  if (data.sources.length === 0) {
    return (
      <div className="cp-people-view cp-people-empty">
        <EmptyState
          icon={<UserSilhouetteIcon size={32} />}
          title="No people yet"
          description="Whoever you name in a lesson gets a page here, with everything you took from them."
          action={
            <button className="cp-btn cp-btn-primary" onClick={onNewSource}>
              <PlusIcon size={14} /> New person
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="cp-people-view">
      <aside className="cp-people-sidebar">
        <div className="cp-people-sidebar-header">
          <input
            type="search"
            className="cp-input cp-people-sidebar-search"
            placeholder="Find a person…"
            aria-label="Find a person"
            value={query}
            dir="auto"
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="cp-input cp-people-sidebar-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label="Order"
          >
            <option value="citations">Most lessons</option>
            <option value="name">Name</option>
            <option value="reverence">Reverence</option>
          </select>
        </div>
        <ul className="cp-people-list">
          {sorted.map((s) => {
            const n = citations.get(s.id) ?? 0;
            const isActive = s.id === selected?.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className={`cp-people-item ${isActive ? 'active' : ''}`}
                  aria-current={isActive || undefined}
                  onClick={() => onSelect(s.id)}
                >
                  <span
                    className="cp-people-avatar"
                    style={{
                      background: s.color,
                      color: contrastColor(s.color),
                    }}
                    aria-hidden="true"
                  >
                    {initials(s.name)}
                  </span>
                  <span className="cp-people-item-name" dir="auto">{s.name}</span>
                  <span className="cp-people-item-count">{n}</span>
                </button>
              </li>
            );
          })}
          {sorted.length === 0 && (
            <li className="cp-people-item-empty">Nobody by that name.</li>
          )}
        </ul>
      </aside>
      <section className="cp-people-main">
        {selected ? (
          <SourcePage
            source={selected}
            lessons={lessonsForSelected}
            coCitations={coCitations}
            onOpenLesson={onOpenLesson}
            onOpenSource={(s) => onSelect(s.id)}
            onEditSource={() => onOpenSource(selected)}
          />
        ) : (
          <EmptyState
            icon={<UserSilhouetteIcon size={32} />}
            title="Choose a person"
            description="You see everything you took from them this year."
          />
        )}
      </section>
    </div>
  );
}

function SourcePage({
  source,
  lessons,
  coCitations,
  onOpenLesson,
  onOpenSource,
  onEditSource,
}: {
  source: Source;
  lessons: Lesson[];
  coCitations: Array<{ source: Source; count: number }>;
  onOpenLesson: (lesson: Lesson) => void;
  onOpenSource: (source: Source) => void;
  onEditSource: () => void;
}) {
  return (
    <article className="cp-source-page">
      <header className="cp-source-header">
        <div
          className="cp-source-avatar-large"
          style={{
            background: source.color,
            color: contrastColor(source.color),
          }}
          aria-hidden="true"
        >
          {initials(source.name)}
        </div>
        <div className="cp-source-title-block">
          <h2 className="cp-source-name">{source.name}</h2>
          <div className="cp-source-meta">
            <span>{[source.lifeYears, source.role, source.kind !== 'person' && source.kind].filter(Boolean).join(' · ')}</span>
          </div>
          {source.reverence && (
            <div className="cp-source-reverence" role="img" aria-label={`${source.reverence} of 5`}>
              {Array.from({ length: 5 }).map((_, i) => (
                <span
                  key={i}
                  className={`cp-reverence-star ${i < source.reverence! ? 'on' : ''}`}
                  aria-hidden="true"
                >
                  {i < source.reverence! ? '★' : '☆'}
                </span>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          className="cp-btn cp-btn-ghost cp-btn-icon"
          onClick={onEditSource}
          title="Edit this person"
        >
          <EditIcon size={14} /> Edit
        </button>
      </header>

      {source.notes && (
        <p className="cp-source-notes" dir="auto">{source.notes}</p>
      )}

      <div className="cp-source-count">
        {lessons.length === 0
          ? 'On no lesson yet.'
          : `On ${lessons.length} lesson${lessons.length === 1 ? '' : 's'}`}
      </div>

      <ol className="cp-source-timeline">
        {lessons.map((l) => (
          <li key={l.id}>
            <div className="cp-source-lesson" {...pressable(() => onOpenLesson(l))}>
              <div className="cp-source-lesson-head">
                <LessonNumberBadge number={l.number} />
                {l.date && <DatePill date={l.date} />}
                <StarMark lesson={l} />
              </div>
              {l.title && <div className="cp-source-lesson-title" dir="auto">{l.title}</div>}
              <p className="cp-source-lesson-body" dir="auto">
                {clip(l.body.replace(/\s*\/\s*/g, ' / '), 260)}
              </p>
              {l.reflection && (
                <p className="cp-source-lesson-reflection" dir="auto">— {clip(l.reflection, 160)}</p>
              )}
            </div>
          </li>
        ))}
      </ol>

      {coCitations.length > 0 && (
        <section className="cp-source-copresence">
          <h3 className="cp-source-copresence-title">Also appears with</h3>
          <div className="cp-source-copresence-list">
            {coCitations.map(({ source: s, count }) => (
              <button
                key={s.id}
                type="button"
                className="cp-source-copresence-chip"
                onClick={() => onOpenSource(s)}
                style={{
                  background: hexToRgba(s.color, 0.12),
                  color: asInk(s.color),
                  borderColor: asLine(s.color, 30),
                }}
              >
                <span className="cp-source-chip-dot" style={{ background: asFill(s.color) }} />
                <span>{s.name}</span>
                <span className="cp-source-copresence-count">×{count}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
