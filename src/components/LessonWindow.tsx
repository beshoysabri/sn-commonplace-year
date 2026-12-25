import { useRef, useState } from 'react';
import { createNewLesson } from '../lib/data';
import { splitSynthesis } from '../lib/fragments';
import { useEvent, useGrow, useMedia } from '../lib/hooks';
import { ChevronLeftIcon, ChevronRightIcon, StarFilledIcon, StarOutlineIcon, TrashIcon } from '../lib/icons';
import { mergeFields, sameContent } from '../lib/identity';
import { wholeLesson, writeDate } from '../lib/lesson-text';
import { insertByNumber, nextNumber, numberDispenser, numberKey, typedNumber } from '../lib/numbering';
import { ensureNamed, entityName, linkedIds, removeLessons, tidyNames, withBody, withSlots, type Entity, type LinkKind } from '../lib/ops';
import { changePage } from '../lib/page';
import { applyPlan, makePlan } from '../lib/plan';
import { knownIn, readLessons } from '../lib/reading';
import { readDate } from '../lib/reading/text';
import type { YearStore } from '../lib/store';
import { addBelow } from '../lib/whole-page';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';
import { byUse, KIND_WORDS } from './desk/kinds';
import { clip } from './shared/clip';
import { Field, Gone, LateField, TextArea } from './shared/fields';
import { MultiSelectChips } from './shared/MultiSelectChips';
import { useLive } from './shared/useLive';
import { useWindow } from './shared/useWindow';

interface LessonWindowProps {
  store: YearStore;
  data: CommonplaceYear;
  locked: boolean;
  /** The lesson to show, or null for a new one. */
  id: UUID | null;
  /** What a new lesson starts with: the book and names of the one before. */
  seed?: Partial<Lesson>;
  /** The lessons around it, for Previous and Next. */
  among: UUID[];
  /** Come to with Previous or Next: the name of that button when it was pressed by a key, for it keeps the focus. */
  paged?: string;
  onGo: (id: UUID | null, seed?: Partial<Lesson>, paged?: string) => void;
  onClose: () => void;
  /** To the page where several lessons are looked at before they go in. */
  onDesk: () => void;
}

const KINDS = ['sources', 'themes', 'references'] as const;
const FIELD = { sources: 'sourceIds', themes: 'themeIds', references: 'referenceIds' } as const;
/** Several names typed at once: commas between themes; between people or books `;` or a slash, for a name can have a comma. */
const DIVIDE = { sources: /[;؛]|\s\/\s/, themes: /[,،;؛]/, references: /[;؛]|\s\/\s/ };

/** Names that were made here. They come into the year with the lesson, not before. */
type Made = Array<{ kind: LinkKind; entity: Entity }>;

const wordless = (l: Lesson) => ![l.body, l.title, l.reflection, l.originalText].some((s) => s?.trim());

/**
 * What was changed in the window of a lesson. A new one exists from its first
 * word; one that was begun here and emptied again never was. One that was
 * deleted on another device meanwhile comes back with its names: `ever` has them.
 */
function putLesson(y: CommonplaceYear, was: Lesson, form: Lesson, begun: boolean, made: Made, ever: Pick<CommonplaceYear, LinkKind>): CommonplaceYear {
  const now = y.lessons.find((l) => l.id === form.id);
  if (wordless(form) && (!now || begun)) return now ? tidyNames(y, removeLessons(y, [now.id])) : y;
  let year = y;
  for (const kind of KINDS) {
    const known = [...made.flatMap((m) => (m.kind === kind ? [m.entity] : [])), ...(ever[kind] as Entity[])];
    for (const id of linkedIds(form, kind)) {
      const entity = (year[kind] as Entity[]).some((e) => e.id === id) ? undefined : known.find((e) => e.id === id);
      if (entity) year = { ...year, [kind]: [...year[kind], entity] };
    }
  }
  if (!now) {
    // Another device may have taken its number in the meantime.
    const numbers = numberDispenser(y);
    return insertByNumber(year, [{ ...form, number: numbers.isTaken(form.number) ? numbers.next() : form.number }]);
  }
  const next = { ...mergeFields(was, form, now), number: now.number, updatedAt: new Date().toISOString() };
  if (sameContent(next, now)) return y;
  return tidyNames(y, { ...year, lessons: year.lessons.map((l) => (l === now ? next : l)) });
}

