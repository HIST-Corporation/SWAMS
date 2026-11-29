import { http, HttpResponse } from 'msw';
import { isAuthorized } from '../../auth/mocks/authState.js';
import { ROSTER, initialsOf } from '../../../mocks/roster.js';
import { teamLeadContext } from '../../../mocks/teamScope.js';
import { listTasks } from '../../tasks/mocks/store.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

function error(status, code, message) {
  return HttpResponse.json({ code, message, requestId: requestId() }, { status });
}

/**
 * Team directory (MOCK ONLY). The roster is one list; the scope is the
 * session's. A team lead reads the people they actually coordinate (their
 * pod), everyone else keeps the company directory they saw before. Counts come
 * from the task store, so the directory and the workload table agree.
 */
export const teamHandlers = [
  http.get(`${API}/team`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');

    const team = teamLeadContext();
    const allowed = team ? new Set(team.memberIds) : null;
    const open = listTasks().filter((task) => !task.closedAt && task.lane !== 'done');

    const rows = ROSTER.filter((person) => !allowed || allowed.has(person.id)).map(
      (person) => ({
        id: person.id,
        name: person.name,
        initials: initialsOf(person.name),
        roleKey: person.roleKey,
        dept: person.dept,
        site: person.site,
        presence: person.presence,
        status: person.online,
        tasks: open.filter((task) => task.assignee?.id === person.id).length,
      }),
    );

    return HttpResponse.json({ scope: team ? 'team' : 'organization', rows });
  }),
];
