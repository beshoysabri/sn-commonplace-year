import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { diffWords } from '../../lib/diff';
import { NARROW, useDismiss, useMedia } from '../../lib/hooks';
import { CloseIcon, InfoIcon, UndoIcon } from '../../lib/icons';
import { lessonToText, writeLesson } from '../../lib/lesson-text';
import { applyPlan, isTicked, makePlan, nameKey, NO_CHOICES, outcome, sayApplied, sayTally, tally, tickKey, type Applied, type Change, type Choices, type Loaded, type NewName, type Plan, type PlanItem } from '../../lib/plan';
import { entityName } from '../../lib/ops';
import { rowsFromHtml, rowsFromText, looksLikeCells } from '../../lib/reading/cells';
import { normalizeBreaks } from '../../lib/reading/text';
import type { Split } from '../../lib/reading';
import type { YearStore } from '../../lib/store';
import { cellsToText } from '../../lib/table';
import { numberKey } from '../../lib/numbering';
import type { CommonplaceYear, Draft, UUID } from '../../types/commonplace';
import { LessonBookEntry } from '../LessonBookEntry';

interface WriteProps {
  store: YearStore;
  data: CommonplaceYear;
  draft: Draft | null;
  locked: boolean;
  canUndo: string | null;
  /** How the brought-in lessons looked when they were put on the page. */
  asLoaded: Map<UUID, string>;
  onDone: (applied: Applied) => void;
  onClose: () => void;
}

