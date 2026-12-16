# HR administration extension — implementation record

Status: implemented and verified against the mock-first frontend (`2026-11-28`).
Scope: `apps/web` HR workspace, preserving the Staff, owner, manager and team-lead experiences.

## What already existed (reused, not rebuilt)

- Six-role model (`staff`, `team_lead`, `manager`, `hr`, `owner`, `super_admin`) and the separate
  `apps/console` platform realm.
- `HomePage` role boards, `KpiRow`, `WorkforcePanel`, `SessionBand`, `PunchCard`, `TodayTasks`,
  `ComingUpCard`, `NeedsYou`, owner/manager-only gates (`OrgTrendChart`, `DepartmentBars`,
  `OrgInsights`, `TodayMeetings`, `BenchmarkTable`, `TeamNow`).
- Leave and attendance correction mocks and reviewer queues, dashboard HR payload
  (`GET /dashboard/hr`) with its own `useHrDashboard()` query.
- Payroll fixtures, structures, run/workflow, payslips, reports and self-service payroll page.
- Design tokens, `@swams/ui` patterns, TanStack Query key factories, MSW, Zod validation,
  permission `can()`/bundles, route and navigation guards, English/Nepali catalogs.

## Permissions

- Added **one** key: `recruitment.manage` (`packages/permissions/src/keys.js`), granted only in the
  `hr` bundle. Every other operation reuses an existing key:
  - people directory/profile/lifecycle/documents: `users.manage` (reads also need `team.read`)
  - recruitment: `recruitment.manage`
  - performance, policies/templates, HR reports: `users.manage`
  - payroll org lens: `payroll.view` to open, `payroll.manage` to process; audit tab reads the
    existing run history under `payroll.view`
  - approvals: `leave.approve`
  - attendance records nav: `attendance.approve` (the team board's route guard)
- HR deliberately does not gain owner analytics, platform administration, or unrestricted payroll
  override. No new “Admin” role was introduced.

## Newly implemented

### People

- `apps/web/src/mocks/people.js` + `peopleStore.js`: one canonical, mutable employee store shared by
  the directory, profile, recruitment hire hand-off and headcount. 16 seeded employees, departments,
  teams, documents, lifecycle history and a store-level activity feed.
- `features/people`: mock handlers (`/people/meta`, `/people`, `/people/documents`, `/people/:id`,
  create/update/status/document endpoints), API + hooks, directory with search/filters/CSV export,
  10-section employee profile (overview, personal, employment, department/team, attendance, leave,
  compensation read from payroll, documents, activity), lifecycle status transitions with reasons,
  documents register. Personal fields, documents and compensation are stripped server-side for
  sessions without permission. Document uploads originally stored metadata only; file bytes and the self-service request flow were added on 2026-12-16 — see [people-and-documents.md](people-and-documents.md).

### Onboarding and offboarding register

- `apps/web/src/mocks/checklists.js` holds the two checklist templates (nine items each, with a
  category, an owning role and a due offset). Checklist instances live in the shared people store,
  so they are one record with the employee rather than a second list of people.
- Lifecycle events open the register: creating an employee or hiring a candidate starts onboarding
  (source `joined` / `recruitment`), and a move to the notice period starts offboarding from the
  change's effective date. Withdrawing notice (notice → active) cancels that checklist instead of
  deleting it; every start, tick, reopen and completion is written to the employee's own history.
- `features/people`: `/people/checklists` and `/people/:id/checklists` (HR only), item toggle endpoint
  with `checklist_closed` / `no_change` guards. The page (`PeopleChecklistsPage`) lists checklists per
  person with progress, outstanding and overdue counts, and opens the items beside the list; completed
  and cancelled rows are hidden until asked for. The employee profile gained a Checklists tab that
  shows the same record read-only to everyone else and lets HR start a missing register.
- Due dates are offsets from the checklist's start date and are shown as schedules, not statutory
  deadlines. There is no notification or escalation job.

### Recruitment

- `features/recruitment`: jobs, candidates, staged pipeline (applied → screening → shortlisted →
  interview → assessment → offer → hired/rejected), interviews (schedule/complete/cancel).
- Hiring calls the shared employee store, stamps `employeeId` on the candidate and refuses a second
  hire; rejection requires a note.
- New i18n namespace `recruitment` (en + ne).

### Payroll workspace

- Registered the existing payroll handlers and added: `POST /payroll/run`, `GET /payroll/reports`,
  `GET/PATCH /payroll/settings`; org payslip rows carry server-computed totals.
- `features/payroll` API/hooks/workspace with six tabs (processing, structures, employees,
  payslips, reports, settings), guarded workflow transitions (exceptions before approval, note for
  approval, explicit confirmation for publish), sample configuration labelled as such.
- The existing staff salary page remains the self-service path.

### Performance

- `features/performance`: cycles (draft → active → closed; closing is blocked while a review is
  pending or in progress), weighted goals per employee and cycle (the 100-point budget is enforced
  server-side), and review assignment. HR schedules and cancels reviews, but the mock API has no
  endpoint that writes a rating or a manager's assessment.
- New `performance` catalog (en + ne).

### Policies and templates

- `features/policies`: policy records with category, version, owner, effective/review dates and
  summary; drafts publish explicitly and archived records keep their history plus the archive reason.
  Template records capture recurring HR forms as text metadata — no file is uploaded or served.
  Review dates surface as overdue/due-soon/scheduled, explicitly labelled as a schedule rather than
  a legal compliance claim.
- New `policies` catalog (en + ne).

### HR reports

- `/reports/hr` derives workforce, recruitment, payroll and document registers from the owning
  features' public hooks, and exports exactly the rows on screen. The route uses `users.manage`
  because the payroll report contains salary data that `reports.read` alone must not reveal.

### Staff requests and document files (2026-12-16 update)

- Staff use `/my-record` to view their record and send salary, bank account, or document requests
  with an optional file. Failed document file uploads retry on the same request using
  `sessionStorage` key `swams.myRecord.pendingRetry`.
- HR review requests in `/approvals` under **Staff change requests**, download attached files, and
  approve or reject. Approval applies changes in one transaction with a row lock.
- HR add, edit, replace files, download, and remove employee documents on the profile **Documents**
  tab. Files share the Postgres storage fields and download route with staff requests.
- HR edit phone, address, date of birth, citizenship number, PAN number, and emergency contact on
  the profile **Personal** tab with **Edit personal details**. Only sessions that can open the
  employee profile can read these fields; staff accounts cannot, and editing needs `users.manage`.
- See [people-and-documents.md](people-and-documents.md) for exact HR screen paths, file rules,
  and verification steps.

### Payroll audit

- A seventh payroll tab reads the run's existing history with a stage filter and CSV export. It is
  labelled as a workflow trail, not evidence of a bank transfer or disbursement.

### Approvals and dashboard entry points

- `features/approvals`: one queue combining leave and attendance corrections, linked to the existing
  feature pages.
- HR dashboard queue rows now open `/leave?request=<id>` and
  `/attendance/corrections?request=<id>`; both pages accept a focused request and offer “show all”.
- Existing owner/manager-only blocks remain gated; HR sees its three statistics, two queues,
  workforce panel, punch card/tasks and Coming Up / Needs You.

### Navigation, routes, i18n

- HR-visible nav items: attendance records, approvals, employee directory, employee documents,
  onboarding & offboarding, recruitment, performance, policies and templates, HR reports; new routes
  `/people`, `/people/documents`, `/people/checklists`, `/people/:id`, `/recruitment`, `/performance`,
  `/policies`, `/reports/hr`, `/approvals` with permission guards. Staff sidebar unchanged.
- New `people`, `recruitment`, `performance` and `policies` catalogs (en/ne), plus
  nav/dashboard/leave/attendance/payroll/reports keys;
  catalog parity test enforces identical key sets and non-empty values.
- Accessible separators, labelled dialogs, focus handling and visible selected states; `PreviewNotice`
  gained an optional `ns` prop (backward compatible).

## What remains incomplete

- The target 12-group HR sidebar is covered through people (with the onboarding/offboarding
  register), recruitment, payroll (with audit), performance, policies/templates, HR reports,
  approvals and the attendance/leave queues. Not yet built as dedicated surfaces: positions/job
  titles administration, communication & engagement, shift/overtime/timesheet administration,
  leave type/policy administration.
- Checklist due dates are schedule reminders only: no notifications, reminders or escalation are sent,
  and the templates are fixed in code rather than editable by HR.
- Payroll audit is a workflow trail only; no disbursement or bank-transfer tracking exists.
- Payroll amounts, contribution/tax rates and attendance/leave reconciliation are **sample
  fixtures**; no statutory calculation is claimed.
- Document uploads now store file bytes in Postgres (up to 5 MB, PDF/image/Word/text). See [people-and-documents.md](people-and-documents.md).
- All permissions are frontend UX gates over MSW. A real backend must enforce the same rules.

## Verification (run from `Frontend/`)

| Command | Result |
|---|---|
| `pnpm lint` | pass — 0 errors, 2 pre-existing `no-console` warnings in `apps/web/diag-messages.mjs`; JS-only and import-boundary checks pass |
| `pnpm test` | pass — 82 files, 846 tests |
| `pnpm build` | pass — 4/4 Turbo tasks |
| `pnpm e2e` | pass — 30/30 across desktop 1280 and mobile 360 (theme + contrast specs) |

Added contract tests:

- `features/people/mocks/handlers.test.js` — auth 401, permission 403, filters, create, duplicate
  email, hidden restricted fields, reasoned lifecycle transitions, metadata-only documents,
  checklist register isolation, auto-start on joining/notice, item toggle and closing guard.
- `features/recruitment/mocks/handlers.test.js` — auth/permission, job validation, candidate create,
  rejection reason, hire→employee exactly once, interview scheduling and cancellation.
- `features/payroll/mocks/handlers.test.js` — org lens, exception gate, review→approval→finalize→publish
  guards, permission and self-scope refusals.
- `features/performance/mocks/handlers.test.js` — auth/permission, cycle dates, close blocked by
  open reviews, 100-point weight budget, cancellation-only review writes, duplicate review.
- `features/policies/mocks/handlers.test.js` — auth/permission, duplicate version, review-date order,
  publish requires a summary, archive requires a reason and keeps the record, template validation.

E2E notes: the HR dashboard spec previously expected owner-only analytics on the HR home; it now
asserts the required HR board and the absence of those gated blocks. The contrast audit’s home panels
gained a real border, and the messages rail’s selected chip gained a visible ring; both audits pass
at 1280 and 360 in light and dark.

Responsive/theme audit: the people directory/profile/documents, recruitment, payroll (including the
audit tab), performance, policies and HR reports were opened at 360, 768 and 1280 in light and dark
(54 states) and checked for document overflow, clipped controls, off-screen controls and console
errors. One issue was found and fixed: the people table's 52rem min-width widened the page on small
screens; it now scrolls inside its own card (`min-w-0` + paint containment). All 54 states pass.
