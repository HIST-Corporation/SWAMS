import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from './nav.config.js';
import { landingGuard } from './landing.js';

/**
 * A permission split slipped through once: `/attendance/team` asked for
 * `attendance.approve` while its sidebar entry (and so the sign-in landing)
 * asked for `attendance.correct`. This test walks the real route tree, reads
 * the guard each route's page is wrapped in, and fails when the landing or the
 * sidebar would judge that path by a different permission.
 */
const { routes } = await import('../routes/index.jsx');

const guardedPages = [];
async function collect(list, parent = '') {
  for (const route of list) {
    const path = !route.path
      ? parent
      : route.path.startsWith('/')
        ? route.path
        : `${parent.replace(/\/$/, '')}/${route.path}`;
    if (route.lazy) {
      const { Component } = await route.lazy();
      if (Component?.guard) guardedPages.push({ path, item: Component.guard });
    }
    if (route.children) await collect(route.children, path);
  }
}
await collect(routes);

describe('route guards and the sign-in landing', () => {
  it('finds the guarded pages', () => {
    expect(guardedPages.length).toBeGreaterThan(10);
    for (const page of guardedPages) expect(page.item, page.path).toBeTruthy();
  });

  it('reads, for every route, the guard that route actually uses', () => {
    for (const { path, item } of guardedPages) {
      expect(landingGuard(path), `${path} has a landing guard`).toBeTruthy();
      expect(landingGuard(path).requires, `${path} asks for what its page asks for`).toEqual(
        item.requires,
      );
    }
  });

  it('does not split a route from the sidebar entry on the same path', () => {
    for (const { path, item } of guardedPages) {
      const nav = NAV_ITEMS.find((entry) => entry.path === path);
      if (!nav?.requires) continue;
      expect(nav.requires, `${path} sidebar entry asks for the page's permission`).toEqual(
        item.requires,
      );
    }
  });
});
