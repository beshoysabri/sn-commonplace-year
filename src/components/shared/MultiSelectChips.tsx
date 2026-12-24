import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { asFill } from '../../lib/colors';
import { CloseIcon, PlusIcon } from '../../lib/icons';
import { useEvent, useMedia } from '../../lib/hooks';
import { fold, textKey } from '../../lib/similar';

export interface MultiSelectOption {
  id: string;
  label: string;
  hint?: string;
  color?: string;
}

interface MultiSelectChipsProps {
  /** What the field is called, for those who don't see its label. */
  label: string;
  options: MultiSelectOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  /**
   * Makes an option of a name that isn't there yet, and returns its id.
   * Without it only what is there can be chosen.
   */
  onCreate?: (name: string) => string;
  /** The signs that divide several names typed at once: commas for themes, `;` or `/` for people and books. */
  divide?: RegExp;
  placeholder?: string;
  disabled?: boolean;
}

const ROOM = 260;

/**
 * Names as chips, and a field that finds or makes more. What is typed is taken
 * as typed, unless it is one of the names or begins just one of them; a name
 * of the list is taken by a tap, or with the arrows and Enter.
 */
export function MultiSelectChips({ label, options, selectedIds, onChange, onCreate, divide, placeholder = 'Add…', disabled = false }: MultiSelectChipsProps) {
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  /** The name the arrows are on; -1 for none. */
  const [at, setAt] = useState(-1);
  const field = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const touch = useMedia('(pointer: coarse)');

  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const selected = selectedIds.map((id) => byId.get(id)).filter((o): o is MultiSelectOption => !!o);
  const q = fold(input.trim());
  const found = useMemo(() => {
    const free = options.filter((o) => !selectedIds.includes(o.id));
    if (!q) return free.slice(0, 10);
    const begins = (o: MultiSelectOption) => (fold(o.label).split(/\s+/).some((w) => w.startsWith(q)) ? 0 : 1);
    return free
      .filter((o) => fold(o.label).includes(q))
      .sort((a, b) => begins(a) - begins(b))
      .slice(0, 12);
  }, [options, selectedIds, q]);
  /** The one with this name, however it is spelled. A name that is only a picture is just itself. */
  const same = (typed: string) => {
    const name = typed.trim();
    const key = textKey(name);
    return options.find((o) => o.label === name) ?? (key ? options.find((o) => textKey(o.label) === key) : undefined);
  };
  const isNew = !!onCreate && q.length > 0 && !same(input);
  const count = found.length + (isNew ? 1 : 0);
  const shown = open && !disabled && count > 0;

  const close = () => {
    setOpen(false);
    setAt(-1);
  };
  const add = (ids: Array<string | null>, left = '') => {
    const next = [...new Set([...selectedIds, ...ids.filter((id): id is string => !!id)])];
    if (next.length > selectedIds.length) onChange(next);
    setInput(left);
    setAt(-1);
    setOpen(!!left);
  };
  const remove = (id: string) => onChange(selectedIds.filter((x) => x !== id));

  /** The name that was meant, or a new one; null where none can be made. */
  const idOf = (typed: string): string | null => {
    const name = typed.trim();
    const known = same(name);
    if (known) return known.id;
    const starting = options.filter((o) => fold(o.label).startsWith(fold(name)));
    if (starting.length === 1) return starting[0].id;
    return onCreate?.(name) ?? null;
  };
  /** On Enter, and when the field is left: a phone's keyboard moves on without an Enter. Spoken words come all at once, signs between them too. */
  const commit = () => {
    const names = (divide && !same(input) ? input.split(divide) : [input]).filter((n) => n.trim());
    if (names.length > 0) add(names.map(idOf));
    else close();
  };
  /** Each name counts from the sign behind it; the last one is still being typed. */
  const type = (value: string, composing: boolean) => {
    const names = divide && !composing ? value.split(divide) : [value];
    const last = names.pop()!;
    const whole = names.filter((n) => n.trim());
    if (whole.length > 0) add(whole.map(idOf), last);
    else {
      setInput(names.length > 0 ? last : value);
      setAt(-1);
      setOpen(true);
    }
  };

  // Below the field, or above it where there is more room; never cut off by the window it is in.
  const place = useEvent(() => {
    const field = row.current?.getBoundingClientRect();
    const el = list.current;
    if (!field || !el) return;
    const below = window.innerHeight - field.bottom - 12;
    const above = field.top - 12;
    const up = below < Math.min(ROOM, el.scrollHeight) && above > below;
    Object.assign(el.style, {
      left: `${field.left}px`,
      width: `${field.width}px`,
      maxHeight: `${Math.min(ROOM, up ? above : below)}px`,
      top: up ? 'auto' : `${field.bottom + 4}px`,
      bottom: up ? `${window.innerHeight - field.top + 4}px` : 'auto',
    });
  });
  useLayoutEffect(() => {
    if (!shown) return;
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [shown, count, selected.length, place]);
  useLayoutEffect(() => {
    if (at >= 0) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (count === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setAt((now) => (now < 0 ? (step > 0 ? 0 : count - 1) : (now + step + count) % count));
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (shown && at >= 0) add([at < found.length ? found[at].id : onCreate!(input.trim())]);
      else if (input.trim() || !touch) commit();
      // “Done” once more on a phone: he wants the keyboard out of the way.
      else field.current?.blur();
    } else if (e.key === 'Escape' && shown) {
      // The list first, then the window.
      e.stopPropagation();
      close();
    } else if (e.key === 'Backspace' && !input && !e.repeat && selected.length > 0) {
      remove(selected[selected.length - 1].id);
    }
  };

  return (
    <div className="cp-mschips">
      <div ref={row} className="cp-mschips-input-row" onClick={() => field.current?.focus()}>
        {selected.map((o) => (
          <span key={o.id} className="cp-mschips-chip" style={o.color ? { borderColor: o.color, color: o.color } : undefined}>
            <span dir="auto">{o.label}</span>
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  remove(o.id);
                }}
                className="cp-mschips-remove"
                aria-label={`Remove ${o.label}`}
              >
                <CloseIcon size={10} />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            ref={field}
            className="cp-mschips-input"
            value={input}
            role="combobox"
            aria-label={label}
            aria-expanded={shown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown && at >= 0 ? `${listId}-${at}` : undefined}
            onChange={(e) => type(e.target.value, (e.nativeEvent as InputEvent).isComposing)}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => {
              commit();
              close();
            }}
            onKeyDown={onKeyDown}
            enterKeyHint="done"
            autoComplete="off"
            dir="auto"
            placeholder={selected.length === 0 ? placeholder : ''}
          />
        )}
      </div>
      {shown && (
        // Pressing here must not take the focus from the field, or the list is gone before the tap ends;
        // and Tab must not stop here, which a browser does for whatever scrolls.
        <div ref={list} id={listId} tabIndex={-1} className="cp-mschips-menu" role="listbox" aria-label={label} data-takes-keys="" onMouseDown={(e) => e.preventDefault()}>
          {found.map((o, i) => (
            <button key={o.id} id={`${listId}-${i}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} className={`cp-mschips-suggestion ${i === at ? 'at' : ''}`} onClick={() => add([o.id])}>
              {o.color && <span className="cp-mschips-dot" style={{ background: asFill(o.color) }} />}
              <span dir="auto">{o.label}</span>
              {o.hint && (
                <span className="cp-mschips-hint" dir="auto">
                  {o.hint}
                </span>
              )}
            </button>
          ))}
          {isNew && (
            <button id={`${listId}-${found.length}`} type="button" role="option" aria-selected={at === found.length} tabIndex={-1} className={`cp-mschips-create ${at === found.length ? 'at' : ''}`} onClick={() => add([onCreate!(input.trim())])}>
              <PlusIcon size={12} />
              <span dir="auto">New: {input.trim()}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
