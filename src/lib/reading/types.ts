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
  /** How the text was divided. */
  split: Split;
}

export interface ReadOptions {
  /** The note's year, for dates written without one. */
  year: number;
  /** Divide the text this way instead of finding out. */
  split?: Split;
  /** Whether a name (with its comma) is somebody the year already knows. */
  isKnown?: (name: string) => boolean;
}
