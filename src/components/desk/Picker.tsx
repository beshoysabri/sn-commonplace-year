import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, PlusIcon } from '../../lib/icons';
import { useDismiss, useEvent, useMedia, NARROW } from '../../lib/hooks';
import { entityName, linkedIds, type Entity, type LinkKind } from '../../lib/ops';
import { byUse, KIND_WORDS, namesTyped, sayNames } from './kinds';
import { fold, textKey } from '../../lib/similar';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';

interface PickerProps {
  kind: LinkKind;
  data: CommonplaceYear;
  /** The lessons it changes; it shows what all, some or none of them have. */
  lessons: Lesson[];
  /** Where it belongs on a wide screen; asked again whenever something moves. */
  anchor: () => DOMRect | null;
  /** Typing that opened it. */
  query?: string;
  onPick: (names: Array<Entity | string>, on: boolean) => void;
  /** `next` is where the keyboard wants to go on. */
  onClose: (next?: 'down' | 'right') => void;
}

/** One line of the list, and the names it stands for. */
interface Option {
  key: string;
  label: string;
  names: Array<Entity | string>;
  /** On how many of the lessons it is; none for a name that is still to be made. */
  on?: number;
}

const MOST = 320;

/**
 * Names to tick. What is typed is taken as it is typed, unless it begins one
 * name that is there; the line that Enter takes is always the marked one.
 * Going away takes it too, like every other cell; only Escape does not.
 */
