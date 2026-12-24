import { useState, type ReactNode } from 'react';
import type { CommonplaceYear } from '../types/commonplace';
import { Modal } from './shared/Modal';
import { saveText } from '../lib/download';
import { csvText, exportCsv } from '../lib/export-csv';
import { exportMarkdown, markdownText } from '../lib/export-md';
import type { PdfExportOptions } from '../lib/export-pdf';
import { bookTitle, DEFAULT_WORDPRESS_OPTIONS, toWordPress, type WordPressOptions } from '../lib/export-wordpress';
import { copyText } from '../lib/hooks';
import { scopeSuffix, type Scope } from '../lib/scope';

// Heavy-deps (jsPDF, xlsx) lazy-loaded on demand to keep the main bundle lean.
// See vite's "chunks larger than 500 kB" warning.
const DEFAULT_PDF_OPTIONS: PdfExportOptions = {
  scope: 'all',
  includeReflections: true,
  includeSummary: true,
  includeIndexes: true,
  paperSize: 'a5',
};

type Format = 'pdf' | 'wordpress' | 'md-readable' | 'md-canonical' | 'csv' | 'xlsx';

const FORMATS: ReadonlyArray<{ value: Format; label: string; hint: string }> = [
  { value: 'pdf', label: 'PDF', hint: 'Typeset book of your year' },
  { value: 'wordpress', label: 'WordPress', hint: 'Blocks to paste into a page or a post' },
  { value: 'md-readable', label: 'Markdown (readable)', hint: 'Blog-friendly, no metadata tags' },
  { value: 'md-canonical', label: 'Markdown (canonical)', hint: 'Round-trips the commonplace format' },
  { value: 'csv', label: 'CSV', hint: 'One row per lesson' },
  { value: 'xlsx', label: 'Excel (.xlsx)', hint: 'Multi-sheet workbook' },
];

interface ExportDialogProps {
  data: CommonplaceYear;
  /** The phone app has nowhere to put a file: there, text is copied instead. */
  canSave?: boolean;
  onClose: () => void;
}

