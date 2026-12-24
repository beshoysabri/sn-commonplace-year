import { useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { useMedia, useText } from '../../lib/hooks';
import type { Rating } from '../../types/commonplace';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A label, and below it what it is for. */
export function Field({ label, hint, className = '', children }: FieldProps) {
  return (
    <label className={`cp-form-field ${className}`}>
      <span className="cp-form-label">{label}</span>
      {children}
      {hint && <span className="cp-form-hint">{hint}</span>}
    </label>
  );
}

interface TextAreaProps extends Omit<ComponentProps<'textarea'>, 'value' | 'ref'> {
  value: string;
  area?: RefObject<HTMLTextAreaElement | null>;
}

/** A text area in which a letter costs the same however long the Book behind the window is: see `useText`. */
export function TextArea({ value, area, className = '', ...rest }: TextAreaProps) {
  const own = useRef<HTMLTextAreaElement>(null);
  useText(area ?? own, value);
  return <textarea ref={area ?? own} className={`cp-textarea ${className}`} dir="auto" {...rest} />;
}

/** What the window shows was deleted meanwhile, on another device or with Undo. */
export function Gone({ what, locked }: { what: string; locked: boolean }) {
  return (
    <p className="cp-form-note" role="status">
      {what} is no longer in the book.{locked ? '' : ' Write something here, and it is back.'}
    </p>
  );
}

interface LateFieldProps extends Pick<FieldProps, 'label' | 'className'> {
  value: string;
  locked: boolean;
  placeholder?: string;
  inputMode?: 'numeric';
  /** What to say while the text can't be taken. */
  wrong?: (text: string) => string | null;
  /** False when it was not taken: then the field shows again what holds. */
  onCommit: (text: string) => boolean;
}

/** Written when the field is left, or on Enter: half a date, a year or a number is none. */
export function LateField({ label, className, value, locked, placeholder, inputMode, wrong, onCommit }: LateFieldProps) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  const touch = useMedia('(pointer: coarse)');
  const commit = () => {
    if (text.trim() !== value && !onCommit(text.trim())) setText(value);
  };
  return (
    <Field label={label} className={className} hint={text.trim() !== value ? wrong?.(text.trim()) : null}>
      <input
        className="cp-input"
        value={text}
        readOnly={locked}
        placeholder={placeholder}
        inputMode={inputMode}
        dir="auto"
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
          // On a phone, Enter also puts the keyboard away.
          if (touch) e.currentTarget.blur();
          else commit();
        }}
      />
    </Field>
  );
}

const FIVE: Rating[] = [1, 2, 3, 4, 5];

/** One to five; pressing the last one again takes them away. */
export function Rate({ label, value, locked, onChange }: { label: string; value?: Rating; locked: boolean; onChange: (value: Rating | undefined) => void }) {
  return (
    <div className="cp-form-field" role="group" aria-label={label}>
      <span className="cp-form-label">{label}</span>
      <div className="cp-reverence-row">
        {FIVE.map((n) => (
          <button
            key={n}
            type="button"
            className={`cp-reverence-star ${(value ?? 0) >= n ? 'on' : ''}`}
            disabled={locked}
            aria-pressed={value === n}
            aria-label={`${n} of 5`}
            onClick={() => onChange(value === n ? undefined : n)}
          >
            {(value ?? 0) >= n ? '★' : '☆'}
          </button>
        ))}
      </div>
    </div>
  );
}
