/**
 * What a key means as a command. With the Arabic layout on, the key Z writes
 * “ئ”, and Ctrl+Z is still meant as Ctrl+Z: then its place on the keyboard says.
 */
export function commandOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'> & Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>>): string {
  // With Ctrl held, a key that writes a letter elsewhere means that letter: Shift and the key Z write "~" in Arabic.
  const isSign = (e.ctrlKey || e.metaKey) && /^Key/.test(e.code) && !/[a-z]/i.test(e.key);
  if (e.key.length !== 1 || (e.key <= '~' && !isSign)) return e.key;
  const own = /^(?:Key|Digit)(.)$/.exec(e.code)?.[1];
  if (own) return e.shiftKey ? own : own.toLowerCase();
  if (e.code === 'Slash') return e.shiftKey ? '?' : '/';
  return e.key;
}

/**
 * Whether something else on the screen waits for the keys: a window, a marked
 * cell, an open list or menu. One-letter commands keep out of its way.
 */
export const keysTaken = (): boolean => !!document.querySelector('[aria-modal="true"], [data-takes-keys]');
