import { useState } from 'react';
import { entityName, type Entity } from '../../lib/ops';

/** Two entries for one person, theme or book: this one goes into the other. */
export function MergeInto({ others, onMerge }: { others: Entity[]; onMerge: (into: Entity) => void }) {
  const [open, setOpen] = useState(false);
  const [into, setInto] = useState('');
  if (others.length === 0) return null;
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
      <select className="cp-input" value={into} aria-label="Merge into" autoFocus onChange={(e) => setInto(e.target.value)}>
        <option value="">Choose the one that stays</option>
        {[...others]
          .sort((a, b) => entityName(a).localeCompare(entityName(b)))
          .map((o) => (
            <option key={o.id} value={o.id}>
              {entityName(o)}
            </option>
          ))}
      </select>
      <button type="button" className="cp-btn cp-btn-ghost" disabled={!chosen} onClick={() => chosen && onMerge(chosen)}>
        Merge
      </button>
    </div>
  );
}
