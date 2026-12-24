import { useRef, useState } from 'react';
import { createNewReference, createNewSource, createNewTheme } from '../lib/data';
import { TrashIcon } from '../lib/icons';
import { linkedIds, mergeEntities, nameTaken, putEntity, removeEntity, entityName, twinOf, type Entity, type LinkKind } from '../lib/ops';
import { western } from '../lib/reading/text';
import type { YearStore } from '../lib/store';
import {
  REFERENCE_KINDS,
  REFERENCE_STATUSES,
  SOURCE_KINDS,
  type CommonplaceYear,
  type Reference,
  type ReferenceKind,
  type ReferenceStatus,
  type Source,
  type SourceKind,
  type Theme,
  type UUID,
} from '../types/commonplace';
import { clip } from './shared/clip';
import { ColorPicker } from './shared/ColorPicker';
import { Field, Gone, LateField, Rate } from './shared/fields';
import { MergeInto } from './shared/MergeInto';
import { Modal } from './shared/Modal';
import { useLive } from './shared/useLive';

const WORDS: Record<LinkKind, { one: string; name: string; example: string }> = {
  sources: { one: 'person', name: 'Name', example: 'Carl Jung' },
  themes: { one: 'theme', name: 'Name', example: 'path' },
  references: { one: 'book', name: 'Title', example: 'The Road Less Traveled' },
};

const blankOf = (kind: LinkKind): Entity => (kind === 'sources' ? createNewSource('') : kind === 'themes' ? createNewTheme('') : createNewReference(''));

/** The fields that were changed since the window opened, the name aside. */
const typedIn = (was: Entity, form: Entity): string[] => {
  const [a, b] = [was, form].map((e) => e as unknown as Record<string, unknown>);
  return Object.keys(b).filter((k) => !/^(id|name|title|createdAt|updatedAt)$/.test(k) && (a[k] ?? '') !== (b[k] ?? ''));
};

interface EntityWindowProps {
  store: YearStore;
  data: CommonplaceYear;
  locked: boolean;
  kind: LinkKind;
  /** The one to show, or null for a new one. */
  id: UUID | null;
  /** What a new one starts with: it was typed before, and had no name. */
  start?: Entity;
  /** With the entry that is left: this one, or the one it was merged into. */
  onClose: (id?: UUID) => void;
  onAgain: (start: Entity) => void;
}

