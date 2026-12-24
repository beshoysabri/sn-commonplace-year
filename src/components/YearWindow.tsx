import { mergeFields, sameContent } from '../lib/identity';
import { western } from '../lib/reading/text';
import type { YearStore } from '../lib/store';
import { DEFAULT_SETTINGS, type CommonplaceSettings, type CommonplaceYear } from '../types/commonplace';
import { clip } from './shared/clip';
import { Field, LateField, TextArea } from './shared/fields';
import { Modal } from './shared/Modal';
import { useLive } from './shared/useLive';

/** What the window shows, side by side, so that each field is written and taken over by itself. */
type Cover = Pick<CommonplaceYear, 'year' | 'theme' | 'summary'> & Omit<CommonplaceSettings, 'defaultView'>;

const coverOf = ({ year, theme, summary, settings }: CommonplaceYear): Cover => ({
  year,
  theme,
  summary,
  numberFormat: settings.numberFormat,
  paperMode: settings.paperMode,
  showNumbersInBookView: settings.showNumbersInBookView,
  autoNumber: settings.autoNumber,
});

function putCover(y: CommonplaceYear, was: Cover, form: Cover): CommonplaceYear {
  const now = coverOf(y);
  const { year, theme, summary, numberFormat, ...settings } = mergeFields(was, form, now);
  const next: Cover = { year, theme: theme?.trim() || undefined, summary: summary?.trimEnd() || undefined, numberFormat: numberFormat.trim() || DEFAULT_SETTINGS.numberFormat, ...settings };
  if (sameContent(next, now)) return y;
  return { ...y, year: next.year, theme: next.theme, summary: next.summary, settings: { ...y.settings, ...settings, numberFormat: next.numberFormat } };
}

/** The year itself: its number, its theme, the letter, and how it is shown. It saves by itself. */
export function YearWindow({ store, data, locked, onClose }: { store: YearStore; data: CommonplaceYear; locked: boolean; onClose: () => void }) {
  const { form, set, undo } = useLive<Cover>({ store, data, locked, read: coverOf, start: coverOf(data), put: putCover, label: () => 'Edit the year' });

  const tick = (key: 'showNumbersInBookView' | 'autoNumber' | 'paperMode', label: string) => (
    <label className="cp-form-radio">
      <input type="checkbox" checked={form[key]} disabled={locked} onChange={(e) => set({ ...form, [key]: e.target.checked }, true)} />
      <span>{label}</span>
    </label>
  );

  return (
    <Modal live undo={undo} title="Edit year" size="md" onClose={onClose}>
      <div className="cp-lesson-form">
        <div className="cp-form-row-inline cp-form-row-year">
          <LateField
            label="Year"
            value={String(form.year)}
            locked={locked}
            inputMode="numeric"
            onCommit={(text) => {
              const year = /^\d{1,4}$/.test(western(text)) ? Number(western(text)) : 0;
              if (year > 0) set({ ...form, year }, true);
              else if (text) store.toast(`“${clip(text, 30)}” is not a year.`);
              return year > 0;
            }}
          />
          <Field label="Theme of the year">
            <input className="cp-input" value={form.theme ?? ''} readOnly={locked} dir="auto" placeholder="CODE, PATH, SURRENDER…" maxLength={40} onChange={(e) => set({ ...form, theme: e.target.value })} />
          </Field>
        </div>
        <Field label="Letter to your future self">
          <TextArea className="cp-textarea-serif" value={form.summary ?? ''} readOnly={locked} rows={6} placeholder="What you want to remember about this year." onChange={(e) => set({ ...form, summary: e.target.value })} />
        </Field>
        <fieldset className="cp-form-field">
          <legend className="cp-form-label">In the book</legend>
          {tick('showNumbersInBookView', 'Show the numbers of the lessons')}
          {tick('paperMode', 'Paper mode, a warm page to read on')}
        </fieldset>
        <fieldset className="cp-form-field">
          <legend className="cp-form-label">New lessons</legend>
          {tick('autoNumber', 'Get the next number automatically')}
        </fieldset>
        <Field label="Number format" hint="YY or YYYY stands for the year, N for the number, NNN for 001. YY#N makes 23#1.">
          <input className="cp-input" value={form.numberFormat} readOnly={locked} placeholder="YY#N" onChange={(e) => set({ ...form, numberFormat: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