export function Picker({ kind, data, lessons, anchor, query = '', onPick, onClose }: PickerProps) {
  const [text, setText] = useState(query);
  /** The line he went to with the arrow keys. */
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const narrow = useMedia(NARROW);
  const touch = useMedia('(pointer: coarse)');
  const id = useId();
  const words = KIND_WORDS[kind];

  const have = useMemo(() => {
    const counts = new Map<UUID, number>();
    for (const l of lessons) for (const x of linkedIds(l, kind)) counts.set(x, (counts.get(x) ?? 0) + 1);
    return counts;
  }, [lessons, kind]);
  // The names and their order are those of the moment it opened: nothing jumps while he ticks,
  // and a name that goes with its last lesson can be ticked again.
  const [first] = useState(() =>
    byUse(data, kind)
      .map((x) => x.entity)
      .sort((a, b) => Number(have.has(b.id)) - Number(have.has(a.id))),
  );
  const names = useMemo(() => {
    const now = new Map((data[kind] as Entity[]).map((e) => [e.id, e]));
    const known = new Set(first.map((e) => e.id));
    const byName = new Map([...now.values()].map((e) => [textKey(entityName(e)), e]));
    const made = [...now.values()].filter((e) => !known.has(e.id));
    return [...made.filter((e) => !first.some((f) => textKey(entityName(f)) === textKey(entityName(e)))), ...first.map((e) => now.get(e.id) ?? byName.get(textKey(entityName(e))) ?? entityName(e))];
  }, [data, kind, first]);

  const typed = useMemo(() => (text.trim() ? namesTyped(data, kind, text) : []), [data, kind, text]);
  const options = useMemo<Option[]>(() => {
    const line = (n: Entity | string): Option => {
      const label = typeof n === 'string' ? n : entityName(n);
      return { key: typeof n === 'string' ? `gone ${n}` : n.id, label, names: [n], on: typeof n === 'string' ? 0 : (have.get(n.id) ?? 0) };
    };
    if (typed.length === 0) return names.map(line);
    if (typed.length > 1) {
      return [{ key: 'all', label: `Add ${sayNames(typed.map((n) => (typeof n === 'string' ? n : entityName(n))))}`, names: typed }];
    }
    const [meant] = typed;
    const q = fold(text.trim());
    const like = names.map(line).filter((o) => fold(o.label).includes(q) && o.names[0] !== meant);
    const begins = (o: Option) => (fold(o.label).split(/\s+/).some((w) => w.startsWith(q)) ? 0 : 1);
    like.sort((a, b) => begins(a) - begins(b));
    const asNew: Option = { key: 'new', label: `New ${words.one}: ${typeof meant === 'string' ? meant : text.trim()}`, names: [typeof meant === 'string' ? meant : text.trim()] };
    if (typeof meant === 'string') return [asNew, ...like];
    return textKey(entityName(meant)) === textKey(text) ? [line(meant), ...like] : [line(meant), ...like, asNew];
  }, [names, typed, have, text, words.one]);
  /** What Enter takes: the line he went to, or what he typed. */
  const current = at !== null ? Math.min(at, options.length - 1) : typed.length > 0 ? 0 : -1;

  const type = (value: string) => {
    // One more: a comma takes the theme before it and waits for the next, `;` a person or a book.
    const m = (kind === 'themes' ? /^(.*\S)\s*[,،]\s*$/ : /^(.*\S)\s*[;؛]\s*$/).exec(value);
    const closed = (value.match(/"/g) ?? []).length % 2 === 0;
    if (m && closed) onPick(namesTyped(data, kind, m[1]), true);
    setText(m && closed ? '' : value);
    setAt(null);
  };
  const take = () => {
    if (current >= 0) onPick(options[current].names, true);
    setText('');
    setAt(null);
  };
  /** Going away: what stands in the field is meant. */
  const leave = useEvent(() => {
    if (typed.length > 0) onPick(typed, true);
    onClose();
  });
  useDismiss(box, (by) => (by === 'press' ? leave() : onClose()));

  useLayoutEffect(() => {
    // On a touch screen the names are tapped; the keyboard comes up for him who taps the field.
    if (!touch || query) input.current?.focus({ preventScroll: true });
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // A tablet with a keyboard: the first letter goes to the field, wherever the focus is.
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      e.stopPropagation();
      input.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  // Beside what it belongs to, also when that is scrolled: under it if there is room, else above.
  const where = useEvent(anchor);
  const place = useCallback(() => {
    const el = box.current;
    const to = where();
    if (!el || narrow || !to) return;
    el.style.maxHeight = `${MOST}px`;
    const below = window.innerHeight - to.bottom - 12;
    const above = to.top - 12;
    const under = below >= el.offsetHeight || below >= above;
    const top = Math.max(8, Math.min(to.bottom + 4, window.innerHeight - 168));
    el.style.top = under ? `${top}px` : 'auto';
    el.style.bottom = under ? 'auto' : `${Math.max(8, Math.min(window.innerHeight - to.top + 4, window.innerHeight - 168))}px`;
    el.style.maxHeight = `${Math.max(160, Math.min(MOST, under ? window.innerHeight - top - 8 : above))}px`;
    el.style.left = `${Math.max(8, Math.min(to.left, window.innerWidth - el.offsetWidth - 8))}px`;
  }, [where, narrow]);
  useLayoutEffect(place, [place, options.length]);
  useEffect(() => {
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [place]);
  useEffect(() => {
    if (at !== null) list.current?.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length > 0) setAt((current + (e.key === 'ArrowDown' ? 1 : current < 0 ? 0 : -1) + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      take();
      if (e.key === 'Tab') onClose('right');
      else if (!touch) onClose('down');
    } else if (e.key === ' ' && !text && at !== null) {
      // Ticks the line he went to, and takes the tick away again.
      e.preventDefault();
      onPick(options[current].names, options[current].on !== lessons.length);
    }
  };

  const sheet = (
    <div
      ref={box}
      className={`cp-picker ${narrow ? 'cp-picker-sheet' : ''}`}
      role="dialog"
      aria-label={words.title}
      data-takes-keys=""
      onPointerDown={(e) => e.stopPropagation()}
    >
      {narrow && (
        <div className="cp-picker-head">
          <span className="cp-picker-title">{words.title}</span>
          <button type="button" className="cp-btn cp-btn-ghost" onClick={leave}>
            Done
          </button>
        </div>
      )}
      <input
        ref={input}
        className="cp-picker-input"
        value={text}
        placeholder={words.add}
        aria-label={words.add}
        aria-controls={id}
        aria-activedescendant={current >= 0 ? `${id}-${current}` : undefined}
        enterKeyHint="done"
        dir="auto"
        onChange={(e) => type(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div ref={list} id={id} className="cp-picker-list" role="listbox" aria-multiselectable="true" aria-label={words.title}>
        {options.map((o, i) => {
          const all = lessons.length > 0 && o.on === lessons.length;
          const marked = i === current && (!touch || typed.length > 0) ? 'at' : '';
          return (
            <button
              key={o.key}
              id={`${id}-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={!!o.on}
              className={`cp-picker-option ${o.on === undefined ? 'cp-picker-new' : ''} ${marked}`}
              onPointerDown={(ev) => ev.preventDefault()}
              onClick={() => {
                onPick(o.names, !all);
                if (o.on === undefined) setText('');
              }}
            >
              <span className="cp-picker-tick">{o.on === undefined ? <PlusIcon size={12} /> : all ? <CheckIcon size={12} /> : o.on > 0 ? '–' : ''}</span>
              <span className="cp-picker-name" dir="auto">
                {o.label}
              </span>
              {lessons.length > 1 && !!o.on && (
                <span className="cp-picker-count">
                  on {o.on} of {lessons.length}
                </span>
              )}
            </button>
          );
        })}
        {options.length === 0 && <p className="cp-picker-empty">Type a name to add the first one.</p>}
      </div>
    </div>
  );
  const placeIn = document.querySelector('.app') ?? document.body;
  return createPortal(narrow ? <div className="cp-picker-shade">{sheet}</div> : sheet, placeIn);
}