/** A person, a theme or a book. It saves by itself, like the window of a lesson. */
export function EntityWindow({ store, data, locked, kind, id, start, onClose, onAgain }: EntityWindowProps) {
  const [blank] = useState(() => blankOf(kind));
  const [first] = useState(start ?? blank);
  const own = id ?? first.id;
  const list = data[kind] as Entity[];
  const saved = list.find((e) => e.id === own);
  const [opened] = useState(saved ?? blank);
  const { form, set, flush, drop, change } = useLive<Entity>({
    store,
    data,
    locked,
    read: (y) => (y[kind] as Entity[]).find((e) => e.id === own),
    start: first,
    put: (y, was, form) => putEntity(y, kind, was, form, !id),
    label: (form) => (id ? `Edit ${entityName(opened)}` : `Add ${entityName(form).trim() || `a ${WORDS[kind].one}`}`),
  });
  const field = useRef<HTMLInputElement>(null);
  const words = WORDS[kind];
  const name = entityName(form).trim();
  const taken = name ? nameTaken(data, kind, own, name) : null;
  const twin = taken ?? (name ? twinOf(data, kind, own, name) : null);
  const lessons = data.lessons.filter((l) => linkedIds(l, kind).includes(own)).length;

  const merge = (into: Entity) => {
    flush();
    drop();
    const [from, to] = [entityName(saved ?? form).trim(), entityName(into)];
    change(
      `Merge ${from} into ${to}`,
      (y) => {
        const here = (y[kind] as Entity[]).some((e) => e.id === own) ? y : { ...y, [kind]: [...y[kind], form] };
        return mergeEntities(here, kind, own, into.id, typedIn(opened, form));
      },
      id ? `${from} merged into ${to}.` : `${to} was there already. What you typed is there now.`,
    );
  };
  const close = () => {
    flush();
    if (locked) return onClose();
    if (taken && !id) {
      if (typedIn(opened, form).length > 0) merge(taken);
      else store.toast(`${entityName(taken)} is there already.`);
      return onClose(taken.id);
    }
    if (taken) {
      store.toast(`${entityName(taken)} is there already, so this one is still ${entityName(saved ?? opened)}.`, { label: 'Merge them', run: () => merge(taken) });
    } else if (!name && !id && typedIn(opened, form).length > 0) {
      store.toast(`A ${words.one} without a name is not kept.`, { label: 'Open it again', run: () => onAgain(form) });
    }
    onClose(own);
  };
  const remove = () => {
    drop();
    change(
      `Delete ${entityName(saved!)}`,
      (y) => removeEntity(y, kind, own),
      `${entityName(saved!)} deleted${lessons > 0 ? `, and taken off ${lessons} lesson${lessons === 1 ? '' : 's'}` : ''}.`,
    );
    onClose();
  };

  return (
    <Modal live title={id ? entityName(saved ?? opened) : `New ${words.one}`} size={kind === 'themes' ? 'sm' : 'md'} onClose={close} first={() => (id ? null : field.current)}>
      <div className="cp-lesson-form">
        {id && !saved && <Gone locked={locked} what={entityName(opened)} />}
        <div className="cp-form-field">
          <Field label={words.name}>
            <input ref={field} className="cp-input" value={entityName(form)} readOnly={locked} dir="auto" placeholder={words.example} onChange={(e) => set('title' in form ? { ...form, title: e.target.value } : { ...form, name: e.target.value })} />
          </Field>
          {twin && !locked && (
            <p className="cp-form-note" role="status">
              {entityName(twin)} is there {taken ? 'already' : 'as well'}.{' '}
              <button
                type="button"
                className="cp-link"
                onClick={() => {
                  merge(twin);
                  onClose(twin.id);
                }}
              >
                Merge into {entityName(twin)}
              </button>
            </p>
          )}
          {!name && id && saved && <span className="cp-form-hint">It needs one. Until then it stays {entityName(saved)}.</span>}
        </div>
        {kind === 'sources' && <PersonFields form={form as Source} locked={locked} set={set} />}
        {kind === 'themes' && <ThemeFields form={form as Theme} locked={locked} set={set} />}
        {kind === 'references' && <BookFields form={form as Reference} locked={locked} set={set} say={(text) => store.toast(text)} />}
        {!locked && saved && (
          <>
            <MergeInto
              others={list.filter((e) => e.id !== own)}
              onMerge={(into) => {
                merge(into);
                onClose(into.id);
              }}
            />
            <div className="cp-window-foot">
              <button type="button" className="cp-link cp-window-delete" onClick={remove}>
                <TrashIcon size={12} /> Delete
              </button>
              <span className="cp-spacer" />
              <span className="cp-window-count">{lessons === 0 ? 'On no lesson yet' : `On ${lessons} lesson${lessons === 1 ? '' : 's'}`}</span>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

interface FieldsProps<T extends Entity> {
  form: T;
  locked: boolean;
  set: (next: Entity, now?: boolean) => void;
}

function PersonFields({ form, locked, set }: FieldsProps<Source>) {
  return (
    <>
      <div className="cp-form-row-inline">
        <Field label="Kind">
          <select className="cp-input" value={form.kind} disabled={locked} onChange={(e) => set({ ...form, kind: e.target.value as SourceKind }, true)}>
            {SOURCE_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Field label="Years">
          <input className="cp-input" value={form.lifeYears ?? ''} readOnly={locked} dir="auto" placeholder="1875–1961" onChange={(e) => set({ ...form, lifeYears: e.target.value })} />
        </Field>
        <Field label="Role">
          <input className="cp-input" value={form.role ?? ''} readOnly={locked} dir="auto" placeholder="analytical psychologist" onChange={(e) => set({ ...form, role: e.target.value })} />
        </Field>
      </div>
      <ColorField value={form.color} locked={locked} onChange={(color) => set({ ...form, color })} />
      <Rate label="Reverence" value={form.reverence} locked={locked} onChange={(reverence) => set({ ...form, reverence }, true)} />
      <Field label="Notes">
        <textarea className="cp-textarea" value={form.notes ?? ''} readOnly={locked} rows={4} dir="auto" placeholder="Who they were, and what they are to you." onChange={(e) => set({ ...form, notes: e.target.value })} />
      </Field>
    </>
  );
}

function ThemeFields({ form, locked, set }: FieldsProps<Theme>) {
  return (
    <>
      <ColorField value={form.color} locked={locked} onChange={(color) => set({ ...form, color })} />
      <Field label="Description">
        <textarea className="cp-textarea" value={form.description ?? ''} readOnly={locked} rows={3} dir="auto" placeholder="What this theme means to you." onChange={(e) => set({ ...form, description: e.target.value })} />
      </Field>
    </>
  );
}

/** A year as he types it, before Christ with a minus; null for what is none. */
function yearIn(text: string): number | null {
  const year = western(text);
  return /^-?\d{1,4}$/.test(year) && Number(year) !== 0 ? Number(year) : null;
}

function BookFields({ form, locked, set, say }: FieldsProps<Reference> & { say: (text: string) => void }) {
  return (
    <>
      <div className="cp-form-row-inline cp-form-row-author">
        <Field label="Author">
          <input className="cp-input" value={form.author ?? ''} readOnly={locked} dir="auto" placeholder="M. Scott Peck" onChange={(e) => set({ ...form, author: e.target.value })} />
        </Field>
        <LateField
          label="Year"
          value={form.year === undefined ? '' : String(form.year)}
          locked={locked}
          placeholder="1978"
          wrong={(text) => (text && !yearIn(text) ? 'A number, such as 1978 or -400.' : null)}
          onCommit={(text) => {
            const year = yearIn(text);
            // What is none stays in the field, with what is wrong below it, and is said once more in case the window goes.
            if (text && !year) say(`“${clip(text, 30)}” is not a year.`);
            else set({ ...form, year: year ?? undefined }, true);
            return true;
          }}
        />
      </div>
      <div className="cp-form-row-inline">
        <Field label="Kind">
          <select className="cp-input" value={form.kind} disabled={locked} onChange={(e) => set({ ...form, kind: e.target.value as ReferenceKind }, true)}>
            {REFERENCE_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select className="cp-input" value={form.status ?? ''} disabled={locked} onChange={(e) => set({ ...form, status: (e.target.value as ReferenceStatus) || undefined }, true)}>
            <option value="">none</option>
            {REFERENCE_STATUSES.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Rate label="Rating" value={form.rating} locked={locked} onChange={(rating) => set({ ...form, rating }, true)} />
      </div>
      <Field label="Web address">
        <input className="cp-input" type="url" value={form.url ?? ''} readOnly={locked} placeholder="https://" onChange={(e) => set({ ...form, url: e.target.value })} />
      </Field>
      <Field label="Picture of the cover">
        <input className="cp-input" type="url" value={form.coverUrl ?? ''} readOnly={locked} placeholder="https://…/cover.jpg" onChange={(e) => set({ ...form, coverUrl: e.target.value })} />
      </Field>
      <Field label="Notes">
        <textarea className="cp-textarea" value={form.notes ?? ''} readOnly={locked} rows={3} dir="auto" placeholder="Your notes on the work as a whole." onChange={(e) => set({ ...form, notes: e.target.value })} />
      </Field>
    </>
  );
}

function ColorField({ value, locked, onChange }: { value: string; locked: boolean; onChange: (hex: string) => void }) {
  return (
    <div className="cp-form-field" role="group" aria-label="Color">
      <span className="cp-form-label">Color</span>
      <ColorPicker value={value} disabled={locked} onChange={onChange} />
    </div>
  );
}
