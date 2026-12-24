import { useRef, useState } from 'react';
import { copyText, useDismiss, useMedia, NARROW } from '../../lib/hooks';
import { CloseIcon, StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { lessonsToText } from '../../lib/lesson-text';
import { ensureNamed, removeLessons, renumber, setField, setImportant, setLink, setVisibility, tidyNames, type Entity, type LinkKind } from '../../lib/ops';
import { readDate } from '../../lib/reading/text';
import type { YearStore } from '../../lib/store';
import { COLUMNS, copyBlock } from '../../lib/table';
import type { CommonplaceYear, UUID } from '../../types/commonplace';
import { KIND_WORDS } from './kinds';
import { Picker } from './Picker';

interface SelectionBarProps {
  store: YearStore;
  data: CommonplaceYear;
  /** In the order they are shown. */
  ids: UUID[];
  onClear: () => void;
  onEditAsText: (ids: UUID[]) => void;
}

const lessonsWord = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`;

/** What can be done with several lessons at once. */
export function SelectionBar({ store, data, ids, onClear, onEditAsText }: SelectionBarProps) {
  const [picking, setPicking] = useState<{ kind: LinkKind; anchor: DOMRect } | null>(null);
  const [more, setMore] = useState(false);
  const narrow = useMedia(NARROW);
  const chosen = new Set(ids);
  const lessons = data.lessons.filter((l) => chosen.has(l.id));
  const starred = lessons.length > 0 && lessons.every((l) => l.important);
  const shareable = lessons.length > 0 && lessons.every((l) => l.visibility === 'shareable');
  const n = lessonsWord(ids.length);

  const pick = (kind: LinkKind, entity: Entity | string, on: boolean) => {
    const name = typeof entity === 'string' ? entity : 'title' in entity ? entity.title : entity.name;
    store.change(
      `“${name}” ${on ? 'on' : 'off'} ${n}`,
      (y) => {
        const made = typeof entity === 'string' ? ensureNamed(y, kind, [entity]) : { data: y, ids: [entity.id] };
        return tidyNames(y, setLink(made.data, ids, kind, made.ids[0], on));
      },
      { toast: on ? `“${name}” on ${n}.` : `“${name}” taken off ${n}.` },
    );
  };
  const copy = (what: 'text' | 'cells') => {
    setMore(false);
    const cells = what === 'cells' ? copyBlock(data, { rows: ids, columns: COLUMNS.map((c) => c.id) }, true) : null;
    const done = cells ? copyText(cells.text, cells.html) : copyText(lessonsToText(data, ids));
    store.toast(done ? `${n} copied as ${what}.` : 'Copying is not possible here.');
  };

  return (
    <div className="cp-selbar" role="toolbar" aria-label="Selected lessons">
      <span className="cp-selbar-count">{n}</span>
      {(['themes', 'sources', 'references'] as const).map((kind) => (
        <button key={kind} type="button" onClick={(e) => setPicking({ kind, anchor: e.currentTarget.getBoundingClientRect() })}>
          {KIND_WORDS[kind].title}
        </button>
      ))}
      <button
        type="button"
        aria-label={starred ? 'Remove star' : 'Star'}
        title={starred ? 'Remove star' : 'Star'}
        onClick={() => store.change(starred ? `Star off ${n}` : `Star ${n}`, (y) => setImportant(y, ids, !starred), { toast: starred ? `Star removed from ${n}.` : `${n} starred.` })}
      >
        {starred ? <StarFilledIcon size={16} /> : <StarOutlineIcon size={16} />}
      </button>
      <button type="button" aria-haspopup="menu" aria-expanded={more} onClick={() => setMore((v) => !v)}>
        More
      </button>
      <button type="button" className="cp-selbar-close" onClick={onClear} aria-label="Clear the selection">
        <CloseIcon size={14} />
      </button>
      {picking && (
        <Picker
          kind={picking.kind}
          data={data}
          lessons={lessons}
          anchor={picking.anchor}
          onToggle={(entity, on) => pick(picking.kind, entity, on)}
          onClose={() => setPicking(null)}
        />
      )}
      {more && (
        <MoreMenu
          narrow={narrow}
          onClose={() => setMore(false)}
          onDate={(text) => {
            const date = text.trim() ? readDate(text, data.year, true) : undefined;
            if (date === null) {
              store.toast(`“${text}” is not a date.`);
              return;
            }
            store.change(`Date of ${n}`, (y) => setField(y, ids, 'date', date), { toast: date ? `Date set on ${n}.` : `Date removed from ${n}.` });
            setMore(false);
          }}
          items={[
            {
              label: 'Edit as text',
              run: () => {
                setMore(false);
                onEditAsText(ids);
              },
            },
            { label: 'Copy as text', run: () => copy('text') },
            { label: 'Copy as cells', run: () => copy('cells') },
            {
              label: 'Number in this order',
              run: () => {
                setMore(false);
                store.change(`Number ${n}`, (y) => numberIn(y, ids), { toast: `${n} numbered in this order.` });
              },
            },
            {
              label: shareable ? 'Not shareable any more' : 'Mark as shareable',
              run: () => {
                setMore(false);
                store.change(`Sharing of ${n}`, (y) => setVisibility(y, ids, shareable ? 'private' : 'shareable'), { toast: shareable ? `${n} no longer shareable.` : `${n} marked as shareable.` });
              },
            },
            {
              label: `Delete ${n}`,
              danger: true,
              run: () => {
                setMore(false);
                onClear();
                store.change(`Delete ${n}`, (y) => tidyNames(y, removeLessons(y, ids)), { toast: `${n} deleted.` });
              },
            },
          ]}
        />
      )}
    </div>
  );
}

/** The chosen lessons share out the numbers they have, in the order shown. */
function numberIn(year: CommonplaceYear, ids: UUID[]): CommonplaceYear {
  const chosen = new Set(ids);
  if (year.lessons.every((l) => chosen.has(l.id))) return renumber(year, ids);
  const slots = year.lessons.filter((l) => chosen.has(l.id)).map((l) => l.number);
  const at = new Date().toISOString();
  const byId = new Map(year.lessons.map((l) => [l.id, l]));
  let k = 0;
  const lessons = year.lessons.map((l) => {
    if (!chosen.has(l.id)) return l;
    const next = byId.get(ids[k])!;
    const number = slots[k];
    k += 1;
    return next.number === number ? next : { ...next, number, updatedAt: at };
  });
  return lessons.every((l, i) => l === year.lessons[i]) ? year : { ...year, lessons };
}

function MoreMenu({ narrow, items, onDate, onClose }: { narrow: boolean; items: Array<{ label: string; run: () => void; danger?: boolean }>; onDate: (text: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState('');
  useDismiss(ref, onClose);
  return (
    <div ref={ref} className={`cp-menu cp-selbar-menu ${narrow ? 'cp-menu-wide' : ''}`} role="menu">
      <form
        className="cp-menu-date"
        onSubmit={(e) => {
          e.preventDefault();
          onDate(date);
        }}
      >
        <input className="cp-input" value={date} placeholder="Date, such as 12 Mar" aria-label="Date" enterKeyHint="done" onChange={(e) => setDate(e.target.value)} />
        <button type="submit" className="cp-btn cp-btn-ghost">
          {date.trim() ? 'Set' : 'Clear'}
        </button>
      </form>
      {items.map((i) => (
        <button key={i.label} type="button" role="menuitem" className={i.danger ? 'danger' : ''} onClick={i.run}>
          {i.label}
        </button>
      ))}
    </div>
  );
}
