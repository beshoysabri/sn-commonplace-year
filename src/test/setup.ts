import '@testing-library/jest-dom/vitest';

// What the editor asks of a browser and jsdom does not have.
Element.prototype.scrollIntoView ??= () => {};
Document.prototype.elementFromPoint ??= () => null;
globalThis.CSS ??= { escape: (s: string) => s.replace(/["\\]/g, '\\$&') } as typeof CSS;

// Between two tests the worker answers vitest. A long file of quick ones would be taken for one that hangs.
const later = globalThis.setTimeout;
afterEach(() => new Promise<void>((done) => void later(done, 0)));
