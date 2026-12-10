import { NAV_ITEMS } from './nav.config.js';
import { pathAccess } from './nav-access.js';

/**
 * Where a fresh session lands (Section 7.3): the page it asked for when it can
 * open it, otherwise its own home. Without this, a session that took over from
 * another user's page lands on a designed denial ("You don't have access").
 *
 * A path no nav entry owns keeps the requested page: only the guard for that
 * route can judge it.
 *
 * @param {string} path
 * @param {{ principal?: object|null, entitlements?: string[] } | null} session
 * @returns {string}
 */
export function landingPath(path, session) {
  if (!session?.principal) return path;
  const access = pathAccess(path, NAV_ITEMS, session.principal, session.entitlements ?? []);
  return access === 'hidden' || access === 'locked' ? '/dashboard' : path;
}
