const ARABIC = /\p{Script=Arabic}/u;

export const hasArabic = (text: string | undefined): boolean => !!text && ARABIC.test(text);

/** For `lang`: spaced-out capitals switch off by it, and a screen reader picks its voice by it. */
export const langOf = (text: string | undefined): 'ar' | undefined => (hasArabic(text) ? 'ar' : undefined);

/** The way a text runs, by its first letter: what `dir="auto"` decides, for a line that must follow another text. */
export const dirOf = (text: string): 'rtl' | 'ltr' => (/^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ? 'rtl' : 'ltr');

/** Whether a name has to be kept to itself in a line, so that the line does not take it apart. */
export const runsOtherwise = (name: string, line: 'rtl' | 'ltr' = 'ltr'): boolean => dirOf(name) !== line || (line === 'ltr' && hasArabic(name));

/** Two letters that stand for a person. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const last = parts[parts.length - 1];
  if (hasArabic(name)) {
    // Not the article, which half of all surnames share; and two initials must not join up as a word.
    const letter = (word: string) => word.replace(/^ال(?=\p{L}{2})/u, '').charAt(0);
    return parts.length === 1 ? letter(parts[0]) : `${letter(parts[0])}\u{200C}${letter(last)}`;
  }
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0].charAt(0) + last.charAt(0)).toUpperCase();
}
