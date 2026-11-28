import { http, HttpResponse } from 'msw';
import { can } from '@swams/permissions';
import { authState, isAuthorized } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { CYCLE_STATUSES, CYCLES, GOAL_STATUSES, GOALS, REVIEWS } from './fixtures.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

function error(status, code, message) {
  return HttpResponse.json({ code, message, requestId: requestId() }, { status });
}

function session() {
  const fixture = FIXTURES.sessions[authState.sessionKey ?? 'hr'] ?? FIXTURES.session;
  return { principal: fixture.principal, user: fixture.user };
}

function guard(request) {
  if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
  if (!can(session().principal, 'users.manage')) {
    return error(403, 'not_permitted', 'Performance administration needs people permission.');
  }
  return null;
}

const clone = (value) => JSON.parse(JSON.stringify(value));

export const performanceStore = {
  cycles: clone(CYCLES),
  goals: clone(GOALS),
  reviews: clone(REVIEWS),
};

export function resetPerformanceStore() {
  performanceStore.cycles = clone(CYCLES);
  performanceStore.goals = clone(GOALS);
  performanceStore.reviews = clone(REVIEWS);
}

const iso = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

/**
 * Performance mock (MOCK ONLY).
 *
 * Rules:
 *  - reads and writes require `users.manage` (HR people administration)
 *  - cycles move draft → active → closed; closing is refused while a review is
 *    still pending or in progress
 *  - goal weights per employee may not exceed 100
 *  - HR assigns and cancels reviews, but never writes a rating or a manager's
 *    assessment: the API has no endpoint that accepts those fields
 */
