import { useId, useMemo, useState } from 'react';
import { findHits, replaceHits } from '../../lib/replace';
import type { YearStore } from '../../lib/store';
import type { CommonplaceYear, Lesson } from '../../types/commonplace';
import { Modal } from '../shared/Modal';
import { lessonsWord } from './kinds';

interface ReplaceProps {
  store: YearStore;
  data: CommonplaceYear;
  /** The lessons on screen: a search or a filter narrows it. */
  lessons: Lesson[];
  find: string;
  onClose: () => void;
}

const LIMIT = 200;

export function Replace({ store, data, lessons, find: start, onClose }: ReplaceProps) {
  const [find, setFind] = useState(start);
  const [put, setPut] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  const options = useMemo(() => ({ find, put, matchCase, wholeWord }), [find, put, matchCase, wholeWord]);
  const hits = useMemo(() => findHits(data, lessons, options), [data, lessons, options]);
  const ticked = hits.filter((h) => !h.blocked && !off.has(h.key));
  const places = `${ticked.length} place${ticked.length === 1 ? '' : 's'}`;
  // Found, but the new words stand there already.
  const done = hits.length === 0 && !!put && findHits(data, lessons, { ...options, put: '' }).length > 0;
  const form = useId();

  const run = () => {
    if (ticked.length === 0) return;
    store.change(`Replace “${find}”`, (y) => replaceHits(y, ticked, options), { toast: `“${find}” replaced in ${places}.` });
    onClose();
  };

  return (
    <Modal
      title={lessons.length === data.lessons.length ? 'Replace' : lessons.length === 1 ? 'Replace in the lesson shown' : `Replace in the ${lessonsWord(lessons.length)} shown`}
      size="md"
      onClose={onClose}
      footer={
        // It stands outside the form and belongs to it: Enter in a field presses it.
        <button type="submit" form={form} className="cp-btn cp-btn-primary" disabled={ticked.length === 0}>
          {ticked.length === 0 ? 'Replace' : `Replace in ${places}`}
        </button>
      }
    >
      <form
        id={form}
        className="cp-lesson-form"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <div className="cp-replace-fields">
          <label className="cp-form-field">
            <span className="cp-form-label">Find</span>
            <input className="cp-input" value={find} dir="auto" autoFocus onChange={(e) => { setFind(e.target.value); setOff(new Set()); }} />
          </label>
          <label className="cp-form-field">
            <span className="cp-form-label">Put in its place</span>
            <input className="cp-input" value={put} dir="auto" onChange={(e) => setPut(e.target.value)} />
          </label>
        </div>
        <div className="cp-replace-options">
          <label className="cp-tick-line">
            <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> <span>Whole words</span>
          </label>
          <label className="cp-tick-line">
            <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> <span>Capitals as typed</span>
          </label>
        </div>
        {find.trim() && hits.length === 0 && <p className="cp-form-hint">{done ? `“${put}” stands there already.` : 'Not found.'}</p>}
        <ul className="cp-replace-hits">
          {hits.slice(0, LIMIT).map((h) => (
            <li key={h.key}>
              <label className="cp-tick-line">
                <input
                  type="checkbox"
                  checked={!h.blocked && !off.has(h.key)}
                  disabled={!!h.blocked}
                  onChange={(e) => {
                    const next = new Set(off);
                    if (e.target.checked) next.delete(h.key);
                    else next.add(h.key);
                    setOff(next);
                  }}
                />
                <span>
                  <span className="cp-replace-where">{h.label}{h.times > 1 ? `, ${h.times} times` : ''}</span>
                  <span className="cp-replace-words" dir="auto">
                    {h.before}
                    <del>{h.found}</del>
                    {put && <ins>{put}</ins>}
                    {h.after}
                  </span>
                  {(h.blocked ?? h.note) && <span className="cp-replace-where">{h.blocked ?? h.note}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {hits.length > LIMIT && <p className="cp-form-hint">Showing the first {LIMIT} of {hits.length} places. All ticked ones are replaced.</p>}
      </form>
    </Modal>
  );
}
