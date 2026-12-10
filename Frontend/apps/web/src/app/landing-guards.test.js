import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from './nav.config.js';
import { ROUTE_GUARDS, readProjectsItem, setupItem, teamBoardItem } from './route-guards.js';
import { landingGuard } from './landing.js';

/**
 * A permission split slipped through once: `/attendance/team` asked for
 * `attendance.approve` while its nav entry (and so the sign-in landing) asked
 * for `attendance.correct`. This test reads the real route tree and fails when
 * a route's guard is not the guard the landing would judge that path by.
 */
const source = readFileSync(new URL('../routes/index.jsx', import.meta.url), 'utf8');

/** `attendanceItem = item('attendance')` → the nav id behind the alias. */
const aliases = new Map(
  [...source.matchAll(/const (\w+) = item\('([\w-]+)'\);/g)].map((match) => [match[1], match[2]]),
);

const guardItems = { readProjectsItem, setupItem, teamBoardItem };

/** Each route path paired with the guard item its page is wrapped in. */
const guardedRoutes = [...source.matchAll(/path: '([^']+)'/g)]
  .map((match, index, all) => {
    const end = all[index + 1]?.index ?? source.length;
    const block = source.slice(match.index, end);
    const guard = block.match(/<RequirePermission item=\{(\w+)\}>/);
    const path = match[1].startsWith('/') ? match[1] : `/${match[1]}`;
    return guard ? { path, name: guard[1] } : null;
  })
  .filter(Boolean);

const routeGuardItem = (name) =>
  guardItems[name] ?? NAV_ITEMS.find((item) => item.id === aliases.get(name)) ?? null;

describe('route guards and the sign-in landing', () => {
  it('finds the guarded routes it is meant to protect', () => {
    expect(guardedRoutes.length).toBeGreaterThan(10);
    for (const route of guardedRoutes) {
      expect(routeGuardItem(route.name), `${route.path} uses ${route.name}`).toBeTruthy();
    }
    // Every route guard entry names a guard the landing can resolve.
    for (const entry of ROUTE_GUARDS) {
      expect(landingGuard(entry.path)?.requires).toEqual(entry.item.requires);
    }
  });

  it('does not split a route from the nav entry on the same path', () => {
    for (const route of guardedRoutes) {
      const nav = NAV_ITEMS.find((item) => item.path === route.path);
      if (!nav?.requires) continue;
      expect(nav.requires, `${route.path} nav entry asks for the route's permission`).toEqual(
        routeGuardItem(route.name).requires,
      );
    }
  });

  it('reads, for every route, the guard that route actually uses', () => {
    for (const route of guardedRoutes) {
      const own = routeGuardItem(route.name);
      const read = landingGuard(route.path);
      expect(read, `${route.path} has a landing guard`).toBeTruthy();
      expect(read.requires, `${route.path} asks for what ${route.name} asks for`).toEqual(
        own.requires,
      );
    }
  });
});
