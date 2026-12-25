import { afterEach, beforeEach, vi } from 'vitest';

/** His clock: no time passes while he types, however slow the machine is, until he pauses. */
export function hisClock(): { pause: () => void } {
  let now = Date.now();
  beforeEach(() => void vi.spyOn(Date, 'now').mockImplementation(() => now));
  afterEach(() => void vi.restoreAllMocks());
  return { pause: () => void (now += 5000) };
}
