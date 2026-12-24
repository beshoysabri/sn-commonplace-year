import { useRef, useState } from 'react';
import { ensureNamed, entityName, setImportant, setLink, tidyNames, updateLessons, type Entity } from '../../lib/ops';
import { dirOf } from '../../lib/arabic';
import { splitSynthesis } from '../../lib/fragments';
import { useGrow, useLongPress } from '../../lib/hooks';
import { CheckIcon, StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { writeDate } from '../../lib/lesson-text';
import type { Missing } from '../../lib/missing';
import { fold } from '../../lib/similar';
import type { YearStore } from '../../lib/store';
import { cellText, namesIn, setCell, showLinks, type Names } from '../../lib/table';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { byUse, KIND_WORDS } from './kinds';

interface CardsProps {
  store: YearStore;
  data: CommonplaceYear;
  rows: Lesson[];
  /** The one field to fill in on every card. */
  fill: Missing | null;
  selecting: boolean;
  selected: Set<UUID>;
  onSelect: (ids: Set<UUID>) => void;
  onOpen: (id: UUID) => void;
}

/** The Table on a phone: the words of a lesson, and what is to be done with them right below. */
export function Cards({ store, data, rows, fill, selecting, selected, onSelect, onOpen }: CardsProps) {
  const names = namesIn(data);
  const last = useRef<number | null>(null);

  const toggle = (r: number, range: boolean) => {
    const next = new Set(selected);
    const id = rows[r].id;
    if (range && last.current !== null) {
      const [a, b] = last.current < r ? [last.current, r] : [r, last.current];
      for (let i = a; i <= b; i++) next.add(rows[i].id);
    } else if (next.has(id)) next.delete(id);
    else next.add(id);
    last.current = r;
    onSelect(next);
  };

  return (
    <ul className={`cp-cards ${selecting ? 'cp-cards-selecting' : ''}`}>
      {rows.map((lesson, r) => (
        <Card
          key={lesson.id}
          store={store}
          data={data}
          names={names}
          lesson={lesson}
          above={rows[r - 1] ?? null}
          fill={selecting ? null : fill}
          selecting={selecting}
          selected={selected.has(lesson.id)}
          onTap={() => (selecting ? toggle(r, false) : onOpen(lesson.id))}
          // The first hold starts selecting; another takes everything between.
          onHold={() => toggle(r, selecting)}
        />
      ))}
    </ul>
  );
}

interface CardProps {
  store: YearStore;
  data: CommonplaceYear;
  names: Names;
  lesson: Lesson;
  above: Lesson | null;
  fill: Missing | null;
  selecting: boolean;
  selected: boolean;
  onTap: () => void;
  onHold: () => void;
}

function Card({ store, data, names, lesson, above, fill, selecting, selected, onTap, onHold }: CardProps) {
  const hold = useLongPress(onHold);
  const details = [
    showLinks(lesson, 'who', names),
    showLinks(lesson, 'themes', names),
    lesson.date ? writeDate(lesson.date, data.year) : '',
  ].filter(Boolean);
  return (
    <li className={`cp-card ${lesson.important ? 'starred' : ''} ${selected ? 'selected' : ''}`}>
      <div className="cp-card-tap" role="button" tabIndex={0} aria-pressed={selecting ? selected : undefined} onClick={onTap} onKeyDown={(e) => e.key === 'Enter' && onTap()} {...hold}>
        <div className="cp-card-head">
          {selecting && <span className={`cp-card-tick ${selected ? 'on' : ''}`}>{selected && <CheckIcon size={12} />}</span>}
          <span className="cp-td-number">{lesson.number}</span>
        </div>
        <div className="cp-card-text" dir="auto">
          {lesson.title && <strong>{lesson.title}</strong>}
          {lesson.body}
        </div>
        {details.length > 0 && (
          <div className="cp-card-meta" dir={dirOf(lesson.title || lesson.body)}>
            {details.join(' · ')}
          </div>
        )}
      </div>
      {!selecting && (
        <button
          type="button"
          className={`cp-star ${lesson.important ? 'on' : ''}`}
          aria-label={lesson.important ? 'Remove star' : 'Star'}
          aria-pressed={lesson.important}
          onClick={() => store.change(lesson.important ? `Star off ${lesson.number}` : `Star ${lesson.number}`, (y) => setImportant(y, [lesson.id], !lesson.important))}
        >
          {lesson.important ? <StarFilledIcon size={14} /> : <StarOutlineIcon size={14} />}
        </button>
      )}
      {fill && <Fill store={store} data={data} lesson={lesson} above={above} what={fill} />}
    </li>
  );
}

/** One field, filled with as few taps as it takes. */
function Fill({ store, data, lesson, above, what }: { store: YearStore; data: CommonplaceYear; lesson: Lesson; above: Lesson | null; what: Missing }) {
  if (what === 'themes' || what === 'from' || (what === 'who' && splitSynthesis(lesson.body).length < 2)) {
    return <FillNames store={store} data={data} lesson={lesson} above={above} what={what} />;
  }
  return <FillText store={store} data={data} lesson={lesson} what={what} />;
}

const LINK = { who: 'sources', themes: 'themes', from: 'references' } as const;
const FIELD = { who: 'sourceIds', themes: 'themeIds', from: 'referenceIds' } as const;

function FillNames({ store, data, lesson, above, what }: { store: YearStore; data: CommonplaceYear; lesson: Lesson; above: Lesson | null; what: 'who' | 'themes' | 'from' }) {
  const kind = LINK[what];
  const [text, setText] = useState('');
  // The most used names of the moment the card appeared; they don't move while he taps.
  const [usual] = useState(() => byUse(data, kind).slice(0, what === 'themes' ? 14 : 5).map((x) => x.entity.id));
  const mine = lesson[FIELD[what]];
  const list = data[kind] as Entity[];
  const q = fold(text.trim());
  const shown = q
    ? list.filter((e) => fold(entityName(e)).includes(q)).slice(0, 5)
    : list.filter((e) => usual.includes(e.id) || mine.includes(e.id)).sort((a, b) => usual.indexOf(a.id) - usual.indexOf(b.id));
  const same = above ? above[FIELD[what]].filter((id) => !mine.includes(id)) : [];

  const set = (entity: Entity | string, on: boolean) => {
    const name = typeof entity === 'string' ? entity : entityName(entity);
    store.change(`“${name}” ${on ? 'on' : 'off'} ${lesson.number}`, (y) => {
      const made = typeof entity === 'string' ? ensureNamed(y, kind, [entity]) : { data: y, ids: [entity.id] };
      return tidyNames(y, setLink(made.data, [lesson.id], kind, made.ids[0], on));
    });
    setText('');
  };
  /** An existing name if it is one, otherwise a new one; the same on Enter, Next and leaving the field. */
  const commit = () => {
    if (text.trim()) set(text.trim(), true);
  };

  return (
    <div className="cp-fill">
      <div className="cp-fill-chips">
        {shown.map((e) => {
          const on = mine.includes(e.id);
          return (
            <button key={e.id} type="button" className={`cp-chip ${on ? 'on' : ''}`} aria-pressed={on} dir="auto" onPointerDown={(ev) => ev.preventDefault()} onClick={() => set(e, !on)}>
              {entityName(e)}
            </button>
          );
        })}
        {!q && same.length > 0 && (
          <button
            type="button"
            className="cp-chip cp-chip-quiet"
            onPointerDown={(ev) => ev.preventDefault()}
            onClick={() => store.change(`Same ${KIND_WORDS[kind].title.toLowerCase()} on ${lesson.number}`, (y) => updateLessons(y, [lesson.id], (l) => ({ ...l, [FIELD[what]]: [...l[FIELD[what]], ...same] })))}
          >
            Same as above
          </button>
        )}
      </div>
      <input className="cp-input" value={text} placeholder={KIND_WORDS[kind].add} aria-label={`${KIND_WORDS[kind].add} to ${lesson.number}`} enterKeyHint="next" dir="auto" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => onNext(e, commit)} />
    </div>
  );
}