/** Another number, and the place that goes with it. */
function withNumber(y: CommonplaceYear, id: UUID, number: string): CommonplaceYear {
  const lesson = y.lessons.find((l) => l.id === id);
  if (!lesson || lesson.number === number) return y;
  return insertByNumber({ ...y, lessons: y.lessons.filter((l) => l !== lesson) }, [{ ...lesson, number, updatedAt: new Date().toISOString() }]);
}

/** One lesson. It saves by itself: see `useLive`. */
export function LessonWindow({ store, data, locked, id, seed, among, paged, onGo, onClose, onDesk }: LessonWindowProps) {
  const [blank] = useState<Lesson>(() => createNewLesson(nextNumber(data), seed));
  const own = id ?? blank.id;
  const existing = data.lessons.find((l) => l.id === own);
  const [made, setMade] = useState<Made>([]);
  const making = useRef<Made>([]);
  const { form, set, flush, drop, undo, change, note } = useLive<Lesson>({
    store,
    data,
    locked,
    read: (y) => y.lessons.find((l) => l.id === own),
    start: blank,
    put: (y, was, form) => putLesson(y, was, form, !id, making.current, store.ever),
    label: (form) => `${id ? 'Edit' : 'Add'} ${existing?.number ?? form.number}`,
  });
  const [open, setOpen] = useState(false);
  /** A list was pasted where one lesson goes: he is asked, and nothing is saved before he answers. */
  const [many, setMany] = useState<{ text: string; count: number } | null>(null);
  const touch = useMedia('(pointer: coarse)');
  const area = useRef<HTMLTextAreaElement>(null);
  const thought = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useGrow(area, form.body);
  useGrow(thought, form.reflection ?? '');

  const toPage = (list: { text: string; count: number }, toast?: string) => {
    const now = store.getSnapshot();
    changePage(store, 'list', addBelow(now.draft, list.text, now.data), toast, { note });
  };
  const settle = () => {
    flush();
    // Not answered, and not lost.
    if (many) toPage(many, `${many.count} lessons wait on the Desk.`);
    // The Book stands where it stood, and a new lesson far below.
    const made = id ? null : store.getSnapshot().data.lessons.find((l) => l.id === own);
    if (made && !many) store.toast(`${made.number} added.`, { label: 'Undo', run: () => store.undo() });
  };
  const { leave, shade } = useWindow(box, {
    onClose: () => {
      settle();
      onClose();
    },
    paged: paged !== undefined,
    undo,
    // A tap on a lesson is mostly for reading it: only a new one brings the keyboard up.
    first: () => (paged ? box.current?.querySelector<HTMLElement>(`[aria-label="${paged}"]:enabled`) : !id || !touch ? area.current : null),
  });
  const done = () =>
    leave(() => {
      settle();
      onClose();
    });
  const go = (to: UUID, e: React.MouseEvent<HTMLButtonElement>) => {
    const byKey = e.detail === 0 ? (e.currentTarget.getAttribute('aria-label') ?? '') : '';
    leave(() => {
      settle();
      onGo(to, undefined, byKey);
    });
  };
  const around = among.filter((x) => data.lessons.some((l) => l.id === x));
  const place = around.indexOf(own);
  const previous = place > 0 ? around[place - 1] : null;
  const after = place >= 0 && place < around.length - 1 ? around[place + 1] : null;
  const another = () =>
    leave(() => {
      settle();
      const y = store.getSnapshot().data;
      const now = y.lessons.find((l) => l.id === own);
      const kept = (kind: LinkKind) => (now ? linkedIds(now, kind) : []);
      onGo(null, { sourceIds: now?.bodyAttributions ? [] : kept('sources'), themeIds: kept('themes'), referenceIds: kept('references') });
    });

  const remember = useEvent((more: Made) => {
    if (more.length === 0) return;
    making.current = [...making.current, ...more];
    setMade(making.current);
  });
  const make = useEvent((kind: LinkKind, name: string): UUID => {
    const known = { ...data, [kind]: [...(data[kind] as Entity[]), ...making.current.filter((m) => m.kind === kind).map((m) => m.entity)] };
    const { data: year, ids } = ensureNamed(known, kind, [name]);
    if (year !== known) remember([{ kind, entity: (year[kind] as Entity[]).find((e) => e.id === ids[0])! }]);
    return ids[0];
  });
  const names = (kind: LinkKind): Entity[] => {
    const known = byUse(data, kind).map((x) => x.entity);
    return [...known, ...made.filter((m) => m.kind === kind && !known.some((e) => e.id === m.entity.id)).map((m) => m.entity)];
  };
  /** What every field of names needs; picking writes at once. */
  const chips = (kind: LinkKind, label = KIND_WORDS[kind].title) => {
    const list = names(kind);
    return {
      label,
      disabled: locked,
      divide: DIVIDE[kind],
      options: list.map((e) => {
        const hint = 'role' in e ? e.role : 'author' in e ? e.author : undefined;
        return { id: e.id, label: entityName(e), ...(hint ? { hint } : {}) };
      }),
      onCreate: (name: string) => make(kind, name),
    };
  };

  const quotes = splitSynthesis(form.body);
  const slots = quotes.map((_, i) => form.bodyAttributions?.[i] ?? []);
  /** The people of the lesson who said none of its quotes. */
  const whole = form.sourceIds.filter((x) => !slots.some((s) => s.includes(x)));
  const [hadWhole, setHadWhole] = useState(false);
  if (quotes.length > 1 && whole.length > 0 && !hadWhole) setHadWhole(true);

  /**
   * A text that comes in at once, into an empty field: several lessons are
   * asked about, and one with its name, its themes and the rest is put where
   * they belong. False for a text that is just a text.
   */
  const take = (text: string): boolean => {
    const read = readLessons(text, knownIn(data));
    if (read.lessons.length > 1) {
      setMany({ text, count: read.lessons.length });
      return true;
    }
    const one = wholeLesson(read);
    if (!one) return false;
    const { data: year, added } = applyPlan({ ...data, lessons: [] }, makePlan(text, { ...data, lessons: [] }));
    const lesson = year.lessons.find((l) => l.id === added[0]);
    if (!lesson) return false;
    remember(KINDS.flatMap((kind) => (year[kind] as Entity[]).filter((x) => !(data[kind] as Entity[]).some((y) => y.id === x.id)).map((entity) => ({ kind, entity }))));
    const number = existing ? null : typedNumber(data, one.number ?? '');
    const free = !!number && !data.lessons.some((l) => numberKey(l.number) === numberKey(number));
    set(
      {
        ...lesson,
        id: own,
        number: free ? number : form.number,
        title: lesson.title ?? form.title,
        date: lesson.date ?? form.date,
        reflection: lesson.reflection ?? form.reflection,
        originalText: lesson.originalText ?? form.originalText,
        originalLanguage: lesson.originalLanguage ?? form.originalLanguage,
        linkedElsewhere: lesson.linkedElsewhere ?? form.linkedElsewhere,
        linkedLessonIds: form.linkedLessonIds,
        important: lesson.important || form.important,
        visibility: lesson.visibility === 'shareable' ? 'shareable' : form.visibility,
        sourceIds: lesson.sourceIds.length > 0 ? lesson.sourceIds : form.sourceIds,
        themeIds: [...new Set([...form.themeIds, ...lesson.themeIds])],
        referenceIds: [...new Set([...form.referenceIds, ...lesson.referenceIds])],
        createdAt: form.createdAt,
      },
      true,
    );
    return true;
  };
  /** The lesson as it was before he began to type: a quote that was cut finds its names there when it is back. */
  const [before, setBefore] = useState({ lesson: form, now: saidIn(form) });
  if (before.now !== saidIn(form)) setBefore({ lesson: form, now: saidIn(form) });
  const write = (body: string, now?: boolean) => {
    const next = withBody(form, body, before.lesson);
    // Whoever was only named here leaves the year with his quote, and has to be known when it comes back.
    remember(data.sources.filter((s) => form.sourceIds.includes(s.id) && !making.current.some((m) => m.entity.id === s.id)).map((entity) => ({ kind: 'sources', entity })));
    setBefore({ ...before, now: saidIn(next) });
    set(next, now);
  };
  /** Its own text, cut and pasted back, is not looked at again. */
  const isNews = (text: string) => text.trim() !== before.lesson.body.trim();
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    const instead = !value.trim() || (selectionStart === 0 && selectionEnd === value.length);
    const text = e.clipboardData.getData('text/plain');
    if (!locked && instead && isNews(text) && take(text)) e.preventDefault();
  };
  const onText = (value: string) => {
    // A phone's keyboard pastes without saying so: several lines, all at once.
    if (!form.body.trim() && value.trim().includes('\n') && isNews(value) && take(value)) return;
    write(value);
  };

  const setNumber = (text: string): boolean => {
    const number = typedNumber(data, text);
    const other = number && data.lessons.some((l) => l.id !== own && numberKey(l.number) === numberKey(number));
    if (!number || other) {
      if (text) store.toast(other ? `${number} is another lesson.` : `“${clip(text, 30)}” is not a number.`);
      return false;
    }
    flush();
    if (existing) change(`Edit ${existing.number}`, (y) => withNumber(y, own, number));
    else set({ ...form, number }, true);
    return true;
  };
  const setDate = (text: string): boolean => {
    const date = text ? readDate(text, data.year, true) : undefined;
    // It stays in the field, with what is wrong below it, and is said once more in case the window goes.
    if (date === null) store.toast(`“${clip(text, 30)}” is not a date.`);
    else set(withText(form, 'date', date ?? ''), true);
    return true;
  };

  const has = { title: !!form.title, date: !!form.date, original: !!form.originalText, sharing: form.visibility === 'shareable' };
  const show = (field: keyof typeof has) => open || has[field];
  /** Without automatic numbers he is asked for one, and the next free one is there already. */
  const asked = !id && !data.settings.autoNumber;
  const hidden = [!has.title && 'title', !has.date && 'date', !has.original && 'original', !asked && 'number', !has.sharing && 'sharing'].filter(Boolean).join(', ');
  const star = form.important ? 'Remove star' : 'Star';
  const title = existing?.number ?? (id ? form.number : 'New lesson');
  const numberField = <LateField key="number" label="Number" className="cp-window-number" value={existing?.number ?? form.number} locked={locked} onCommit={setNumber} />;

  return (
    <div className="cp-modal-overlay cp-window-overlay" {...shade}>
      <div
        ref={box}
        tabIndex={-1}
        className="cp-modal-content cp-modal-lg cp-window"
        role="dialog"
        aria-modal="true"
        aria-label={id || existing ? `Lesson ${title}` : title}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return;
          e.preventDefault();
          if (id) done();
          else another();
        }}
      >
        <div className="cp-modal-header cp-window-head">
          <span className="cp-modal-title">{title}</span>
          <button type="button" className={`cp-star ${form.important ? 'on' : ''}`} aria-label={star} title={star} aria-pressed={form.important} disabled={locked} onClick={() => set({ ...form, important: !form.important }, true)}>
            {form.important ? <StarFilledIcon size={16} /> : <StarOutlineIcon size={16} />}
          </button>
          <span className="cp-spacer" />
          {place >= 0 && around.length > 1 && (
            <>
              <button type="button" className="cp-icon-btn" disabled={!previous} onClick={(e) => go(previous!, e)} aria-label="Previous lesson" title="Previous lesson">
                <ChevronLeftIcon size={16} />
              </button>
              <button type="button" className="cp-icon-btn" disabled={!after} onClick={(e) => go(after!, e)} aria-label="Next lesson" title="Next lesson">
                <ChevronRightIcon size={16} />
              </button>
            </>
          )}
          <button type="button" className="cp-btn cp-btn-primary" onClick={done}>
            Done
          </button>
        </div>

        <div className="cp-modal-body">
          <div className="cp-lesson-form">
            {id && !existing && <Gone locked={locked} what="This lesson" />}
            {asked && numberField}
            {show('title') && (
              <Field label="Title">
                <input className="cp-input" value={form.title ?? ''} readOnly={locked} dir="auto" placeholder="Your one-line version" onChange={(e) => set(withText(form, 'title', e.target.value))} />
              </Field>
            )}
            <Field label="Text" hint="Several quotes? End each one with /">
              <TextArea area={area} className="cp-textarea-serif cp-window-text" value={form.body} readOnly={locked} rows={3} placeholder="“When you’re sad, learn something.”" onPaste={onPaste} onChange={(e) => onText(e.target.value)} />
            </Field>
            {many && (
              <div className="cp-window-many" role="group" aria-label="A list was pasted">
                <p role="status">This looks like {many.count} lessons.</p>
                <button
                  type="button"
                  className="cp-btn cp-btn-primary"
                  onClick={() => {
                    flush();
                    toPage(many);
                    onDesk();
                  }}
                >
                  Open them on the Desk
                </button>
                <button
                  type="button"
                  className="cp-btn cp-btn-ghost"
                  onClick={() => {
                    setMany(null);
                    write(many.text, true);
                    area.current?.focus();
                  }}
                >
                  Keep as one
                </button>
              </div>
            )}

            {quotes.length > 1 ? (
              <>
                <div className="cp-form-field">
                  <span className="cp-form-label">Who said which</span>
                  <ul className="cp-window-quotes">
                    {quotes.map((q, i) => (
                      <li key={i}>
                        <p dir="auto">{q}</p>
                        <MultiSelectChips {...chips('sources', `Who said quote ${i + 1}`)} selectedIds={slots[i]} onChange={(ids) => set(withSlots(form, slots.map((s, k) => (k === i ? ids : s)), whole), true)} placeholder="Who said this?" />
                      </li>
                    ))}
                  </ul>
                </div>
                {(whole.length > 0 || hadWhole) && (
                  <div className="cp-form-field">
                    <span className="cp-form-label">For the lesson as a whole</span>
                    <MultiSelectChips {...chips('sources', 'For the lesson as a whole')} selectedIds={whole} onChange={(ids) => set(withSlots(form, slots, ids), true)} placeholder="Add a name" />
                  </div>
                )}
              </>
            ) : (
              <div className="cp-form-field">
                <span className="cp-form-label">Who</span>
                <MultiSelectChips {...chips('sources')} selectedIds={form.sourceIds} onChange={(ids) => set(withSlots(form, [], ids), true)} placeholder="Add a name" />
              </div>
            )}
            <div className="cp-window-pair">
              {(['references', 'themes'] as const).map((kind) => (
                <div key={kind} className="cp-form-field">
                  <span className="cp-form-label">{KIND_WORDS[kind].title}</span>
                  <MultiSelectChips {...chips(kind)} selectedIds={form[FIELD[kind]]} onChange={(ids) => set({ ...form, [FIELD[kind]]: ids }, true)} placeholder={KIND_WORDS[kind].add} />
                </div>
              ))}
            </div>
            <Field label="Reflection">
              <TextArea area={thought} value={form.reflection ?? ''} readOnly={locked} rows={2} placeholder="What it means to you, in your own words" onChange={(e) => set(withText(form, 'reflection', e.target.value))} />
            </Field>

            {show('date') && (
              <LateField
                label="Date"
                className="cp-window-date"
                value={form.date ? writeDate(form.date, data.year) : ''}
                locked={locked}
                placeholder="12 Mar"
                wrong={(text) => (text && readDate(text, data.year, true) === null ? 'Not a date. Try 12 Mar or 12 3.' : null)}
                onCommit={setDate}
              />
            )}
            {show('original') && (
              <div className="cp-window-pair">
                <Field label="Original">
                  <TextArea className="cp-textarea-serif" value={form.originalText ?? ''} readOnly={locked} rows={2} onChange={(e) => set(withText(form, 'originalText', e.target.value))} />
                </Field>
                <Field label="Language">
                  <input className="cp-input" value={form.originalLanguage ?? ''} readOnly={locked} dir="auto" onChange={(e) => set(withText(form, 'originalLanguage', e.target.value))} />
                </Field>
              </div>
            )}
            {open && !asked && numberField}
            {show('sharing') && (
              <label className="cp-form-radio">
                <input type="checkbox" checked={form.visibility === 'shareable'} disabled={locked} onChange={(e) => set({ ...form, visibility: e.target.checked ? 'shareable' : 'private' }, true)} />
                <span>Shareable: goes into exports made for others</span>
              </label>
            )}
            {!open && hidden && (
              <button type="button" className="cp-link cp-window-more" onClick={() => setOpen(true)}>
                {hidden[0].toUpperCase() + hidden.slice(1)}
              </button>
            )}
            {!locked && (
              <div className="cp-window-foot">
                {existing && (
                  <button
                    type="button"
                    className="cp-link cp-window-delete"
                    onClick={() => {
                      drop();
                      change(`Delete ${existing.number}`, (y) => tidyNames(y, removeLessons(y, [own])), `${existing.number} deleted.`);
                      onClose();
                    }}
                  >
                    <TrashIcon size={12} /> Delete
                  </button>
                )}
                <span className="cp-spacer" />
                <button type="button" className="cp-btn cp-btn-ghost" onClick={another} title="Keeps the names, the book and the themes (Ctrl+Enter)">
                  Write another
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Its text, and who said what of it. */
const saidIn = (l: Lesson): string => JSON.stringify([l.body, l.sourceIds, l.bodyAttributions ?? null]);

/** Typing keeps its spaces; an empty field is a missing one. */
function withText(l: Lesson, field: 'title' | 'reflection' | 'date' | 'originalText' | 'originalLanguage', value: string): Lesson {
  const next = { ...l };
  if (value) next[field] = value;
  else delete next[field];
  return next;
}
