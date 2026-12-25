import type { ISODate } from '../../types/commonplace';
import type { OwnNumber } from './numbers';

/** A line of the text, and where it stands in it. */
export interface Line {
  s: string;
  n: number;
  /** Lines below it that were put together in this one. */
  with?: Line[];
  /** What was made of it is a guess, in words. */
  check?: string;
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
  /**
   * What stood above several lessons and not in this one: a heading, labels on
   * top. It is in the fields above as well.
   */
  inherited?: Pick<ReadLesson, 'who' | 'from' | 'themes' | 'date'>;
  /** Labels that stand there without a value: "Themes:". */
  emptied: Field[];
  /** Fields that were filled by a guess, not by a mark in the text. */
  guessed: Field[];
  /**
   * What to look at before trusting this reading, in words. What stood there
   * and has no place in a lesson is named here: "Not kept: p. 28", "“31 Apr”
   * is not a date".
   */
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
  /** Headings and labels on top that say something about lessons below them, and the lines on which those begin. */
  above?: Array<{ line: Line; by: number[] }>;
  /** How the text was divided: by numbers when any lesson was, else the way that made the most lessons. */
  split: Split;
  /** All the ways, in the order of the page: it may hold several kinds of lists. */
  splits?: Split[];
}

/** What a lesson says in the book. */
export interface InBook extends Pick<ReadLesson, 'body' | 'reflection' | 'original' | 'date'> {
  /** Its people, themes and books. */
  names?: string[];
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
  /** Finds a number that is written the way this year writes its own: "26-1", "Lesson 1". */
  ownNumber?: OwnNumber;
  /** Beginnings of numbers such as "26." and "2024-" that the rest of the page has shown to be some. */
  dashed?: ReadonlySet<string>;
  /**
   * What the lesson of this number says in the book. Paragraphs that stand
   * there stay in it, whatever they look like, and behind the last one the
   * lesson on the page ends too.
   */
  inBook?: (number: string) => InBook | undefined;
}
