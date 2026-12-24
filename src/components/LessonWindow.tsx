import { useEffect, useMemo, useRef, useState } from 'react';
import { createNewLesson } from '../lib/data';
import { splitSynthesis } from '../lib/fragments';
import { useEvent, useGrow, useMedia } from '../lib/hooks';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, StarFilledIcon, StarOutlineIcon, TrashIcon } from '../lib/icons';
import { mergeFields } from '../lib/identity';
import { writeDate } from '../lib/lesson-text';
import { nextNumber, numberKey } from '../lib/numbering';
import { ensureNamed, entityName, insertByNumber, removeLessons, tidyNames, withBody, withSlots, type Entity, type LinkKind } from '../lib/ops';
import { applyPlan, makePlan } from '../lib/plan';
import { readLessons } from '../lib/reading';
import { readDate } from '../lib/reading/text';
import type { YearStore } from '../lib/store';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';
import { MultiSelectChips } from './shared/MultiSelectChips';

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
  onGo: (id: UUID | null, seed?: Partial<Lesson>) => void;
  onClose: () => void;
  /** Several lessons were pasted into this one. */
  onMany: (text: string) => void;
}

const SAVE_DELAY = 250;

/**
 * One lesson. What he types is in the year a moment later, as one step to
 * undo: on a phone, Back closes the note without asking, so there is no Save
 * to forget. A new lesson exists from its first word.
 */
