// Vitest setup (wired as `test.setupFiles` in vite.config.js).
//
// Two gaps every component suite here hit: `toBeInTheDocument()` and friends
// were not installed, and React Testing Library's automatic cleanup only runs
// under Vitest globals — so a second `render()` in the same file left the first
// tree in the DOM and queries found duplicates.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom has no pointer capture; Radix's toast and menus call it on pointerdown
// and throw without it.
if (typeof Element !== 'undefined') {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  // jsdom has no layout, so scrolling is a no-op instead of failing.
  Element.prototype.scrollIntoView ??= () => {};
}

// Radix's size hooks measure with ResizeObserver, which jsdom does not ship.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

afterEach(() => {
  // Tests that opt into the node environment have no DOM to clean up.
  if (typeof document !== 'undefined') cleanup();
});
