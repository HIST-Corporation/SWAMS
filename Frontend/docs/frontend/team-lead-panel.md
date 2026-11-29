# Team Lead panel

Audit and implementation record for the `team_lead` experience. This is the
operational counterpart of the HR and Manager panels: a first-line lead who
coordinates an assigned team's work, attendance and availability — not an
administrator of the organization.

Scope rule: the role id is `team_lead` (unchanged), and everything here reuses
the existing task, attendance, leave, calendar, messaging and reporting
modules. No second dashboard, task store, chat, or permission system.

## 1. What existed before this work

| Area | State | Where |
| --- | --- | --- |
| Team lead home board | Existed but shallow — three tiles, a task list, blockers; every value came from one static fixture, not from the screens it linked to | `features/dashboard/pages/HomePage.jsx` (local `TeamLeadPanel`) |
| Role + permission bundle | Complete: `team_lead` with `tasks.manage`, `attendance.approve`, `leave.approve`, `reports.read`… | `packages/permissions` |
| Route guards | Complete: `RequirePermission` + nav config | `routes/index.jsx`, `app/nav.config.js` |
| Task board | Complete for coordination, but the mock served every task to every role and any role with `tasks.manage` could reshape columns | `features/tasks` |
| Attendance team board | Existed, returned the whole company team board | `features/attendance/mocks/handlers.js` |
| Corrections queue | Existed, unfiltered; any `attendance.approve` holder could decide any request | same |
| Leave queue | Existed, unfiltered, behind `leave.approve` | `features/leave/mocks/handlers.js` |
| Workload view | Missing | — |
| Team directory | Static sample rows (read-only) | `features/team/pages/TeamPage.jsx` |
| Projects, goals, announcements, escalation records, sub-report pages | Not implemented anywhere in the frontend | — |

So the gap was not "no UI" — it was **scope**: the team lead saw a company-wide
board and could act on records outside their pod, and the dashboard's numbers
were not derived from the records the links opened.

## 2. What changed

### Team scope resolved from the session

`apps/web/src/mocks/teamScope.js`:

