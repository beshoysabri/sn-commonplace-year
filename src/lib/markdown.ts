import { v4 as uuid } from 'uuid';
import { CHOICES, readChoices, writeChoices } from './choices';
import { readDate } from './reading/dates';
import { normalizeBreaks } from './reading/text';
import type {
  CommonplaceYear,
  CommonplaceSettings,
  Draft,
  Lesson,
  Reference,
  Source,
  Theme,
  ViewMode,
  SourceKind,
  ReferenceKind,
  ReferenceStatus,
  Rating,
  UUID,
} from '../types/commonplace';
import {
  DEFAULT_SETTINGS,
  SOURCE_KINDS,
  REFERENCE_KINDS,
  REFERENCE_STATUSES,
  VIEW_MODES,
} from '../types/commonplace';

// =============================================================
// Parser / serializer for the commonplace-book markdown grammar.
// Grammar reference: SPEC.md §6.
//
// Contract: parseMarkdown(serializeMarkdown(x)) deep-equals x
// (modulo updatedAt, which is a timestamp the caller refreshes
// on save).
// =============================================================

/** What the note says in its second line. 0.1 wrote 1, and writes 1 whatever it has read. */
const NOTE_VERSION = 2;

const DEFAULT_SOURCE_COLOR = '#4C6B8A';
const DEFAULT_THEME_COLOR = '#6B8E23';

const SECTION_SEPARATOR = '---';

const BODY_INDENT = '    ';
const FIELD_INDENT = '  ';
/** Unfinished text is anything at all, dashed lines included: the bar tells its lines from the file's own. */
const DRAFT_INDENT = '  | ';

