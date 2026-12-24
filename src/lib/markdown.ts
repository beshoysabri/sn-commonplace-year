import { v4 as uuid } from 'uuid';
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

/** The name as it is written, and the details behind it. */
function parseEntityHeader(
  line: string,
  entityKey: string,
): { identifier: string; attrs: Record<string, string> } | null {
  const prefix = `@${entityKey}:`;
  if (!line.startsWith(prefix)) return null;
  const attrs: Record<string, string> = {};
  const identifier = line.slice(prefix.length).replace(/\[([a-zA-Z]+):([^\]]*)\]/g, (_, key: string, value: string) => {
    attrs[key] = signs(value.trim());
    return '';
  });
  return { identifier: identifier.trim(), attrs };
}

/**
 * An entity starts in the first column. Inside an entity's own text the same
 * words are indented, so they stay text.
 */
function startsEntity(raw: string, entityKey: string, insideEntity: boolean): boolean {
  const marker = `@${entityKey}:`;
  return raw.startsWith(marker) || (!insideEntity && raw.trimStart().startsWith(marker));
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
// Section splitting
// ---------------------------------------------------------------

function splitSections(raw: string): string[][] {
  const lines = raw.split(/\r?\n/);
  const sections: string[][] = [[]];
  for (const line of lines) {
    // Only in the first column: an indented `---` belongs to someone's text.
    if (line.trimEnd() === SECTION_SEPARATOR) {
      sections.push([]);
    } else {
      sections[sections.length - 1].push(line);
    }
  }
  return sections;
}

// ---------------------------------------------------------------
// Metadata section parser (section 0 includes @summary block).
// ---------------------------------------------------------------

interface MetadataResult {
  version: number;
  year: number;
  theme?: string;
  summary?: string;
  settings: CommonplaceSettings;
  createdAt?: string;
  updatedAt?: string;
  draft?: Draft;
  seen?: string;
}

/** An unfinished page: `24#1, 24#2 [since:…]`, then its text. */
function readDraft(head: string, text: string): Draft | undefined {
  if (!text.trim()) return undefined;
  const { identifier, attrs } = parseEntityHeader(`@draft:${head}`, 'draft')!;
  const loaded = parseList(identifier);
  return {
    text,
    ...(loaded.length > 0 ? { loaded } : {}),
    ...(attrs.since ? { since: attrs.since } : {}),
  };
}

/** The same page as lines, its head first; none when there is no page. */
function writeDraft(draft: Draft | undefined): string[] {
  if (!draft?.text.trim()) return [];
  const head = [formatList(draft.loaded ?? []), formatAttr('since', draft.since)].filter(Boolean).join(' ');
  return [head, ...normalizeBreaks(draft.text).split('\n')];
}

/** The page once more, behind the year's time of birth, with whatever else is kept about it. */
function draftRiders(draft: Draft | undefined): string {
  const page = writeDraft(draft);
  if (!draft || page.length === 0) return '';
  const { text, loaded, since, ...more } = draft;
  void [text, loaded, since];
  return rider('draft', page.join('\n')) + rider('draftMore', Object.keys(more).length > 0 ? JSON.stringify(more) : '');
}

function readDraftRiders({ draft, draftMore }: Record<string, string>): Draft | undefined {
  if (!draft) return undefined;
  const [head, ...text] = draft.split('\n');
  const page = readDraft(head, text.join('\n'));
  if (!page || !draftMore) return page;
  try {
    return { ...(JSON.parse(draftMore) as Partial<Draft>), ...page };
  } catch {
    return page;
  }
}

/** Whether version 0.1 saved this note last: it writes 1 whatever it has read. */
export function isFromOldCopy(raw: string): boolean {
  return Number(/^[ \t]*@version:\s*(\d+)/m.exec(raw)?.[1] ?? 1) < NOTE_VERSION;
}

/** The indented lines after a block's opening line, up to the next `@key:` in the first column. */
function takeBlock(lines: string[], start: number): { block: string[]; next: number } {
  let next = start;
  while (next < lines.length && !/^@[a-zA-Z]/.test(lines[next])) next += 1;
  return { block: lines.slice(start, next), next };
}

function parseMetadataSection(lines: string[]): MetadataResult {
  const settings: CommonplaceSettings = { ...DEFAULT_SETTINGS };
  let version = 1;
  let year: number = new Date().getFullYear();
  let theme: string | undefined;
  let summary: string | undefined;
  let createdAt: string | undefined;
  let updatedAt: string | undefined;
  let draft: Draft | undefined;
  let carried: Draft | undefined;
  let seen: string | undefined;

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trimEnd();
    if (line.trim().length === 0) {
      i += 1;
      continue;
    }
    if (line.trimStart() === '@summary:') {
      const { block, next } = takeBlock(lines, i + 1);
      summary = readBlock(block, FIELD_INDENT, version >= NOTE_VERSION) || undefined;
      i = next;
      continue;
    }
    // The unfinished text of the Desk.
    if (line.startsWith('@draft:')) {
      const { block, next } = takeBlock(lines, i + 1);
      const text = block
        .filter((l) => l.startsWith(DRAFT_INDENT.trimEnd()))
        .map((l) => l.slice(DRAFT_INDENT.length))
        .join('\n');
      draft = readDraft(line.slice('@draft:'.length), text);
      i = next;
      continue;
    }

    const m = line.match(/^@([a-zA-Z][a-zA-Z0-9_]*):\s*(.*)$/);
    if (!m) {
      i += 1;
      continue;
    }
    const key = m[1];
    const value = m[2].trim();

    switch (key) {
      case 'commonplace':
        break;
      case 'version':
        version = parseYear(value) ?? 1;
        break;
      case 'year': {
        const y = parseYear(value);
        if (y !== undefined) year = y;
        break;
      }
      case 'theme':
        if (value) theme = value;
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
        settings.paperMode = parseBool(value, settings.paperMode);
        break;
      case 'showNumbersInBookView':
        settings.showNumbersInBookView = parseBool(
          value,
          settings.showNumbersInBookView,
        );
        break;
      case 'autoNumber':
        settings.autoNumber = parseBool(value, settings.autoNumber);
        break;
      case 'createdAt': {
        const { time, riders } = readRiders(value);
        if (time) createdAt = time;
        carried = readDraftRiders(riders);
        seen = riders.seen;
        break;
      }
      case 'updatedAt':
        if (value) updatedAt = value;
        break;
    }
    i += 1;
  }

  // 0.1 dropped the page's own block, and could neither change nor clear the page.
  if (version < NOTE_VERSION) draft ??= carried;
  return { version, year, theme, summary, settings, createdAt, updatedAt, draft, seen };
}