- `TEAM_PODS` — demo pod `pod_engineering`, lead `u_anita`, members
  `u_anita, u_priya, u_james, u_tina, u_prakash, u_sunita, u_bibek`
  (the attendance team board's eight people minus the department manager).
- `sessionIdentity()`, `podForUser(user)`, `teamLeadContext()` — the last
  returns the pod only for a `team_lead` session and fails closed otherwise.

No handler reads a team id or "the first team" from the request. The pod comes
from the authenticated session user; fixtures are labelled as sample data in
the UI.

### Server-side scoping in the mock (the contract the backend must keep)

| Endpoint | Team lead behaviour |
| --- | --- |
| `GET /tasks?scope=team` | Pod tasks (assignee or reviewer in the pod) plus unassigned tasks the lead could hand out. Default scope for `team_lead` is `team`. |
| `PATCH/POST /tasks` | `canWrite` limited to pod records; `assigneeId`/`reviewerId` outside the pod → `403 assignee_out_of_scope`. Column templates/lanes are `hr|manager|owner` only (`canManage` false). |
| `GET /attendance/team` | Board reduced to pod rows. |
| `GET /attendance/corrections` | Own + pod requests only. |
| `POST /attendance/corrections/:id/decision` | Request outside the pod → `403 out_of_scope`. |
| `GET /leave/requests` (pending/all) | Pod employees only. |
| Leave decision | Request outside the pod → `403 out_of_scope`. |
| `GET /presence` | The Home presence strip is the lead's pod; every other role keeps the company roster it saw before. |
| `GET /team` | Team directory: pod rows and pod task counts for a lead; the company roster for every other role. Served by `features/team/mocks/handlers.js` — the page no longer reads fixtures directly. |
| `GET /dashboard/team-lead` | Composed from the task store, the team board and the leave queue; other roles get `403 not_team_lead`. |

The dashboard is composed rather than stored, so a task moved on the board, a
correction decided, or a leave request approved changes the home figures on
the next query — one source of truth, no drifting fixture.

### UI

- **Home** (`features/dashboard/components/TeamLeadBoard.jsx`): four KPI tiles
  (members/presence, active tasks, overdue + due soon, on leave), an
  actionable *Needs attention* list linking to `/work/tasks?focus=…`,
  `/attendance/corrections`, `/leave`; *My team today* with presence, open and
  overdue counts; a workload table with overdue highlighting and blocked work;
  quick links to the board, workload, attendance board and leave queue.
  Loading, error and empty states; en/ne; BS/AD dates via `formatDateAd`.
- **Task board** (`features/tasks/pages/TasksPage.jsx`): filter chips
  *All work / Waiting for review / Overdue / Blocked / Unassigned* and an
  `?assignee=` member filter, both reflected in the URL so the dashboard can
  deep-link. The scope note states the slice being shown. Filters only narrow
  the payload the server already scoped — they are not a security boundary.
- **Workload** (`features/team/pages/TeamWorkloadPage.jsx`, route
  `/team/workload`, nav under People, `tasks.manage`): per-member open, high
  priority, overdue and next due, sorted by pressure, with links to the board
  filtered by that member. It counts tasks and due dates and says so — SWAMS
  has no effort or capacity model, so no percentage is claimed.
- **i18n**: new `teamLead` namespace (en + ne), `tasks.focus.*`,
  `tasks.scope.team`, `nav.teamWorkload`.

## 3. Role responsibility matrix

| Operation | Staff | Team lead | Manager | HR | Owner |
| --- | --- | --- | --- | --- | --- |
| Own tasks / attendance / leave | self-service | self-service | self-service | self-service | self-service |
| Team task board, workload, assignment within pod | — | **owns** | department | yes | read |
| Task review / push back | own review | **owns (pod)** | yes | yes | — |
| Task column configuration | — | — | yes | yes | — |
| Team attendance board | — | **owns (pod)** | department | organization | — |
| Attendance correction decision | request own | **first level (pod)** | yes | yes | — |
| Leave decision | request own | **first level (pod)** | yes | yes | — |
| Team directory / availability | read | **read (pod)** | yes | yes | yes |
| Payroll, salary, recruitment, HR policy, employee status | — | **denied** | — | owns | billing only |
| Org settings, audit, executive analytics | — | **denied** | — | yes | read/analytics |
| Console / platform administration | — | **denied** | — | — | — |

Enforced in the UI by nav visibility (`requires`), route guards
(`RequirePermission`), component-level permission reads and the mock's
authorization checks. A backend must enforce the same rules; the frontend
checks are UX gates, not security.

## 4. Tests

Focused coverage added:

- `tasks/mocks/handlers.test.js` — team scope, `canManage` false, hidden
  out-of-pod task, `403` on editing it, `403 assignee_out_of_scope` on assign
  and create, `201` on a pod assignment.
- `dashboard/mocks/handlers.test.js` — composed payload consistency (headcount
  matches members, only pod members, overdue ≤ active, workload and leave rows
  belong to members), `403 not_team_lead` for HR.
- `tasks/pages/TasksPage.test.jsx` — harness now provides a router because the
  page reads URL filters.
- `e2e/team-lead.spec.js` — signs in as the Team Lead through the real login
  flow: pod-only home board and presence, an attention row opening its focused
  task view, the workload page listing the pod and linking to a member's
  filtered board, and a staff session denied `/team/workload`. Runs at 1280 and
  360.

## 5. Remaining work (honest)

- **No dedicated pages yet** for: team projects/milestones, team goals,
  announcements, escalation records, task-review queue, and the report family
  (productivity, attendance, workload, project progress). The existing
  `/reports`, `/calendar`, `/meetings`, `/messages`, `/team` routes are reused;
  the sidebar does not advertise pages that do not exist.
- **Escalation** is a workflow concept here, not a stored record: there is no
  escalation entity, recipient tracking or response history. It needs a
  contract before it can be built honestly.
- **Handover notes and dependencies** exist only as task notes/checklists; there
  is no dependency graph.
- **Meetings/announcements** reuse the existing meetings and messaging mock;
  team-scoped announcement authority is not modelled.
- **Pod membership is a demo fixture.** Production team membership must come
  from the organization directory (contract request 30), and the backend must
  re-derive scope per request.
- **Recurring tasks** are supported only through the existing task templates;
  no new scheduler was added.
- Team directory rows are still demo records; production must serve them from the org directory.