const SPLITS: Array<{ id: Split; label: string }> = [
  { id: 'numbers', label: 'one for each number' },
  { id: 'list', label: 'one for each item of the list' },
  { id: 'bullets', label: 'one for each bullet' },
  { id: 'rules', label: 'one between dividing lines' },
  { id: 'paragraphs', label: 'one for each paragraph' },
  { id: 'lines', label: 'one for each line' },
  { id: 'one', label: 'all one lesson' },
];
const SPLIT_WORDS: Record<Split, string> = {
  ...(Object.fromEntries(SPLITS.map((s) => [s.id, s.label])) as Record<Split, string>),
  cells: 'one for each row',
  app: 'one for each entry',
  one: 'all one lesson',
};
const lessonsWord = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`;

/**
 * One page for writing, pasting and editing lessons as text, and beside it
 * what it means for the year. The page is kept in the note until its lessons
 * are in the book.
 */
export function Write({ store, data, draft, locked, canUndo, asLoaded, onDone, onClose }: WriteProps) {
  const narrow = useMedia(NARROW);
  const page = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(draft?.text ?? '');
  const [pushed, setPushed] = useState(draft?.text ?? '');
  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  const [side, setSide] = useState<'page' | 'read'>('page');
  const [line, setLine] = useState(0);

  // Undo, or another device, changed the page.
  const kept = draft?.text ?? '';
  if (kept !== pushed && !(kept === '' && !text.trim())) {
    setPushed(kept);
    setText(kept);
  }

  const type = (value: string) => {
    const clean = normalizeBreaks(value);
    setText(clean);
    setPushed(clean.trim() ? clean : '');
    store.setDraft({ ...draft, text: clean });
    if (!clean.trim()) setChoices(NO_CHOICES);
  };

  const broughtIn = draft?.loaded;
  const since = draft?.since;
  const loaded = useMemo<Loaded[]>(() => {
    const byNumber = new Map(data.lessons.map((l) => [numberKey(l.number), l]));
    return (broughtIn ?? []).flatMap((n) => {
      const l = byNumber.get(numberKey(n));
      if (!l) return [];
      const then = asLoaded.get(l.id);
      return [{ id: l.id, text: then ?? lessonToText(data, l), ...(!then && since && l.updatedAt > since ? { movedOn: true } : {}) }];
    });
  }, [data, broughtIn, since, asLoaded]);

  const calm = useDeferredValue(text);
  const plan = useMemo(() => makePlan(calm, data, loaded, choices), [calm, data, loaded, choices]);
  const counts = tally(plan, choices);
  const total = counts.add + counts.change + counts.remove;

  const choose = (patch: Partial<Choices>) => setChoices((c) => ({ ...c, ...patch }));

  const apply = () => {
    const now = makePlan(text, data, loaded, choices);
    const applied = applyPlan(data, now, choices);
    if (applied.data === data) return;
    const rest = leftOnPage(now, choices, text);
    const next: Draft | null = rest ? { text: rest } : null;
    const said = sayApplied(applied);
    if (!store.change(said, applied.data, { toast: `${said}.`, draft: next })) return;
    setChoices(NO_CHOICES);
    setSide('page');
    onDone(applied);
  };

  // ---------------------------------------------------------------
  // The page
  // ---------------------------------------------------------------

  const insert = (piece: string) => {
    const el = page.current;
    if (!el) {
      type(text.trim() ? `${text.trimEnd()}\n\n${piece}` : piece);
      return;
    }
    const before = el.value.slice(0, el.selectionStart);
    const after = el.value.slice(el.selectionEnd);
    type(before + piece + after);
    const at = before.length + piece.length;
    requestAnimationFrame(() => el.setSelectionRange(at, at));
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const plain = e.clipboardData.getData('text/plain');
    const table = rowsFromHtml(e.clipboardData.getData('text/html'));
    const rows = table ?? (plain.includes('\t') ? rowsFromText(plain) : null)?.map((r) => ('cells' in r ? r.cells : r)) ?? null;
    if (rows && looksLikeCells(rows.map((cells, i) => ({ cells, lines: [i, i] })))) {
      const readable = cellsToText(rows, data);
      if (readable) {
        e.preventDefault();
        insert(readable);
      }
    }
    if (narrow) {
      // After a list is pasted on a phone, what matters is what became of it.
      setTimeout(() => {
        const value = page.current?.value ?? '';
        if (makePlan(value, data, loaded, NO_CHOICES).items.length > 1) {
          page.current?.blur();
          setSide('read');
        }
      }, 60);
    }
  };

  const goTo = (from: number) => {
    const show = () => {
      const el = page.current;
      if (!el) return;
      const at = text.split('\n').slice(0, from).join('\n').length + (from > 0 ? 1 : 0);
      const end = text.indexOf('\n', at);
      el.focus();
      el.setSelectionRange(at, end < 0 ? text.length : end);
      // A text area has no way to say where a line is: its share of the height is close enough.
      el.scrollTop = Math.max(0, (from / Math.max(1, text.split('\n').length)) * el.scrollHeight - el.clientHeight / 3);
      setLine(from);
    };
    if (narrow && side === 'read') {
      setSide('page');
      requestAnimationFrame(show);
    } else show();
  };

  useLayoutEffect(() => {
    if (!narrow) page.current?.focus({ preventScroll: true });
  }, [narrow]);

  const blank = !text.trim();
  const tidy = () => type(plan.items.map((i) => writeLesson({ ...i.read, number: i.number }, plan.year)).join('\n\n'));

  const foot = (
    <div className="cp-write-foot">
      {narrow ? (
        !blank && (
          <button type="button" className="cp-link" onClick={() => setSide(side === 'page' ? 'read' : 'page')}>
            {side === 'page' ? lessonsWord(plan.items.length) : 'Back to the page'}
          </button>
        )
      ) : (
        <span className="cp-write-note">{locked ? 'This note is locked.' : blank ? '' : 'Not in the book yet. The page is kept until you add it.'}</span>
      )}
      <span className="cp-spacer" />
      {!blank && !narrow && (
        <button type="button" className="cp-link" onClick={() => type('')}>
          Clear the page
        </button>
      )}
      <button type="button" className="cp-btn cp-btn-primary" disabled={total === 0 || locked} onClick={apply}>
        {sayTally(counts)}
      </button>
    </div>
  );

  const paper = (
    <div className="cp-write-page">
      <textarea
        ref={page}
        className="cp-write-text"
        value={text}
        readOnly={locked}
        dir="auto"
        spellCheck
        aria-label="Your page"
        placeholder={'24#12\n“When you’re sad, learn something.”\n— Merlin\nThemes: learning\n\nPaste or type as many lessons as you like. You see each one before it goes into the book.'.replace('24#', `${String(data.year % 100).padStart(2, '0')}#`)}
        onChange={(e) => type(e.target.value)}
        onPaste={onPaste}
        onSelect={(e) => setLine(e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n').length - 1)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            apply();
          }
        }}
      />
    </div>
  );

  const understood = (
    <div className="cp-write-read">
      {!blank && <Understood data={data} plan={plan} choices={choices} line={line} onChoose={choose} onGoTo={goTo} onTidy={tidy} />}
      {blank && !narrow && <Examples onTry={type} />}
    </div>
  );

  if (narrow) {
    return (
      <section className="cp-write cp-write-narrow" aria-label="Write">
        <div className="cp-write-bar">
          <button type="button" className="cp-icon-btn" onClick={onClose} aria-label="Close the page">
            <CloseIcon size={16} />
          </button>
          <span className="cp-write-title">{side === 'page' ? 'Write' : 'Check'}</span>
          <span className="cp-spacer" />
          {!blank && side === 'page' && (
            <button type="button" className="cp-link" onClick={() => type('')}>
              Clear
            </button>
          )}
          {canUndo && (
            <button type="button" className="cp-icon-btn" onClick={() => store.undo()} aria-label={`Undo: ${canUndo}`}>
              <UndoIcon size={16} />
            </button>
          )}
        </div>
        {side === 'page' ? (
          <>
            {paper}
            {blank && <Examples onTry={(t) => { type(t); setSide('read'); }} />}
          </>
        ) : (
          understood
        )}
        {foot}
      </section>
    );
  }
  return (
    <section className="cp-write" aria-label="Write">
      <div className="cp-write-two">
        {paper}
        {understood}
      </div>
      {foot}
    </section>
  );
}

