import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { diffItems, diffWords } from '../../lib/diff';
import { useDismiss } from '../../lib/hooks';
import { InfoIcon } from '../../lib/icons';
import { writeLesson } from '../../lib/lesson-text';
import { cardsOf, drawItem, isLeftOut, isTicked, NUMBERS, outcome, plural, sayChecks, tickOf, type Change, type Check, type Choices, type NewName, type Plan, type PlanItem } from '../../lib/plan';
import type { Split } from '../../lib/reading';
import type { CommonplaceYear, Lesson } from '../../types/commonplace';
import { LessonBookEntry } from '../LessonBookEntry';

const SPLITS: Array<{ id: Split; label: string }> = [
  { id: 'numbers', label: 'one for each number' },
  { id: 'list', label: 'one for each item of the list' },
  { id: 'bullets', label: 'one for each bullet' },
  { id: 'rules', label: 'one between dividing lines' },
  { id: 'paragraphs', label: 'one for each paragraph' },
  { id: 'lines', label: 'one for each line' },
  { id: 'one', label: 'all one lesson' },
];
const SPLIT_WORDS: Partial<Record<string, string>> = {
  ...Object.fromEntries(SPLITS.map((s) => [s.id, s.label])),
  cells: 'one for each row',
  app: 'one for each entry',
};

/** What changes in his choices, told from what they are at that moment. */
export type Choose = (change: (now: Choices) => Partial<Choices>) => void;

interface UnderstoodProps {
  data: CommonplaceYear;
  plan: Plan;
  choices: Choices;
  /** What needs a look, in the order of the cards. */
  checks: Check[];
  /** The one he asked to see, and how often he asked. */
  looking: { check: Check; turn: number } | null;
  /** The line the caret is on. */
  line: number;
  onChoose: Choose;
  onGoTo: (line: number) => void;
  onGoToItem: (key: string) => void;
  onTidy: () => void;
  onCheck: () => void;
}