export const performanceHandlers = [
  http.get(`${API}/performance`, ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    return HttpResponse.json({
      cycles: performanceStore.cycles,
      goals: performanceStore.goals,
      reviews: performanceStore.reviews,
    });
  }),

  http.post(`${API}/performance/cycles`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (!body?.name?.trim()) return error(422, 'name_required', 'Give the cycle a name.');
    if (!iso(body.start) || !iso(body.end) || !iso(body.reviewDue)) {
      return error(422, 'dates_required', 'Start, end and review-due dates are required.');
    }
    if (body.start > body.end || body.end > body.reviewDue) {
      return error(422, 'invalid_period', 'Dates must run start → end → review due.');
    }
    const cycle = {
      id: `cyc_${Math.random().toString(36).slice(2, 8)}`,
      name: body.name.trim(),
      start: body.start,
      end: body.end,
      reviewDue: body.reviewDue,
      status: 'draft',
      participants: 0,
    };
    performanceStore.cycles.unshift(cycle);
    return HttpResponse.json({ cycle }, { status: 201 });
  }),

  http.patch(`${API}/performance/cycles/:id`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const cycle = performanceStore.cycles.find((row) => row.id === params.id);
    if (!cycle) return error(404, 'not_found', 'That cycle no longer exists.');
    const body = await request.json().catch(() => null);
    if (!CYCLE_STATUSES.includes(body?.status)) return error(422, 'invalid_status', 'Unknown cycle status.');
    const allowed = { draft: ['active'], active: ['closed'], closed: [] }[cycle.status] ?? [];
    if (!allowed.includes(body.status)) {
      return error(422, 'invalid_transition', 'That cycle transition is not allowed.');
    }
    if (body.status === 'closed') {
      const open = performanceStore.reviews.filter(
        (review) => review.cycleId === cycle.id && ['pending', 'in_progress'].includes(review.status),
      );
      if (open.length > 0) {
        return error(409, 'reviews_open', 'Complete or cancel every review before closing the cycle.');
      }
    }
    cycle.status = body.status;
    return HttpResponse.json({ cycle });
  }),

  http.post(`${API}/performance/goals`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    const cycle = performanceStore.cycles.find((row) => row.id === body?.cycleId);
    if (!cycle) return error(422, 'cycle_required', 'Choose a cycle.');
    if (!body?.employeeId) return error(422, 'employee_required', 'Choose an employee.');
    if (!body?.title?.trim()) return error(422, 'title_required', 'Give the goal a title.');
    const weight = Number(body.weight);
    if (!Number.isFinite(weight) || weight < 1 || weight > 100) {
      return error(422, 'weight_invalid', 'Weight must be between 1 and 100.');
    }
    const used = performanceStore.goals
      .filter((goal) => goal.employee.id === body.employeeId && goal.cycleId === body.cycleId)
      .reduce((sum, goal) => sum + goal.weight, 0);
    if (used + weight > 100) {
      return error(422, 'weight_total', 'Goals for this employee already use the full weight.');
    }
    const employee = performanceStore.goals.find(
      (goal) => goal.employee.id === body.employeeId,
    )?.employee ?? {
      id: body.employeeId,
      name: body.employeeName?.trim() || body.employeeId,
      initials: '',
    };
    const goal = {
      id: `goal_${Math.random().toString(36).slice(2, 8)}`,
      cycleId: cycle.id,
      employee,
      title: body.title.trim(),
      weight,
      progress: 0,
      status: 'on_track',
    };
    performanceStore.goals.unshift(goal);
    cycle.participants = new Set([
      ...performanceStore.goals.filter((row) => row.cycleId === cycle.id).map((row) => row.employee.id),
    ]).size;
    return HttpResponse.json({ goal }, { status: 201 });
  }),

  http.patch(`${API}/performance/goals/:id`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const goal = performanceStore.goals.find((row) => row.id === params.id);
    if (!goal) return error(404, 'not_found', 'That goal no longer exists.');
    const body = await request.json().catch(() => null);
    if (body?.progress !== undefined) {
      const progress = Number(body.progress);
      if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
        return error(422, 'progress_invalid', 'Progress must be between 0 and 100.');
      }
      goal.progress = progress;
    }
    if (body?.status !== undefined) {
      if (!GOAL_STATUSES.includes(body.status)) return error(422, 'invalid_status', 'Unknown goal status.');
      goal.status = body.status;
    }
    return HttpResponse.json({ goal });
  }),

  http.post(`${API}/performance/reviews`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    const cycle = performanceStore.cycles.find((row) => row.id === body?.cycleId);
    if (!cycle) return error(422, 'cycle_required', 'Choose a cycle.');
    if (!body?.employeeId) return error(422, 'employee_required', 'Choose an employee.');
    if (!body?.managerId) return error(422, 'manager_required', 'Choose the reviewing manager.');
    const exists = performanceStore.reviews.some(
      (review) =>
        review.cycleId === cycle.id &&
        review.employee.id === body.employeeId &&
        review.status !== 'cancelled',
    );
    if (exists) return error(409, 'review_exists', 'This employee already has a review in the cycle.');
    const employee =
      performanceStore.goals.find((goal) => goal.employee.id === body.employeeId)?.employee ?? {
        id: body.employeeId,
        name: body.employeeName?.trim() || body.employeeId,
        initials: '',
      };
    const review = {
      id: `rev_${Math.random().toString(36).slice(2, 8)}`,
      cycleId: cycle.id,
      employee,
      manager: {
        id: body.managerId,
        name: body.managerName?.trim() || body.managerId,
        initials: '',
      },
      status: 'pending',
      rating: null,
      summary: '',
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    performanceStore.reviews.unshift(review);
    cycle.participants = performanceStore.reviews.filter(
      (row) => row.cycleId === cycle.id && row.status !== 'cancelled',
    ).length;
    return HttpResponse.json({ review }, { status: 201 });
  }),

  http.patch(`${API}/performance/reviews/:id`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const review = performanceStore.reviews.find((row) => row.id === params.id);
    if (!review) return error(404, 'not_found', 'That review no longer exists.');
    const body = await request.json().catch(() => null);
    if (body?.status !== 'cancelled') {
      return error(403, 'manager_owned', 'Only the assigned manager completes an assessment.');
    }
    if (['completed', 'cancelled'].includes(review.status)) {
      return error(422, 'invalid_transition', 'That review is already closed.');
    }
    if (!body?.reason?.trim()) return error(422, 'reason_required', 'Record why the review was cancelled.');
    review.status = 'cancelled';
    review.summary = body.reason.trim();
    review.updatedAt = new Date().toISOString().slice(0, 10);
    return HttpResponse.json({ review });
  }),
];
