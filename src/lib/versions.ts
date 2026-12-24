/**
 * What the note has said since it was opened, and what a text that arrives
 * from another device was built on.
 *
 * Every open editor puts its own sign on what it saves, with the time, behind
 * the latest sign of each other editor whose words are in it:
 * `[seen:k3f9x.mjk2l9z0 x81zq.mjjz0a1b]`. So the store knows which of its
 * versions the other device had before it, and can tell "deleted there" from
 * "not there yet". A copy of version 0.1 carries the signs along unread, and so
 * does a note that is edited as plain text: they name what it started from.
 */
import type { CommonplaceYear, Draft } from '../types/commonplace';

/** One save: whose, and when. */
export interface Sign {
  by: string;
  at: number;
}

/** The latest save of each editor, the newest first: that is the text itself. */
export type Signs = readonly Sign[];

/** Older ones are let go: by then everyone has seen them. */
const MOST = 12;

export function readSigns(text = ''): Sign[] {
  const signs = [...text.matchAll(/([a-z0-9]+)\.([a-z0-9]+)/g)].map(([, by, at]) => ({ by, at: Number.parseInt(at, 36) }));
  return joinSigns(signs.filter((s) => Number.isSafeInteger(s.at)));
}

export const writeSigns = (signs: Signs): string => signs.map((s) => `${s.by}.${s.at.toString(36)}`).join(' ');

/** What is in either of two texts. */
export function joinSigns(...lists: Signs[]): Sign[] {
  const latest = new Map<string, Sign>();
  for (const s of lists.flat()) if (s.at > (latest.get(s.by)?.at ?? -1)) latest.set(s.by, s);
  return [...latest.values()].sort((a, b) => b.at - a.at || (a.by < b.by ? -1 : 1)).slice(0, MOST);
}

export const newEditor = (): string => Math.random().toString(36).slice(2, 7).padEnd(5, '0');

/** Signs a save. It is later than all it has seen, whatever the clocks say. */
export const sign = (by: string, seen: Signs, now = Date.now()): Sign[] =>
  joinSigns([{ by, at: Math.max(now, (seen[0]?.at ?? 0) + 1) }], seen);

/** Whether a text with these signs was written by someone who had seen that save. */
export function knows(signs: Signs, save: Sign | undefined): boolean {
  if (!save) return true;
  const theirs = signs.find((s) => s.by === save.by);
  if (theirs) return theirs.at >= save.at;
  return signs.length === MOST && save.at < signs[MOST - 1].at;
}

export interface Version {
  /** Stands for the text, which would be a lot to keep. */
  print: string;
  year: CommonplaceYear;
  draft: Draft | null;
  signs: Signs;
  /** Nobody signed it: version 0.1 wrote it, or a hand. The signs are those of the text it was made from. */
  unsigned?: boolean;
}

/** The same for the same text only. */
export function printOf(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${text.length}.${a >>> 0}.${b >>> 0}`;
}

const KEPT = 400;

/** One more. Of very many, every second older one goes. */
export function withVersion(list: Version[], v: Version): Version[] {
  const kept = list.length < KEPT ? list : list.filter((_, i) => i === 0 || i % 2 === 1 || i > KEPT / 2);
  return [...kept, v];
}

export const sameSign = (a: Sign | undefined, b: Sign | undefined): boolean => a?.by === b?.by && a?.at === b?.at;

/**
 * The last version that a text with these signs was built on; null when it is
 * older than all of them. An unsigned version is in a text only when that one
 * was made from the same: then the same old copy went on writing.
 */
export function baseOf(list: Version[], signs: Signs): Version | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const [last] = list[i].signs;
    if (list[i].unsigned ? sameSign(last, signs[0]) : knows(signs, last)) return list[i];
  }
  return null;
}