/** What stays on the page: lessons he left out, and lines that became none. */
function leftOnPage(plan: Plan, choices: Choices, text: string): string {
  const lines = text.split('\n');
  const skipped = plan.items.filter((i) => choices.as[i.key] === 'skip').map((i) => lines.slice(i.read.lines[0], i.read.lines[1] + 1).join('\n'));
  const left = plan.reading.leftOut.map((l) => l.s.trim());
  return [...left, ...skipped].filter(Boolean).join('\n\n');
}

const EXAMPLES: Array<{ label: string; text: string }> = [
  {
    label: 'A list with numbers',
    text: '#1\n“The art of being wise is the art of knowing what to overlook.” William James\n#2\nLeave ten minutes earlier & arrive a different person.\n#3\nNothing great was ever achieved without enthusiasm. -Ralph Waldo Emerson So I start before I am ready.',
  },
  {
    label: 'Quotes from one book',
    text: 'From: Walden\nWho: Henry David Thoreau\nThemes: simplicity\n\nOur life is frittered away by detail.\n\nTo affect the quality of the day, that is the highest of arts.\n\nThings do not change; we change.',
  },
  {
    label: 'Two voices in one lesson',
    text: '★ On beginning\nThe journey of a thousand li commenced with a single step. /\nNothing great was ever achieved without enthusiasm.\n— Lao Tzu / Ralph Waldo Emerson\nThemes: path\nReflection: Small first, then warm.',
  },
];

