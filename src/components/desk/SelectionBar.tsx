import { useImperativeHandle, useRef, useState } from 'react';
import { copyText, useHeight, useMedia, useMenu, NARROW } from '../../lib/hooks';
import { CloseIcon, StarFilledIcon, StarOutlineIcon } from '../../lib/icons';
import { lessonsToText } from '../../lib/lesson-text';
import { removeLessons, renumber, setField, setImportant, setVisibility, tidyNames, type LinkKind } from '../../lib/ops';
import { readDate } from '../../lib/reading/text';
import type { YearStore } from '../../lib/store';
import { COLUMNS, copyBlock } from '../../lib/table';
import type { CommonplaceYear, UUID } from '../../types/commonplace';
import { KIND_WORDS, lessonsWord, link } from './kinds';
import { Picker, type PickerHandle } from './Picker';

interface SelectionBarProps {
  ref?: React.Ref<HTMLDivElement>;
  store: YearStore;
  data: CommonplaceYear;
  /** In the order they are shown. */
  ids: UUID[];
  onClear: () => void;
  /** The keys go back to the table; false when it does not want them. */
  onBack: () => boolean;
  onEditAsText: (ids: UUID[]) => void;
}

/** What can be done with several lessons at once. */
export function SelectionBar({ ref, store, data, ids, onClear, onBack, onEditAsText }: SelectionBarProps) {
  const [picking, setPicking] = useState<LinkKind | null>(null);
  const [more, setMore] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => bar.current!);
  // The message at the bottom stands above it.
  useHeight(bar, '--cp-bar');
  /** The button the names were opened with: they stand beside it, and it gets the keys back. */
  const opener = useRef<HTMLButtonElement | null>(null);
  const picker = useRef<PickerHandle>(null);
  const narrow = useMedia(NARROW);
  const chosen = new Set(ids);
  const lessons = data.lessons.filter((l) => chosen.has(l.id));
  const starred = lessons.length > 0 && lessons.every((l) => l.important);
  const shareable = lessons.length > 0 && lessons.every((l) => l.visibility === 'shareable');
  const n = lessonsWord(ids.length);

  const copy = (what: 'text' | 'cells') => {
    setMore(false);
    const cells = what === 'cells' ? copyBlock(data, { rows: ids, columns: COLUMNS.map((c) => c.id) }, true) : null;
    const done = cells ? copyText(cells.text, cells.html) : copyText(lessonsToText(data, ids));
    store.toast(done ? `${n} copied as ${what}.` : 'Copying is not possible here.');
  };

  return (
    <div
      ref={bar}
      className="cp-selbar"
      role="toolbar"
      aria-label="Selected lessons"
      onKeyDown={(e) => {
        if (picking || more || (e.key !== 'F6' && e.key !== 'Escape')) return;
        if (!onBack()) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <span className="cp-selbar-count">{n}</span>
      {(['themes', 'sources', 'references'] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={picking === kind}
          onClick={(e) => {
            opener.current = e.currentTarget;
            if (picking === kind) picker.current?.leave();
            else setPicking(kind);
          }}
        >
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
          ref={picker}
          key={picking}
          kind={picking}
          data={data}
          lessons={lessons}
          anchor={() => opener.current?.getBoundingClientRect() ?? null}
          onPick={(names, on) => link(store, picking, ids, names, on)}
          onClose={() => {
            setPicking(null);
            if (!onBack()) opener.current?.focus({ preventScroll: true });
          }}
        />
      )}
      {more && (
        <MoreMenu
          narrow={narrow}
          onClose={() => setMore(false)}
          onBack={onBack}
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

interface MoreMenuProps {
  narrow: boolean;
  items: Array<{ label: string; run: () => void; danger?: boolean }>;
  onDate: (text: string) => void;
  onClose: () => void;
  onBack: () => boolean;
}

function MoreMenu({ narrow, items, onDate, onClose, onBack }: MoreMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState('');
  useMenu(ref, onClose, onBack);
  return (
    <div ref={ref} className={`cp-menu cp-selbar-menu ${narrow ? 'cp-menu-wide' : ''}`} role="menu" aria-label="More" data-takes-keys="">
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
