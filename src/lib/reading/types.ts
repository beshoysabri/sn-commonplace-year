import type { ISODate } from '../../types/commonplace';

/** A line of the text, and where it stands in it. */
export interface Line {
  s: string;
  n: number;
}

export interface Work {
  title: string;
  author?: string;
  year?: number;
}

/** The parts of a lesson a text can speak about. */
export type Field =
  | 'title'
  | 'important'
  | 'body'
  | 'who'
  | 'from'
  | 'themes'
  | 'date'
  | 'reflection'
  | 'original'
  | 'links'
  | 'shareable';

/** One lesson as it was read. A field that the text doesn't mention is missing. */
export interface ReadLesson {
  /** As written: "24#07", "7" for "#7". Not there for "1." or a bullet. */
  number?: string;
  title?: string;
  important?: boolean;
  /** Empty for "24#07" with only a theme or a name: that lesson, and only these fields. */
  body: string;
  /** Names for the lesson as a whole… */
  who?: string[];
  /** …or one list for each quote. */
  whoByQuote?: string[][];
  /** People of the lesson who belong to none of its quotes. */
  also?: string[];
  from?: Work[];
  themes?: string[];
  date?: ISODate;
  reflection?: string;
  original?: string;
  language?: string;
  links?: string[];
  shareable?: boolean;
  /** Labels that stand there without a value: "Themes:". */
  emptied: Field[];
  /** Fields that were filled by a guess, not by a mark in the text. */
  guessed: Field[];
  /** What to look at before trusting this reading, in words. */
  checks: string[];
  /**
   * What stood there and has no place in a lesson, as lines for the page:
   * "Not kept: p. 28", "Date: 31 Apr". Written there, they are read as the
   * same checks again, so that rewriting a page loses nothing.
   */
  unused?: string[];
  /** First and last line in the text. */
  lines: [number, number];
}

export type Split =
  | 'numbers'
  | 'list'
  | 'rules'
  | 'bullets'
  | 'paragraphs'
  | 'lines'
  | 'one'
  | 'cells'
  | 'app';

export interface Reading {
  /** From a first line such as "2024|CODE" or "Lessons 2017". */
  year?: number;
  theme?: string;
  lessons: ReadLesson[];
  /** Lines that ended up in no lesson. */
  leftOut: Line[];
  /** How the text was divided: by numbers when any lesson was, else the way that made the most lessons. */
  split: Split;
  /** All the ways, in the order of the page: it may hold several kinds of lists. */
  splits: Split[];
}

export interface ReadOptions {
  /** The note's year, for dates written without one. */
  year: number;
  /** Divide the text this way instead of finding out. */
  split?: Split;
  /** Whether a name (with its comma) is somebody the year already knows. */
  isKnown?: (name: string) => boolean;
  /** The same for a theme, and for the title of a book. */
  isTheme?: (name: string) => boolean;
  isWork?: (title: string) => boolean;
  /** The text of the lesson that has this number in the book: where it ends, a lesson of the page ends too. */
  textOf?: (number: string) => string | undefined;
}
