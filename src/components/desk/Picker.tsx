import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, PlusIcon } from '../../lib/icons';
import { useDismiss, useMedia, NARROW } from '../../lib/hooks';
import { entityName, linkedIds, type Entity, type LinkKind } from '../../lib/ops';
import { byUse, KIND_WORDS } from './kinds';
import { fold, textKey } from '../../lib/similar';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';

interface PickerProps {
  kind: LinkKind;
  data: CommonplaceYear;
  /** The lessons it changes; it shows what all, some or none of them have. */
  lessons: Lesson[];
  /** Where it opens on a wide screen. */
  anchor: DOMRect;
  /** Typing that opened it. */
  query?: string;
  onToggle: (entity: Entity | string, on: boolean) => void;
  /** `next` is where the keyboard wants to go on. */
  onClose: (next?: 'down' | 'right') => void;
}

/** Names to tick: type to filter, Enter takes, a new name is made on the way. */
export function Picker({ kind, data, lessons, anchor, query = '', onToggle, onClose }: PickerProps) {
  const [text, setText] = useState(query);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const narrow = useMedia(NARROW);
  const touch = useMedia('(pointer: coarse)');
  useDismiss(box, () => onClose());

  const have = useMemo(() => {
    const counts = new Map<UUID, number>();
    for (const l of lessons) for (const id of linkedIds(l, kind)) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }, [lessons, kind]);
  // The order is that of the moment it opened, so nothing jumps while ticking.
  const [order] = useState(() =>
    byUse(data, kind)
      .map((x) => x.entity.id)
      .sort((a, b) => Number(have.has(b)) - Number(have.has(a))),
  );
  const words = KIND_WORDS[kind];
  const q = fold(text.trim());
  const options = useMemo(() => {
    const rank = new Map(order.map((id, i) => [id, i]));
    return (data[kind] as Entity[])
      .filter((e) => !q || fold(entityName(e)).includes(q))
      .sort((a, b) => {
        const starts = (e: Entity) => (q && fold(entityName(e)).split(/\s+/).some((w) => w.startsWith(q)) ? 0 : 1);
        return starts(a) - starts(b) || (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1);
      });
  }, [data, kind, order, q]);
  const isNew = !!q && !(data[kind] as Entity[]).some((e) => textKey(entityName(e)) === textKey(text));
  const count = options.length + (isNew ? 1 : 0);
  const current = Math.min(at, Math.max(0, count - 1));

  const take = (index: number) => {
    const option = options[index];
    // Typing a name asks for it; only a click on a ticked one takes it away.
    if (option) onToggle(option, true);
    else if (isNew) onToggle(text.trim(), true);
    setText('');
    setAt(0);
  };

  useLayoutEffect(() => {
    if (!touch) input.current?.focus({ preventScroll: true });
  }, [touch]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || narrow) return;
    const height = el.offsetHeight;
    const below = window.innerHeight - anchor.bottom - 8;
    const top = below >= Math.min(height, 240) || below > anchor.top ? anchor.bottom + 4 : Math.max(8, anchor.top - height - 4);
    el.style.top = `${top}px`;
    el.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.maxHeight = `${Math.max(160, Math.min(320, window.innerHeight - top - 8))}px`;
  }, [anchor, narrow, count]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((current + (e.key === 'ArrowDown' ? 1 : count - 1)) % Math.max(1, count));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      if (text.trim()) take(current);
      if (e.key === 'Tab') onClose('right');
      else if (!touch) onClose('down');
    } else if (/^[;؛,،]$/.test(e.key) && text.trim() && (kind === 'themes' || /[;؛]/.test(e.key))) {
      // One more: takes this one and waits for the next.
      e.preventDefault();
      take(current);
    }
  };

  const sheet = (
    <div
      ref={box}
      className={`cp-picker ${narrow ? 'cp-picker-sheet' : ''}`}
      role="dialog"
      aria-label={words.title}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {narrow && (
        <div className="cp-picker-head">
          <span className="cp-picker-title">{words.title}</span>
          <button type="button" className="cp-btn cp-btn-ghost" onClick={() => onClose()}>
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
        enterKeyHint="done"
        dir="auto"
        onChange={(e) => {
          setText(e.target.value);
          setAt(0);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="cp-picker-list" role="listbox" aria-multiselectable="true" aria-label={words.title}>
        {options.map((e, i) => {
          const n = have.get(e.id) ?? 0;
          const all = n === lessons.length;
          return (
            <button
              key={e.id}
              type="button"
              role="option"
              aria-selected={n > 0}
              className={`cp-picker-option ${i === current && !touch ? 'at' : ''}`}
              onPointerDown={(ev) => ev.preventDefault()}
              onClick={() => onToggle(e, !all)}
            >
              <span className="cp-picker-tick">{all ? <CheckIcon size={12} /> : n > 0 ? '–' : ''}</span>
              <span className="cp-picker-name" dir="auto">
                {entityName(e)}
              </span>
              {lessons.length > 1 && n > 0 && (
                <span className="cp-picker-count">
                  on {n} of {lessons.length}
                </span>
              )}
            </button>
          );
        })}
        {isNew && (
          <button
            type="button"
            className={`cp-picker-option cp-picker-new ${options.length === current && !touch ? 'at' : ''}`}
            onPointerDown={(ev) => ev.preventDefault()}
            onClick={() => take(options.length)}
          >
            <span className="cp-picker-tick">
              <PlusIcon size={12} />
            </span>
            <span className="cp-picker-name" dir="auto">
              New {words.one}: {text.trim()}
            </span>
          </button>
        )}
        {count === 0 && <p className="cp-picker-empty">Type a name to add the first one.</p>}
      </div>
    </div>
  );
  const place = document.querySelector('.app') ?? document.body;
  return createPortal(narrow ? <div className="cp-picker-shade">{sheet}</div> : sheet, place);
}
