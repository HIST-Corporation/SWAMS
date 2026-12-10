/**
 * Route guards that are not the sidebar entry for their page. A route whose
 * guard differs from its nav entry must be listed here so the post-sign-in
 * landing judges the page exactly as the route does (`/attendance/team` opens
 * for a team lead on `attendance.approve`, while its nav entry asks for
 * `attendance.correct`).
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