// ---------------------------------------------------------------
// Generic indented-block reader.
// ---------------------------------------------------------------

/**
 * The text of an indented block. We write exactly `indent` in front of every
 * line, so in a note of ours anything beyond it is the text's own. By hand,
 * and in a note of version 0.1, whose Import indented as it pleased, a block
 * loses what its lines have in common.
 */
function readBlock(lines: string[], indent: string, ours: boolean): string {
  const filled = lines.filter((l) => l.trim().length > 0);
  if (filled.length === 0) return '';
  const cut = ours && filled.every((l) => l.startsWith(indent))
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
// Themes section.
// ---------------------------------------------------------------

function parseThemesSection(lines: string[], ours: boolean): Theme[] {
  const themes: Theme[] = [];
  let current: Theme | null = null;
  let descLines: string[] = [];

  const flush = () => {
    if (current) {
      const desc = readBlock(descLines, FIELD_INDENT, ours);
      if (desc) current.description = desc;
      themes.push(current);
    }
    current = null;
    descLines = [];
  };

  for (const raw of lines) {
    if (startsEntity(raw, 'theme', current !== null)) {
      flush();
      const parsed = parseEntityHeader(raw.trimStart(), 'theme');
      if (!parsed || !parsed.identifier) continue;
      const color = parsed.attrs.color || DEFAULT_THEME_COLOR;
      current = {
        id: uuid(),
        name: readName(parsed.identifier),
        color,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
    } else if (current) {
      descLines.push(raw);
    }
  }
  flush();
  return themes;
}

// ---------------------------------------------------------------
// Sources section.
// ---------------------------------------------------------------

function parseSourcesSection(lines: string[], ours: boolean): Source[] {
  const sources: Source[] = [];
  let current: Source | null = null;
  let notesLines: string[] = [];

  const flush = () => {
    if (current) {
      const notes = readBlock(notesLines, FIELD_INDENT, ours);
      if (notes) current.notes = notes;
      sources.push(current);
    }
    current = null;
    notesLines = [];
  };

  for (const raw of lines) {
    if (startsEntity(raw, 'source', current !== null)) {
      flush();
      const parsed = parseEntityHeader(raw.trimStart(), 'source');
      if (!parsed || !parsed.identifier) continue;
      const kindRaw = parsed.attrs.kind;
      const kind: SourceKind = kindRaw && isSourceKind(kindRaw) ? kindRaw : 'person';
      const color = parsed.attrs.color || DEFAULT_SOURCE_COLOR;
      current = {
        id: uuid(),
        name: readName(parsed.identifier),
        kind,
        color,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      if (parsed.attrs.years) current.lifeYears = parsed.attrs.years;
      if (parsed.attrs.role) current.role = parsed.attrs.role;
      if (parsed.attrs.avatar) current.avatarUrl = parsed.attrs.avatar;
      const rev = parseRating(parsed.attrs.reverence);
      if (rev !== undefined) current.reverence = rev;
    } else if (current) {
      notesLines.push(raw);
    }
  }
  flush();
  return sources;
}

// ---------------------------------------------------------------
// References section.
// ---------------------------------------------------------------

function parseReferencesSection(lines: string[], ours: boolean): Reference[] {
  const refs: Reference[] = [];
  let current: Reference | null = null;
  let notesLines: string[] = [];

  const flush = () => {
    if (current) {
      const notes = readBlock(notesLines, FIELD_INDENT, ours);
      if (notes) current.notes = notes;
      refs.push(current);
    }
    current = null;
    notesLines = [];
  };

  for (const raw of lines) {
    if (startsEntity(raw, 'reference', current !== null)) {
      flush();
      const parsed = parseEntityHeader(raw.trimStart(), 'reference');
      if (!parsed || !parsed.identifier) continue;
      const kindRaw = parsed.attrs.kind;
      const kind: ReferenceKind =
        kindRaw && isReferenceKind(kindRaw) ? kindRaw : 'book';
      current = {
        id: uuid(),
        title: signs(parsed.identifier),
        kind,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      if (parsed.attrs.author) current.author = parsed.attrs.author;
      const y = parseYear(parsed.attrs.year);
      if (y !== undefined) current.year = y;
      if (parsed.attrs.url) current.url = parsed.attrs.url;
      if (parsed.attrs.cover) current.coverUrl = parsed.attrs.cover;
      if (parsed.attrs.status && isReferenceStatus(parsed.attrs.status)) {
        current.status = parsed.attrs.status;
      }
      const r = parseRating(parsed.attrs.rating);
      if (r !== undefined) current.rating = r;
    } else if (current) {
      notesLines.push(raw);
    }
  }
  flush();
  return refs;
}

// ---------------------------------------------------------------
// Lesson section — the most involved.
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
  body: string;
  reflection?: string;
  linkedLessonNumbers: string[];
  visibility?: 'private' | 'shareable';
  createdAt?: string;
  updatedAt?: string;
}

function emptyAcc(number: string): LessonAcc {
  return {
    id: uuid(),
    number,
    sourceNames: [],
    themeNames: [],
    referenceNames: [],
    linkedLessonNumbers: [],
    body: '',
  };
}

type LessonField =
  | 'title'
  | 'important'
  | 'sources'
  | 'themes'
  | 'reference'
  | 'references'
  | 'original'
  | 'originalLanguage'
  | 'date'
  | 'body'
  | 'bodySources'
  | 'reflection'
  | 'linkedLessons'
  | 'visibility'
  | 'createdAt'
  | 'updatedAt';

interface Declared {
  sources: ReadonlySet<string>;
  themes: ReadonlySet<string>;
}

function parseLessonsSection(lines: string[], declared: Declared, ours: boolean): LessonAcc[] {
  const accs: LessonAcc[] = [];
  let current: LessonAcc | null = null;
  let multilineField: LessonField | null = null;
  let multilineBuffer: string[] = [];

  const commitMultiline = () => {
    if (!current || !multilineField) return;
    if (multilineField === 'bodySources') {
      // One line per fragment. Each line: comma-separated source names.
      // Empty lines = no per-fragment attribution for that fragment.
      const lines = [...multilineBuffer];
      while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
      current.bodySourceNames = lines.map((l) => parseList(l, declared.sources));
      multilineField = null;
      multilineBuffer = [];
      return;
    }
    const text = readBlock(multilineBuffer, BODY_INDENT, ours);
    if (multilineField === 'body') {
      current.body = text;
    } else if (multilineField === 'reflection') {
      current.reflection = text || undefined;
    } else if (multilineField === 'original') {
      current.originalText = text || undefined;
    } else if (multilineField === 'references') {
      // One reference title per line (titles may contain commas, so we
      // don't split on commas the way @sources / @themes do).
      const lines = text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      for (const line of lines) current.referenceNames.push(signs(line));
    }
    multilineField = null;
    multilineBuffer = [];
  };

  const flush = () => {
    commitMultiline();
    if (current) accs.push(current);
    current = null;
  };

  for (const raw of lines) {
    // New lesson
    if (startsEntity(raw, 'lesson', current !== null)) {
      flush();
      current = emptyAcc(raw.trimStart().slice('@lesson:'.length).trim());
      continue;
    }

    if (!current) continue;

    // Are we inside a multi-line field? Detect "field continues" vs "new field".
    if (multilineField) {
      // A line at 2-space indent starting with `@` ends the multi-line field.
      const fieldLineMatch = raw.match(/^ {2}@([a-zA-Z]+):\s*(.*)$/);
      if (fieldLineMatch) {
        commitMultiline();
        // fall through to field-handling below
      } else {
        multilineBuffer.push(raw);
        continue;
      }
    }

    // Single-line / field-opening lines use 2-space indent.
    const fm = raw.match(/^ {2}@([a-zA-Z]+):\s*(.*)$/);
    if (!fm) {
      // Not a recognized lesson field line; ignore.
      continue;
    }
    const key = fm[1] as LessonField;
    const rest = fm[2];

    switch (key) {
      case 'title':
        current.title = rest.trim() || undefined;
        break;
      case 'important':
        current.important = parseBool(rest, false);
        break;
      case 'sources':
        current.sourceNames = parseList(rest, declared.sources);
        break;
      case 'themes':
        current.themeNames = parseList(rest, declared.themes);
        break;
      case 'reference':
        // Legacy single-value form (pre-v0.2). Still accepted on parse.
        if (rest.trim()) current.referenceNames.push(signs(rest.trim()));
        break;
      case 'references':
        if (rest.trim()) {
          // Inline single title (keeps short lessons terse).
          current.referenceNames.push(signs(rest.trim()));
        } else {
          multilineField = 'references';
          multilineBuffer = [];
        }
        break;
      case 'original':
        if (rest.trim()) {
          current.originalText = fromOneLine(rest.trim());
        } else {
          multilineField = 'original';
          multilineBuffer = [];
        }
        break;
      case 'originalLanguage':
        current.originalLanguage = rest.trim() || undefined;
        break;
      case 'date':
        current.date = rest.trim() || undefined;
        break;
      case 'linkedLessons':
        current.linkedLessonNumbers.push(...parseList(rest));
        break;
      case 'visibility': {
        const v = rest.trim();
        if (v === 'private' || v === 'shareable') current.visibility = v;
        break;
      }
      case 'createdAt': {
        const { time, riders } = readRiders(rest.trim());
        if (time) current.createdAt = time;
        current.linkedLessonNumbers.push(...parseList(riders.also));
        break;
      }
      case 'updatedAt':
        if (rest.trim()) current.updatedAt = rest.trim();
        break;
      case 'body':
      case 'reflection': {
        // Multi-line: rest of line (after colon) is empty by grammar,
        // but we accept inline content too.
        if (rest.trim()) {
          if (key === 'body') current.body = rest.trim();
          else current.reflection = rest.trim();
          break;
        }
        multilineField = key;
        multilineBuffer = [];
        break;
      }
      case 'bodySources': {
        if (rest.trim()) {
          // Inline form: single fragment, comma-separated names.
          current.bodySourceNames = [parseList(rest, declared.sources)];
          break;
        }
        multilineField = key;
        multilineBuffer = [];
        break;
      }
    }
  }
  flush();

  return accs;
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
      body: a.body,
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

export function parseMarkdown(raw: string): CommonplaceYear {
  // The year may start below something jotted at the top of the note.
  const start = raw.search(/^[ \t]*@commonplace:/m);
  if (start < 0) return legacyFallback(raw);
  const above = raw.slice(0, start).trim();

  const sections = splitSections(raw.slice(start));
  const meta = parseMetadataSection(sections[0] ?? []);
  const ours = meta.version >= NOTE_VERSION;
  const themes = parseThemesSection(sections[1] ?? [], ours);
  const sources = parseSourcesSection(sections[2] ?? [], ours);
  const references = parseReferencesSection(sections[3] ?? [], ours);
  const lessonSection = (sections.slice(4) ?? []).flat();
  const lessonAccs = parseLessonsSection(lessonSection, {
    sources: new Set(sources.map((s) => s.name)),
    themes: new Set(themes.map((t) => t.name)),
  }, ours);
  const lessons = resolveLessonRefs(lessonAccs, sources, themes, references);

  const createdAt = meta.createdAt ?? nowIso();
  const updatedAt = meta.updatedAt ?? createdAt;

  const year: CommonplaceYear = {
    version: 1,
    year: meta.year,
    settings: meta.settings,
    lessons,
    sources,
    references,
    themes,
    createdAt,
    updatedAt,
  };
  if (meta.theme) year.theme = meta.theme;
  if (meta.summary) year.summary = meta.summary;
  if (meta.draft) year.draft = meta.draft;
  if (meta.seen) year.seen = meta.seen;
  if (above) year.draft = { ...year.draft, text: [above, year.draft?.text].filter(Boolean).join('\n\n') };

  return year;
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
  if (data.theme) out.push(`@theme: ${oneLine(data.theme)}`);
  out.push(`@numberFormat: ${data.settings.numberFormat}`);
  // The Desk goes by its old name: 0.1 would not know the new one, and forget it.
  out.push(`@defaultView: ${data.settings.defaultView === 'desk' ? 'list' : data.settings.defaultView}`);
  out.push(`@paperMode: ${serializeBool(data.settings.paperMode)}`);
  out.push(
    `@showNumbersInBookView: ${serializeBool(data.settings.showNumbersInBookView)}`,
  );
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
        for (const t of titles) out.push(`${BODY_INDENT}${t}`);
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
      for (const names of slots) out.push(`${BODY_INDENT}${names}`);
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
