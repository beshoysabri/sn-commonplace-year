import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, PlusIcon } from '../../lib/icons';
import { useDismiss, useEvent, useMedia, NARROW } from '../../lib/hooks';
import { entityName, linkedIds, type Entity, type LinkKind } from '../../lib/ops';
import { textKey } from '../../lib/similar';
import { byUse, KIND_WORDS, namesTyped, offers } from './kinds';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';

export interface PickerHandle {
  /** Closes it, as a press beside it does. */
  leave: () => void;
}

interface PickerProps {
  ref?: React.Ref<PickerHandle>;
  kind: LinkKind;
  data: CommonplaceYear;
  /** The lessons it changes; it shows what all, some or none of them have. */
  lessons: Lesson[];
  /** Where it belongs on a wide screen; asked again whenever something moves. */
  anchor: () => DOMRect | null;
  /** Typing that opened it. */
  query?: string;
  /** Where a finger goes on at once, instead of only closing it. */
  goesOn?: string;
  onPick: (names: Array<Entity | string>, on: boolean) => void;
  /** `next` is where the keyboard wants to go on. */
  onClose: (next?: 'down' | 'right') => void;
}

const MOST = 320;
/** What is written alike is one; a name of signs or pictures alone is only like itself. */
const keyOf = (e: Entity) => textKey(entityName(e)) || entityName(e);

/**
 * Names to tick. What is typed is taken as it is typed, unless it begins one
 * name that is there; the line that Enter takes is always the marked one.
 * Going away takes it too, like every other cell; only Escape does not.
 */
export function Picker({ ref, kind, data, lessons, anchor, query = '', goesOn, onPick, onClose }: PickerProps) {
  const [text, setText] = useState(query);
  /** The line he went to with the arrow keys. */
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** The name he found by typing and pressed: it stays in sight when the list is whole again. */
  const pressed = useRef<string | null>(null);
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
    const byName = new Map([...now.values()].map((e) => [keyOf(e), e]));
    const made = [...now.values()].filter((e) => !known.has(e.id));
    return [...made.filter((e) => !first.some((f) => keyOf(f) === keyOf(e))), ...first.map((e) => now.get(e.id) ?? byName.get(keyOf(e)) ?? entityName(e))];
  }, [data, kind, first]);

  const typed = useMemo(() => namesTyped(data, kind, text), [data, kind, text]);
  const options = useMemo(() => offers(data, kind, text, names), [data, kind, text, names]);
  /** What Enter takes: the line he went to, or what he typed. */
  const current = at !== null ? Math.min(at, options.length - 1) : typed.length > 0 ? 0 : -1;

  /** On how many of the lessons a name is. */
  const onHow = ([n]: Array<Entity | string>) => (typeof n === 'string' ? 0 : (have.get(n.id) ?? 0));

  const type = (value: string) => {
    // One more: a comma takes the theme before it and waits for the next, `;` a person or a book.
    const m = (kind === 'themes' ? /^(.*\S)\s*[,،]\s*$/ : /^(.*\S)\s*[;؛]\s*$/).exec(value);
    const closed = (value.match(/"/g) ?? []).length % 2 === 0;
    if (m && closed) onPick(namesTyped(data, kind, m[1]), true);
    // The space behind a comma begins no name.
    setText(m && closed ? '' : value.trimStart());
    setAt(null);
  };
  const take = () => {
    if (current >= 0) onPick(options[current].names, true);
    setText('');
    setAt(null);
  };
  /** Going away: what stands in the field is meant, or the line he went to with it. */
  const leave = useEvent(() => {
    if (typed.length > 0) onPick(options[current].names, true);
    onClose();
  });
  useDismiss(box, (by) => (by === 'press' ? leave() : onClose()), goesOn);
  useImperativeHandle(ref, () => ({ leave }), [leave]);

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
  useLayoutEffect(() => {
    if (text || !pressed.current) return;
    const i = options.findIndex((o) => o.key === pressed.current);
    pressed.current = null;
    list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  }, [text, options]);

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
      onPick(options[current].names, onHow(options[current].names) !== lessons.length);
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
          const several = o.names.length > 1;
          const n = several ? 0 : onHow(o.names);
          const all = lessons.length > 0 && n === lessons.length;
          const marked = i === current && (!touch || typed.length > 0) ? 'at' : '';
          return (
            <button
              key={o.key}
              id={`${id}-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={n > 0}
              className={`cp-picker-option ${o.fresh || several ? 'cp-picker-new' : ''} ${marked}`}
              onPointerDown={(ev) => ev.preventDefault()}
              onClick={() => {
                onPick(o.names, !all);
                // The letters were there to find it. Left standing, they would be a name of their own when he goes.
                if (text) pressed.current = o.key;
                setText('');
                setAt(null);
              }}
            >
              <span className="cp-picker-tick">{o.fresh || several ? <PlusIcon size={12} /> : all ? <CheckIcon size={12} /> : n > 0 ? '–' : ''}</span>
              <span className="cp-picker-name" dir="auto">
                {o.label}
              </span>
              {lessons.length > 1 && n > 0 && (
                <span className="cp-picker-count">
                  on {n} of {lessons.length}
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