export function ExportDialog({ data, canSave = true, onClose }: ExportDialogProps) {
  const [format, setFormat] = useState<Format>(canSave ? 'pdf' : 'wordpress');
  const [scope, setScope] = useState<Scope>('all');
  const [pdfOpts, setPdfOpts] = useState<PdfExportOptions>(DEFAULT_PDF_OPTIONS);
  const [wpOpts, setWpOpts] = useState<Omit<WordPressOptions, 'scope'>>(DEFAULT_WORDPRESS_OPTIONS);
  const [last, setLast] = useState<{ about: 'text' | 'title'; done: boolean; choice: string } | null>(null);
  /** The letter of the year is to himself: it goes along with a file for others only when he says so. */
  const [letter, setLetter] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const shareable = data.lessons.filter((l) => l.visibility === 'shareable').length;
  const asFile = format === 'pdf' || format === 'xlsx';
  const includeSummary = letter ?? scope !== 'shareable';
  // “Copied” is true until something else is chosen.
  const choice = JSON.stringify([format, scope, wpOpts, includeSummary]);
  const said = last?.choice === choice ? last : null;

  const text = (): string => {
    switch (format) {
      case 'wordpress':
        return toWordPress(data, { ...wpOpts, scope, includeSummary });
      case 'csv':
        return csvText(data, { scope });
      default:
        return markdownText(data, { scope, variant: format === 'md-canonical' ? 'canonical' : 'readable' });
    }
  };
  const copy = (about: 'text' | 'title', what: string) => setLast({ about, done: copyText(what), choice });

  const save = async () => {
    setProblem(false);
    setBusy(true);
    try {
      await make();
      onClose();
    } catch {
      setProblem(true);
      setBusy(false);
    }
  };
  const make = async () => {
    switch (format) {
      case 'wordpress':
        // Plain text on purpose: opened, copied and pasted, it is still blocks.
        saveText(`\uFEFF${text()}`, `commonplace-${data.year}${scopeSuffix(scope)}-wordpress.txt`, 'text/plain;charset=utf-8');
        break;
      case 'md-canonical':
        exportMarkdown(data, { scope, variant: 'canonical' });
        break;
      case 'md-readable':
        exportMarkdown(data, { scope, variant: 'readable' });
        break;
      case 'csv':
        exportCsv(data, { scope });
        break;
      case 'xlsx': {
        const mod = await import('../lib/export-xlsx');
        mod.exportXlsx(data, { scope });
        break;
      }
      case 'pdf': {
        const mod = await import('../lib/export-pdf');
        await mod.exportPdf(data, {
          ...pdfOpts,
          includeSummary,
          scope: scope === 'all' ? pdfOpts.scope : scope,
        });
        break;
      }
    }
  };

  const footer = (
    <div className="cp-modal-footer-actions">
      <div className="cp-modal-footer-spacer" />
      <button type="button" className="cp-btn cp-btn-ghost" onClick={onClose}>
        {said ? 'Done' : 'Cancel'}
      </button>
      {(canSave || asFile) && (
        <button type="button" className={`cp-btn ${asFile ? 'cp-btn-primary' : 'cp-btn-ghost'}`} disabled={!canSave || busy} onClick={() => void save()}>
          {busy ? (format === 'pdf' ? 'Making the PDF…' : 'Making the file…') : asFile ? 'Export' : 'Save file'}
        </button>
      )}
      {!asFile && (
        <button type="button" className="cp-btn cp-btn-primary" onClick={() => copy('text', text())}>
          {said?.about === 'text' && said.done ? 'Copied' : 'Copy'}
        </button>
      )}
    </div>
  );

  return (
    <Modal title="Export" size="md" onClose={onClose} footer={footer}>
      <div className="cp-lesson-form">
        <fieldset className="cp-form-field">
          <legend className="cp-form-label">Format</legend>
          <div className="cp-format-grid">
            {FORMATS.map((f) => (
              <FormatRadio
                key={f.value}
                {...f}
                current={format}
                onChange={setFormat}
              />
            ))}
          </div>
        </fieldset>
        {!canSave && asFile && (
          <p className="cp-form-note" role="note">
            Files can’t be saved from here. Open this note in Standard Notes on a computer or in the browser for this one, or copy one of the text formats.
          </p>
        )}

        <fieldset className="cp-form-field">
          <legend className="cp-form-label">Scope</legend>
          <Choice name="scope" on={scope === 'all'} onPick={() => setScope('all')}>
            All lessons
          </Choice>
          <Choice name="scope" on={scope === 'important'} onPick={() => setScope('important')}>
            Important only (your canon)
          </Choice>
          <Choice name="scope" on={scope === 'shareable'} disabled={shareable === 0} onPick={() => setScope('shareable')}>
            {shareable > 0
              ? `Shareable only (${shareable}), without your notes on people, books and themes`
              : 'Shareable only (none is marked yet: in a lesson, or for several on the Desk)'}
          </Choice>
        </fieldset>

        {format === 'wordpress' && (
          <fieldset className="cp-form-field cp-pdf-options">
            <legend className="cp-form-label">On the page</legend>
            <Tick on={includeSummary} onTick={setLetter}>
              Your letter for the year at the top
            </Tick>
            <Tick on={wpOpts.includeReflections} onTick={(includeReflections) => setWpOpts((o) => ({ ...o, includeReflections }))}>
              Reflections
            </Tick>
            <Tick on={wpOpts.includeDetails} onTick={(includeDetails) => setWpOpts((o) => ({ ...o, includeDetails }))}>
              Number, date and themes under each lesson
            </Tick>
            <Tick on={wpOpts.byTheme} onTick={(byTheme) => setWpOpts((o) => ({ ...o, byTheme }))}>
              Grouped by theme, with headings
            </Tick>
            <p className="cp-form-note">
              Press Copy. In WordPress, open a page or a post, tap where the text begins, and paste: the blocks build themselves. The title goes in by itself:{' '}
              <strong dir="auto">{bookTitle(data)}</strong>{' '}
              <button type="button" className="cp-link" onClick={() => copy('title', bookTitle(data))}>
                {said?.about === 'title' && said.done ? 'Title copied' : 'Copy title'}
              </button>
            </p>
          </fieldset>
        )}
        {said && !said.done && (
          <p className="cp-form-note" role="alert">
            Copying is not possible here.{canSave ? ' Save the file instead.' : ''}
          </p>
        )}

        {problem && (
          <p className="cp-form-note" role="alert">
            The file could not be made. If this device is offline, try again when it is back; the text formats work without a connection.
          </p>
        )}

        {format === 'pdf' && canSave && (
          <fieldset className="cp-form-field cp-pdf-options">
            <legend className="cp-form-label">PDF options</legend>
            <Tick on={pdfOpts.includeReflections} onTick={(includeReflections) => setPdfOpts((p) => ({ ...p, includeReflections }))}>
              Include reflections
            </Tick>
            <Tick on={includeSummary} onTick={setLetter}>
              Include foreword / summary
            </Tick>
            <Tick on={pdfOpts.includeIndexes} onTick={(includeIndexes) => setPdfOpts((p) => ({ ...p, includeIndexes }))}>
              Include indexes (people, themes, bibliography)
            </Tick>
            <div className="cp-form-row-inline">
              <label className="cp-form-field">
                <span className="cp-form-label">Paper size</span>
                <select
                  className="cp-input"
                  value={pdfOpts.paperSize}
                  onChange={(e) =>
                    setPdfOpts((p) => ({
                      ...p,
                      paperSize: e.target.value as 'a5' | 'letter',
                    }))
                  }
                >
                  <option value="a5">A5</option>
                  <option value="letter">US Letter</option>
                </select>
              </label>
              <label className="cp-form-field cp-form-field-wide">
                <span className="cp-form-label">Dedication (optional)</span>
                <input
                  type="text"
                  className="cp-input"
                  dir="auto"
                  value={pdfOpts.dedication ?? ''}
                  onChange={(e) =>
                    setPdfOpts((p) => ({
                      ...p,
                      dedication: e.target.value || undefined,
                    }))
                  }
                  placeholder="For my future self."
                />
              </label>
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

function Tick({ on, onTick, children }: { on: boolean; onTick: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="cp-form-radio">
      <input type="checkbox" checked={on} onChange={(e) => onTick(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

function Choice({ name, on, disabled, onPick, children }: { name: string; on: boolean; disabled?: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <label className="cp-form-radio">
      <input type="radio" name={name} checked={on} disabled={disabled} onChange={onPick} />
      <span>{children}</span>
    </label>
  );
}

function FormatRadio({
  value,
  current,
  onChange,
  label,
  hint,
}: {
  value: Format;
  current: Format;
  onChange: (f: Format) => void;
  label: string;
  hint: string;
}) {
  const active = current === value;
  return (
    <label
      className={`cp-format-option ${active ? 'active' : ''}`}
      onClick={() => onChange(value)}
    >
      <input
        type="radio"
        name="format"
        value={value}
        checked={active}
        onChange={() => onChange(value)}
      />
      <div className="cp-format-option-body">
        <span className="cp-format-option-label">{label}</span>
        <span className="cp-format-option-hint">{hint}</span>
      </div>
    </label>
  );
}
