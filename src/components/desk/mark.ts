/**
 * What is marked in the Table. A cell is known by its lesson and its column,
 * never by the place it stands in: lessons arrive, go, get another number and
 * are sorted while he works, and the mark has to stay on the one he chose.
 */
import type { ColumnId } from '../../lib/table';
import type { UUID } from '../../types/commonplace';

export interface Place {
  /** A lesson. The empty last row has the id of the lesson that will be written in it. */
  row: UUID;
  column: ColumnId;
}

export interface Mark {
  /** The cell the keys go to. */
  at: Place;
  /** The corner a range was begun in. */
  from?: Place;
  /** What is marked, as it was drawn: a lesson that is sorted in between later does not join in. */
  rows: UUID[];
  columns: ColumnId[];
}

/** The table as it is shown: its rows with the empty last one, and its columns. */
export interface Sheet {
  rows: UUID[];
  columns: ColumnId[];
}

export const samePlace = (a: Place, b: Place) => a.row === b.row && a.column === b.column;

export const oneCell = (at: Place): Mark => ({ at, rows: [at.row], columns: [at.column] });

export const isRange = (mark: Mark) => mark.rows.length > 1 || mark.columns.length > 1;

/** Draws the range out to another cell, from the corner it was begun in. */
export function stretch(mark: Mark, to: Place, sheet: Sheet): Mark {
  const from = mark.from ?? mark.at;
  return { at: to, from, rows: between(sheet.rows, from.row, to.row), columns: between(sheet.columns, from.column, to.column) };
}

function between<T>(all: T[], a: T, b: T): T[] {
  const [i, j] = [all.indexOf(a), all.indexOf(b)];
  return i < 0 || j < 0 ? [b] : all.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/** The cell so many rows down and columns to the right, or the last one there is. */
export function away(from: Place, down: number, right: number, { rows, columns }: Sheet): Place {
  const step = <T,>(all: T[], now: T, by: number) => all[Math.max(0, Math.min(all.length - 1, all.indexOf(now) + by))];
  return { row: step(rows, from.row, down), column: step(columns, from.column, right) };
}

/**
 * The mark as the table stands now. Its cell is gone when the lesson or the
 * column is; what a range has lost, it has lost.
 */
export function holding(mark: Mark, { rows, columns }: Sheet): Mark | null {
  const there = (p: Place) => rows.includes(p.row) && columns.includes(p.column);
  if (!there(mark.at)) return null;
  const left = { rows: mark.rows.filter((r) => rows.includes(r)), columns: mark.columns.filter((c) => columns.includes(c)) };
  const fromThere = !mark.from || there(mark.from);
  if (fromThere && left.rows.length === mark.rows.length && left.columns.length === mark.columns.length) return mark;
  return { at: mark.at, ...(mark.from && fromThere ? { from: mark.from } : {}), ...left };
}
