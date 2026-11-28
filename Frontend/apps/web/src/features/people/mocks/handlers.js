import { http, HttpResponse } from 'msw';
import { authState, isAuthorized } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { PEOPLE_DEPARTMENTS, PEOPLE_TEAMS } from '../../../mocks/people.js';
import {
  addDocument,
  changePersonStatus,
  createPerson,
  emailTaken,
  getPerson,
  listDocuments,
  listPeople,
  updatePerson,
} from '../../../mocks/peopleStore.js';
import { can, scopeFor } from '@swams/permissions';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

function error(status, code, message) {
  return HttpResponse.json({ code, message, requestId: requestId() }, { status });
}

/** The signed-in principal and user, read from the mock session — never a param. */
function session() {
  const fixture = FIXTURES.sessions[authState.sessionKey ?? 'hr'] ?? FIXTURES.session;
  return { principal: fixture.principal, user: fixture.user };
}

function forbidden() {
  return error(403, 'not_permitted', 'This action needs people administration permission.');
}

function canSeeCompensation(principal) {
  return can(principal, 'payroll.view') && scopeFor(principal) === 'organization';
}

/** Restricted sections are removed server-side, not hidden in the browser. */
function detailPayload(person, principal, user) {
  const isSelf = person.id === user?.id;
  const canEdit = can(principal, 'users.manage');
  const canSeePersonal = canEdit || isSelf;
  const allowCompensation = canSeeCompensation(principal) || (isSelf && can(principal, 'payroll.view'));
  const canSeeDocuments = canEdit || isSelf;

  const payload = { ...person };
  if (!canSeePersonal) {
    payload.personal = null;
    payload.phone = null;
    payload.address = null;
  }
  if (!canSeeDocuments) payload.documents = [];
  return {
    person: payload,
    access: {
      isSelf,
      canEdit,
      canSeePersonal,
      canSeeDocuments,
      canSeeCompensation: allowCompensation,
      canApproveLeave: can(principal, 'leave.approve'),
      canSeeAttendance: can(principal, 'attendance.read'),
    },
  };
}

function validate(input, { partial = false } = {}) {
  if (!partial || input.name !== undefined) {
    if (!input.name?.trim() || input.name.trim().length < 2) return 'name_required';
  }
  if (!partial || input.email !== undefined) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email ?? '')) return 'email_invalid';
  }
  if (!partial || input.dept !== undefined) {
    if (!PEOPLE_DEPARTMENTS.includes(input.dept)) return 'dept_required';
  }
  if (!partial || input.designationKey !== undefined) {
    if (!input.designationKey) return 'designation_required';
  }
  if (!partial || input.joinDate !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.joinDate ?? '')) return 'join_date_required';
  }
  return null;
}

/**
 * People mock handlers (MOCK ONLY). The directory, profile, lifecycle and
 * document metadata the HR workspace runs on; there is no people backend yet.
 *
 * Mock rules:
 *  - every route requires the bearer token the auth mock issued (401 else)
 *  - reads require `team.read`; writes require `users.manage`
 *  - personal fields, documents and compensation are filtered server-side
 *  - employment changes are transitions, never deletions, and are recorded in
 *    the employee's own history
 *  - document uploads store METADATA ONLY (`storage: 'metadata_only'`)
 */
export const peopleHandlers = [
  http.get(`${API}/people/meta`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal } = session();
    if (!can(principal, 'team.read')) return error(403, 'not_permitted', 'No directory access.');
    return HttpResponse.json({
      departments: PEOPLE_DEPARTMENTS,
      teams: PEOPLE_TEAMS,
      designations: [
        'ceo',
        'hrManager',
        'hrOfficer',
        'engineeringManager',
        'frontendLead',
        'frontend',
        'backend',
        'qa',
        'devops',
        'design',
        'marketing',
        'finance',
        'support',
      ],
      employmentTypes: ['full_time', 'contract', 'probation', 'intern'],
      statuses: ['active', 'on_leave', 'notice', 'former', 'archived'],
    });
  }),

  http.get(`${API}/people`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal } = session();
    if (!can(principal, 'team.read')) return error(403, 'not_permitted', 'No directory access.');
    const params = new URL(request.url).searchParams;
    const rows = listPeople({
      q: params.get('q') ?? undefined,
      dept: params.get('dept') ?? undefined,
      team: params.get('team') ?? undefined,
      status: params.get('status') ?? undefined,
      type: params.get('type') ?? undefined,
      designation: params.get('designation') ?? undefined,
    });
    return HttpResponse.json({ rows, total: rows.length });
  }),

  http.get(`${API}/people/documents`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const category = new URL(request.url).searchParams.get('category') ?? undefined;
    const rows = listDocuments({ category });
    return HttpResponse.json({ rows, total: rows.length });
  }),

  http.get(`${API}/people/:id`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    const person = getPerson(params.id);
    if (!person) return error(404, 'not_found', 'That employee record no longer exists.');
    if (!can(principal, 'team.read')) return error(403, 'not_permitted', 'No directory access.');
    return HttpResponse.json(detailPayload(person, principal, user));
  }),

  http.post(`${API}/people`, async ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    const invalid = validate(body ?? {});
    if (invalid) return error(422, invalid, 'Complete the required employee fields.');
    if (emailTaken(body.email)) {
      return error(409, 'email_taken', 'Another employee already uses that email.');
    }
    const person = createPerson(body, user);
    return HttpResponse.json({ person, access: detailPayload(person, principal, user).access }, { status: 201 });
  }),

  http.patch(`${API}/people/:id`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const existing = getPerson(params.id);
    if (!existing) return error(404, 'not_found', 'That employee record no longer exists.');
    const body = await request.json().catch(() => null);
    const invalid = validate(body ?? {}, { partial: true });
    if (invalid) return error(422, invalid, 'Check the employee details.');
    if (body.email && body.email.toLowerCase() !== existing.email && emailTaken(body.email)) {
      return error(409, 'email_taken', 'Another employee already uses that email.');
    }
    const person = updatePerson(params.id, body, user);
    return HttpResponse.json({ person, access: detailPayload(person, principal, user).access });
  }),

  http.post(`${API}/people/:id/status`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    const allowed = ['active', 'on_leave', 'notice', 'former', 'archived'];
    if (!allowed.includes(body?.status)) return error(422, 'invalid_status', 'Unknown status.');
    if (['notice', 'former', 'archived'].includes(body.status) && !body.reason?.trim()) {
      return error(422, 'reason_required', 'A reason is required for this employment change.');
    }
    const result = changePersonStatus(params.id, body, user);
    if (result.error === 'not_found') return error(404, 'not_found', 'That employee no longer exists.');
    if (result.error === 'invalid_transition') {
      return error(422, result.error, 'That status change is not allowed from the current status.');
    }
    return HttpResponse.json({
      person: result.person,
      access: detailPayload(result.person, principal, user).access,
    });
  }),

  http.post(`${API}/people/:id/documents`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    if (!body?.name?.trim()) return error(422, 'name_required', 'Give the document a name.');
    const doc = addDocument(params.id, body, user);
    if (!doc) return error(404, 'not_found', 'That employee record no longer exists.');
    return HttpResponse.json({ document: doc }, { status: 201 });
  }),
];
