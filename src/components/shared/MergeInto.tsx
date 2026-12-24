import { useState } from 'react';

interface MergeIntoProps<T> {
  others: T[];
  nameOf: (x: T) => string;
  /** Another entry already has the name that is being typed. */
  twin: T | null;
  onMerge: (into: T) => void;
}

/** Two entries for one person, theme or book: this one goes into the other. */
export function MergeInto<T extends { id: string }>({ others, nameOf, twin, onMerge }: MergeIntoProps<T>) {
  const [open, setOpen] = useState(false);
  const [into, setInto] = useState('');
  if (others.length === 0) return null;
  if (twin) {
    return (
      <p className="cp-form-note">
        There is already an entry called {nameOf(twin)}.{' '}
        <button type="button" className="cp-link" onClick={() => onMerge(twin)}>
          Merge this one into it
        </button>
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" className="cp-link cp-merge-open" onClick={() => setOpen(true)}>
        Merge into another…
      </button>
    );
  }
  const chosen = others.find((o) => o.id === into);
  return (
    <div className="cp-merge">
      <select className="cp-input" value={into} aria-label="Merge into" onChange={(e) => setInto(e.target.value)}>
        <option value="">Choose the one that stays</option>
        {[...others]
          .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
          .map((o) => (
            <option key={o.id} value={o.id}>
              {nameOf(o)}
            </option>
          ))}
      </select>
      <button type="button" className="cp-btn cp-btn-ghost" disabled={!chosen} onClick={() => chosen && onMerge(chosen)}>
        Merge
      </button>
    </div>
  );
}
