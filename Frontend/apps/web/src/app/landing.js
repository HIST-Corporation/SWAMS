import { NAV_ITEMS } from './nav.config.js';
import { ROUTE_GUARDS } from './route-guards.js';
import { navState } from './nav-access.js';

/**
 * Every guard a route can ask for, longest path first: the route's own guard
 * when it has one (ROUTE_GUARDS), otherwise the sidebar entry that owns the
 * page. Route guards win on a tie, so `/work/projects` is judged as the project
 * read guard.
 */
const GUARDS = [...ROUTE_GUARDS, ...NAV_ITEMS.map((item) => ({ path: item.path, item }))]
  .filter((guard) => guard.path)
  .sort((a, b) => b.path.length - a.path.length);

/**
 * The guard the landing will judge a path by, or null when no guard owns it.
 * Exported so a test can prove every route guard is the one read here.
 *
 * @param {string} path
 * @returns {object|null}
 */
export function landingGuard(path) {
  const clean = String(path).split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return GUARDS.find((entry) => clean === entry.path || clean.startsWith(`${entry.path}/`))?.item ?? null;
}

/**
 * Where a fresh session lands (Section 7.3): the page it asked for when it can
 * open it, otherwise its own home — never the designed denial page. A path no
 * guard owns keeps the requested page; only its route can judge it.
 *
 * @param {string} path
 * @param {{ principal?: object|null, entitlements?: string[] } | null} session
 * @returns {string}
 */
export function landingPath(path, session) {
  if (!session?.principal) return path;
  const guard = landingGuard(path);
  if (!guard) return path;

  const access = navState(guard, session.principal, session.entitlements ?? []);
  return access === 'hidden' || access === 'locked' ? '/dashboard' : path;
}
