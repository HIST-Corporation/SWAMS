import { http, HttpResponse } from 'msw';
import { authState, isAuthorized } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { state as attendanceState } from '../../attendance/mocks/attendanceState.js';
import { TEAM_BOARD, summariseTeam } from '../../attendance/mocks/fixtures.js';
import { pendingLeaveRows } from '../../leave/mocks/handlers.js';
import { listTasks, nepalIso } from '../../tasks/mocks/store.js';
import { teamLeadContext } from '../../../mocks/teamScope.js';
import { HR_DASHBOARD, LEAVE_BALANCE, MANAGER_DASHBOARD, OWNER_DASHBOARD, ORG_DASHBOARD, ORG_OVERVIEW, PRESENCE, UPCOMING } from './fixtures.js';
import { STAFF_BOARDS } from './staffBoards.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

function error(status, code, message) {
  return HttpResponse.json({ code, message, requestId: requestId() }, { status });
}

/**
 * Dashboard mock handlers (contract requests 11–15, 25 and 26). MOCK ONLY — these
 * endpoints are not in the backend contract yet; the shapes here are what the
 * UI asked for and are asserted in `handlers.test.js`.
 *
 * Mock rules:
 *  - every route requires the bearer token the auth mock issued (401 else)
 *  - rows are static fixtures: nothing mutates, so the widgets can't fake a
 *    success the real API never gave.
 *
 * NOTE: `GET /tasks` (both the `?due=today` compact view and the full board)
 * lives in `features/tasks/mocks/handlers.js` since slice 8 — one store feeds
 * both views so Home and the board can never disagree.
 */
export const dashboardHandlers = [
  http.get(`${API}/leave/balance`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(LEAVE_BALANCE);
  }),

  http.get(`${API}/presence`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    // The strip is company-wide for every other role (unchanged); a team lead
    // reads presence as their pod, matching the board they can open.
    const team = teamLeadContext();
    if (!team) return HttpResponse.json(PRESENCE);
    const ids = new Set(team.memberIds);
    return HttpResponse.json({ ...PRESENCE, rows: PRESENCE.rows.filter((row) => ids.has(row.id)) });
  }),

  http.get(`${API}/org/overview`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(ORG_OVERVIEW);
  }),

  http.get(`${API}/events/upcoming`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(UPCOMING);
  }),

  http.get(`${API}/org/dashboard`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(ORG_DASHBOARD);
  }),

  /** HR action queue — pending leave/corrections, exceptions (role: hr). */
  http.get(`${API}/dashboard/hr`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(HR_DASHBOARD);
  }),

  /** Department capacity vs load, risks, approvals (role: manager). */
  http.get(`${API}/dashboard/manager`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(MANAGER_DASHBOARD);
  }),

  /**
   * The Team Lead board, composed on the server from the same stores the task
   * board, attendance board and leave queue use — so the dashboard can never
   * state a count the source screen disagrees with. Scope is the session's pod
   * (`teamScope`), never a fixture: a different team lead gets a different team.
   */
  http.get(`${API}/dashboard/team-lead`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const team = teamLeadContext();
    if (!team) {
      return error(403, 'not_team_lead', 'The team board belongs to a team-lead session.');
    }
    const today = nepalIso();
    const soon = new Date(`${today}T00:00:00Z`);
    soon.setUTCDate(soon.getUTCDate() + 3);
    const soonIso = soon.toISOString().slice(0, 10);

    const boardRows = TEAM_BOARD.rows.filter((row) => team.memberIds.includes(row.id));
    const summary = summariseTeam(boardRows);
    // The same rule the task board's team scope uses: pod work plus unassigned
    // work the lead may hand out.
    const tasks = listTasks().filter(
      (task) =>
        !task.closedAt &&
        (!task.assignee ||
          team.memberIds.includes(task.assignee.id) ||
          team.memberIds.includes(task.reviewer?.id)),
    );
    const active = tasks.filter((task) => task.lane !== 'done');
    const isOverdue = (task) => Boolean(task.due && task.due < today);
    const overdue = active.filter(isOverdue);
    const blocked = active.filter((task) => task.lane === 'revision');
    const review = active.filter((task) => task.lane === 'review');
    const unassigned = active.filter((task) => !task.assignee);
    const dueSoon = active.filter(
      (task) => task.due && task.due >= today && task.due <= soonIso,
    );

    const members = boardRows.map((row) => {
      const mine = active.filter((task) => task.assignee?.id === row.id);
      return {
        ...row,
        openTasks: mine.length,
        overdueTasks: mine.filter(isOverdue).length,
        highTasks: mine.filter((task) => task.priority === 'high').length,
      };
    });

    const PRIORITY = { high: 0, normal: 1, low: 2 };
    const workload = [...active]
      .sort((a, b) => {
        const byDue = String(a.due ?? '9999').localeCompare(String(b.due ?? '9999'));
        if (byDue !== 0) return byDue;
        return (PRIORITY[a.priority] ?? 1) - (PRIORITY[b.priority] ?? 1);
      })
      .slice(0, 6)
      .map((task) => ({
        id: task.id,
        title: task.title,
        lane: task.lane,
        priority: task.priority,
        due: task.due,
        overdue: isOverdue(task),
        assignee: task.assignee ?? null,
      }));

    const pendingLeave = pendingLeaveRows()
      .filter((row) => team.memberIds.includes(row.employee?.id))
      .map((row) => ({
        id: row.id,
        employee: row.employee,
        type: row.type,
        start: row.start,
        end: row.end,
      }));
    const pendingCorrections = (attendanceState.corrections ?? [])
      .filter(
        (row) => row.status === 'in_review' && team.memberNames.includes(row.requester),
      )
      .map((row) => ({ id: row.id, requester: row.requester, date: row.date }));

    return HttpResponse.json({
      asOf: today,
      scope: 'team',
      team: { id: team.id, leadId: team.leadId, headcount: summary.expected, ...summary },
      members,
      tasks: {
        active: active.length,
        overdue: overdue.length,
        blocked: blocked.length,
        review: review.length,
        unassigned: unassigned.length,
        dueSoon: dueSoon.length,
      },
      workload,
      blockers: blocked.map((task) => ({
        id: task.id,
        title: task.title,
        lane: task.lane,
        assignee: task.assignee ?? null,
      })),
      approvals: { pendingLeave, pendingCorrections },
    });
  }),

  /** Org-wide aggregates, headcount, approvals inbox (role: owner). */
  http.get(`${API}/dashboard/owner`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json(OWNER_DASHBOARD);
  }),

  /**
   * The signed-in persona's own work board (contract request 26). The ROLE is
   * read from the session the auth mock issued — never from a query parameter —
   * so one demo account can never ask for another persona's queue.
   */
  http.get(`${API}/staff/board`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const session = FIXTURES.sessions[authState.sessionKey ?? 'hr'];
    const staffRole = session?.user?.staffRole;
    if (!staffRole) {
      return error(403, 'not_a_staff_board', 'The staff board belongs to a staff session.');
    }
    const board = STAFF_BOARDS[staffRole];
    if (!board) return error(404, 'board_not_found', 'This role has no board yet.');
    return HttpResponse.json(board);
  }),
];
