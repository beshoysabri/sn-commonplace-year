interface PlainNoteProps {
  text: string;
  locked: boolean;
  /** Its text onto the page, to become lessons. */
  onTurn: () => void;
  /** A new book; the text waits on the page. */
  onStart: () => void;
}

/** A note that isn't a commonplace year. Nothing here changes it before he chooses. */
export function PlainNote({ text, locked, onTurn, onStart }: PlainNoteProps) {
  return (
    <div className="cp-plain">
      <h2 className="cp-plain-title">This note is plain text, not a book yet</h2>
      <div className="cp-plain-actions">
        <button type="button" className="cp-btn cp-btn-primary" onClick={onTurn} disabled={locked}>
          Turn the text into lessons
        </button>
        <button type="button" className="cp-btn cp-btn-ghost" onClick={onStart} disabled={locked}>
          Start an empty book
        </button>
      </div>
      <p className="cp-plain-line">
        {locked ? 'The note is locked, so it can only be read here.' : 'In an empty book the text waits on the Write page, so nothing is lost.'}
      </p>
      <pre className="cp-plain-text" dir="auto">
        {text}
      </pre>
      <p className="cp-plain-line">Here by mistake? Nothing has changed. Pick another type in the note’s menu.</p>
    </div>
  );
}
