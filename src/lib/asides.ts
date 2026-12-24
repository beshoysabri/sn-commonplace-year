/**
 * Notes to himself on the page. A line behind `//` belongs to no lesson and
 * never goes into the book; under a lesson it is said on its card. Tidy writes
 * with it what found no place, so that nothing on the page is lost.
 */
import type { ReadLesson } from './reading';

const ASIDE = /^\s*\/\/(?:\s+|$)/;

export const isAside = (line: string) => ASIDE.test(line);
export const readAside = (line: string) => line.replace(ASIDE, '').trim();
export const writeAside = (text: string) => `// ${text.trim()}`;

/** What the reader could not use, in its own sentences: “31 Apr” is not a date. */
export const lostWords = (l: ReadLesson): string[] => l.checks.filter((c) => /^Not kept\b|“[^”]+”/.test(c));