export function LessonWindow({ store, data, locked, id, seed, among, onGo, onClose, onMany }: LessonWindowProps) {
  const [blank] = useState<Lesson>(() => createNewLesson(data.settings.autoNumber ? nextNumber(data) : '', seed));
  const existing = data.lessons.find((l) => l.id === (id ?? blank.id));
  const [form, setForm] = useState<Lesson>(existing ?? blank);
  /** The lesson as this window last saw it in the year: only what differs from it is written. */
  const [base, setBase] = useState<Lesson>(existing ?? blank);
  const [session] = useState(() => `window-${Math.random()}`);
  const [open, setOpen] = useState(false);
  const touch = useMedia('(pointer: coarse)');
  const area = useRef<HTMLTextAreaElement>(null);
  const thought = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waiting = useRef<Lesson | null>(null);
  useGrow(area, form.body);
  useGrow(thought, form.reflection ?? '');

  // Changed elsewhere (another device, Undo) while it is open: take that over.
  if (existing && existing !== base && existing.updatedAt !== base.updatedAt) {
    setBase(existing);
    setForm(mergeFields(base, form, existing));
  }

  const write = useEvent((next: Lesson) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    waiting.current = null;
    const label = existing ? `Edit ${next.number}` : `Add ${next.number}`;
    store.change(
      label,
      (y) => {
        const now = y.lessons.find((l) => l.id === next.id);
        const empty = !next.body.trim() && !next.title && !next.reflection && !next.originalText;
        if (!now) return empty ? y : insertByNumber(y, [next]);
        // Begun here and emptied again: it never was.
        if (empty && !id) return tidyNames(y, removeLessons(y, [now.id]));
        const merged = { ...mergeFields(base, next, now), updatedAt: new Date().toISOString() };
        const taken = numberKey(merged.number) !== numberKey(now.number) && y.lessons.some((l) => l !== now && numberKey(l.number) === numberKey(merged.number));
        if (taken || !merged.number.trim()) merged.number = now.number;
        if (merged.number === now.number) return tidyNames(y, { ...y, lessons: y.lessons.map((l) => (l === now ? merged : l)) });
        return insertByNumber({ ...y, lessons: y.lessons.filter((l) => l !== now) }, [merged]);
      },
      { key: session },
    );
    setBase(next);
  });
  const flush = useEvent(() => {
    if (waiting.current) write(waiting.current);
  });
  /** Typing waits a moment; a tap is written at once. */
  const set = useEvent((next: Lesson, now = false) => {
    if (locked) return;
    setForm(next);
    if (now) {
      write(next);
      return;
    }
    waiting.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  });
  useEffect(() => () => flush(), [flush]);

  const leave = (then: () => void) => {
    flush();
    then();
  };
  const place = existing ? among.indexOf(existing.id) : -1;
  const before = place > 0 ? among[place - 1] : null;
  const after = place >= 0 && place < among.length - 1 ? among[place + 1] : null;
  const another = () => {
    const { sourceIds, themeIds, referenceIds } = form;
    leave(() => onGo(null, { sourceIds: form.bodyAttributions ? [] : sourceIds, themeIds, referenceIds }));
  };

  useEffect(() => {
    // A tap on a lesson is mostly for reading it: only a new one brings the keyboard up.
    if (!existing || !touch) area.current?.focus({ preventScroll: true });
    // Once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Links by picking; a name that isn't there yet is made in the year first. */
  const link = (kind: LinkKind, field: 'sourceIds' | 'themeIds' | 'referenceIds') => ({
    options: (data[kind] as Entity[]).map((e) => ({ id: e.id, label: entityName(e), ...('role' in e && e.role ? { hint: e.role } : {}), ...('author' in e && e.author ? { hint: e.author } : {}) })),
    selectedIds: form[field],
    onChange: (ids: string[]) => {
      if (field !== 'sourceIds') return set({ ...form, [field]: ids }, true);
      const gone = form.sourceIds.filter((x) => !ids.includes(x));
      const slots = (form.bodyAttributions ?? []).map((s) => s.filter((x) => !gone.includes(x)));
      set(withSlots(form, slots, ids), true);
    },
    onCreate: (name: string) => makeNamed(kind, name),
  });
  const makeNamed = (kind: LinkKind, name: string): string => {
    let id = '';
    store.change(`New name: ${name}`, (y) => {
      const made = ensureNamed(y, kind, [name]);
      id = made.ids[0];
      return made.data;
    }, { key: session });
    return id || ensureNamed(data, kind, [name]).ids[0];
  };

  const quotes = splitSynthesis(form.body);
  const slots = quotes.map((_, i) => form.bodyAttributions?.[i] ?? []);

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (form.body.trim()) return;
    const people = new Set(data.sources.map((s) => s.name));
    const read = readLessons(text, { year: data.year, isKnown: (n) => people.has(n) });
    if (read.lessons.length > 1) {
      store.toast(`This looks like ${read.lessons.length} lessons.`, { label: 'Open them on the Desk', run: () => onMany(text) });
      return;
    }
    const one = read.lessons[0];
    if (!one || one.guessed.length > 0 || !(one.who || one.whoByQuote || one.reflection || one.themes)) return;
    // “Quote” — Name: the name goes where names go.
    e.preventDefault();
    const { data: year, added } = applyPlan({ ...data, lessons: [] }, makePlan(text, { ...data, lessons: [] }));
    const made = year.lessons.find((l) => l.id === added[0]);
    if (!made) return;
    store.change('New names', (y) => ({ ...y, sources: year.sources, themes: year.themes, references: year.references }), { key: session });
    set({ ...form, body: made.body, sourceIds: made.sourceIds, ...(made.bodyAttributions ? { bodyAttributions: made.bodyAttributions } : {}), themeIds: [...new Set([...form.themeIds, ...made.themeIds])], referenceIds: [...new Set([...form.referenceIds, ...made.referenceIds])], ...(made.reflection ? { reflection: made.reflection } : {}) }, true);
  };

  const has = { title: !!form.title, date: !!form.date, original: !!form.originalText, sharing: form.visibility === 'shareable' };
  const show = (field: keyof typeof has) => open || has[field];
  const hidden = [!has.title && 'title', !has.date && 'date', !has.original && 'original', 'number', !has.sharing && 'sharing'].filter(Boolean).join(', ');
  const star = form.important ? 'Remove star' : 'Star';

  return (
    <div
      className="cp-modal-overlay cp-window-overlay"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) leave(onClose);
      }}
    >
      <div
        ref={box}
        className="cp-modal-content cp-modal-lg cp-window"
        role="dialog"
        aria-modal="true"
        aria-label={existing ? `Lesson ${form.number}` : 'New lesson'}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            leave(onClose);
          } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            if (id) leave(onClose);
            else another();
          }
        }}
      >
        <div className="cp-modal-header cp-window-head">
          <span className="cp-modal-title">{existing ? form.number : 'New lesson'}</span>
          <button type="button" className={`cp-star ${form.important ? 'on' : ''}`} aria-label={star} title={star} aria-pressed={form.important} disabled={locked} onClick={() => set({ ...form, important: !form.important }, true)}>
            {form.important ? <StarFilledIcon size={16} /> : <StarOutlineIcon size={16} />}
          </button>
          <span className="cp-spacer" />
          {existing && among.length > 1 && (
            <>
              <button type="button" className="cp-icon-btn" disabled={!before} onClick={() => leave(() => onGo(before!))} aria-label="Previous lesson" title="Previous lesson">
                <ChevronLeftIcon size={16} />
              </button>
              <button type="button" className="cp-icon-btn" disabled={!after} onClick={() => leave(() => onGo(after!))} aria-label="Next lesson" title="Next lesson">
                <ChevronRightIcon size={16} />
              </button>
            </>
          )}
          <button type="button" className="cp-btn cp-btn-primary" onClick={() => leave(onClose)}>
            Done
          </button>
        </div>

        <div className="cp-modal-body">
          <div className="cp-lesson-form">
            {show('title') && (
              <label className="cp-form-field">
                <span className="cp-form-label">Title</span>
                <input className="cp-input" value={form.title ?? ''} readOnly={locked} dir="auto" placeholder="Your one-line version" onChange={(e) => set(withText(form, 'title', e.target.value))} />
              </label>
            )}
            <label className="cp-form-field">
              <span className="cp-form-label">Text</span>
              <textarea ref={area} className="cp-textarea cp-textarea-serif cp-window-text" value={form.body} readOnly={locked} rows={3} dir="auto" placeholder="“When you’re sad, learn something.”" onPaste={onPaste} onChange={(e) => set(withBody(form, e.target.value))} />
              <span className="cp-form-hint">Several quotes? End each one with /</span>
            </label>

            {quotes.length > 1 ? (
              <div className="cp-form-field">
                <span className="cp-form-label">Who said which</span>
                <ul className="cp-window-quotes">
                  {quotes.map((q, i) => (
                    <li key={i}>
                      <p dir="auto">{q}</p>
                      <MultiSelectChips
                        {...link('sources', 'sourceIds')}
                        selectedIds={slots[i]}
                        onChange={(ids) => {
                          const next = slots.map((s, k) => (k === i ? ids : s));
                          const also = form.sourceIds.filter((x) => !slots.some((s) => s.includes(x)));
                          set(withSlots(form, next, also), true);
                        }}
                        placeholder="Who said this?"
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="cp-form-field">
                <span className="cp-form-label">Who</span>
                <MultiSelectChips {...link('sources', 'sourceIds')} placeholder="Add a name" />
              </div>
            )}
            <div className="cp-window-pair">
              <div className="cp-form-field">
                <span className="cp-form-label">From</span>
                <MultiSelectChips {...link('references', 'referenceIds')} placeholder="Add a book" />
              </div>
              <div className="cp-form-field">
                <span className="cp-form-label">Themes</span>
                <MultiSelectChips {...link('themes', 'themeIds')} placeholder="Add a theme" />
              </div>
            </div>
            <label className="cp-form-field">
              <span className="cp-form-label">Reflection</span>
              <textarea ref={thought} className="cp-textarea" value={form.reflection ?? ''} readOnly={locked} rows={2} dir="auto" placeholder="What it means to you, in your own words" onChange={(e) => set(withText(form, 'reflection', e.target.value))} />
            </label>

            {show('date') && <DateField year={data.year} value={form.date} locked={locked} onChange={(date) => set(withText(form, 'date', date ?? ''), true)} />}
            {show('original') && (
              <div className="cp-window-pair">
                <label className="cp-form-field">
                  <span className="cp-form-label">Original</span>
                  <textarea className="cp-textarea cp-textarea-serif" value={form.originalText ?? ''} readOnly={locked} rows={2} dir="auto" onChange={(e) => set(withText(form, 'originalText', e.target.value))} />
                </label>
                <label className="cp-form-field">
                  <span className="cp-form-label">Language</span>
                  <input className="cp-input" value={form.originalLanguage ?? ''} readOnly={locked} onChange={(e) => set(withText(form, 'originalLanguage', e.target.value))} />
                </label>
              </div>
            )}
            {open && (
              <label className="cp-form-field cp-window-number">
                <span className="cp-form-label">Number</span>
                <NumberField data={data} lesson={form} locked={locked} onChange={(number) => set({ ...form, number }, true)} onTaken={(n) => store.toast(`${n} is another lesson.`)} />
              </label>
            )}
            {show('sharing') && (
              <label className="cp-form-radio">
                <input type="checkbox" checked={form.visibility === 'shareable'} disabled={locked} onChange={(e) => set({ ...form, visibility: e.target.checked ? 'shareable' : 'private' }, true)} />
                <span>Shareable: goes into exports made for others</span>
              </label>
            )}
            {!open && (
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
                      if (timer.current) clearTimeout(timer.current);
                      waiting.current = null;
                      store.change(`Delete ${form.number}`, (y) => tidyNames(y, removeLessons(y, [form.id])), { toast: `${form.number} deleted.` });
                      if (after ?? before) onGo((after ?? before)!);
                      else onClose();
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
        <button type="button" className="cp-window-x" onClick={() => leave(onClose)} aria-label="Close" tabIndex={-1}>
          <CloseIcon size={14} />
        </button>
      </div>
    </div>
  );
}

/** Typing keeps its spaces; an empty field is a missing one. */
function withText(l: Lesson, field: 'title' | 'reflection' | 'date' | 'originalText' | 'originalLanguage', value: string): Lesson {
  const next = { ...l };
  if (value) next[field] = value;
  else delete next[field];
  return next;
}

/** A date typed the way it is said; the year is the note's. */
function DateField({ year, value, locked, onChange }: { year: number; value?: string; locked: boolean; onChange: (date: string | undefined) => void }) {
  const said = value ? writeDate(value, year) : '';
  const [text, setText] = useState(said);
  const [seen, setSeen] = useState(said);
  if (seen !== said) {
    setSeen(said);
    setText(said);
  }
  const read = useMemo(() => (text.trim() ? readDate(text, year, true) : undefined), [text, year]);
  const commit = () => {
    if (read === null || text === said) return;
    onChange(read);
  };
  return (
    <label className="cp-form-field cp-window-date">
      <span className="cp-form-label">Date</span>
      <input className="cp-input" value={text} readOnly={locked} placeholder="12 Mar" enterKeyHint="done" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && !e.ctrlKey && commit()} />
      {read === null && <span className="cp-form-hint">Not a date. Try 12 Mar or 12 3.</span>}
    </label>
  );
}

function NumberField({ data, lesson, locked, onChange, onTaken }: { data: CommonplaceYear; lesson: Lesson; locked: boolean; onChange: (n: string) => void; onTaken: (n: string) => void }) {
  const [text, setText] = useState(lesson.number);
  const commit = () => {
    const n = text.trim();
    if (!n || n === lesson.number) return setText(lesson.number);
    if (data.lessons.some((l) => l.id !== lesson.id && numberKey(l.number) === numberKey(n))) {
      onTaken(n);
      return setText(lesson.number);
    }
    onChange(n);
  };
  return <input className="cp-input" value={text} readOnly={locked} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && !e.ctrlKey && commit()} />;
}
