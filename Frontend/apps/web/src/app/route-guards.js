/**
 * The guards some routes wrap their page in. The post-sign-in landing reads
 * these first, so a page is judged exactly as its route judges it, even where
 * no sidebar entry describes the page (settings setup) or the entry is newer
 * than the route.
 */
export const readProjectsItem = {
  id: 'project-read',
  enabled: true,
  requires: { permission: 'projects.read', entitlement: 'tasks' },
};

export const setupItem = {
  id: 'org-setup',
  enabled: true,
  requires: { permission: 'settings.manage' },
};

export const teamBoardItem = {
  id: 'team-board',
  enabled: true,
  requires: { permission: 'attendance.approve', entitlement: 'attendance' },
};

/** `path` → the guard item the route for that path wraps its page in. */
export const ROUTE_GUARDS = [
  { path: '/attendance/team', item: teamBoardItem },
  { path: '/work/projects', item: readProjectsItem },
  { path: '/setup', item: setupItem },
];
