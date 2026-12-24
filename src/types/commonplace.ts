export type UUID = string;
export type ISODate = string;
export type ISODateTime = string;

export type ViewMode =
  | 'book'
  | 'desk'
  | 'quotes'
  | 'calendar'
  | 'people'
  | 'themes'
  | 'references'
  | 'insights';

export type SourceKind =
  | 'person'
  | 'collective'
  | 'self'
  | 'conversation'
  | 'experience';

export type ReferenceKind =
  | 'book'
  | 'article'
  | 'essay'
  | 'lecture'
  | 'podcast'
  | 'video'
  | 'conversation'
  | 'letter'
  | 'film'
  | 'artwork'
  | 'experience'
  | 'other';

export type ReferenceStatus = 'reading' | 'read' | 'reference' | 'abandoned';
export type Rating = 1 | 2 | 3 | 4 | 5;
export type Visibility = 'private' | 'shareable';

export interface CommonplaceSettings {
  numberFormat: string;
  defaultView: ViewMode;
  paperMode: boolean;
  showNumbersInBookView: boolean;
  autoNumber: boolean;
}

export interface Lesson {
  id: UUID;
  number: string;
  title?: string;
  body: string;
  originalText?: string;
  originalLanguage?: string;
  date?: ISODate;
  important: boolean;
  /**
   * The union of all sources cited anywhere in this lesson. Used for
   * People-view indexing and the flat "— Name / Name" footer attribution
   * when `bodyAttributions` is absent.
   */
  sourceIds: UUID[];
  /**
   * Optional per-fragment attribution. Index `i` maps to the i-th fragment
   * of `body` split on " / ". Each entry is a UUID list (a single fragment
   * can still cite multiple sources). When set, Book view renders a
   * "— Name" after each fragment and omits the lesson-level footer
   * attribution to avoid duplication.
   */
  bodyAttributions?: UUID[][];
  themeIds: UUID[];
  /**
   * References this lesson draws from. A single passage can cite multiple
   * books/articles/conversations, so this is always an array (empty when
   * the lesson isn't tied to any reference).
   */
  referenceIds: UUID[];
  reflection?: string;
  linkedLessonIds: UUID[];
  /** Numbers of linked lessons that are not in this note, such as last year's. */
  linkedElsewhere?: string[];
  visibility: Visibility;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Source {
  id: UUID;
  name: string;
  lifeYears?: string;
  role?: string;
  kind: SourceKind;
  notes?: string;
  avatarUrl?: string;
  color: string;
  reverence?: Rating;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Reference {
  id: UUID;
  title: string;
  author?: string;
  kind: ReferenceKind;
  year?: number;
  url?: string;
  coverUrl?: string;
  status?: ReferenceStatus;
  rating?: Rating;
  notes?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Theme {
  id: UUID;
  name: string;
  description?: string;
  color: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CommonplaceYear {
  version: 1;
  year: number;
  theme?: string;
  summary?: string;
  settings: CommonplaceSettings;
  lessons: Lesson[];
  sources: Source[];
  references: Reference[];
  themes: Theme[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /** Unfinished text of the Desk, kept in the note until it is added or cleared. */
  draft?: Draft;
  /** The saves this text was built on (see lib/versions). */
  seen?: string;
  /** Lines of the note that had no place in the year, by where they stood. They are at the end of `draft`. */
  homeless?: number[];
  /** Present only when parsing failed; preserves original note body so data isn't destroyed. */
  rawFallback?: string;
}

export interface Draft {
  text: string;
  /** Numbers of the lessons that were brought onto the page to be edited. */
  loaded?: string[];
  /** When they were: a lesson changed after that has moved on without the page. */
  since?: ISODateTime;
  /** The page is the whole year, with what he has written into it so far (see lib/whole-page). */
  whole?: boolean;
  /** What was decided about the lessons of the page. It stays with them until the page is added or cleared. */
  choices?: PageChoices;
}

/** Decisions about lessons on the Desk's page, by the lesson's key there (see lib/plan). */
export interface PageChoices {
  /** Left out, added as new although it looks known, or taken for the one it is much like. */
  as?: Record<string, 'skip' | 'new' | 'that'>;
  /** Ticks that differ from the start: `${key}|${field}`. */
  ticks?: Record<string, boolean>;
  /** Lessons to delete because they are gone from the page. */
  remove?: UUID[];
  /** Answers about names: the name it is the same as, or '' for somebody else. */
  names?: Record<string, string>;
  /** Take the year of the list for the note. */
  takeYear?: boolean;
  /** Keep numbers of another year as they are written. */
  keepNumbers?: boolean;
  /** How the page is divided, when it doesn't find out by itself. */
  split?: string;
}

export const DEFAULT_SETTINGS: CommonplaceSettings = {
  numberFormat: 'YY#N',
  defaultView: 'book',
  paperMode: false,
  showNumbersInBookView: true,
  autoNumber: true,
};

export const SOURCE_KINDS: readonly SourceKind[] = [
  'person',
  'collective',
  'self',
  'conversation',
  'experience',
] as const;

export const REFERENCE_KINDS: readonly ReferenceKind[] = [
  'book',
  'article',
  'essay',
  'lecture',
  'podcast',
  'video',
  'conversation',
  'letter',
  'film',
  'artwork',
  'experience',
  'other',
] as const;

export const REFERENCE_STATUSES: readonly ReferenceStatus[] = [
  'reading',
  'read',
  'reference',
  'abandoned',
] as const;

/** The views that show lessons one by one: a search and the star narrow these. */
export const LISTS_LESSONS: ReadonlySet<ViewMode> = new Set(['book', 'desk', 'quotes', 'calendar']);

export const VIEW_MODES: readonly ViewMode[] = [
  'book',
  'desk',
  'quotes',
  'calendar',
  'people',
  'themes',
  'references',
  'insights',
] as const;
