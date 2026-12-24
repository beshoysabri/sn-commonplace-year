import { Fragment, useEffect, useRef, useState } from 'react';
import { setImportant, updateLessons, type Entity } from '../../lib/ops';
import { dirOf } from '../../lib/arabic';
import { splitSynthesis } from '../../lib/fragments';
import { glide, useEvent, useGrow, useInSight, useLongPress, useText, whenLeft } from '../../lib/hooks';
import { CheckIcon, StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { writeDate } from '../../lib/lesson-text';
import type { Missing } from '../../lib/missing';
import type { YearStore } from '../../lib/store';
import { cellText, namesIn, showLinks, type Names } from '../../lib/table';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { byUse, KIND_WORDS, link, namesTyped, offers } from './kinds';
import { Typing } from './typing';

interface CardsProps {
  store: YearStore;
  data: CommonplaceYear;
  rows: Lesson[];
  /** The one field to fill in on every card. */
  fill: Missing | null;
  /** The note can be read, not changed. */
  locked: boolean;
  selecting: boolean;
  selected: Set<UUID>;
  onSelect: (ids: Set<UUID>) => void;
  onOpen: (id: UUID) => void;
}

/** The Table on a phone: the words of a lesson, and what is to be done with them right below. */
export function Cards({ store, data, rows, fill, locked, selecting, selected, onSelect, onOpen }: CardsProps) {
  const names = namesIn(data);
  const last = useRef<UUID | null>(null);
  /** The card a finger went down on. */
  const downOn = useRef<number | null>(null);
  useInSight('.cp-fill');

  const toggle = (r: number, range: boolean) => {
    const next = new Set(selected);
    const { id } = rows[r];
    const from = last.current ? rows.findIndex((l) => l.id === last.current) : -1;
    if (range && from >= 0) for (const l of rows.slice(Math.min(from, r), Math.max(from, r) + 1)) next.add(l.id);
    else if (next.has(id)) next.delete(id);
    else next.add(id);
    last.current = id;
    onSelect(next);
  };
  const tap = (r: number) => (selecting ? toggle(r, false) : onOpen(rows[r].id));

  return (
    <ul
      className={`cp-cards ${selecting ? 'cp-cards-selecting' : ''}`}
      onPointerDown={(e) => {
        const card = (e.target as Element).closest('.cp-card-tap')?.parentElement;
        downOn.current = card ? [...e.currentTarget.children].indexOf(card) : null;
      }}
      // The name written above has its place by now, and the card has moved away from under the finger:
      // the click finds only the list, and is still meant for that lesson.
      onClick={(e) => {
        if (e.target === e.currentTarget && downOn.current !== null && rows[downOn.current]) tap(downOn.current);
      }}
    >
      {rows.map((lesson, r) => (
        <Card
          key={lesson.id}
          store={store}
          data={data}
          names={names}
          lesson={lesson}
          above={rows[r - 1] ?? null}
          fill={selecting || locked ? null : fill}
          locked={locked}
          selecting={selecting}
          selected={selected.has(lesson.id)}
          onTap={() => tap(r)}
          // The first hold starts selecting; another takes everything between.
          onHold={() => {
            downOn.current = null;
            toggle(r, selecting);
          }}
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
  locked: boolean;
  selecting: boolean;
  selected: boolean;
  onTap: () => void;
  onHold: () => void;
}

function Card({ store, data, names, lesson, above, fill, locked, selecting, selected, onTap, onHold }: CardProps) {
  const hold = useLongPress(onHold);
  const details = [
    showLinks(lesson, 'who', names),
    showLinks(lesson, 'themes', names),
    lesson.date ? writeDate(lesson.date, data.year) : '',
  ].filter(Boolean);
  return (
    <li className={`cp-card ${lesson.important ? 'starred' : ''} ${selected ? 'selected' : ''}`}>
      <div className="cp-card-tap" role="button" tabIndex={0} aria-pressed={selecting ? selected : undefined} onClick={onTap} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onTap())} {...hold}>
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
            {details.map((d, i) => (
              <Fragment key={i}>
                {i > 0 && ' · '}
                <bdi>{d}</bdi>
              </Fragment>
            ))}
          </div>
        )}
      </div>
      {!selecting && (
        <button
          type="button"
          className={`cp-star ${lesson.important ? 'on' : ''}`}
          aria-label={lesson.important ? 'Remove star' : 'Star'}
          aria-pressed={lesson.important}
          disabled={locked}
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
  /** What stands in the field, until it is taken: Next takes it and leaves the field, which must not take it again. */
  const waiting = useRef('');
  // The most used names of the moment the card appeared; they don't move while he taps.
  const [usual] = useState(() => byUse(data, kind).slice(0, what === 'themes' ? 14 : 5).map((x) => x.entity.id));
  /** The place for the names keeps its height while he types, so that the next cards stay where they are. */
  const chips = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const mine = lesson[FIELD[what]];
  const list = data[kind] as Entity[];
  const place = (e: Entity) => (usual.includes(e.id) ? usual.indexOf(e.id) : usual.length);
  const shown = text.trim() ? list : list.filter((e) => usual.includes(e.id) || mine.includes(e.id)).sort((a, b) => place(a) - place(b));
  const same = above ? above[FIELD[what]].filter((id) => !mine.includes(id)) : [];
  const found = offers(data, kind, text, shown);
  // While he types there is room for a few: the first, which Next takes, and the last, which is the new name.
  const offered = text.trim() && found.length > 6 ? [...found.slice(0, 5), found[found.length - 1]] : found;

  const type = (value: string) => {
    waiting.current = value;
    setText(value);
  };
  const take = (names: Array<Entity | string>, on = true) => {
    type('');
    return link(store, kind, [lesson.id], names, on);
  };
  const [noteId] = useState(() => store.getSnapshot().noteId);
  const commit = useEvent(() => {
    const typed = waiting.current.trim();
    if (!typed || take(namesTyped(data, kind, typed))) return;
    store.toast(store.getSnapshot().noteId === noteId ? `${lesson.number} was deleted on another device. “${typed}” was not saved.` : 'The last words typed in the other note were not saved.');
  });
  // The phone was turned, he went to another page, or the lesson is gone.
  useEffect(() => () => commit(), [commit]);

  return (
    <div className="cp-fill">
      <input
        className="cp-input"
        value={text}
        placeholder={KIND_WORDS[kind].add}
        aria-label={`${KIND_WORDS[kind].add} to ${lesson.number}`}
        enterKeyHint="next"
        dir="auto"
        onChange={(e) => type(e.target.value)}
        onFocus={() => setHeight(chips.current?.offsetHeight)}
        onBlur={(e) =>
          whenLeft(e, () => {
            commit();
            setHeight(undefined);
          })
        }
        onKeyDown={(e) => (e.key === 'Escape' ? type('') : onNext(e, commit))}
      />
      <div ref={chips} className="cp-fill-chips" style={{ minHeight: height }}>
        {offered.map((o, i) => {
          const on = o.names.length === 1 && typeof o.names[0] !== 'string' && mine.includes(o.names[0].id);
          return (
            <button key={o.key} type="button" className={`cp-chip ${on ? 'on' : ''} ${i === 0 && text.trim() ? 'next' : ''}`} aria-pressed={on} dir="auto" onPointerDown={(ev) => ev.preventDefault()} onClick={() => take(o.names, !on)}>
              {o.label}
            </button>
          );
        })}
        {!text.trim() && above && (
          <button
            type="button"
            className="cp-chip cp-chip-quiet"
            disabled={same.length === 0}
            onPointerDown={(ev) => ev.preventDefault()}
            onClick={() => store.change(`Same ${KIND_WORDS[kind].many} on ${lesson.number}`, (y) => updateLessons(y, [lesson.id], (l) => ({ ...l, [FIELD[what]]: [...l[FIELD[what]], ...same] })))}
          >
            Same as above
          </button>
        )}
      </div>
    </div>
  );
}

function FillText({ store, data, lesson, what }: { store: YearStore; data: CommonplaceYear; lesson: Lesson; what: Missing }) {
  /** What he typed; null as long as the field shows what the lesson has. */
  const [typed, setTyped] = useState<string | null>(null);
  const typing = useRef<Typing | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const text = typed ?? cellText(data, lesson, what);
  useText(area, text);
  useGrow(area, text);
  const hint = { date: '12 Mar', title: 'Your one-line version', reflection: 'What it means to you', who: 'A / B, a name for each quote' }[what as 'date' | 'title' | 'reflection' | 'who'];

  const type = (value: string) => {
    typing.current ??= new Typing(store, lesson.id, what, {
      onTaken: () => {
        typing.current = null;
        setTyped(null);
      },
      onBoth: setTyped,
    });
    typing.current.type(value);
    setTyped(value);
  };
  const commit = useEvent(() => {
    const { current: t } = typing;
    if (!t) return;
    typing.current = null;
    const problem = t.leave();
    if (problem) store.toast(`${problem}.`);
    // A date that is none stays in the field, to be corrected.
    if (!problem || !t.refused) setTyped(null);
  });
  useEffect(() => () => commit(), [commit]);
  const putBack = () => {
    typing.current?.putBack();
    typing.current = null;
    setTyped(null);
  };

  const common = {
    className: 'cp-input',
    placeholder: hint,
    'aria-label': `${what} of ${lesson.number}`,
    dir: 'auto' as const,
    onBlur: (e: React.FocusEvent<HTMLElement>) => whenLeft(e, commit),
  };
  return (
    <div className="cp-fill">
      {what === 'reflection' ? (
        <textarea ref={area} rows={2} {...common} onChange={(e) => type(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && putBack()} />
      ) : (
        <input {...common} value={text} enterKeyHint="next" onChange={(e) => type(e.target.value)} onKeyDown={(e) => (e.key === 'Escape' ? putBack() : onNext(e, commit))} />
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
  next!.scrollIntoView({ block: 'start', behavior: glide() });
}
