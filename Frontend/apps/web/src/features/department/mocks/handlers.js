import { http, HttpResponse } from 'msw';
import { isAuthorized } from '../../auth/mocks/authState.js';
import { ROSTER, initialsOf } from '../../../mocks/roster.js';
import { DEPARTMENTS } from '../../team/mocks/fixtures.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

const idOf = (key) => `dep_${key}`;
// Accept both `dep_engineering` (internal) and `dept_eng` (dashboard fixture)
// shapes; map short fixture names to the canonical DEPARTMENTS keys.
const DEPT_ALIASES = {
  eng: 'engineering',
};
const keyOf = (id) => {
  const key = String(id).replace(/^dept?_/, '');
  return DEPT_ALIASES[key] ?? key;
};
const nameOf = (key) => key.charAt(0).toUpperCase() + key.slice(1);

/** Edits made in this session (MOCK ONLY, never persisted). */
const edits = new Map();

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

/** A calendar date a few days from today, for the leave window. */
function iso(offset = 0) {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return day.toISOString().slice(0, 10);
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

  http.get(`${API}/departments/:id/attendance`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const key = keyOf(params.id);
    if (!DEPARTMENTS.includes(key)) return error(404, 'not_found', 'Department not found.');
    const date = new URL(request.url).searchParams.get('date') ?? iso(0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return error(422, 'invalid_date', 'The date is a calendar date (YYYY-MM-DD).');
    }

    const rows = ROSTER.filter((person) => person.dept === key).map((person, index) => {
      const status =
        person.presence === 'leave'
          ? 'leave'
          : person.presence === 'late'
            ? 'late'
            : index % 6 === 5
              ? 'absent'
              : 'in';
      return {
        id: person.id,
        name: person.name,
        site: person.site,
        status,
        clockIn: status === 'in' || status === 'late' ? '09:34' : null,
        clockOut: status === 'in' ? '18:02' : null,
        workedMinutes: status === 'in' ? 508 : null,
      };
    });
    const summary = rows.reduce(
      (totals, row) => ({ ...totals, [row.status]: totals[row.status] + 1 }),
      { headcount: rows.length, in: 0, late: 0, leave: 0, absent: 0 },
    );

    return HttpResponse.json({
      departmentId: idOf(key),
      date,
      shift: { name: 'Day shift', startTime: '09:30', endTime: '18:00', workdayMinutes: 510 },
      summary,
      rows,
    });
  }),

  http.get(`${API}/departments/:id/coverage`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const key = keyOf(params.id);
    if (!DEPARTMENTS.includes(key)) return error(404, 'not_found', 'Department not found.');
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? iso(0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      return error(422, 'invalid_date', 'The start date is a calendar date (YYYY-MM-DD).');
    }
    const requested = Number(url.searchParams.get('days') ?? 14);
    const days = Number.isInteger(requested) ? Math.min(Math.max(requested, 1), 60) : 14;

    const people = ROSTER.filter((person) => person.dept === key);
    const rows = people
      .filter((person) => person.presence === 'leave')
      .map((person, index) => ({
        id: `mock_leave_${person.id}`,
        person: { id: person.id, name: person.name },
        typeKey: index % 2 === 0 ? 'annual' : 'sick',
        status: 'approved',
        from: iso(1),
        to: iso(2),
      }));
    const calendar = Array.from({ length: days }, (_, index) => {
      const date = iso(index);
      return { date, away: date >= iso(1) && date <= iso(2) ? rows.map((row) => row.person) : [] };
    });

    return HttpResponse.json({
      departmentId: idOf(key),
      departmentName: nameOf(key),
      from,
      to: iso(days - 1),
      rows,
      days: calendar,
    });
  }),

  http.get(`${API}/departments/:id/schedule`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const key = keyOf(params.id);
    if (!DEPARTMENTS.includes(key)) return error(404, 'not_found', 'Department not found.');
    const from = new URL(request.url).searchParams.get('from') ?? iso(0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      return error(422, 'invalid_date', 'The date is a calendar date (YYYY-MM-DD).');
    }

    const rows = ROSTER.filter((person) => person.dept === key).map((person) => ({
      id: person.id,
      name: person.name,
      site: person.site,
      days: Array.from({ length: 7 }, (_, index) => {
        const date = iso(index);
        const working = new Date(`${date}T12:00:00.000Z`).getUTCDay() !== 6;
        const away = person.presence === 'leave' && index >= 1 && index <= 2;
        return { date, status: away ? 'leave' : working ? 'scheduled' : 'off' };
      }),
    }));

    return HttpResponse.json({
      departmentId: idOf(key),
      departmentName: nameOf(key),
      from,
      to: iso(6),
      shift: { name: 'Day shift', startTime: '09:30', endTime: '18:00', workdayMinutes: 510 },
      rows,
    });
  }),
];