function FillText({ store, data, lesson, what }: { store: YearStore; data: CommonplaceYear; lesson: Lesson; what: Missing }) {
  const saved = cellText(data, lesson, what);
  const [text, setText] = useState(saved);
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    setText(saved);
  }
  const area = useRef<HTMLTextAreaElement>(null);
  useGrow(area, text);
  const hint = { date: '12 Mar', title: 'Your one-line version', reflection: 'What it means to you', who: 'A / B, a name for each quote' }[what as 'date' | 'title' | 'reflection' | 'who'];
  const commit = () => {
    if (text.trim() === saved.trim()) return;
    const result = setCell(data, lesson.id, what, text);
    store.change(`${what === 'who' ? 'Who' : what[0].toUpperCase() + what.slice(1)} of ${lesson.number}`, tidyNames(data, result.data));
    if (result.problem) store.toast(`${result.problem}.`);
  };
  const common = {
    className: 'cp-input',
    value: text,
    placeholder: hint,
    'aria-label': `${what} of ${lesson.number}`,
    dir: 'auto' as const,
    onBlur: commit,
  };
  return (
    <div className="cp-fill">
      {what === 'reflection' ? (
        <textarea ref={area} rows={2} {...common} onChange={(e) => setText(e.target.value)} />
      ) : (
        <input {...common} enterKeyHint="next" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onNext(e, commit)} />
      )}
    </div>
  );
}

/** Enter, and the keyboard's Next, write the field and go to the next card. */
function onNext(e: React.KeyboardEvent<HTMLInputElement>, commit: () => void) {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  e.preventDefault();
  commit();
  const next = e.currentTarget.closest('.cp-card')?.nextElementSibling;
  const field = next?.querySelector<HTMLInputElement>('.cp-fill input, .cp-fill textarea');
  if (!field) {
    e.currentTarget.blur();
    return;
  }
  field.focus({ preventScroll: true });
  next!.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