/** Beside the page: what it means for the year, before anything is in it. It is drawn anew only when the plan is another one. */
export const Understood = memo(function Understood({ data, plan, choices, checks, looking, line, onChoose, onGoTo, onGoToItem, onTidy, onCheck }: UnderstoodProps) {
  const [menu, setMenu] = useState(false);
  const [showGone, setShowGone] = useState(false);
  const cards = cardsOf(plan);
  const inYear = useMemo(() => (plan.year === data.year ? data : { ...data, year: plan.year }), [data, plan.year]);
  const same = plan.items.length - cards.length;
  const list = useRef<HTMLDivElement>(null);

  // The card of the lesson he is typing comes into view.
  const current = plan.items.find((i) => line >= i.source.lines[0] && line <= i.source.lines[1])?.key;
  useEffect(() => {
    if (current) list.current?.querySelector(`[data-item="${CSS.escape(current)}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);
  useEffect(() => {
    if (!looking) return;
    const card = list.current?.querySelector(`[data-item="${CSS.escape(looking.check.item)}"]`);
    const place = (looking.check.name && card?.querySelector(`[data-name="${CSS.escape(looking.check.name)}"]`)) || card;
    // At once: over a long list a slow ride would only be waited for.
    place?.scrollIntoView?.({ block: 'center' });
  }, [looking]);

  const goes = plan.gone.filter((l) => choices.remove.includes(l.id)).length;
  // An answer that settled everything about a lesson leaves no card to take it back on.
  const onCards = new Set(cards.flatMap((i) => i.asks));
  const settled = plan.names.filter((n) => n.answer && !onCards.has(n.key));

  return (
    <div className={`cp-read ${cards.length > 40 ? 'cp-read-long' : ''}`} ref={list}>
      <div className="cp-read-line">
        <span className="cp-read-split">
          {plural(plan.items.length, 'lesson')},{' '}
          <button type="button" className="cp-link" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            {((plan.reading.splits?.length ?? 1) < 2 && SPLIT_WORDS[plan.reading.split]) || 'divided in several ways'}
          </button>
          {menu && <SplitMenu now={choices.split} onPick={(split) => { setMenu(false); onChoose(() => ({ split })); }} onClose={() => setMenu(false)} />}
        </span>
        {checks.length > 0 && (
          <button type="button" className="cp-link cp-read-check" onClick={onCheck}>
            {sayChecks(checks)}
          </button>
        )}
        <span className="cp-spacer" />
        {plan.items.length > 0 && !plan.whole && (
          <button type="button" className="cp-link" onClick={onTidy} title="Rewrites the page with numbers and labels, as it was understood">
            Tidy the page
          </button>
        )}
      </div>

      {plan.yearFrom && <YearLine plan={plan} data={data} choices={choices} onChoose={onChoose} />}
      {plan.otherYears.length > 0 && (!plan.yearFrom || plan.yearFrom.taken) && <OtherYears plan={plan} choices={choices} onChoose={onChoose} />}
      {plan.whole && <WholeLine whole={plan.whole} />}
      {plan.ownCount && <p className="cp-read-year">The numbers of this list are other lessons in the book. New lessons get the next free numbers.</p>}

      {cards.map((item) => {
        const names = plan.names.filter((n) => item.asks.includes(n.key));
        return (
          <ItemCard
            key={item.key}
            data={inYear}
            item={item}
            names={names}
            choices={choices}
            says={allOf(item, names, choices)}
            current={item.key === current}
            onChoose={onChoose}
            onGoTo={onGoToItem}
          />
        );
      })}
      {(same > 0 || settled.length > 0) && (
        <div className="cp-read-quiet">
          {same === 1 ? '1 lesson is already in the book and stays as it is.' : same > 0 ? `${same} lessons are already in the book and stay as they are.` : null}
          {settled.map((n) => (
            <NameQuestion key={n.key} name={n} onChoose={onChoose} />
          ))}
        </div>
      )}
      {plan.gone.length > 0 && (
        <div className="cp-read-quiet">
          {plan.gone.length === 1 ? `${plan.gone[0].number} is no longer on the page.` : `${plan.gone.length} lessons are no longer on the page.`}{' '}
          {goes > 0 ? '' : plan.gone.length === 1 ? 'It stays in the book. ' : 'They stay in the book. '}
          {goes === 0 && (
            <button type="button" className="cp-link" onClick={() => (plan.gone.length === 1 ? onChoose(() => ({ remove: [plan.gone[0].id] })) : setShowGone((v) => !v))}>
              {plan.gone.length === 1 ? 'Delete it' : showGone ? 'Hide' : 'Delete some'}
            </button>
          )}
          {(showGone || goes > 0) &&
            plan.gone.map((l) => (
              <label key={l.id} className="cp-tick-line">
                <input type="checkbox" checked={choices.remove.includes(l.id)} onChange={({ target }) => onChoose((now) => ({ remove: target.checked ? [...now.remove, l.id] : now.remove.filter((x) => x !== l.id) }))} />
                <span dir="auto">
                  Delete {l.number}: {l.title || l.body.slice(0, 70)}
                </span>
              </label>
            ))}
        </div>
      )}
      {plan.reading.leftOut.length > 0 && (
        <div className="cp-read-left">
          <strong>Not part of any lesson</strong>
          {plan.reading.leftOut.map((l, i) => (
            <button key={`${l.n}-${i}`} type="button" className="cp-read-left-line" dir="auto" onClick={() => onGoTo(l.n)}>
              {l.s.trim()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

function SplitMenu({ now, onPick, onClose }: { now?: Split; onPick: (s: Split | undefined) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, () => onClose());
  return (
    <div ref={ref} className="cp-menu" role="menu" data-takes-keys>
      <button type="button" role="menuitemradio" aria-checked={!now} onClick={() => onPick(undefined)}>
        Find out by itself
      </button>
      {SPLITS.map((s) => (
        <button key={s.id} type="button" role="menuitemradio" aria-checked={now === s.id} onClick={() => onPick(s.id)}>
          {s.label[0].toUpperCase() + s.label.slice(1)}
        </button>
      ))}
    </div>
  );
}

function YearLine({ plan, data, choices, onChoose }: { plan: Plan; data: CommonplaceYear; choices: Choices; onChoose: Choose }) {
  const { year, theme, taken } = plan.yearFrom!;
  if (data.lessons.length === 0) {
    return (
      <div className="cp-read-year">
        <label className="cp-tick-line">
          <input type="checkbox" checked={taken} onChange={({ target }) => onChoose(() => ({ takeYear: target.checked }))} />
          <span>
            These are from {year}. Make this the book of {year}
            {theme ? ` · ${theme}` : ''}.
          </span>
        </label>
        {!taken && plan.otherYears.length > 0 && <KeepNumbers choices={choices} onChoose={onChoose}>Keep their numbers as they are</KeepNumbers>}
      </div>
    );
  }
  const foreign = plan.items.some((i) => i.read.number && /^\d{2,4}\s*[#.]/.test(i.read.number));
  return (
    <div className="cp-read-year">
      This list is from {year}, and this book is {data.year}.
      {foreign && <KeepNumbers choices={choices} onChoose={onChoose}>Keep its numbers as they are</KeepNumbers>}
    </div>
  );
}

/** Numbers of other years among those of this book: he is told before they are changed, and can keep them. */
function OtherYears({ plan: { otherYears: numbers, year }, choices, onChoose }: { plan: Plan; choices: Choices; onChoose: Choose }) {
  const one = numbers.length === 1;
  return (
    <div className="cp-read-year" data-item={NUMBERS}>
      {one ? `${numbers[0]} is a number of another year` : `${numbers.length} lessons have numbers of other years`}, and this book is {year}.
      {!choices.keepNumbers && (one ? ' The lesson gets the next free number.' : ' They get the next free numbers.')}
      <KeepNumbers choices={choices} onChoose={onChoose}>{one ? 'Keep its number as it is' : 'Keep their numbers as they are'}</KeepNumbers>
    </div>
  );
}

function KeepNumbers({ choices, onChoose, children }: { choices: Choices; onChoose: Choose; children: ReactNode }) {
  return (
    <label className="cp-tick-line">
      <input type="checkbox" checked={!!choices.keepNumbers} onChange={({ target }) => onChoose(() => ({ keepNumbers: target.checked }))} />
      <span>{children}</span>
    </label>
  );
}

const inWords = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]);

/** A saved year brings more than lessons; what doesn't come along is said. */
function WholeLine({ whole }: { whole: NonNullable<Plan['whole']> }) {
  if (whole.taken) {
    return (
      <p className="cp-read-year">
        A saved year. Its letter, its theme and what it says about people, books and themes come along
        {whole.left.length > 0 ? `, but not ${inWords(whole.left)}` : ''}.
      </p>
    );
  }
  return whole.left.length === 0 ? null : <p className="cp-read-year">Only the lessons of this saved year are taken, not {inWords(whole.left)}.</p>;
}

const FIELD_WORDS: Record<Change['field'], string> = {
  number: 'Number', title: 'Title', important: 'Star', body: 'Text', who: 'Who', also: 'Also', from: 'From', themes: 'Themes', date: 'Date', reflection: 'Reflection', original: 'Original', links: 'See also', shareable: 'Shareable',
};

/** Fields that are lists: a theme that comes along is one word more, not another sentence. */
const LISTS: Partial<Record<Change['field'], ', ' | '; '>> = { themes: ', ', links: ', ', from: '; ', also: '; ' };

interface ItemCardProps {
  data: CommonplaceYear;
  item: PlanItem;
  names: NewName[];
  choices: Choices;
  /** Everything the card shows, to tell whether it has to be drawn anew. */
  says: string;
  current: boolean;
  onChoose: Choose;
  onGoTo: (key: string) => void;
}

/** What a card shows of a lesson. The lines it stands on are not part of it: a line more above it changes nothing here. */
function allOf(item: PlanItem, names: NewName[], choices: Choices): string {
  const ticks = item.changes.map((c) => choices.ticks[tickOf(item, c)]);
  const { source, read, lesson, like, ...rest } = item;
  void source;
  return JSON.stringify([rest, { ...read, lines: null }, lesson?.id, like?.id, names, choices.as[item.key], ticks, item.lesson ? null : Object.entries(choices.ticks).filter(([k]) => k.startsWith(`${item.key}|`))]);
}

/** With ninety lessons on the page a letter more concerns one card, and only that one is drawn. */
const ItemCard = memo(Card, (a, b) => a.says === b.says && a.current === b.current && a.data === b.data && a.onChoose === b.onChoose && a.onGoTo === b.onGoTo);

function Card({ data, item, names, choices, current, onChoose, onGoTo }: ItemCardProps) {
  const as = choices.as[item.key];
  const left = isLeftOut(item, choices);
  const what = outcome(item, choices);
  const drawn = useMemo(() => (what === 'add' ? drawItem(data, item, choices) : null), [data, item, choices, what]);
  const setAs = (value?: Choices['as'][string]) =>
    onChoose((now) => {
      const next = { ...now.as };
      if (value) next[item.key] = value;
      else delete next[item.key];
      return { as: next };
    });
  const kind = as === 'skip' ? 'left out' : item.deleted && left ? 'deleted from the book' : left ? 'twice on the page' : item.kind === 'none' ? 'not used' : what === 'add' ? 'new' : what === 'change' ? 'changed' : 'as it is';
  const number = item.number || '#';
  // A theme or a date without a text can only go into the lesson of that number.
  const hasText = !!(item.read.body || item.read.title || item.read.original);

  return (
    <article className={`cp-item ${current ? 'current' : ''} ${left ? 'off' : ''} ${drawn?.lesson.important ? 'starred' : ''}`} data-item={item.key}>
      <header className="cp-item-head">
        <button type="button" className="cp-td-number cp-item-go" onClick={() => onGoTo(item.key)} title="Go to it on the page">
          {number}
        </button>
        {item.was && <span>was {item.was}</span>}
        <span className="cp-item-kind">{kind}</span>
        <span className="cp-spacer" />
        {!left && item.kind === 'changed' && hasText && (
          <button type="button" className="cp-link" onClick={() => setAs(as === 'that' ? undefined : 'new')}>
            Add as new
          </button>
        )}
        {!left && as === 'new' && item.like && (
          <button type="button" className="cp-link" onClick={() => setAs(undefined)}>
            Change {item.like.number} instead
          </button>
        )}
        {item.kind !== 'none' && (
          <button type="button" className="cp-link" onClick={() => setAs(item.twin || item.deleted ? (left ? 'new' : undefined) : left ? undefined : 'skip')}>
            {left ? 'Take it' : 'Leave out'}
          </button>
        )}
      </header>
      {drawn ? (
        <>
          <LessonBookEntry lesson={drawn.lesson} data={drawn.data} compact />
          <Quietly lesson={drawn.lesson} data={drawn.data} />
        </>
      ) : item.lesson ? (
        <ul className="cp-item-changes">
          {!item.changes.some((c) => c.field === 'body') && (
            <li className="cp-item-which" dir="auto">
              {shorten(item.lesson.body || (item.lesson.title ?? ''))}
            </li>
          )}
          {item.changes.map((c) => (
            <ChangeLine
              key={c.field}
              change={c}
              ticked={isTicked(item, c, choices)}
              disabled={left || !!c.blocked}
              onTick={(on) => onChoose((now) => ({ ticks: { ...now.ticks, [tickOf(item, c)]: on } }))}
            />
          ))}
        </ul>
      ) : (
        <p className="cp-item-text" dir="auto">
          {item.read.title || item.read.body || writeLesson({ ...item.read, number: undefined }, data.year).replace(/^#\n?/, '')}
        </p>
      )}
      {!left && item.like && as !== 'new' && (
        <p className="cp-item-note">
          Much like {item.like.number}: <q dir="auto">{shorten(item.like.body || (item.like.title ?? ''))}</q>{' '}
          <button type="button" className="cp-link" onClick={() => setAs('that')}>
            Change that one instead
          </button>
        </p>
      )}
      {!left && names.map((n) => <NameQuestion key={n.key} name={n} onChoose={onChoose} />)}
      {item.notes.map((n) => (
        <p key={n} className="cp-item-note">
          <InfoIcon size={12} /> {/[.!?…؟]$/.test(n) ? n : `${n}.`}
        </p>
      ))}
    </article>
  );
}

/** The beginning of a text on one line; the marks around one quote are left out, those of several belong to it. */
const shorten = (s: string) => {
  const line = s.replace(/\s+/g, ' ').trim().replace(/^[“"]([^“”"]*)[”"]$/, '$1');
  return line.length > 90 ? `${line.slice(0, 88).trimEnd()}…` : line;
};

/** What the Book doesn't print and is saved all the same. */
function Quietly({ lesson, data }: { lesson: Lesson; data: CommonplaceYear }) {
  const numbers = [...lesson.linkedLessonIds.flatMap((id) => data.lessons.find((l) => l.id === id)?.number ?? []), ...(lesson.linkedElsewhere ?? [])];
  const said = [numbers.length > 0 ? `See also ${numbers.join(', ')}` : '', lesson.visibility === 'shareable' ? 'Shareable' : ''].filter(Boolean);
  return said.length > 0 ? <p className="cp-item-quiet">{said.join(' · ')}</p> : null;
}

/** "Is Jung the same as Carl Jung?", until he says so, and a way to take it back. */
function NameQuestion({ name: n, onChoose }: { name: NewName; onChoose: Choose }) {
  const say = (answer: string) => onChoose((now) => ({ names: { ...now.names, [n.key]: answer } }));
  const book = n.kind === 'references';
  return (
    <p className="cp-item-note" data-name={n.key}>
      {n.answer === 'same' ? `${n.name} is ${n.like.name}.` : n.answer === 'other' ? `${n.name} is ${book ? 'another book' : 'someone new'}.` : `Is ${n.name} the same as ${n.like.name}?`}{' '}
      {n.answer !== 'same' && (
        <button type="button" className="cp-link" onClick={() => say(n.like.name)}>
          Yes, the same
        </button>
      )}{' '}
      {n.answer !== 'other' && (
        <button type="button" className="cp-link" onClick={() => say('')}>
          {book ? 'No, another book' : 'No, someone else'}
        </button>
      )}
    </p>
  );
}

function ChangeLine({ change, ticked, disabled, onTick }: { change: Change; ticked: boolean; disabled: boolean; onTick: (on: boolean) => void }) {
  const { field, before, after } = change;
  const pieces = useMemo(() => {
    const sign = LISTS[field];
    return sign ? diffItems(before, after, sign) : diffWords(before, after);
  }, [field, before, after]);
  const star = change.field === 'important';
  const spacing = !star && pieces.every((p) => p.kind === 'same' || !p.text.trim());
  return (
    <li className={`cp-change ${ticked ? '' : 'off'}`}>
      <label>
        <input type="checkbox" checked={ticked} disabled={disabled} onChange={(e) => onTick(e.target.checked)} />
        <span className="cp-change-field">{FIELD_WORDS[change.field]}</span>
        <span className="cp-change-words" dir="auto">
          {star
            ? change.after ? 'Starred' : 'Star removed'
            : pieces.map((p, i) => (p.kind === 'same' || !p.text.trim() ? <span key={i}>{p.kind === 'out' ? '' : p.text}</span> : p.kind === 'out' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>))}
          {spacing && <em className="cp-change-why">Only the spacing</em>}
          {change.why && <em className="cp-change-why">{change.why}</em>}
        </span>
      </label>
    </li>
  );
}
