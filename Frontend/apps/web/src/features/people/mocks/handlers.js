import { http, HttpResponse } from 'msw';
import { authState, isAuthorized } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { PEOPLE_DEPARTMENTS, PEOPLE_TEAMS } from '../../../mocks/people.js';
import { CHECKLIST_TYPES } from '../../../mocks/checklists.js';
import {
  addDocument,
  attachDocumentFile,
  attachRequestFile,
  changePersonStatus,
  createPerson,
  createRequest,
  decideRequest,
  deleteDocument,
  emailTaken,
  getDocumentFile,
  getMyRecord,
  getPerson,
  getPersonChecklists,
  getRequestFile,
  listChecklists,
  listDocuments,
  listPeople,
  listRequests,
  startChecklist,
  toggleChecklistItem,
  updateDocument,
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

/** Raw file bytes with the headers a browser download reads. */
function fileResponse({ fileName, fileMime, fileData }) {
  return new HttpResponse(fileData, {
    status: 200,
    headers: {
      'Content-Type': fileMime || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
      'Cache-Control': 'no-store',
    },
  });
}

/** Read the upload name, type and bytes from request headers and body. */
async function readUploadRequest(request) {
  const rawName = request.headers.get('x-file-name') ?? '';
  let fileName = '';
  try {
    fileName = decodeURIComponent(rawName);
  } catch {
    fileName = rawName;
  }
  const fileMime = (request.headers.get('x-file-type') ?? 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const fileData = new Uint8Array(await request.arrayBuffer());
  return { fileName, fileMime, fileData };
}

function uploadError(result) {
  const map = {
    not_found: [404, 'not_found', 'That record no longer exists.'],
    conflict: [422, 'conflict', 'That request has already been decided.'],
    invalid_kind: [422, 'invalid_kind', 'Files can only be attached to document requests.'],
    invalid_file_type: [422, 'invalid_file_type', 'Choose a PDF, image or document file.'],
    file_too_large: [413, 'file_too_large', 'The file is too large. Use a file up to 5 MB.'],
    file_name_required: [422, 'file_name_required', 'Choose a file to attach.'],
    file_required: [422, 'file_required', 'Choose a file to attach.'],
  };
  const hit = map[result.error];
  return hit ? error(hit[0], hit[1], hit[2]) : null;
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

const PERSONAL_LIMITS = {
  phone: 40,
  address: 200,
  citizenshipNo: 40,
  panNo: 40,
  emergencyName: 120,
  emergencyPhone: 40,
};
const PERSONAL_TEXT_KEYS = ['citizenshipNo', 'panNo', 'emergencyName', 'emergencyPhone'];

const isIsoDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const trimmedLength = (value) => (typeof value === 'string' ? value.trim().length : 0);

function validPersonal(input) {
  for (const key of ['phone', 'address']) {
    if (trimmedLength(input[key]) > PERSONAL_LIMITS[key]) return false;
  }
  if (input.personal === undefined) return true;
  if (!input.personal || typeof input.personal !== 'object' || Array.isArray(input.personal)) {
    return false;
  }
  const dob = typeof input.personal.dateOfBirth === 'string' ? input.personal.dateOfBirth.trim() : '';
  if (dob && !isIsoDate(dob)) return false;
  return PERSONAL_TEXT_KEYS.every(
    (key) => trimmedLength(input.personal[key]) <= PERSONAL_LIMITS[key],
  );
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
  if (!validPersonal(input)) return 'invalid_personal';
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

  // ── Staff record: own record, change requests, HR document manage ────────
  http.get(`${API}/people/me/record`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { user } = session();
    const record = getMyRecord(user.id);
    if (!record) return error(404, 'not_found', 'Your employee record does not exist.');
    return HttpResponse.json(record);
  }),

  http.get(`${API}/people/change-requests`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    const params = new URL(request.url).searchParams;
    const scope = params.get('scope') === 'org' ? 'org' : 'self';
    if (scope === 'org' && !can(principal, 'users.manage')) {
      return error(403, 'not_permitted', 'This action needs users.manage.');
    }
    const rows = listRequests({
      scope,
      userId: user.id,
      status: params.get('status') ?? undefined,
    });
    return HttpResponse.json({ rows });
  }),

  http.post(`${API}/people/change-requests`, async ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { user } = session();
    const body = await request.json().catch(() => null);
    const result = createRequest(user.id, body ?? {}, user);
    if (result.error === 'validation_failed') {
      return error(422, 'validation_failed', 'Check the requested change.');
    }
    if (result.error === 'not_found') return error(404, 'not_found', 'Your employee record does not exist.');
    return HttpResponse.json({ request: result.request }, { status: 201 });
  }),

  http.put(`${API}/people/change-requests/:id/file`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { user } = session();
    const upload = await readUploadRequest(request);
    const result = attachRequestFile(params.id, user.id, upload);
    if (result.error) return uploadError(result) ?? error(422, result.error, 'Choose a file to attach.');
    return HttpResponse.json({ request: result.request });
  }),

  http.get(`${API}/people/change-requests/:id/file`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    const result = getRequestFile(params.id, {
      userId: user.id,
      canManage: can(principal, 'users.manage'),
    });
    if (result.error === 'not_found') return error(404, 'not_found', 'That request no longer exists.');
    if (result.error === 'forbidden') return forbidden();
    if (result.error === 'file_not_found') {
      return error(404, 'file_not_found', 'That request has no attached file.');
    }
    return fileResponse(result);
  }),

  http.post(`${API}/people/change-requests/:id/decision`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    if (!['approve', 'reject'].includes(body?.decision)) {
      return error(422, 'validation_failed', 'Choose approve or reject.');
    }
    const result = decideRequest(params.id, body, user);
    if (result.error === 'not_found') return error(404, 'not_found', 'That request no longer exists.');
    if (result.error === 'conflict') {
      return error(422, 'conflict', 'That request has already been decided.');
    }
    return HttpResponse.json({ request: result.request });
  }),

  http.patch(`${API}/people/:id/documents/:documentId`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    const result = updateDocument(params.id, params.documentId, body ?? {}, user);
    if (result.error === 'not_found') return error(404, 'not_found', 'That document no longer exists.');
    if (result.error === 'name_required') return error(422, 'name_required', 'Give the document a name.');
    if (result.error) return error(422, result.error, 'Check the document details.');
    return HttpResponse.json({ document: result.document });
  }),

  http.put(`${API}/people/:id/documents/:documentId/file`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const upload = await readUploadRequest(request);
    const result = attachDocumentFile(params.id, params.documentId, upload, user);
    if (result.error) return uploadError(result) ?? error(422, result.error, 'Choose a file to attach.');
    return HttpResponse.json({ document: result.document });
  }),

  http.get(`${API}/people/:id/documents/:documentId/file`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    const result = getDocumentFile(params.id, params.documentId, {
      userId: user.id,
      canManage: can(principal, 'users.manage'),
    });
    if (result.error === 'not_found') return error(404, 'not_found', 'That document no longer exists.');
    if (result.error === 'forbidden') return forbidden();
    if (result.error === 'file_not_found') {
      return error(404, 'file_not_found', 'That document has no attached file.');
    }
    return fileResponse(result);
  }),

  http.delete(`${API}/people/:id/documents/:documentId`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const result = deleteDocument(params.id, params.documentId, user);
    if (result.error === 'not_found') return error(404, 'not_found', 'That document no longer exists.');
    return HttpResponse.json({ deleted: true });
  }),

  http.get(`${API}/people/checklists`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const params = new URL(request.url).searchParams;
    const rows = listChecklists({
      type: params.get('type') ?? undefined,
      status: params.get('status') ?? undefined,
    });
    return HttpResponse.json({ rows, total: rows.length });
  }),

  http.patch(`${API}/people/checklists/:checklistId/items/:itemKey`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    if (typeof body?.done !== 'boolean') {
      return error(422, 'done_required', 'Choose whether the item is complete.');
    }
    const result = toggleChecklistItem(params.checklistId, params.itemKey, body, user);
    if (result.error === 'not_found') return error(404, 'not_found', 'That checklist no longer exists.');
    if (result.error === 'item_not_found') return error(404, 'item_not_found', 'That checklist item no longer exists.');
    if (result.error === 'checklist_closed') {
      return error(409, 'checklist_closed', 'This checklist is complete or cancelled.');
    }
    if (result.error === 'no_change') return error(422, 'no_change', 'That item is already in this state.');
    return HttpResponse.json({ checklist: result.checklist });
  }),

  http.get(`${API}/people/:id/checklists`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    if (!getPerson(params.id)) return error(404, 'not_found', 'That employee record no longer exists.');
    const rows = getPersonChecklists(params.id);
    return HttpResponse.json({ rows, total: rows.length });
  }),

  http.post(`${API}/people/:id/checklists`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal, user } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    const body = await request.json().catch(() => null);
    if (!CHECKLIST_TYPES.includes(body?.type)) {
      return error(422, 'invalid_type', 'Choose an onboarding or offboarding checklist.');
    }
    if (body.startDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(body.startDate ?? '')) {
      return error(422, 'invalid_start_date', 'Choose a valid start date.');
    }
    const result = startChecklist(
      params.id,
      body.type,
      { startDate: body.startDate, source: 'manual' },
      user,
    );
    if (result.error === 'not_found') return error(404, 'not_found', 'That employee record no longer exists.');
    if (result.error === 'already_started') {
      return error(409, 'already_started', 'That checklist is already in progress.');
    }
    return HttpResponse.json({ checklist: result.checklist }, { status: 201 });
  }),

  http.post(`${API}/people/:id/setup-link`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const { principal } = session();
    if (!can(principal, 'users.manage')) return forbidden();
    if (!getPerson(params.id)) return error(404, 'not_found', 'That employee record no longer exists.');
    // The mock token is unique per issue; demo sign-in accepts any password, so
    // only the shape and the one-time link the form shows need to match.
    return HttpResponse.json({
      setup: {
        token: `mock_setup_${params.id}_${Date.now()}`,
        expiresAt: new Date(Date.now() + 7 * 24 * 3_600_000).toISOString(),
        emailStatus: 'sent',
      },
    });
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
    // A new employee has no password: the mock mirrors the real setup token so
    // the form shows the same one-time link it shows against the backend.
    const setup = {
      token: `mock_setup_${person.id}`,
      expiresAt: new Date(Date.now() + 7 * 24 * 3_600_000).toISOString(),
      emailStatus: 'sent',
    };
    const detail = detailPayload(person, principal, user);
    return HttpResponse.json(
      { person: detail.person, access: detail.access, setup },
      { status: 201 },
    );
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
    const detail = detailPayload(person, principal, user);
    return HttpResponse.json({ person: detail.person, access: detail.access });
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
    const doc = addDocument(
      params.id,
      { name: body.name, category: body.category, expiresAt: body.expiresAt },
      user,
    );
    if (!doc) return error(404, 'not_found', 'That employee record no longer exists.');
    return HttpResponse.json({ document: doc }, { status: 201 });
  }),
];
