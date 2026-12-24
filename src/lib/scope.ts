import type { Lesson } from '../types/commonplace';

/** Which lessons go into a file. */
export type Scope = 'all' | 'important' | 'shareable';

const TAKEN: Record<Scope, (l: Lesson) => boolean> = {
  all: () => true,
  important: (l) => l.important,
  shareable: (l) => l.visibility === 'shareable',
};

export const inScope = (lessons: Lesson[], scope: Scope): Lesson[] =>
  scope === 'all' ? lessons : lessons.filter(TAKEN[scope]);

/** For the file's name. */
export const scopeSuffix = (scope: Scope): string => (scope === 'all' ? '' : `-${scope}`);
