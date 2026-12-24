/** Small questions to a year, by the numbers of its lessons. */
import { lessonsToText, lessonToText } from '../lib/lesson-text';
import { applyPlan, makePlan, NO_CHOICES, sayTally, tally, type Choices, type Loaded, type Plan } from '../lib/plan';
import { lessonOf } from '../lib/reading';
import type { CommonplaceYear, Lesson } from '../types/commonplace';

export const lesson = (year: CommonplaceYear, number: string) => year.lessons.find((l) => l.number === number)!;

export const update = (year: CommonplaceYear, number: string, patch: Partial<Lesson>): CommonplaceYear => ({
  ...year,
  lessons: year.lessons.map((l) => (l.number === number ? { ...l, ...patch } : l)),
});

/** Lessons as they are remembered when they are put on the page: these, or all of them. */
export const bring = (year: CommonplaceYear, ...numbers: string[]): Loaded[] =>
  year.lessons.filter((l) => numbers.length === 0 || numbers.includes(l.number)).map((l) => ({ id: l.id, text: lessonToText(year, l) }));

export const textOf = (year: CommonplaceYear, ...numbers: string[]) => lessonsToText(year, numbers.map((n) => lesson(year, n).id));

export const choose = (c: Partial<Choices>): Choices => ({ ...NO_CHOICES, ...c });

/** What a lesson says, by names. */
export const says = (year: CommonplaceYear, number: string) => {
  const { lines, emptied, guessed, checks, ...rest } = lessonOf(year, lesson(year, number).id);
  void [lines, emptied, guessed, checks];
  return rest;
};

export const button = (p: Plan, c: Choices = NO_CHOICES) => sayTally(tally(p, c));

/** The changes of a card: field, before, after, ticked. */
export const listed = (p: Plan, i = 0) => p.items[i].changes.map((c) => [c.field, c.before, c.after, c.on]);

/** The year after a text was added to it, with everything as it starts. */
export const after = (year: CommonplaceYear, text: string, loaded: Loaded[] = [], choices: Choices = NO_CHOICES) => applyPlan(year, makePlan(text, year, loaded, choices), choices).data;
