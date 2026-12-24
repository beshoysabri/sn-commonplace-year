import { useLayoutEffect, useRef, useState } from 'react';
import { insertText, useGrow, whenLeft } from '../../lib/hooks';
import { COLUMNS, type ColumnId } from '../../lib/table';
import { PROSE } from './typing';

/** Where to go after a cell is written; 'all' writes it into every marked cell. */
export type To = 'down' | 'right' | 'left' | 'all';

/** What the table does for its field; the same object for the life of the table. */
export interface FieldActions {
  /** A key while nothing is open: it walks through the table. */
  walk: (e: React.KeyboardEvent) => void;
  copy: (e: React.ClipboardEvent) => void;
  paste: (e: React.ClipboardEvent) => void;
  type: (text: string) => void;
  /** Writes what is typed and goes on. */
  commit: (to: To) => void;
  /** The focus went somewhere else: writes what is typed. */
  leave: () => void;
  putBack: () => void;
}

interface FieldProps {
  column: ColumnId;
  /** What a screen reader says: the column, the lesson and what stands in the cell. */
  name: string;
  /** What stands in the cell. */
  text: string;
  /** Open for writing. */
  open: boolean;
  /** What he typed since; null as long as he only looks at it. */
  typed: string | null;
  /** Names are picked from a list, not written into the cell. */
  picks: boolean;
  locked: boolean;
  actions: FieldActions;
}

/** What the field holds before he types. A passage waits with a space behind it; anything else is typed anew. */
const waiting = (column: ColumnId, text: string) => (PROSE.has(column) && text ? `${text}${/\s$/.test(text) ? '' : ' '}` : '');

/**
 * The field of the marked cell. As long as nothing is typed it can't be seen,
 * and its keys walk through the table; with the first letter it opens where it
 * is. So accents, Arabic and the half words of a phone's keyboard land in it
 * from the first stroke on, and a screen reader hears each cell he comes to.
 */
export function Field({ column, name, text, open, typed, picks, locked, actions }: FieldProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** A word still being composed, in a cell whose names are picked. */
  const [word, setWord] = useState<string | null>(null);
  const shown = open ? (typed ?? text) : (word ?? waiting(column, text));
  useGrow(ref, shown, open);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => {
    if (open) ref.current!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [open]);

  return (
    <div className={`cp-cell-box ${open ? 'open' : word !== null ? 'word' : ''}`}>
      <textarea
        ref={ref}
        rows={1}
        className={open ? `cp-cell-editor cp-cell-editor-${column}` : 'cp-table-catcher'}
        value={shown}
        readOnly={locked}
        dir="auto"
        enterKeyHint={PROSE.has(column) ? 'enter' : 'done'}
        aria-label={open ? COLUMNS.find((c) => c.id === column)!.label : name}
        onChange={(e) => (picks && word !== null ? setWord(e.target.value) : actions.type(e.target.value))}
        onCompositionStart={() => picks && !open && setWord('')}
        onCompositionEnd={(e) => {
          if (word === null) return;
          setWord(null);
          if (e.currentTarget.value.trim()) actions.type(e.currentTarget.value);
        }}
        onCopy={open ? undefined : actions.copy}
        onCut={open ? undefined : actions.copy}
        onPaste={actions.paste}
        onBlur={(e) => open && whenLeft(e, actions.leave)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (open) write(e, column, actions);
          else actions.walk(e);
        }}
      />
    </div>
  );
}

/** The keys of an open field. */
function write(e: React.KeyboardEvent<HTMLTextAreaElement>, column: ColumnId, actions: FieldActions) {
  e.stopPropagation();
  const act = (run: () => void) => {
    e.preventDefault();
    run();
  };
  if (e.key === 'Escape') act(actions.putBack);
  else if (e.key === 'Tab') act(() => actions.commit(e.shiftKey ? 'left' : 'right'));
  else if (e.key !== 'Enter') return;
  else if (e.ctrlKey || e.metaKey) act(() => actions.commit('all'));
  else if (e.altKey) act(() => insertText(e.currentTarget, '\n'));
  // A phone keyboard has no other Enter: there it is a line break in a passage.
  else if (!e.shiftKey && !(PROSE.has(column) && window.matchMedia?.('(pointer: coarse)').matches)) act(() => actions.commit('down'));
}
