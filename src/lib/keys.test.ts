import { describe, expect, it } from 'vitest';
import { commandOf } from './keys';

describe('commandOf', () => {
  const key = (key: string, code = '', shiftKey = false) => commandOf({ key, code, shiftKey });

  it('is the letter itself, whatever key it stands on', () => {
    expect([key('z', 'KeyW'), key('Z', 'KeyZ', true), key('/', 'Digit7', true), key('Enter', 'Enter'), key('a')]).toEqual(['z', 'Z', '/', 'Enter', 'a']);
  });

  it('goes by the place of the key when the layout is Arabic', () => {
    expect([key('ئ', 'KeyZ'), key('ى', 'KeyN'), key('١', 'Digit1'), key('ظ', 'Slash'), key('؟', 'Slash', true)]).toEqual(['z', 'n', '1', '/', '?']);
    expect(key('é', 'Unknown')).toBe('é');
  });

  it('Shift writes other signs there, and Ctrl still means the letter', () => {
    expect(commandOf({ key: '~', code: 'KeyZ', shiftKey: true, ctrlKey: true })).toBe('Z');
    expect(commandOf({ key: 'z', code: 'KeyY', shiftKey: false, ctrlKey: true })).toBe('z');
    expect(commandOf({ key: '~', code: 'Backquote', shiftKey: true, ctrlKey: true })).toBe('~');
    expect(key('~', 'KeyZ', true)).toBe('~');
  });
});