function nowIso(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------
// His words, and a copy of version 0.1 on another device.
//
// Such a copy writes the whole note anew when he only taps a star. It cuts
// the note at every line that is just `---`, starts an entry at every line
// that begins with `@lesson:` and the like, splits names at every comma, takes
// `[word:…]` for a detail, keeps one line of an original and drops what it
// does not know. So nothing of that may stand in his words as it is, and what
// 0.1 does not know rides on the one thing it copies without looking: the
// time of birth (`rider`). Every mark set here is taken off when reading.
// ---------------------------------------------------------------

/** A line that would be taken for one of the note's own. It gets a backslash in front. */
const OWN_LINE = /^\\*\s*(?:---\s*$|@(?:lesson|theme|source|reference):)/;
/** Stands, unseen, before a text that starts indented: 0.1 would pull it to the edge. */
const EDGE = '\u{200B}';

function writeText(text: string): string[] {
  const lines = normalizeBreaks(text).replace(/\s+$/, '').split('\n').map((l) => (OWN_LINE.test(l) ? `\\${l}` : l));
  const first = lines.findIndex((l) => l.trim());
  if (first >= 0 && /^\s/.test(lines[first])) lines[first] = EDGE + lines[first];
  return lines;
}

function readText(lines: string[]): string[] {
  return lines.map((l) => {
    if (l[0] === EDGE && /^\s/.test(l.slice(1))) return l.slice(1);
    return l[0] === '\\' && OWN_LINE.test(l.slice(1)) ? l.slice(1) : l;
  });
}

/** Several lines on one: a break is `\n`, a real backslash `\\`. */
const toOneLine = (text: string) => normalizeBreaks(text).replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
const fromOneLine = (line: string) => line.replace(/\\([\\n])/g, (_, c: string) => (c === 'n' ? '\n' : '\\'));

/** Names, titles and details are single-line fields. */
function oneLine(value: string): string {
  return normalizeBreaks(value).replace(/\s*\n+\s*/g, ' ').trim();
}

/** A sign that would end a field early is written by its number, as web pages do. */
const byNumber = (c: string) => `&#${c.charCodeAt(0)};`;
const signs = (s: string) => s.replace(/&#(38|44|91|93|8218);/g, (_, n: string) => String.fromCharCode(Number(n)));

const writeDetail = (s: string) => oneLine(s).replace(/&(?=#\d+;)|\]/g, byNumber);
/** The year's own theme stands in the head as it is; only a colour would make it one of the themes. */
const writeOwnTheme = (s: string) => oneLine(s).replace(/&(?=#\d+;)|\[(?=color:)/g, byNumber);
const writeTitle = (s: string) => oneLine(s).replace(/&(?=#\d+;)|\[(?=[a-zA-Z]+:)/g, byNumber);

/** The mark that looks like a comma and divides no list. */
const LOW_COMMA = '‚';
const afterWord = (all: string, at: number) => /\S/.test(all[at - 1] ?? '');

/** Names stand in lists too, so a comma in one is written as the mark that looks like it. */
function writeName(s: string): string {
  return writeTitle(s).replace(/[,‚]/g, (c, at: number, all: string) => {
    if (c === ',') return afterWord(all, at) ? LOW_COMMA : byNumber(c);
    return afterWord(all, at) ? byNumber(c) : c;
  });
}

const readName = (s: string) =>
  signs(s.replace(/‚/g, (c, at: number, all: string) => (afterWord(all, at) ? ',' : c)));

/** `2026-03-01T10:00:00.000Z [also:25#11]`: what 0.1 does not know, behind a time of birth. */
const rider = (key: string, value: string) =>
  value ? ` [${key}:${toOneLine(value).replace(/&(?=#\d+;)|\]/g, byNumber)}]` : '';

function readRiders(value: string): { time: string; riders: Record<string, string> } {
  const riders: Record<string, string> = {};
  const time = value.replace(/ \[([a-zA-Z]+):([^\]]*)\]/g, (_, key: string, text: string) => {
    riders[key] = fromOneLine(signs(text));
    return '';
  });
  return { time: time.trim(), riders };
}

// ---------------------------------------------------------------
// Entity header: `@source: Carl Jung [kind:person] [years:1875–1961]`.
// ---------------------------------------------------------------

function formatAttr(key: string, value: string | number | undefined | null): string {
  if (value === undefined || value === null || value === '') return '';
  return `[${key}:${writeDetail(String(value))}]`;
}

function joinAttrs(pairs: string[]): string {
  const parts = pairs.filter((p) => p.length > 0);
  return parts.length > 0 ? ' ' + parts.join(' ') : '';
}

const DETAILS = {
  theme: ['color'],
  source: ['kind', 'years', 'role', 'avatar', 'reverence', 'color'],
  reference: ['author', 'kind', 'year', 'url', 'cover', 'status', 'rating'],
  draft: ['since'],
};

/** The name as it is written, and the details behind it. Version 0.1 wrote “Letters [vol:2]” as it is: that is a name. */
function parseEntityHeader(line: string, entityKey: keyof typeof DETAILS): { identifier: string; attrs: Record<string, string> } {
  const attrs: Record<string, string> = {};
  const identifier = line.slice(entityKey.length + 2).replace(/\[([a-zA-Z]+):([^\]]*)\]/g, (all, key: string, value: string) => {
    if (!DETAILS[entityKey].includes(key)) return all;
    attrs[key] = signs(value.trim());
    return '';
  });
  return { identifier: identifier.trim(), attrs };
}

// ---------------------------------------------------------------
// Boolean & list coercions
// ---------------------------------------------------------------

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const v = value.trim().toLowerCase();
  if (v === 'yes' || v === 'true' || v === '1') return true;
  if (v === 'no' || v === 'false' || v === '0' || v === '') return false;
  return fallback;
}

function serializeBool(v: boolean): string {
  return v ? 'yes' : 'no';
}

/**
 * A list of names, divided at its commas. By hand, and in a note of version
 * 0.1, a name can hold a comma or stand in quotation marks all the same. It is
 * one name, as it stands, where the note declares it so; otherwise quotation
 * marks around it only hold it together. Names that the note declares one by
 * one are several, whatever they would make together.
 */
export function parseList(value: string | undefined, declared: ReadonlySet<string> = new Set()): string[] {
  const parts = (value ?? '').split(',');
  const known = (s: string) => declared.has(readName(s.trim()));
  const out: string[] = [];
  for (let from = 0; from < parts.length; ) {
    let to = parts.length;
    let name = '';
    for (; to > from; to--) {
      const some = parts.slice(from, to);
      const whole = some.join(',').trim();
      name = readName(whole);
      if (some.length > 1 && some.every(known)) continue;
      if (known(whole)) break;
      const quoted = /^"((?:[^"]|"")*)"$/.exec(whole);
      if (quoted) name = readName(quoted[1].replace(/""/g, '"').trim());
      if (quoted || some.length === 1) break;
    }
    out.push(name);
    from = to;
  }
  return out.filter((s) => s.length > 0);
}

export function formatList(names: string[]): string {
  return names.map(writeName).filter(Boolean).join(', ');
}

function parseRating(value: string | undefined): Rating | undefined {
  if (!value) return undefined;
  const n = Number.parseInt(value, 10);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return undefined;
}

function parseYear(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : undefined;
}

function isViewMode(v: string): v is ViewMode {
  return (VIEW_MODES as readonly string[]).includes(v);
}

function isSourceKind(v: string): v is SourceKind {
  return (SOURCE_KINDS as readonly string[]).includes(v);
}

function isReferenceKind(v: string): v is ReferenceKind {
  return (REFERENCE_KINDS as readonly string[]).includes(v);
}

function isReferenceStatus(v: string): v is ReferenceStatus {
  return (REFERENCE_STATUSES as readonly string[]).includes(v);
}

// ---------------------------------------------------------------
// Dividing the note. By its marks, not by counting its lines of dashes: one
// damaged line is then one damaged line, and not the whole year. A line that
// belongs to nothing is never dropped, it goes onto the Desk's page.
// ---------------------------------------------------------------

interface Note {
  lines: string[];
  /** Written by this version: what stands beyond the indentation is the text's own. */
  ours: boolean;
  /** Places of the lines that belong to nothing. */
  left: Set<number>;
  /** The year that dates without one belong to. */
  year: number;
}

type EntryKind = 'theme' | 'source' | 'reference' | 'lesson';

/** A theme, person, book or lesson: its mark at `at`, and its own lines up to `end`. */
interface Entry {
  kind: EntryKind;
  at: number;
  end: number;
}

/** In the first column. Inside an entry's own text the same words are indented, so they stay text. */
const MARK = /^(\s*)@(theme|source|reference|lesson):/;
const HEAD_LINE = /^\s*@([a-zA-Z][a-zA-Z0-9_]*):\s*(.*)$/;
const HEAD_KEYS = new Set([
  'commonplace', 'version', 'year', 'theme', 'numberFormat', 'defaultView', 'paperMode', 'showNumbersInBookView', 'autoNumber', 'createdAt', 'updatedAt', 'summary', 'draft', 'choices',
]);
/** What some apps make of a line of dashes. */
const BAR = /^(?:—+|–+|[-*_=]{3,}|(?:[-*_] ){2,}[-*_])\s*$/;

function divide({ lines, left }: Note): { head: number[]; entries: Entry[] } {
  const head: number[] = [];
  const entries: Entry[] = [];
  let part: 'head' | 'entry' | 'between' = 'head';
  let hasTheme = false;
  const endsPart = (i: number) => {
    if (lines[i].trimEnd() === SECTION_SEPARATOR) return true;
    if (!BAR.test(lines[i])) return false;
    const next = lines.slice(i + 1).find((l) => l.trim());
    return next === undefined || MARK.test(next) || BAR.test(next);
  };
  lines.forEach((line, i) => {
    if (endsPart(i)) {
      part = 'between';
      return;
    }
    const mark = MARK.exec(line);
    // The year's own theme stands in the head, once, and has no colour.
    const own = part === 'head' && mark?.[2] === 'theme' && !hasTheme && !/\[color:/.test(line);
    if (own) hasTheme = true;
    else if (mark && (mark[1] === '' || part === 'between')) {
      part = 'entry';
      entries.push({ kind: mark[2] as EntryKind, at: i, end: i + 1 });
      return;
    }
    if (part === 'between' && HEAD_KEYS.has(HEAD_LINE.exec(line)?.[1] ?? '')) part = 'head';
    if (part === 'head') head.push(i);
    else if (part === 'entry') entries[entries.length - 1].end = i + 1;
    else if (line.trim()) left.add(i);
  });
  return { head, entries };
}

/** The lines that belong to nothing, those that stood together together. */
function leftText({ lines, left }: Note): string {
  let last = -1;
  let text = '';
  for (const i of [...left].sort((a, b) => a - b)) {
    if (last >= 0) text += lines.slice(last + 1, i).some((l) => l.trim()) ? '\n\n' : '\n'.repeat(i - last);
    text += readText([lines[i].trim()])[0];
    last = i;
  }
  return text;
}

const span = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);

/** The lines of a block. Once it has indented ones, a line at the edge is not part of it: somebody jotted it down there. */
function ownLines({ lines, left }: Note, at: number[]): string[] {
  const atEdge = (i: number) => /^\S/.test(lines[i]);
  if (at.every((i) => atEdge(i) || !lines[i].trim())) return at.map((i) => lines[i]);
  return at.flatMap((i) => (atEdge(i) ? (left.add(i), []) : [lines[i]]));
}

/**
 * The text of an indented block. We write exactly `indent` in front of every
 * line, so in a note of ours anything beyond it is the text's own. By hand,
 * and in a note of version 0.1, whose Import indented as it pleased, a block
 * loses what its lines have in common.
 */
function readBlock(note: Note, at: number[], indent: string): string {
  const lines = ownLines(note, at);
  const filled = lines.filter((l) => l.trim().length > 0);
  if (filled.length === 0) return '';
  const cut = note.ours && filled.every((l) => l.startsWith(indent))
    ? indent.length
    : Math.min(...filled.map((l) => l.match(/^\s*/)![0].length));
  return readText(lines.map((l) => (l.trim().length > 0 ? l.slice(cut) : '')))
    .join('\n')
    .replace(/^\n+/, '')
    .replace(/\s+$/, '');
}

function indentBlock(text: string, indent: string): string {
  return writeText(text)
    .map((l) => (l.trim().length > 0 ? indent + l : ''))
    .join('\n');
}

// ---------------------------------------------------------------
// The head: the year, its settings, its letter and the unfinished page.
// ---------------------------------------------------------------

interface Head {
  year: number;
  theme?: string;
  summary?: string;
  settings: CommonplaceSettings;
  createdAt?: string;
  updatedAt?: string;
  draft?: Draft;
  seen?: string;
}

/** Behind the numbers of an unfinished page: it is the whole year, and what he wrote into it. */
const WHOLE = 'all';

/** An unfinished page: `24#1, 24#2 [since:…]`, then its text. */
function readDraft(head: string, text: string): Draft | undefined {
  if (!text.trim()) return undefined;
  const { identifier, attrs } = parseEntityHeader(`@draft:${head}`, 'draft');
  const loaded = parseList(identifier);
  const whole = loaded.at(-1) === WHOLE;
  if (whole) loaded.pop();
  return {
    text,
    ...(loaded.length > 0 ? { loaded } : {}),
    ...(attrs.since ? { since: attrs.since } : {}),
    ...(whole ? { whole } : {}),
  };
}

/** The same page as lines, its head first; none when there is no page. */
function writeDraft(draft: Draft | undefined): string[] {
  if (!draft?.text.trim()) return [];
  const head = [formatList([...(draft.loaded ?? []), ...(draft.whole ? [WHOLE] : [])]), formatAttr('since', draft.since)].filter(Boolean).join(' ');
  return [head, ...normalizeBreaks(draft.text).split('\n')];
}

/** The page once more, behind the year's time of birth, with what was decided about its lessons. */
function draftRiders(draft: Draft | undefined): string {
  const page = writeDraft(draft);
  return page.length === 0 ? '' : rider('draft', page.join('\n')) + rider('choices', writeChoices(draft?.choices)?.slice(CHOICES.length) ?? '');
}

function readDraftRiders({ draft, choices }: Record<string, string>): Draft | undefined {
  if (!draft) return undefined;
  const [head, ...text] = draft.split('\n');
  const page = readDraft(head, text.join('\n'));
  return page && { ...page, ...readChoices([CHOICES + (choices ?? '{')]) };
}

/** Whether version 0.1 saved this note last: it writes 1 whatever it has read. */
export function isFromOldCopy(raw: string): boolean {
  return Number(/^[ \t]*@version:\s*(\d+)/m.exec(raw)?.[1] ?? 1) < NOTE_VERSION;
}

function parseHead(note: Note, at: number[]): Head {
  const { lines, left, ours } = note;
  const settings: CommonplaceSettings = { ...DEFAULT_SETTINGS };
  const head: Head = { year: new Date().getFullYear(), settings };
  let carried: Draft | undefined;
  let decided: Pick<Draft, 'choices'> = {};

  for (let k = 0; k < at.length; ) {
    const line = lines[at[k]].trimEnd();
    const [, key, rest = ''] = HEAD_LINE.exec(line) ?? [];
    const value = rest.trim();
    let next = k + 1;
    // The lines below these two are theirs, up to the next `@key:` in the first column.
    if (key === 'summary' || key === 'draft') while (next < at.length && !/^@[a-zA-Z]/.test(lines[at[next]])) next += 1;
    const block = at.slice(k + 1, next);

    switch (key) {
      case 'commonplace':
      case 'version':
        break;
      case 'summary':
        head.summary = [value, readBlock(note, block, FIELD_INDENT)].filter(Boolean).join('\n') || undefined;
        break;
      case 'draft': {
        // The unfinished text of the Desk.
        const text = block.flatMap((i) => {
          if (/^\s*\|/.test(lines[i])) return [lines[i].replace(/^\s*\| ?/, '')];
          if (lines[i].trim()) left.add(i);
          return [];
        });
        head.draft = readDraft(rest, text.join('\n'));
        break;
      }
      case 'choices':
        decided = readChoices([line.trimStart()]);
        break;
      case 'year':
        head.year = parseYear(value) ?? head.year;
        break;
      case 'theme':
        if (value) head.theme = signs(value);
        break;
      case 'numberFormat':
        if (value) settings.numberFormat = value;
        break;
      case 'defaultView':
        // The Desk took the place of the list.
        if (value === 'list') settings.defaultView = 'desk';
        else if (isViewMode(value)) settings.defaultView = value;
        break;
      case 'paperMode':
      case 'showNumbersInBookView':
      case 'autoNumber':
        settings[key] = parseBool(value, settings[key]);
        break;
      case 'createdAt': {
        const { time, riders } = readRiders(value);
        if (time) head.createdAt = time;
        carried = readDraftRiders(riders);
        head.seen = riders.seen;
        break;
      }
      case 'updatedAt':
        if (value) head.updatedAt = value;
        break;
      default:
        if (line.trim()) left.add(at[k]);
    }
    k = next;
  }

  if (head.draft) head.draft = { ...head.draft, ...decided };
  // 0.1 dropped the page's own block, and could neither change nor clear the page.
  if (!ours) head.draft ??= carried;
  return head;
}

// ---------------------------------------------------------------
// Themes, people and books.
// ---------------------------------------------------------------

/** The name, the details and the text of an entry. Null for one without a name; what stands below it is kept. */
function readEntry(note: Note, kind: 'theme' | 'source' | 'reference', { at, end }: Entry): { name: string; attrs: Record<string, string>; text: string } | null {
  const { identifier, attrs } = parseEntityHeader(note.lines[at].trimStart(), kind);
  const below = span(at + 1, end);
  if (identifier) return { name: identifier, attrs, text: readBlock(note, below, FIELD_INDENT) };
  for (const i of [...(Object.keys(attrs).length > 0 ? [at] : []), ...below]) if (note.lines[i].trim()) note.left.add(i);
  return null;
}

const born = () => ({ createdAt: nowIso(), updatedAt: nowIso() });

function parseTheme(note: Note, entry: Entry): Theme[] {
  const read = readEntry(note, 'theme', entry);
  if (!read) return [];
  const { name, attrs, text } = read;
  return [{ id: uuid(), name: readName(name), color: attrs.color || DEFAULT_THEME_COLOR, ...born(), ...(text ? { description: text } : {}) }];
}

function parseSource(note: Note, entry: Entry): Source[] {
  const read = readEntry(note, 'source', entry);
  if (!read) return [];
  const { name, attrs, text } = read;
  const source: Source = {
    id: uuid(),
    name: readName(name),
    kind: attrs.kind && isSourceKind(attrs.kind) ? attrs.kind : 'person',
    color: attrs.color || DEFAULT_SOURCE_COLOR,
    ...born(),
  };
  if (attrs.years) source.lifeYears = attrs.years;
  if (attrs.role) source.role = attrs.role;
  if (attrs.avatar) source.avatarUrl = attrs.avatar;
  const rev = parseRating(attrs.reverence);
  if (rev !== undefined) source.reverence = rev;
  if (text) source.notes = text;
  return [source];
}

function parseReference(note: Note, entry: Entry): Reference[] {
  const read = readEntry(note, 'reference', entry);
  if (!read) return [];
  const { name, attrs, text } = read;
  const ref: Reference = {
    id: uuid(),
    title: signs(name),
    kind: attrs.kind && isReferenceKind(attrs.kind) ? attrs.kind : 'book',
    ...born(),
  };
  if (attrs.author) ref.author = attrs.author;
  const y = parseYear(attrs.year);
  if (y !== undefined) ref.year = y;
  if (attrs.url) ref.url = attrs.url;
  if (attrs.cover) ref.coverUrl = attrs.cover;
  if (attrs.status && isReferenceStatus(attrs.status)) ref.status = attrs.status;
  const r = parseRating(attrs.rating);
  if (r !== undefined) ref.rating = r;
  if (text) ref.notes = text;
  return [ref];
}

// ---------------------------------------------------------------
// Lessons.
// ---------------------------------------------------------------

interface LessonAcc {
  id: string;
  number: string;
  title?: string;
  important?: boolean;
  sourceNames: string[];
  themeNames: string[];
  bodySourceNames?: string[][];
  referenceNames: string[];
  originalText?: string;
  originalLanguage?: string;
  date?: string;
  body?: string;
  reflection?: string;
  linkedLessonNumbers: string[];
  visibility?: 'private' | 'shareable';
  createdAt?: string;
  updatedAt?: string;
}

interface Declared {
  sources: ReadonlySet<string>;
  themes: ReadonlySet<string>;
}

/** We write two spaces in front, and four in front of a text. By hand it may be fewer. */
const FIELD = /^ {0,3}@([a-zA-Z]+):\s*(.*)$/;

/** Fields that stand once, above a lesson's text. */
const ONCE = new Set(['title', 'important', 'date', 'sources', 'themes', 'original', 'originalLanguage', 'visibility', 'createdAt', 'updatedAt']);

/** One of those again, or below the text: that is another lesson, whose own line is gone. */
function parseLessons(note: Note, entry: Entry, declared: Declared): LessonAcc[] {
  const seen = new Set<string>();
  for (let i = entry.at + 1; i < entry.end; i++) {
    const key = FIELD.exec(note.lines[i])?.[1] ?? '';
    if ((ONCE.has(key) && (seen.has(key) || seen.has('body'))) || (key === 'bodySources' && seen.has(key))) {
      return [parseLesson(note, { ...entry, end: i }, declared), ...parseLessons(note, { ...entry, at: i - 1 }, declared)];
    }
    seen.add(key);
  }
  return [parseLesson(note, entry, declared)];
}

function parseLesson(note: Note, { at, end }: Entry, declared: Declared): LessonAcc {
  const { lines, left, ours } = note;
  const mark = lines[at].trimStart();
  const acc: LessonAcc = {
    id: uuid(),
    number: mark.startsWith('@lesson:') ? mark.slice('@lesson:'.length).trim() : '',
    sourceNames: [],
    themeNames: [],
    referenceNames: [],
    linkedLessonNumbers: [],
  };
  /** Lines without a field above them. */
  const loose: number[] = [];

  for (let i = at + 1, next = i; i < end; i = next) {
    next = i + 1;
    const [, key, tail] = FIELD.exec(lines[i]) ?? [];
    if (!key) {
      loose.push(i);
      continue;
    }
    while (next < end && !FIELD.test(lines[next])) next += 1;
    const below = span(i + 1, next);
    const rest = tail.trim();
    const text = () => [rest, readBlock(note, below, BODY_INDENT)].filter(Boolean).join('\n');

    switch (key) {
      case 'body':
        acc.body = [acc.body, text()].filter(Boolean).join('\n');
        continue;
      case 'reflection':
        acc.reflection = [acc.reflection, text()].filter(Boolean).join('\n') || undefined;
        continue;
      case 'original':
        // We write it on one line. 0.1 put a second one at the edge below, and could not read it back.
        if (rest && ours) break;
        acc.originalText = [fromOneLine(rest), readBlock(note, below, BODY_INDENT)].filter(Boolean).join('\n') || undefined;
        continue;
      case 'references':
        // One title in each line: they may contain commas.
        acc.referenceNames.push(...text().split('\n').map((l) => signs(l.trim())).filter(Boolean));
        continue;
      case 'bodySources': {
        // One line for each quote; an empty one is a quote without a name.
        const slots = [...(rest ? [rest] : []), ...readText(ownLines(note, below).map((l) => l.trim()))];
        while (slots.length > 1 && !slots[slots.length - 1].trim()) slots.pop();
        acc.bodySourceNames = slots.map((l) => parseList(l, declared.sources));
        continue;
      }
    }
    // The others are one line; what stands below them has no field.
    loose.push(...below);
    switch (key) {
      case 'title':
        acc.title = rest || undefined;
        break;
      case 'important':
        acc.important = parseBool(rest, false);
        break;
      case 'sources':
        acc.sourceNames = parseList(rest, declared.sources);
        break;
      case 'themes':
        acc.themeNames = parseList(rest, declared.themes);
        break;
      case 'reference':
        // The form before 0.1.4.
        if (rest) acc.referenceNames.push(signs(rest));
        break;
      case 'original':
        acc.originalText = fromOneLine(rest);
        break;
      case 'originalLanguage':
        acc.originalLanguage = rest || undefined;
        break;
      case 'date': {
        // By hand it may be "3 January". What is no date at all is not one of the lesson's.
        const date = /^\d{4}-\d\d-\d\d$/.test(rest) ? rest : readDate(rest, note.year, true);
        if (date) acc.date = date;
        else if (rest) loose.push(i);
        break;
      }
      case 'linkedLessons':
        acc.linkedLessonNumbers.push(...parseList(rest));
        break;
      case 'visibility':
        if (rest === 'private' || rest === 'shareable') acc.visibility = rest;
        break;
      case 'createdAt': {
        const { time, riders } = readRiders(rest);
        if (time) acc.createdAt = time;
        acc.linkedLessonNumbers.push(...parseList(riders.also));
        break;
      }
      case 'updatedAt':
        if (rest) acc.updatedAt = rest;
        break;
      default:
        loose.push(i);
    }
  }

  // A lesson typed by hand, without any field for its text.
  if (acc.body === undefined) acc.body = readBlock(note, loose.sort((a, b) => a - b), FIELD_INDENT);
  else for (const i of loose) if (lines[i].trim()) left.add(i);
  return acc;
}

// ---------------------------------------------------------------
// Name → id resolution for lessons, with permissive creation.
// ---------------------------------------------------------------

function resolveLessonRefs(
  accs: LessonAcc[],
  sources: Source[],
  themes: Theme[],
  references: Reference[],
): Lesson[] {
  const sourceByName = new Map(sources.map((s) => [s.name, s]));
  const themeByName = new Map(themes.map((t) => [t.name, t]));
  const refByTitle = new Map(references.map((r) => [r.title, r]));

  // First pass: accs carry number → id lookup for linkedLessons.
  const numberToId = new Map<string, string>();
  for (const a of accs) numberToId.set(a.number, a.id);

  const resolveSourceName = (name: string): string => {
    const existing = sourceByName.get(name);
    if (existing) return existing.id;
    const s: Source = {
      id: uuid(),
      name,
      kind: 'person',
      color: DEFAULT_SOURCE_COLOR,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    sources.push(s);
    sourceByName.set(name, s);
    return s.id;
  };

  return accs.map<Lesson>((a) => {
    const sourceIds = a.sourceNames.map(resolveSourceName);

    // Per-fragment attributions. Also merge any unique per-fragment sources
    // into the lesson-level sourceIds so the People view still indexes them.
    let bodyAttributions: UUID[][] | undefined;
    if (a.bodySourceNames && a.bodySourceNames.length > 0) {
      bodyAttributions = a.bodySourceNames.map((names) =>
        names.map(resolveSourceName),
      );
      for (const ids of bodyAttributions) {
        for (const id of ids) {
          if (!sourceIds.includes(id)) sourceIds.push(id);
        }
      }
    }

    const themeIds = a.themeNames.map((name) => {
      const existing = themeByName.get(name);
      if (existing) return existing.id;
      const t: Theme = {
        id: uuid(),
        name,
        color: DEFAULT_THEME_COLOR,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      themes.push(t);
      themeByName.set(name, t);
      return t.id;
    });

    const referenceIds: UUID[] = a.referenceNames.map((title) => {
      const existing = refByTitle.get(title);
      if (existing) return existing.id;
      const newRef: Reference = {
        id: uuid(),
        title,
        kind: 'book',
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      references.push(newRef);
      refByTitle.set(title, newRef);
      return newRef.id;
    });

    const linked = [...new Set(a.linkedLessonNumbers)];
    const linkedLessonIds = linked
      .map((n) => numberToId.get(n))
      .filter((id): id is string => !!id);
    const linkedElsewhere = linked.filter((n) => !numberToId.has(n));

    const createdAt = a.createdAt ?? nowIso();
    const updatedAt = a.updatedAt ?? createdAt;

    const lesson: Lesson = {
      id: a.id,
      number: a.number,
      body: a.body ?? '',
      important: a.important ?? false,
      sourceIds,
      themeIds,
      referenceIds,
      linkedLessonIds,
      visibility: a.visibility ?? 'private',
      createdAt,
      updatedAt,
    };
    if (a.title) lesson.title = a.title;
    if (a.date) lesson.date = a.date;
    if (a.originalText) lesson.originalText = a.originalText;
    if (a.originalLanguage) lesson.originalLanguage = a.originalLanguage;
    if (a.reflection) lesson.reflection = a.reflection;
    if (bodyAttributions) lesson.bodyAttributions = bodyAttributions;
    if (linkedElsewhere.length > 0) lesson.linkedElsewhere = linkedElsewhere;

    return lesson;
  });
}

// ---------------------------------------------------------------
// Top-level parse.
// ---------------------------------------------------------------

/** Where the year begins: below something jotted at the top of the note, or with its second line when the first is gone. */
function startOf(raw: string): number {
  const first = raw.search(/^[ \t]*@commonplace:/m);
  if (first >= 0) return first;
  const second = raw.search(/^@(?:version|year|numberFormat|createdAt):/m);
  return second < raw.search(/^@lesson:/m) ? second : -1;
}

export function parseMarkdown(raw: string): CommonplaceYear {
  const start = startOf(raw);
  if (start < 0) return legacyFallback(raw);
  const above = raw.slice(0, start).trim();
  const text = raw.slice(start);

  const note: Note = {
    // We never write a tab in front of a line; some apps make them of our spaces.
    lines: text.split(/\r?\n/).map((l) => l.replace(/^\t+/, (tabs) => FIELD_INDENT.repeat(tabs.length))),
    ours: !isFromOldCopy(text),
    left: new Set(),
    year: new Date().getFullYear(),
  };
  const { head: at, entries } = divide(note);
  const all = <T>(kind: EntryKind, read: (note: Note, entry: Entry) => T[]) => entries.filter((e) => e.kind === kind).flatMap((e) => read(note, e));
  const head = parseHead(note, at);
  note.year = head.year;
  const themes = all('theme', parseTheme);
  const sources = all('source', parseSource);
  const references = all('reference', parseReference);
  const declared = {
    sources: new Set(sources.map((s) => s.name)),
    themes: new Set(themes.map((t) => t.name)),
  };
  const lessons = resolveLessonRefs(all('lesson', (n, e) => parseLessons(n, e, declared)), sources, themes, references);

  const createdAt = head.createdAt ?? nowIso();
  const updatedAt = head.updatedAt ?? createdAt;

  const year: CommonplaceYear = {
    version: 1,
    year: head.year,
    settings: head.settings,
    lessons,
    sources,
    references,
    themes,
    createdAt,
    updatedAt,
  };
  if (head.theme) year.theme = head.theme;
  if (head.summary) year.summary = head.summary;
  if (head.draft) year.draft = head.draft;
  if (head.seen) year.seen = head.seen;
  const page = [above, head.draft?.text, leftText(note)].filter(Boolean).join('\n\n');
  if (page) year.draft = { ...year.draft, text: page };
  const before = raw.slice(0, start).split('\n').length - 1;
  if (note.left.size > 0) year.homeless = [...note.left].map((i) => before + i).sort((a, b) => a - b);

  return year;
}

/** Settings, times and other words of the note's own: they may be put in another way. */
const OWN_WORDS = /^\s*@(?:commonplace|version|year|numberFormat|defaultView|paperMode|showNumbersInBookView|autoNumber|createdAt|updatedAt|important|visibility):.*$|^\s*@[a-zA-Z]+:/;

/**
 * Lines of a note whose words would be gone once the year read from it is
 * saved. There should be none; this is the net below the rest.
 */
export function lostLines(raw: string, year: CommonplaceYear): string[] {
  const wordsOf = (line: string) => signs(line.replace(/\\n/g, ' ')).toLowerCase().match(/[\p{M}\p{N}]*\p{L}[\p{L}\p{M}\p{N}]*/gu) ?? [];
  const kept = new Set(wordsOf(serializeMarkdown(year)));
  return raw.slice(Math.max(0, startOf(raw))).split(/\r?\n/).filter((l) => wordsOf(l.replace(OWN_WORDS, '')).some((w) => !kept.has(w)));
}

// ---------------------------------------------------------------
// Legacy fallback — preserves raw content, best-effort lesson extract.
// ---------------------------------------------------------------

export function legacyFallback(raw: string): CommonplaceYear {
  const now = nowIso();
  const currentYear = new Date().getFullYear();
  const year: CommonplaceYear = {
    version: 1,
    year: currentYear,
    settings: { ...DEFAULT_SETTINGS },
    lessons: [],
    sources: [],
    references: [],
    themes: [],
    createdAt: now,
    updatedAt: now,
    rawFallback: raw,
  };
  return year;
}

// ---------------------------------------------------------------
// Serializer.
// ---------------------------------------------------------------

export function serializeMarkdown(data: CommonplaceYear): string {
  const out: string[] = [];

  const page = writeDraft(data.draft);

  // Metadata block
  out.push('@commonplace: year');
  out.push(`@version: ${NOTE_VERSION}`);
  out.push(`@year: ${data.year}`);
  if (data.theme) out.push(`@theme: ${writeOwnTheme(data.theme)}`);
  out.push(`@numberFormat: ${data.settings.numberFormat}`);
  // The Desk goes by its old name: 0.1 would not know the new one, and forget it.
  out.push(`@defaultView: ${data.settings.defaultView === 'desk' ? 'list' : data.settings.defaultView}`);
  out.push(`@paperMode: ${serializeBool(data.settings.paperMode)}`);
  out.push(
    `@showNumbersInBookView: ${serializeBool(data.settings.showNumbersInBookView)}`,
  );
  const choices = data.draft?.text.trim() ? writeChoices(data.draft.choices) : null;
  if (choices) out.push(choices);
  out.push(`@autoNumber: ${serializeBool(data.settings.autoNumber)}`);
  out.push(`@createdAt: ${data.createdAt}${rider('seen', data.seen ?? '')}${draftRiders(data.draft)}`);
  out.push(`@updatedAt: ${data.updatedAt}`);

  if (data.summary) {
    out.push('');
    out.push('@summary:');
    out.push(indentBlock(data.summary, FIELD_INDENT));
  }

  if (page.length > 0) {
    const [head, ...text] = page;
    out.push('');
    out.push(`@draft:${head ? ` ${head}` : ''}`);
    for (const l of text) out.push(`${DRAFT_INDENT}${l}`);
  }

  out.push('');
  out.push(SECTION_SEPARATOR);
  out.push('');

  // Themes
  for (const t of data.themes) {
    const attrs = joinAttrs([formatAttr('color', t.color)]);
    out.push(`@theme: ${writeName(t.name)}${attrs}`);
    if (t.description) {
      out.push(indentBlock(t.description, FIELD_INDENT));
    }
    out.push('');
  }

  out.push(SECTION_SEPARATOR);
  out.push('');

  // Sources
  for (const s of data.sources) {
    const attrs = joinAttrs([
      formatAttr('kind', s.kind),
      formatAttr('years', s.lifeYears),
      formatAttr('role', s.role),
      formatAttr('avatar', s.avatarUrl),
      formatAttr('reverence', s.reverence),
      formatAttr('color', s.color),
    ]);
    out.push(`@source: ${writeName(s.name)}${attrs}`);
    if (s.notes) {
      out.push(indentBlock(s.notes, FIELD_INDENT));
    }
    out.push('');
  }

  out.push(SECTION_SEPARATOR);
  out.push('');

  // References
  for (const r of data.references) {
    const attrs = joinAttrs([
      formatAttr('author', r.author),
      formatAttr('kind', r.kind),
      formatAttr('year', r.year),
      formatAttr('url', r.url),
      formatAttr('cover', r.coverUrl),
      formatAttr('status', r.status),
      formatAttr('rating', r.rating),
    ]);
    out.push(`@reference: ${writeTitle(r.title)}${attrs}`);
    if (r.notes) {
      out.push(indentBlock(r.notes, FIELD_INDENT));
    }
    out.push('');
  }

  out.push(SECTION_SEPARATOR);
  out.push('');

  // Lessons
  const sourceById = new Map(data.sources.map((s) => [s.id, s]));
  const themeById = new Map(data.themes.map((t) => [t.id, t]));
  const refById = new Map(data.references.map((r) => [r.id, r]));
  const numberById = new Map(data.lessons.map((l) => [l.id, l.number]));

  for (const l of data.lessons) {
    out.push(`@lesson: ${oneLine(l.number)}`);
    if (l.title) out.push(`${FIELD_INDENT}@title: ${oneLine(l.title)}`);
    out.push(`${FIELD_INDENT}@important: ${serializeBool(l.important)}`);
    if (l.date) out.push(`${FIELD_INDENT}@date: ${l.date}`);
    const sourceNames = l.sourceIds
      .map((id) => sourceById.get(id)?.name)
      .filter((n): n is string => !!n);
    out.push(`${FIELD_INDENT}@sources: ${formatList(sourceNames)}`);
    const themeNames = l.themeIds
      .map((id) => themeById.get(id)?.name)
      .filter((n): n is string => !!n);
    out.push(`${FIELD_INDENT}@themes: ${formatList(themeNames)}`);
    if (l.referenceIds.length > 0) {
      const titles = l.referenceIds
        .map((id) => refById.get(id)?.title)
        .filter((t): t is string => !!t)
        .map(writeTitle);
      if (titles.length === 1) {
        out.push(`${FIELD_INDENT}@references: ${titles[0]}`);
      } else if (titles.length > 1) {
        out.push(`${FIELD_INDENT}@references:`);
        out.push(indentBlock(titles.join('\n'), BODY_INDENT));
      }
    }
    if (l.originalText?.trim()) {
      out.push(`${FIELD_INDENT}@original: ${toOneLine(l.originalText.trim())}`);
    }
    if (l.originalLanguage) {
      out.push(`${FIELD_INDENT}@originalLanguage: ${oneLine(l.originalLanguage)}`);
    }
    const linkedNumbers = [
      ...l.linkedLessonIds
        .map((id) => numberById.get(id))
        .filter((n): n is string => !!n),
      ...(l.linkedElsewhere ?? []),
    ];
    if (linkedNumbers.length > 0) {
      out.push(`${FIELD_INDENT}@linkedLessons: ${formatList(linkedNumbers)}`);
    }
    out.push(`${FIELD_INDENT}@visibility: ${l.visibility}`);
    out.push(`${FIELD_INDENT}@createdAt: ${l.createdAt}${rider('also', formatList(l.linkedElsewhere ?? []))}`);
    out.push(`${FIELD_INDENT}@updatedAt: ${l.updatedAt}`);

    // Body (always present, multi-line)
    out.push(`${FIELD_INDENT}@body:`);
    out.push(indentBlock(l.body, BODY_INDENT));

    // Per-fragment attributions, if any. Quotes without a name at the end need no line.
    const slots = (l.bodyAttributions ?? []).map((ids) =>
      formatList(
        ids
          .map((id) => sourceById.get(id)?.name)
          .filter((n): n is string => !!n),
      ),
    );
    while (slots.length > 0 && !slots[slots.length - 1]) slots.pop();
    if (slots.length > 0) {
      out.push(`${FIELD_INDENT}@bodySources:`);
      for (const names of slots) out.push(`${BODY_INDENT}${writeText(names)[0]}`);
    }

    if (l.reflection) {
      out.push(`${FIELD_INDENT}@reflection:`);
      out.push(indentBlock(l.reflection, BODY_INDENT));
    }

    out.push('');
  }

  // Trim trailing blank lines into a single newline
  return out.join('\n').replace(/\n+$/, '\n');
}
