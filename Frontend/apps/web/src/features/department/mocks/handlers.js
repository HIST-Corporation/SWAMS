import { http, HttpResponse } from 'msw';
import { isAuthorized } from '../../auth/mocks/authState.js';
import { ROSTER, initialsOf } from '../../../mocks/roster.js';
import { DEPARTMENTS } from '../../team/mocks/fixtures.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

const idOf = (key) => `dep_${key}`;
const keyOf = (id) => String(id).replace(/^dep_/, '');
const nameOf = (key) => key.charAt(0).toUpperCase() + key.slice(1);

/** Edits made in this session (MOCK ONLY, never persisted). */
const edits = new Map();

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

function error(status, code, message) {
  return HttpResponse.json({ code, message, requestId: requestId() }, { status });
}

function record(key) {
  const edit = edits.get(key) ?? {};
  return {
    id: idOf(key),
    name: edit.name ?? nameOf(key),
    description: edit.description ?? null,
    manager: edit.manager,
    headcount: ROSTER.filter((person) => person.dept === key).length,
    teams: [],
  };
}

/**
 * Department endpoints (MOCK ONLY): the record, its people and the edit the
 * server would validate. Scope is not modelled here — the real API enforces it.
 */
export const departmentHandlers = [
  http.get(`${API}/departments/:id`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const key = keyOf(params.id);
    if (!DEPARTMENTS.includes(key)) return error(404, 'not_found', 'Department not found.');
    return HttpResponse.json({ department: record(key) });
  }),

  http.get(`${API}/departments/:id/members`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const key = keyOf(params.id);
    if (!DEPARTMENTS.includes(key)) return error(404, 'not_found', 'Department not found.');

    const rows = ROSTER.filter((person) => person.dept === key).map((person) => ({
      id: person.id,
      name: person.name,
      initials: initialsOf(person.name),
      roleKey: person.roleKey,
      dept: key,
      site: person.site,
      presence: person.presence,
      status: person.online,
      tasks: person.openTasks,
    }));
    return HttpResponse.json({ departmentId: idOf(key), rows });
  }),

  http.patch(`${API}/departments/:id`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const key = keyOf(params.id);
    if (!DEPARTMENTS.includes(key)) return error(404, 'not_found', 'Department not found.');

    const body = await request.json();
    const edit = { ...edits.get(key) };
    if ('name' in body) {
      const name = String(body.name ?? '').trim();
      if (!name || name.length > 60) return error(422, 'invalid_name', 'A department name is 1–60 characters.');
      edit.name = name;
    }
    if ('description' in body) {
      edit.description = body.description ? String(body.description).trim().slice(0, 280) : null;
    }
    if ('managerId' in body) {
      const member = ROSTER.find(
        (person) => person.id === body.managerId && person.dept === key,
      );
      if (body.managerId !== null && !member) {
        return error(422, 'invalid_manager', 'The manager must be an active member of this department.');
      }
      edit.manager = member ? { id: member.id, name: member.name, initials: initialsOf(member.name) } : null;
    }
    edits.set(key, edit);
    return HttpResponse.json({ department: record(key) });
  }),
];
