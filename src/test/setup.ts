import '@testing-library/jest-dom/vitest';

// What the editor asks of a browser and jsdom does not have.
Element.prototype.scrollIntoView ??= () => {};
Document.prototype.elementFromPoint ??= () => null;
globalThis.CSS ??= { escape: (s: string) => s.replace(/["\\]/g, '\\$&') } as typeof CSS;
