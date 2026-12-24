/**
 * What was decided about the lessons of an unfinished page, as one line of the
 * note. On a phone, Back removes the editor without telling it: a lesson that
 * was left out must still be left out when he comes back.
 */
import type { PageChoices } from '../types/commonplace';

/** How the line begins. */
export const CHOICES = '@choices: ';

/** Null when there is nothing to remember. Deletions are not kept: they are asked for again. */
export function writeChoices(choices: PageChoices | undefined): string | null {
  if (!choices) return null;
  const { as, ticks, names, takeYear, keepNumbers, split } = choices;
  const some = <T extends object>(x: T | undefined) => (x && Object.keys(x).length > 0 ? x : undefined);
  const said = JSON.stringify({ as: some(as), ticks: some(ticks), names: some(names), takeYear, keepNumbers, split });
  return said === '{}' ? null : `${CHOICES}${said}`;
}

export function readChoices(lines: string[]): { choices?: PageChoices } {
  const line = lines.find((l) => l.startsWith(CHOICES));
  if (!line) return {};
  try {
    const said = JSON.parse(line.slice(CHOICES.length)) as Partial<Record<keyof PageChoices, unknown>>;
    const all = <T,>(x: unknown, fits: (v: unknown) => v is T): Record<string, T> =>
      Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter((e): e is [string, T] => fits(e[1])));
    const isText = (v: unknown): v is string => typeof v === 'string';
    const isTick = (v: unknown): v is boolean => typeof v === 'boolean';
    const isAs = (v: unknown): v is NonNullable<PageChoices['as']>[string] => v === 'skip' || v === 'new' || v === 'that';
    return {
      choices: {
        as: all(said.as, isAs),
        ticks: all(said.ticks, isTick),
        remove: [],
        names: all(said.names, isText),
        ...(isTick(said.takeYear) ? { takeYear: said.takeYear } : {}),
        ...(isTick(said.keepNumbers) ? { keepNumbers: said.keepNumbers } : {}),
        ...(isText(said.split) ? { split: said.split } : {}),
      },
    };
  } catch {
    return {};
  }
}