function Examples({ onTry }: { onTry: (text: string) => void }) {
  return (
    <div className="cp-write-examples">
      <p>It reads lists with numbers or bullets, paragraphs, and cells from a spreadsheet. Try one:</p>
      {EXAMPLES.map((e) => (
        <button key={e.label} type="button" className="cp-link" onClick={() => onTry(e.text)}>
          {e.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------
// What was understood
// ---------------------------------------------------------------

interface UnderstoodProps {
  data: CommonplaceYear;
  plan: Plan;
  choices: Choices;
  /** The line the caret is on. */
  line: number;
  onChoose: (patch: Partial<Choices>) => void;
  onGoTo: (line: number) => void;
  onTidy: () => void;
}

function Understood({ data, plan, choices, line, onChoose, onGoTo, onTidy }: UnderstoodProps) {
  const [menu, setMenu] = useState(false);
  const [showGone, setShowGone] = useState(false);
  const preview = useMemo(() => applyPlan(data, plan, { ...choices, remove: [] }).data, [data, plan, choices]);
  const changed = plan.items.filter((i) => i.kind === 'changed');
  const fresh = plan.items.filter((i) => i.kind === 'new');
  const same = plan.items.filter((i) => i.kind === 'same');
  const toCheck = [...changed, ...fresh].filter((i) => i.notes.length > 0);
  const list = useRef<HTMLDivElement>(null);
  const [checking, setChecking] = useState(-1);

  // The card of the lesson he is typing comes into view.
  const current = plan.items.find((i) => line >= i.read.lines[0] && line <= i.read.lines[1])?.key;
  useEffect(() => {
    if (current) list.current?.querySelector(`[data-item="${CSS.escape(current)}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);

  const nextCheck = () => {
    const n = (checking + 1) % toCheck.length;
    setChecking(n);
    list.current?.querySelector(`[data-item="${CSS.escape(toCheck[n].key)}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  };

  const card = (item: PlanItem) => (
    <ItemCard key={item.key} item={item} preview={preview} data={data} names={plan.names} choices={choices} current={item.key === current} onChoose={onChoose} onGoTo={() => onGoTo(item.read.lines[0])} />
  );

  return (
    <div className="cp-read" ref={list}>
      <div className="cp-read-line">
        <span className="cp-read-split">
          {lessonsWord(plan.items.length)},{' '}
          <button type="button" className="cp-link" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            {SPLIT_WORDS[plan.reading.split]}
          </button>
          {menu && <SplitMenu now={choices.split} onPick={(split) => { setMenu(false); onChoose({ split }); }} onClose={() => setMenu(false)} />}
        </span>
        {toCheck.length > 0 && (
          <button type="button" className="cp-link cp-read-check" onClick={nextCheck}>
            {toCheck.length} to check
          </button>
        )}
        <span className="cp-spacer" />
        {plan.items.length > 0 && (
          <button type="button" className="cp-link" onClick={onTidy} title="Rewrites the page with numbers and labels, as it was understood">
            Tidy the page
          </button>
        )}
      </div>

      {plan.yearFrom && <YearLine plan={plan} data={data} choices={choices} onChoose={onChoose} />}

      {changed.map(card)}
      {fresh.map(card)}
      {same.length > 0 && (
        <p className="cp-read-quiet">
          {same.length === 1 ? '1 lesson is already in the book and stays as it is.' : `${same.length} lessons are already in the book and stay as they are.`}
        </p>
      )}
      {plan.gone.length > 0 && (
        <div className="cp-read-quiet">
          {plan.gone.length === 1 ? `${plan.gone[0].number} is no longer on the page. It stays in the book.` : `${plan.gone.length} lessons are no longer on the page. They stay in the book.`}{' '}
          <button type="button" className="cp-link" onClick={() => setShowGone((v) => !v)}>
            {showGone ? 'Hide' : 'Delete some'}
          </button>
          {showGone &&
            plan.gone.map((l) => (
              <label key={l.id} className="cp-tick-line">
                <input type="checkbox" checked={choices.remove.includes(l.id)} onChange={(e) => onChoose({ remove: e.target.checked ? [...choices.remove, l.id] : choices.remove.filter((x) => x !== l.id) })} />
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
          {plan.reading.leftOut.map((l) => (
            <button key={l.n} type="button" className="cp-read-left-line" dir="auto" onClick={() => onGoTo(l.n)}>
              {l.s.trim()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SplitMenu({ now, onPick, onClose }: { now?: Split; onPick: (s: Split | undefined) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose);
  return (
    <div ref={ref} className="cp-menu" role="menu">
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

function YearLine({ plan, data, choices, onChoose }: { plan: Plan; data: CommonplaceYear; choices: Choices; onChoose: (patch: Partial<Choices>) => void }) {
  const { year, theme, taken } = plan.yearFrom!;
  if (data.lessons.length === 0) {
    return (
      <label className="cp-tick-line cp-read-year">
        <input type="checkbox" checked={taken} onChange={(e) => onChoose({ takeYear: e.target.checked })} />
        <span>
          These are from {year}. Make this the book of {year}
          {theme ? ` · ${theme}` : ''}.
        </span>
      </label>
    );
  }
  const foreign = plan.items.some((i) => i.read.number && /^\d{2,4}\s*[#.]/.test(i.read.number));
  return (
    <div className="cp-read-year">
      This list is from {year}, and this book is {data.year}.
      {foreign && (
        <label className="cp-tick-line">
          <input type="checkbox" checked={!!choices.keepNumbers} onChange={(e) => onChoose({ keepNumbers: e.target.checked })} />
          <span>Keep its numbers as they are</span>
        </label>
      )}
    </div>
  );
}

const FIELD_WORDS: Record<Change['field'], string> = {
  number: 'Number', title: 'Title', important: 'Star', body: 'Text', who: 'Who', from: 'From', themes: 'Themes', date: 'Date', reflection: 'Reflection', original: 'Original', links: 'See also', shareable: 'Shareable',
};

interface ItemCardProps {
  item: PlanItem;
  data: CommonplaceYear;
  /** The year as it will be: new lessons are drawn from it as the Book prints them. */
  preview: CommonplaceYear;
  names: NewName[];
  choices: Choices;
  current: boolean;
  onChoose: (patch: Partial<Choices>) => void;
  onGoTo: () => void;
}

function ItemCard({ item, data, preview, names, choices, current, onChoose, onGoTo }: ItemCardProps) {
  const as = choices.as[item.key];
  const what = outcome(item, choices);
  const setAs = (value?: 'skip' | 'new') => {
    const next = { ...choices.as };
    if (value) next[item.key] = value;
    else delete next[item.key];
    onChoose({ as: next });
  };
  const drawn = what === 'add' ? preview.lessons.find((l) => l.number === item.number && !data.lessons.some((x) => x.id === l.id)) : undefined;
  const mine = names.filter((n) => namesIn(item).has(nameKey(n.kind, n.name)));
  const doubtful = mine.filter((n) => n.like);

  return (
    <article className={`cp-item ${current ? 'current' : ''} ${what === 'none' ? 'off' : ''}`} data-item={item.key}>
      <header className="cp-item-head">
        <button type="button" className="cp-td-number cp-item-go" onClick={onGoTo} title="Go to it on the page">
          {item.number}
        </button>
        <span className="cp-item-kind">{as === 'skip' ? 'left out' : what === 'add' ? 'new' : what === 'change' ? 'changed' : 'as it is'}</span>
        <span className="cp-spacer" />
        {item.kind === 'changed' && as !== 'skip' && (
          <button type="button" className="cp-link" onClick={() => setAs(as === 'new' ? undefined : 'new')}>
            {as === 'new' ? 'Change it instead' : 'Add as new'}
          </button>
        )}
        <button type="button" className="cp-link" onClick={() => setAs(as === 'skip' ? undefined : 'skip')}>
          {as === 'skip' ? 'Take it' : 'Leave out'}
        </button>
      </header>
      {drawn ? (
        <LessonBookEntry lesson={drawn} data={preview} compact />
      ) : (
        <ul className="cp-item-changes">
          {item.changes.map((c) => (
            <ChangeLine key={c.field} change={c} ticked={isTicked(item, c, choices)} disabled={as === 'skip'} onTick={(on) => onChoose({ ticks: { ...choices.ticks, [tickKey(item, c.field)]: on } })} />
          ))}
          {item.kind === 'new' && (
            <li className="cp-item-text" dir="auto">
              {item.read.title || item.read.body}
            </li>
          )}
        </ul>
      )}
      {doubtful.map((n) => {
        const key = nameKey(n.kind, n.name);
        const taken = choices.names[key];
        return (
          <p key={key} className="cp-item-note">
            {taken ? `${n.name} is ${entityName(n.like!)}.` : `Is ${n.name} the same as ${entityName(n.like!)}?`}{' '}
            <button
              type="button"
              className="cp-link"
              onClick={() => {
                const next = { ...choices.names };
                if (taken) delete next[key];
                else next[key] = n.like!.id;
                onChoose({ names: next });
              }}
            >
              {taken ? 'No, someone else' : 'Yes, the same'}
            </button>
          </p>
        );
      })}
      {item.notes.map((n) => (
        <p key={n} className="cp-item-note">
          <InfoIcon size={12} /> {n}.
        </p>
      ))}
    </article>
  );
}

function namesIn(item: PlanItem): Set<string> {
  const r = item.read;
  return new Set([
    ...[...(r.whoByQuote?.flat() ?? r.who ?? []), ...(r.also ?? [])].map((n) => nameKey('sources', n)),
    ...(r.from ?? []).map((w) => nameKey('references', w.title)),
    ...(r.themes ?? []).map((n) => nameKey('themes', n)),
  ]);
}

function ChangeLine({ change, ticked, disabled, onTick }: { change: Change; ticked: boolean; disabled: boolean; onTick: (on: boolean) => void }) {
  const pieces = useMemo(() => diffWords(change.before, change.after), [change.before, change.after]);
  const star = change.field === 'important';
  return (
    <li className={`cp-change ${ticked ? '' : 'off'}`}>
      <label>
        <input type="checkbox" checked={ticked} disabled={disabled} onChange={(e) => onTick(e.target.checked)} />
        <span className="cp-change-field">{FIELD_WORDS[change.field]}</span>
        <span className="cp-change-words" dir="auto">
          {star ? (change.after ? 'Starred' : 'Star removed') : pieces.map((p, i) => (p.kind === 'same' ? <span key={i}>{p.text}</span> : p.kind === 'out' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>))}
          {change.why && <em className="cp-change-why">{change.why}</em>}
        </span>
      </label>
    </li>
  );
}
